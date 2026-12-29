"""Failures produced by a real local server and real damaged files, not by mocked exceptions."""

import tempfile
import threading
import time
import unittest
from datetime import date
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from unittest.mock import patch
from urllib.request import Request

import numpy as np
import providers
import rasterio
from providers import ProviderUnavailable, fetch_json
from rasterio.transform import from_origin
from satellite import PROCESS_SLOTS, process
from schemas import Polygon, SatelliteProcess

URL = "https://rest.isric.org/fault"


class Faults(BaseHTTPRequestHandler):
    mode, calls = "ok", 0

    def do_GET(self):
        kind = type(self)
        kind.calls += 1
        if kind.mode == "recovers" and kind.calls > 1:
            kind.mode = "ok"
        status = {"down": 503, "recovers": 503, "limited": 429, "denied": 403, "gone": 404, "moved": 302}
        body = {
            "malformed": b'{"value": 1',
            "page": b"<html>maintenance</html>",
            "cut": b'{"value"',
            "huge": b'"' + b"x" * 8_000_100 + b'"',
        }.get(kind.mode, b'{"value": 7}')
        if kind.mode == "slow":
            time.sleep(1.2)
        try:
            self.send_response(status.get(kind.mode, 200))
            if kind.mode == "moved":
                self.send_header("Location", "http://127.0.0.1:9/elsewhere")
            self.send_header("Content-Length", str(len(body) + (50 if kind.mode == "cut" else 0)))
            self.end_headers()
            self.wfile.write(body)
        except OSError:
            pass

    def log_message(self, *_):
        pass


class ProviderFaultTests(unittest.TestCase):
    def setUp(self):
        self.server = ThreadingHTTPServer(("127.0.0.1", 0), Faults)
        threading.Thread(target=self.server.serve_forever, daemon=True).start()
        self.folder = tempfile.TemporaryDirectory()
        real, port = providers.OPENER.open, self.server.server_port

        def local(request, timeout):
            reply = real(Request(f"http://127.0.0.1:{port}/", headers=dict(request.headers)), timeout=timeout)
            reply.url = request.full_url
            return reply

        for change in (
            patch.object(providers, "OPENER", type("Local", (), {"open": staticmethod(local)})),
            patch("providers.CACHE", Path(self.folder.name) / "cache.sqlite"),
        ):
            change.start()
            self.addCleanup(change.stop)
        self.addCleanup(self.folder.cleanup)
        self.addCleanup(self.server.server_close)
        self.addCleanup(self.server.shutdown)

    def ask(self, mode, **options):
        Faults.mode, Faults.calls = mode, 0
        return fetch_json(URL, **{"timeout": 0.4, "provenance": True, **options})

    def test_each_failure_is_named_and_retried_only_when_that_can_help(self):
        for mode, code, calls in (
            ("down", "provider_http_error", 2),
            ("limited", "provider_rate_limited", 1),
            ("denied", "provider_access_denied", 1),
            ("gone", "provider_http_error", 1),
            ("moved", "provider_http_error", 1),
            ("slow", "provider_timeout", 2),
            ("cut", "provider_connection", 2),
            ("malformed", "provider_schema", 1),
            ("page", "provider_schema", 1),
            ("huge", "provider_unavailable", 1),
        ):
            with self.subTest(mode=mode):
                started = time.monotonic()
                with self.assertRaises(ProviderUnavailable) as failure:
                    self.ask(mode, ttl=0)
                self.assertEqual(failure.exception.code, code)
                self.assertEqual(Faults.calls, calls)
                self.assertLess(time.monotonic() - started, 3)

    def test_one_brief_failure_recovers_without_the_user_noticing(self):
        data, details = self.ask("recovers")
        self.assertEqual((data, details["cache_hit"], Faults.calls), ({"value": 7}, False, 2))

    def test_an_outage_serves_the_dated_saved_copy_but_never_a_damaged_reply(self):
        _, fresh = self.ask("ok", ttl=0.05, stale_seconds=60)
        time.sleep(0.1)
        for mode in ("down", "slow", "limited", "cut"):
            data, saved = self.ask(mode, ttl=0.05, stale_seconds=60)
            self.assertEqual(data, {"value": 7})
            self.assertTrue(saved["cache_stale"])
            self.assertEqual(saved["retrieved_at"], fresh["retrieved_at"])
        for mode in ("malformed", "denied"):
            with self.assertRaises(ProviderUnavailable):
                self.ask(mode, ttl=0.05, stale_seconds=60)


class SatelliteFaultTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.folder = Path(folder.name)
        self.assets = {}
        for name in ("blue", "green", "red", "nir", "swir16", "scl"):
            path = self.folder / f"{name}.tif"
            with rasterio.open(
                path,
                "w",
                driver="GTiff",
                height=60,
                width=60,
                count=1,
                dtype="uint16",
                crs="EPSG:32644",
                transform=from_origin(499_900, 1_200_600, 20, 20),
                nodata=0,
            ) as target:
                target.write(np.full((60, 60), 4 if name == "scl" else 3000, dtype="uint16"), 1)
            self.assets[name] = {"href": str(path), "raster:bands": [{"scale": 0.0001, "offset": 0}]}
        ring = [(81.0, 10.855), (81.003, 10.855), (81.003, 10.8575), (81.0, 10.8575), (81.0, 10.855)]
        self.query = SatelliteProcess(
            geometry=Polygon(coordinates=[ring]),
            item_id="scene",
            start_date=date(2025, 2, 1),
            end_date=date(2025, 2, 3),
        )

    def run_scene(self, found=True):
        item = {
            "id": "scene",
            "properties": {"datetime": "2025-02-02T05:00:00Z", "eo:cloud_cover": 5},
            "assets": self.assets,
        }
        with (
            patch("satellite.search", return_value=[item] if found else []),
            patch("satellite.safe_asset", side_effect=lambda path: path),
        ):
            return process(self.query)

    def test_damaged_missing_and_incomplete_images_give_a_reason_and_no_numbers(self):
        self.assertEqual(self.run_scene()["status"], "available")
        red = Path(self.assets["red"]["href"])
        whole = red.read_bytes()
        red.write_bytes(whole[: len(whole) // 3])
        with self.assertRaises(ProviderUnavailable):
            self.run_scene()
        red.write_bytes(b"<html>Service unavailable</html>")
        with self.assertRaises(ProviderUnavailable):
            self.run_scene()
        red.unlink()
        with self.assertRaises(ProviderUnavailable):
            self.run_scene()
        red.write_bytes(whole)
        self.assertEqual(self.run_scene()["status"], "available", "The next attempt works again")
        self.assets["red"].pop("raster:bands")
        with self.assertRaisesRegex(ProviderUnavailable, "scale/offset"):
            self.run_scene()
        self.assets.pop("red")
        with self.assertRaisesRegex(ProviderUnavailable, "band missing"):
            self.run_scene()
        with self.assertRaisesRegex(ProviderUnavailable, "not found"):
            self.run_scene(found=False)

    def test_too_many_requests_are_refused_and_every_slot_returns(self):
        for _ in range(2):
            self.assertTrue(PROCESS_SLOTS.acquire(blocking=False))
        try:
            with self.assertRaisesRegex(ProviderUnavailable, "busy"):
                self.run_scene()
        finally:
            for _ in range(2):
                PROCESS_SLOTS.release()
        self.assertEqual(self.run_scene()["status"], "available")


if __name__ == "__main__":
    unittest.main()

import os
import unittest
from datetime import datetime, timedelta, timezone
from unittest.mock import patch
from urllib.parse import parse_qs, urlparse

from fastapi.testclient import TestClient
from main import app
from providers import ProviderUnavailable, commodity, commodity_mandi, district_market_coverage


def fixture(count=1):
    return {
        "data": [
            {
                "date": "2026-11-20",
                "state": "Tamil Nadu",
                "district": "Chengalpet",
                "market": f"Test market {i}",
                "commodity": "Tomato",
                "variety": "Deshi",
                "grade": "Local",
                "min_price": 3000,
                "modal_price": 3500,
                "max_price": 4000,
            }
            for i in range(count)
        ],
        "meta": {
            "total": count,
            "source": {
                "url": "https://www.data.gov.in/",
                "licence": "Government Open Data License - India",
                "version": "test-fixture",
                "retrieved": "2026-12-01T19:14:36Z",
                "attribution": "Test fixture",
            },
        },
    }


FRESHNESS = {"retrieved_at": "2026-11-21T01:00:00Z", "cache_hit": True, "cache_age_seconds": 40}


class CommodityProviderTests(unittest.TestCase):
    def test_district_coverage_keeps_paddy_separate_and_can_recover_rice_formatting(self):
        paddy = {"commodity": "Paddy(Dhan)(Common)", "market": "A", "observed_date": "2024-06-01"}
        rice = {**paddy, "commodity": " Ｒｉｃｅ ", "market": "B"}
        empty = {"status": "unavailable", "records": []}
        broad = {"status": "available", "records": [paddy], "truncated": False, "provider_total": 1}
        with patch("providers.commodity_mandi", return_value=broad):
            result = district_market_coverage(empty, "Tamil Nadu", "Madurai", "Rice", None)
            self.assertEqual(result["records"], [])
            self.assertEqual(result["coverage"]["reports_checked"], 1)
        with patch("providers.commodity_mandi", return_value={**broad, "records": [paddy, rice]}):
            result = district_market_coverage(empty, "Tamil Nadu", "Madurai", "Rice", None)
            self.assertEqual(result["records"], [rice])
            self.assertEqual(result["coverage"]["markets_checked"], 2)

    def test_price_normalization_and_provenance(self):
        with patch("providers.fetch_json", return_value=(fixture(), FRESHNESS)):
            result = commodity_mandi("Tamil Nadu", "Tomato")

        self.assertEqual(result["status"], "available")
        self.assertEqual(result["unit"], "INR/quintal")
        self.assertEqual(result["records"][0]["modal_price"], 3500)
        self.assertEqual(result["source_version"], "test-fixture")
        self.assertIsNotNone(result["license"])
        self.assertEqual(result["retrieved_at"], FRESHNESS["retrieved_at"])
        self.assertTrue(result["cache_hit"])

    def test_pagination(self):
        with patch("providers.fetch_json", return_value=(fixture(182), FRESHNESS)):
            first = commodity_mandi("Tamil Nadu", "Tomato")
            second = commodity_mandi("Tamil Nadu", "Tomato", 100)

        self.assertEqual(len(first["records"]), 100)
        self.assertEqual(first["next_offset"], 100)
        self.assertEqual(len(second["records"]), 82)
        self.assertIsNone(second["next_offset"])

        markets = {r["market"] for r in first["records"]}
        self.assertFalse(markets.intersection(r["market"] for r in second["records"]))

    def test_invalid_price_rejected(self):
        payload = fixture()
        payload["data"][0]["modal_price"] = 9000

        with patch("providers.fetch_json", return_value=(payload, FRESHNESS)):
            with self.assertRaises(ProviderUnavailable):
                commodity_mandi("Tamil Nadu", "Tomato")

    def test_historical_filters_forwarded(self):
        with patch("providers.fetch_json", return_value=(fixture(), FRESHNESS)) as fetch:
            result = commodity_mandi(
                "Tamil Nadu", "Tomato", district="Chengalpet", observed_date="2026-11-20"
            )

        params = parse_qs(urlparse(fetch.call_args.args[0]).query)
        self.assertEqual(params["district"], ["Chengalpet"])
        self.assertEqual(params["date"], ["2026-11-20"])
        self.assertEqual(result["records"][0]["observed_date"], "2026-11-20")

    def test_empty_response(self):
        with patch("providers.fetch_json", return_value=(fixture(0), FRESHNESS)):
            result = commodity_mandi("Tamil Nadu", "Tomato")

        self.assertEqual(result["status"], "unavailable")
        self.assertEqual(result["records"], [])

    def test_a_quiet_day_falls_back_to_the_latest_day_with_reports(self):
        today = datetime.now(timezone(timedelta(hours=5, minutes=30))).date()
        reported = (today - timedelta(days=3)).isoformat()

        def feed(url, **_):
            asked = parse_qs(urlparse(url).query).get("date")
            if asked not in ([reported], [(today - timedelta(days=4)).isoformat()]):
                return fixture(0), FRESHNESS
            page = fixture(2)
            for row in page["data"]:
                row["date"] = asked[0]
            return page, FRESHNESS

        with patch("providers.fetch_json", side_effect=feed):
            result = commodity("Tamil Nadu", "Tomato")
            self.assertEqual({row["observed_date"] for row in result["records"]}, {reported})
            # A named day is answered for that day only.
            self.assertEqual(commodity("Tamil Nadu", "Tomato", observed_date="2026-11-21")["records"], [])
        with patch("providers.fetch_json", return_value=(fixture(0), FRESHNESS)) as fetch:
            self.assertEqual(commodity("Tamil Nadu", "Tomato")["reason_code"], "no_matching_prices")
            self.assertEqual(fetch.call_count, 15)

    def test_api_without_key_and_provider_outage(self):
        with patch.dict(
            os.environ,
            {
                "COMMODITY_PROVIDER": "mandi",
                "DATA_GOV_IN_API_KEY": "",
                "INTELLIGENCE_API_KEY": "test-internal-key",
            },
        ):
            client = TestClient(app)
            headers = {"X-Intelligence-Key": "test-internal-key"}

            with patch("providers.fetch_json", return_value=(fixture(), FRESHNESS)):
                response = client.get("/commodity?crop=Tomato", headers=headers)
                self.assertEqual(response.status_code, 200)

            with patch("providers.fetch_json", side_effect=ProviderUnavailable("Test outage")):
                response = client.get("/commodity", headers=headers)
                self.assertEqual(response.status_code, 503)


if __name__ == "__main__":
    unittest.main()

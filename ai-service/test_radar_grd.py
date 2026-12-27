"""Known-answer checks for open GRD calibration and geolocation. No network."""

import unittest
import xml.etree.ElementTree as ET
from types import SimpleNamespace

import numpy as np
from radar_grd import ITEM, Geolocation, calibrate, geoid, multilook, range_shift


def vectors(tag, value, first, last):
    row = lambda line, v: f"<{tag}><line>{line}</line><pixel>0 100</pixel><{value}>{v} {v}</{value}></{tag}>"
    return row(0, first) + row(100, last)


class GrdTests(unittest.TestCase):
    def test_noise_is_removed_and_gain_interpolated_between_lines(self):
        cal = ET.fromstring("<r>" + vectors("calibrationVector", "gamma", 100, 200) + "</r>")
        block = (
            "<noiseAzimuthVector><firstAzimuthLine>0</firstAzimuthLine><lastAzimuthLine>{}</lastAzimuthLine>"
            "<firstRangeSample>0</firstRangeSample><lastRangeSample>100</lastRangeSample>"
            "<line>0 100</line><noiseAzimuthLut>2 2</noiseAzimuthLut></noiseAzimuthVector>"
        )
        noise = "<r>" + vectors("noiseRangeVector", "noiseRangeLut", 50, 50) + block + "</r>"
        lines, pixels = np.array([0.0, 50.0]), np.array([10.0, 60.0])
        power, floor = calibrate(
            np.full((2, 2), 110, "uint16"), cal, ET.fromstring(noise.format(100)), lines, pixels
        )
        np.testing.assert_allclose(power, [[1.2, 1.2], [12000 / 150**2] * 2])
        np.testing.assert_allclose(floor[0], 0.01)
        with self.assertRaisesRegex(ValueError, "noise blocks"):
            calibrate(np.ones((2, 2), "uint16"), cal, ET.fromstring(noise.format(10)), lines, pixels)

    def test_geolocation_round_trip(self):
        f = lambda r, c: (80 - 9e-5 * c - 2e-5 * r + 1e-11 * c * c, 10 - 9e-5 * r + 2e-5 * c)
        points = [
            SimpleNamespace(row=r, col=c, x=f(r, c)[0], y=f(r, c)[1], z=100)
            for r in range(0, 5001, 1000)
            for c in range(0, 5001, 1000)
        ]
        geo, row, col = Geolocation(points), np.array([1234.5, 4000.0]), np.array([777.25, 3100.0])
        got = geo.pixel(*f(row, col))
        np.testing.assert_allclose(got, [row, col], atol=0.02)
        with self.assertRaises(ValueError):
            Geolocation(points[:-1])

    def test_lower_ground_is_sampled_further_in_range(self):
        # 100 m below the assumed surface at 45 degrees: 100 m, ten 10 m pixels.
        self.assertAlmostEqual(range_shift(150, 50, np.pi / 4, 10), 10)
        self.assertLess(range_shift(50, 150, np.pi / 4, 10), 0)

    def test_geoid_needs_no_download_and_refuses_places_outside_its_grid(self):
        # Reference values from PROJ's own EGM96 transform.
        self.assertAlmostEqual(geoid(79.9, 12.7), -91.7359, 3)
        self.assertAlmostEqual(geoid(80.27, 13.08), geoid(80.2701, 13.0801), 2)
        with self.assertRaisesRegex(ValueError, "outside"):
            geoid(0, 50)

    def test_multilook_ignores_nodata(self):
        valid = np.ones((5, 5), bool)
        valid[2, 2] = False
        looked = multilook(np.where(valid, 4.0, 1e9), valid)
        self.assertTrue(np.isnan(looked[2, 2]))
        np.testing.assert_allclose(looked[valid], 4)

    def test_only_iw_dual_polarisation_items(self):
        self.assertTrue(ITEM.fullmatch("S1D_IW_GRDH_1SDV_20261215T003214_20261215T003239_005908_00B66D"))
        for item in ("S1D_IW_GRDH_1SDV_20261215T003214_20261215T003239_005908_00B66D_rtc", "../x", "missing"):
            self.assertIsNone(ITEM.fullmatch(item))


if __name__ == "__main__":
    unittest.main()

import os
import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient
from main import app
from providers import commodity_catalogue, ProviderUnavailable


class CatalogueTests(unittest.TestCase):

    def setUp(self):
        env = patch.dict(os.environ, {
            "COMMODITY_PROVIDER": "mandi",
            "INTELLIGENCE_API_KEY": "catalogue-test-key"
        })
        env.start()
        self.addCleanup(env.stop)

    def fixture(self):
        return {
            "data": [
                {"commodity": "Tomato"},
                {"commodity": "Onion"},
                {"commodity": "Tomato"}
            ],
            "meta": {
                "source": {
                    "licence": "Government Open Data License - India"
                }
            }
        }

    @patch("providers.fetch_json")
    def test_sorted_unique_catalogue(self, fetch):
        fetch.return_value = self.fixture()
        result = commodity_catalogue("Tamil Nadu")
        self.assertEqual(result["commodities"], ["Onion", "Tomato"])
        self.assertEqual(result["count"], 2)
        self.assertEqual(result["status"], "available")
        self.assertIn("state=Tamil+Nadu", fetch.call_args.args[0])

    @patch("providers.fetch_json")
    def test_empty_catalogue(self, fetch):
        fetch.return_value = {"data": [], "meta": {}}
        result = commodity_catalogue()
        self.assertEqual(result["status"], "unavailable")
        self.assertEqual(result["count"], 0)

    @patch("providers.fetch_json")
    def test_malformed_catalogue(self, fetch):
        fetch.return_value = {"data": [{"commodity": None}]}
        with self.assertRaises(ProviderUnavailable):
            commodity_catalogue()

    @patch("providers.fetch_json")
    def test_provider_outage(self, fetch):
        fetch.side_effect = ProviderUnavailable("Controlled outage")
        client = TestClient(app)
        response = client.get(
            "/commodity/catalogue",
            headers={"x-intelligence-key": "catalogue-test-key"}
        )
        self.assertEqual(response.status_code, 503)

    @patch("providers.fetch_json")
    def test_authenticated_endpoint(self, fetch):
        fetch.return_value = self.fixture()
        client = TestClient(app)
        response = client.get(
            "/commodity/catalogue",
            headers={"x-intelligence-key": "catalogue-test-key"}
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["count"], 2)

    def test_unauthenticated_endpoint(self):
        client = TestClient(app)
        response = client.get("/commodity/catalogue")
        self.assertEqual(response.status_code, 403)


if __name__ == "__main__":
    unittest.main()

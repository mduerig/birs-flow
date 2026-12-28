import unittest
from datetime import date
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.error import URLError
from unittest.mock import patch

from scripts.update_data import build_records, fetch_year, write_bundle


class UpdateDataTests(unittest.TestCase):
    def test_build_records_adds_missing_leap_day_and_stops_at_today(self):
        with patch("scripts.update_data.FIRST_YEAR", 2012), patch("scripts.update_data.fetch_year") as fetch:
            fetch.return_value = (["01-01", "01-02", "03-01"], [1, 2, 3])
            records = build_records(date(2012, 3, 1))

        self.assertEqual(len(records), 61)
        self.assertEqual(records[0], {"date": "2012-01-01", "value": 1})
        self.assertEqual(records[58], {"date": "2012-02-28", "value": None})
        self.assertEqual(records[59], {"date": "2012-02-29", "value": None})
        self.assertEqual(records[60], {"date": "2012-03-01", "value": 3})

    def test_fetch_year_requires_the_requested_annual_trace(self):
        payload = {
            "plot": {
                "data": [
                    {"name": "2010", "x": ["2026-01-01"], "y": [2.5]},
                ]
            }
        }

        class Response:
            def __enter__(self):
                return self

            def __exit__(self, *_args):
                return False

            def read(self):
                import json
                return json.dumps(payload).encode()

        with patch("scripts.update_data.urllib.request.urlopen", return_value=Response()):
            days, values = fetch_year(2010)

        self.assertEqual(days, ["01-01"])
        self.assertEqual(values, [2.5])

    def test_fetch_year_retries_timeouts_with_backoff(self):
        payload = {
            "plot": {
                "data": [
                    {"name": "2010", "x": ["2010-01-01"], "y": [2.5]},
                ]
            }
        }

        class Response:
            def __enter__(self):
                return self

            def __exit__(self, *_args):
                return False

            def read(self):
                import json
                return json.dumps(payload).encode()

        with (
            patch(
                "scripts.update_data.urllib.request.urlopen",
                side_effect=[URLError(TimeoutError("timed out")), Response()],
            ) as urlopen,
            patch("scripts.update_data.time.sleep") as sleep,
        ):
            self.assertEqual(fetch_year(2010), (["01-01"], [2.5]))

        self.assertEqual(urlopen.call_count, 2)
        self.assertEqual(sleep.call_args_list[0].args, (1,))

    def test_fetch_year_raises_after_retries_are_exhausted(self):
        timeout = URLError(TimeoutError("timed out"))
        with (
            patch(
                "scripts.update_data.urllib.request.urlopen",
                side_effect=timeout,
            ) as urlopen,
            patch("scripts.update_data.time.sleep") as sleep,
        ):
            with self.assertRaises(URLError) as error:
                fetch_year(2010)

        self.assertIs(error.exception, timeout)
        self.assertEqual(urlopen.call_count, 3)
        self.assertEqual([call.args[0] for call in sleep.call_args_list], [1, 2])

    def test_write_bundle_only_updates_generated_date_when_records_change(self):
        records = [{"date": "2024-01-01", "value": 2.5}]
        with TemporaryDirectory() as directory:
            output = Path(directory) / "flow-data.js"
            with patch("scripts.update_data.OUTPUT", output):
                self.assertTrue(write_bundle(records, date(2024, 1, 2)))
                original = output.read_text(encoding="utf-8")
                self.assertFalse(write_bundle(records, date(2024, 1, 3)))
                self.assertEqual(output.read_text(encoding="utf-8"), original)

                changed_records = [{"date": "2024-01-01", "value": 3.5}]
                self.assertTrue(write_bundle(changed_records, date(2024, 1, 3)))
                self.assertIn('"generatedAt": "2024-01-03"', output.read_text(encoding="utf-8"))


if __name__ == "__main__":
    unittest.main()

# Birs Flow

A static, English-language discharge dashboard for the Birs at Münchenstein, Hofmatt (FOEN station 2106). The highlighted surfable flow window is **60–150 m³/s**. The chart and summary use daily mean discharge only; no water-level or temperature data is included.

The chart overlays the selected period's mean, median, and 80th/95th/99th percentiles as horizontal lines, with a value legend above the plot. Percentiles use linear interpolation across valid daily means.

## Run locally

Open `index.html` in a browser, or serve this directory with any static file server, for example:

```sh
python3 -m http.server 8000
```

Then visit `http://localhost:8000`. Drag across the chart to zoom in; Shift-drag or use horizontal scrolling over the chart to pan through time without changing the visible range. Double-click to return to the full history. The 1Y and 5Y buttons are quick ranges.

The refresh script requires Python 3.10 or later and uses only the standard library.

## Refresh the bundled data

The committed `flow-data.js` file contains the flow history so the page runs as a static site without a runtime API request or backend. To refresh it from the FOEN chart feed:

```sh
python3 scripts/update_data.py
```

Review the updated `flow-data.js`, then commit and push it with the page. GitHub Pages can serve the files directly from the repository root. If FOEN's readings have not changed, the script leaves the bundle untouched.
Timed-out FOEN requests are retried up to two times with exponential backoff; other request and response errors still fail immediately.

## Automatic updates on GitHub Pages

The `Update flow data` GitHub Actions workflow publishes the static site to GitHub Pages on pushes to `main`, and checks FOEN daily at 03:17 UTC (04:17 CET / 05:17 CEST). When the data changes, it commits the refreshed bundle to `main` and publishes it as part of that run. GitHub may delay or occasionally miss scheduled runs; to run it immediately, use **Actions → Update flow data → Run workflow**.

For the workflow to publish the site, set **Settings → Pages → Build and deployment → Source** to **GitHub Actions**. The workflow publishes only the site files and does not expose the updater script or repository contents as website pages.

FOEN's annual comparison feed provides 365 daily values per year. The bundle maps those calendar-day values onto their year and leaves 29 February empty in leap years. The current year's series includes values only through the latest daily mean available in the feed.

## Data source

[FOEN Hydrological data and forecasts — Birs, Münchenstein, Hofmatt (station 2106)](https://www.hydrodaten.admin.ch/en/seen-und-fluesse/stations/2106)

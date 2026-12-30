---
name: statalyzer
description: Develop, test, and deploy the browser-only Statalyzer app. Use for changes to its dataset and plot tabs, statistical methods, Plotly charts, generated examples, portable HTML, or GitHub Pages build.
---

# Working on Statalyzer

Consult [README.md](../../../README.md) for the current workflows and [DESIGN.md](../../../DESIGN.md) for the reasoning behind the controls.

## Follow the data

- Keep calculations in the browser. The Google Sheets importer requests a public CSV directly. Use sample or synthetic data for testing.
- `src/launch.js` reads `?data=` and `&name=` from the page address and opens that dataset on arrival. It shares `fetchCSV` with the Google Sheets importer. Failures appear on the import screen.
- `src/workspaceState.js` owns the dataset and plot tabs. Edits affect every plot of a dataset. Filters, assignments, selected statistics, and intervals belong to individual plots. Check inactive plots after retyping or removing a column.
- `src/axes.js` separates physical axes from statistical roles. For a grouped analysis, the measurement can be on either axis. Check both orientations.
- `src/analysis.js` partitions by observed combinations of categorical facets, color, and shape. Compare the plotted guides, tables, intervals, and CSV export for the same filtered rows. Round only for display.
- Both Statistics interfaces share the analysis logic. Use `?stats=quick` to exercise the direct buttons alongside the default checklist. New summaries should appear only after selection.
- `src/leftOut.js` handles rows left out of one plot. The worksheet gets the filtered rows (`shown`), and every analysis gets `indices`, which also skips those rows. Use `indices` for anything calculated. Rows are stored by position and follow deletions through `moveRows`.
- `src/column.js` builds saved columns (formulas, residuals, fitted values). They hold fixed values. Residuals are placed by `point.i` through `regressionDiagnostics`, so check a filtered, grouped fit.
- `src/cellFormat.js` rounds worksheet cells for display only, with one number of decimals per column. Never use its text for calculations, editing or export.
- `src/formula.js` parses formulas by recursive descent, never with `eval`. **Add variable → Formula** uses every row unless its **Apply the filters** checkbox is on. That checkbox appears only when `summariesIn` finds a summary, and leaves hidden rows blank. The calculator (`src/Calculator.jsx`) passes the open plot's filtered `indices` and never saves. In both, `median`/`iqr`/`quantile` share `quantileOf` with the five-number summary, and every summary uses only nonmissing values. There is deliberately no `nrow`: `count(x)` gives the n that matches `mean(x)` and `sd(x)`.
- If the plot changes, check the corresponding Python and R recipes, the downloaded plot data, and the self-contained Python figure.

## Check a change

Use Node 24 and `npm ci` in a clean checkout. Run `npm test` and `npm run build`. The build replaces `dist/`, so keep user exports elsewhere. Use `npm run preview` to test the generated site.

Start with an empty workspace and choose Palmer Penguins. Check that Statistics appears only after assigning an axis and offers summaries of the plotted variables. Drag Species to X and Bill length (mm) to Y, select the mean and standard deviation, and click the Adelie mean for an interval. Click the Gentoo mean for the interval on Adelie minus Gentoo. Check that reversing the comparison exchanges and negates both bounds. Duplicate the plot, filter the copy, and return to the original. The original should still contain all three species and its interval.

For percentages, put Species on X and Island on Y. Select Proportion (%) and click Biscoe then Dream within Adelie. The second click should show a difference of −7.89 percentage points and its confidence interval. Changing the denominator should clear both selections. Verify that the comparison CSV includes the two estimates, difference and bounds.

In another plot, put Bill length (mm) on X and Species on Color. Check that the histograms overlap with shared bin boundaries. Replace X with Island to check grouped bars. Both charts should offer only categorical Color in the center. Switch a histogram to a dot plot to check Size and Shape.

For a requested release, check [the Pages workflow](../../../.github/workflows/pages.yml). It builds from the lockfile on `main` and uploads only the clean `dist/` output. Preserve relative asset paths for the project subdirectory and portable HTML. Verify the deployment for the intended commit and open both the site and the preview.

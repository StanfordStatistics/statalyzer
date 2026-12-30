# Statalyzer

Statalyzer is a client-side workbench for introductory statistics. [Design notes](DESIGN.md) compare four existing workflows, explain the interaction model and propose a student usability study.

[Open Statalyzer](https://stanfordstatistics.github.io/statalyzer/) · [Try the simplified Statistics controls](https://stanfordstatistics.github.io/statalyzer/?stats=quick)

![Two datasets open in Statalyzer. Palmer Penguins has three plot tabs, with mean bill length by species selected.](docs/workspace-tabs.jpg)

## Run it

The portable build is `dist/Statalyzer.html`. It embeds the sample data, fonts, icons and JavaScript, including the Plotly.js Cartesian bundle. The normal production site starts at `dist/index.html` and can be served from a static host. Neither build requires an application server. Google Sheets imports need an internet connection.

For development, use a recent Node.js 22 or 24 release and npm.

```sh
npm ci
npm run dev
npm test
npm run build
npm run preview
```

The build generates the production site, two portable editions and third-party notices. Use the address printed by Vite for the dev server or preview.

## GitHub Pages

The [Pages workflow](.github/workflows/pages.yml) installs locked dependencies with Node.js 24, runs the test suite, builds the site, and publishes the contents of `dist/` on pushes to `main`. The relative asset paths work under `/statalyzer/` and in the standalone files. Keep local CSV exports outside `dist/` because the build replaces that directory.

For the first deployment, select **GitHub Actions** under **Settings → Pages → Build and deployment → Source**. To publish the current commit again, open [the deployment workflow](https://github.com/StanfordStatistics/statalyzer/actions/workflows/pages.yml) and choose **Run workflow** on `main`. The deployment job links to the published site.

The [Statalyzer project skill](.agents/skills/statalyzer/SKILL.md) describes the workspace structure and checks for changes to plots, analyses, exports, and deployment.

## Link to a dataset

Add `?data=` to the address to open a dataset on arrival, and `&name=` to choose its tab name:

```
https://stanfordstatistics.github.io/statalyzer/?data=https://raw.githubusercontent.com/allisonhorst/palmerpenguins/main/inst/extdata/penguins.csv&name=Penguin%20survey
```

| `data` | Opens |
| --- | --- |
| `https://…/scores.csv` | A public CSV or other delimited text file. Without `name`, the tab uses the file name. |
| `https://docs.google.com/spreadsheets/…` | A public Google Sheet |
| `penguins` | The built-in Palmer Penguins sample |

The browser downloads the file directly, so its host must allow requests from other sites (CORS). GitHub's `raw.githubusercontent.com` addresses do. Its `github.com/…/blob/…` pages do not. If the file cannot be read, the usual import screen appears with an explanation.

Percent-encode the `data` value if it contains `&`, `+`, `%` or `#`. In JavaScript, use `encodeURIComponent(url)`. Combine these with `stats=quick` to use the proposed Statistics controls. Refreshing the page downloads the original data again and discards any edits.

## Try the proposed Statistics controls

Open `dist/Statalyzer-preview.html` or add `?stats=quick` to the development URL. This edition uses the same worksheet and calculations with [a different set of controls below the plot](DESIGN.md#proposal-for-simpler-statistics). The regular edition keeps the checklist.

Choose **Palmer Penguins**. Drag **Species** to X and **Bill length (mm)** to Y. Under **Statistics for Bill length (mm) by Species**, click **Mean & SD**. Click one mean for its interval or two means for the interval on their difference. **Five-number summary** adds box plots. Click a selected button again to remove its table columns and marks. Switch to **Individual variables** for the overall mean of bill length or the proportion of each species. The grouped result stays available.

## Try the interface

* Start with a CSV file, a public Google Sheet, pasted data or the [Palmer Penguins sample](https://allisonhorst.github.io/palmerpenguins/). No dataset opens automatically unless the [link names one](#link-to-a-dataset). Once a table is open you can resize the panes by dragging the divider or using its arrow keys. Narrow phones stack the two panes.
* **Import data** adds a dataset tab at the top. Each dataset opens with a blank plot and remembers the last plot you visited. **New plot** adds a tab above the graph for another analysis of the current data.
* Try **Duplicate plot** from the active plot tab’s arrow menu, then apply a filter to the copy. Each plot keeps its own filters, axes, facets, point styles, statistics and intervals. Table edits update every analysis of that dataset.
* Use the active tab’s arrow menu to rename or close a dataset or plot. You can also double-click a tab or press F2 to rename it. Use the arrow keys to switch tabs. **Undo** reopens a closed tab, including all plots of a closed dataset.
* **Drag a column header** to the bottom edge for X or the left edge for Y. Try **Body mass (g)** on Y to see its distribution. Use **Columns** to find an offscreen variable.
* **Statistics** appears below the plot after the first axis is assigned. Choose **Mean and standard deviation** for measurements or **Proportion (%)** for categories, then **Done**. Only variables assigned to the axes can be summarized.
* With two axes, **Individual variables** applies each choice to the compatible plotted variables using their own nonmissing values. **Relationship** describes the pair. You can keep both sets of results visible.
* **Mean and standard deviation** adds two columns and marks each mean with a bar extending one sample SD in each direction. With a single observation, only the mean is marked. **Five-number summary** adds the minimum, first quartile, median, third quartile and maximum and draws the corresponding box plot. The whiskers extend to the observed extremes. Check either option or both. Unchecking a summary removes its columns and marks together.
* A measurement plotted against categories starts with dots. Use **Relationship** to add summaries beside each group of dots. **Individual variables** adds a separate summary along the measurement axis. Histograms and scatterplots also keep the original data visible beside the requested summaries.
* **Color a histogram or bar chart** by dragging a categorical header to **Color**. Try **Bill length (mm)** on X with **Species** for color. The histograms overlap with transparent fills and shared bin boundaries. Replace X with **Island** for counts side by side by species. **Relative frequency** uses the total for each color in each panel.
* **Style points** on a dot plot or scatterplot by dragging a header over **Color**, **Size** or **Shape**. Color accepts both column types, size uses quantitative columns and shape uses categories. Try coloring by **Species**, sizing by **Flipper length (mm)** and using **Island** for shape. A second drop replaces a mapping. Changing to a histogram or bar chart clears incompatible styles.
* **Compare panels** after assigning an axis by dragging **Species** to the top for column facets or to the right for row facets. Gray placeholders preview the new panels before you drop. You can use one variable per direction. Panels share scales.
* **Analyze by group** with categorical row facets, column facets, color or shape. Each observed combination in the filtered worksheet gets its own summary, fit or interval. Using the same column twice groups by it once. Quantitative mappings, including numeric facets, leave the analysis together. Switch a numeric code to categorical to group by it.
* **Download CSV** on a results table saves `analysis.csv` with every page of results, group labels and unrounded numeric values. Use the download button in a confidence interval to include both bounds and the selected confidence level. A Status column explains warnings and unavailable estimates.
* Drop another header on an occupied edge to replace its variable. Drag an assigned header to the opposite edge to swap axes or swap facets. Click **×** beside the variable name on its plot edge to remove it. Clearing the last axis also clears the facets and point styles.
* For a keyboard drag, focus a header and press Space. Use an arrow key to preview an edge, Enter to drop or Escape to cancel. Use C for color, S for size, H for shape or P to add a predictor when available.
* **Click the column name** to rename it. Press Enter or click away to save, or Escape to cancel. Click the type icon to switch between quantitative and categorical. If a nonblank value cannot be converted to a number, the error identifies the row and the column stays unchanged. The arrow menu only sorts.
* **Leave out a point** to see how much it matters. Click a point (or a table row), then **Leave out row …** under the plot. The line, statistics, intervals and calculator are recomputed without it. The point stays on the plot as a hollow circle, the axes stay put, and a dotted line shows the fit with every point. Each row gets its own checkbox to switch it off and on, so you can leave out one, two or more. **Put all back** clears the list. This belongs to the open plot, like its filters, and never changes the data. Duplicate the plot first to compare with and without.
* Click a point to reveal its table row. Select a table cell to highlight the corresponding point, category or bin. Editing the worksheet updates the plot and statistics immediately.
* **Code** opens a third pane showing a short Python or R script. The workspace itself uses Plotly.js entirely in the browser. Download `plot-data.csv` from this pane and run `plot.py` or `plot.R` in the same folder. Python uses pandas and Plotly Express (`python -m pip install pandas plotly statsmodels`, with statsmodels needed only for a fitted line). R draws a static plot with ggplot2 (`install.packages("ggplot2")`).
* The plot data CSV reflects the current variables, filters and visible facet page. Some plots need prepared data, such as fitted values or long-form pairs. Download a fresh CSV after changing the data or mappings. The short scripts use library defaults for binning, scales and styling. They can omit custom point packing, selected rows, bands and other overlays. For grouped fits that cannot be reproduced from just the visible rows, the plot data CSV can include the fitted coefficients.
* In Python, **Exact code** generates a self-contained Plotly script for the current view. It includes the plotted values, row indices for clickable points, hover labels and calculated layers. Review the data before sharing. Switch back with **Simple code**.
* The worksheet **rounds long decimals for display only**. Each column uses one number of decimal places, chosen from the spread of its values. Columns with at most two decimals are not rounded. Hover over a cell to see the stored value, or click to edit it. Calculations and CSV exports always use full precision.
* The **worksheet** supports value editing, adding or removing rows and columns, and CSV export of the displayed subset. **Add variable → Formula** computes a column such as `2 * bill_depth_mm - bill_length_mm`, `log(body_mass_g)` or `(body_mass_g - mean(body_mass_g)) / sd(body_mass_g)`. Refer to a variable by its lowercase name with underscores or by its full name in backticks. Formulas support `+ − * / ^`, comparisons `< <= > >= == !=` (1 when true, 0 when false), text comparisons for categorical variables such as `species == "Adelie"`, `log` (natural), `log10`, `exp`, `sqrt`, `abs` and `pi`, plus the summaries `count`, `sum`, `mean`, `sd`, `var`, `min`, `max`, `median`, `iqr` and `quantile(x, q)`. **Summaries always use only the nonmissing values.** `count(x)` is the number of nonmissing values of a quantitative or categorical variable, so `sd(x) / sqrt(count(x))` is the standard error of its mean. Use `sum(species == "Adelie")` to count the rows that meet a condition. By default the summaries include rows hidden by filters. A missing input or an undefined result, such as the log of zero, leaves the cell blank. Find **Delete variable** under **Columns**. Search and sort affect the grid. Filters affect the grid, plot and statistics. Undo restores the preceding state.
* **Calculator**, below the worksheet, evaluates an expression such as `mean(bill_length_mm)` without saving it. It accepts the same formulas and uses only the rows that pass the current plot's filters, so it agrees with **Statistics**. An expression with a value for each row, such as `log(body_mass_g)`, shows the number of values and the first five.
* **Filters belong to the open plot.** The worksheet and calculator use that plot's rows and change when you switch plots. A label above the table names the plot, and a filter icon marks each filtered column. **Add variable → Formula** uses and fills every row by default. When a filter is on and the formula has a summary such as `mean` or `max`, check **Apply the filters** to use only the matching rows. With a filter for Adelie, `bill_length_mm - mean(bill_length_mm)` then uses the Adelie mean. The other species are blank, and stay blank after you remove the filter, because saved columns hold fixed values. The suggested name records the filter. Formulas without a summary, such as `log(body_mass_g)`, give the same values either way, so the choice does not appear.
* The datasets, plot tabs and undo history live in this page until you refresh or close it. Download a CSV of important edits or results before leaving.
* **Import data** accepts UTF-8 delimited text, pasted cells or a [public Google Sheets link](https://developers.google.com/chart/interactive/docs/spreadsheets). The first nonblank row supplies column names. The selected tab is downloaded once directly from Google without account credentials. For restricted sheets use a local CSV. There are no uploads to an analysis service.

## Describe a relationship

| Variables | What to try in **Statistics** → **Relationship** |
| --- | --- |
| Two categorical | Put **Species** on X and **Island** on Y. The two-way table has species in columns and islands in rows. Choose **Proportion (%)**. The table starts **Within Species** (each column). Switch to **Within Island** (each row) or **All pairs** in the table header. |
| Categorical and quantitative | Put **Sex** on X and **Body mass (g)** on Y. Choose **Mean and standard deviation** and click two means for their difference and confidence interval. The five-number summary also offers **Compare medians** for a descriptive difference. |
| Two quantitative | Put **Flipper length (mm)** on X and **Body mass (g)** on Y. Choose Pearson correlation or R². **Regression line** draws the least-squares line and shows its equation. You can request the slope and intercept separately. |

Each selection updates the tables immediately. Uncheck a measure to remove it or use **Clear all**. **Full table** shows a broader summary of the same axes on request. Changing an axis clears the selected statistics and intervals for that plot.

### Compare two percentages

With **Species** on X and **Island** on Y, choose **Proportion (%)** and leave **Within Species** selected. Click **28.95** for Biscoe in the Adelie column. Its own interval appears. Click **36.84** for Dream in that same column. The comparison shows **28.95% − 36.84% = −7.89 percentage points**, with a 95% interval of **−20.73 to 4.94 percentage points**. The calculations use unrounded values.

The numbers 1 and 2 mark the subtraction order. Use the arrows to reverse it. Click a selected value to remove it, or click a third value to replace the second. Changing the denominator clears the comparison. With a single categorical variable you can also click two of its category percentages.

### Confidence intervals

Click one underlined mean or percentage for a two-sided confidence interval. Click another in the same table for the difference and its interval. Mean markers on the plot work the same way. Click **95%** to change the level or choose **Custom…** and enter a percentage. **Download CSV** in the comparison panel saves both estimates, the difference and both limits. Closing the panel clears the selection. The plot’s bars still indicate one sample standard deviation.

For example, drag **Island** to X and **Bill length (mm)** to Y. Choose **Mean and standard deviation**. Click **38.951** for Torgersen, then **45.2575** for Biscoe. The difference is −6.31 mm, with a 95% Welch interval from −7.42 to −5.19 mm. Reversing the order reverses the signs and exchanges the bounds.

For two comparable measurement columns, choose **Mean difference** or use **Individual variables** and **Mean and standard deviation**. Click the two means in subtraction order. Choose **Matched pairs** to analyze within-row differences on complete pairs, or **Independent samples** to use each column’s available observations. The comparison displays the means for the chosen design.

Selecting two cells within the same categorical facet, color and shape combination repeats the comparison within each combination. Selecting cells from different combinations compares those two groups directly. Intervals use the selected confidence level individually, without a simultaneous coverage adjustment.

For a fitted line, choose **Fit regression model** for predictions and residuals. Drop quantitative headers into the predictor area to add predictors. Below the regression result, **Add to worksheet → Residuals** or **Fitted values** adds a column named after the model. Rows outside the plot's filters or with missing values stay blank, and a grouped fit uses each group's own model. Saved and formula columns keep their values when the source data change later. Use the back arrow to return to the sample statistics.

## Statistical coverage and limits

| Question | Available methods |
| --- | --- |
| What does the sample look like? | Means, sample standard deviations, five-number summaries, proportions, histograms, box plots, dot plots, heatmaps, stacked bars and scatterplots |
| How do measurements relate? | Pearson correlation, R², simple and multiple least squares with numeric predictors, residuals, coefficient tests, fitted values, confidence bands and prediction intervals |
| How do means compare? | One-sample t interval for a mean, Welch’s t interval for independent groups or columns, paired t interval for within-row differences |
| How do categories compare? | Wilson score interval for a proportion. Differences in percentage points use an unpooled z interval for disjoint groups or a multinomial z interval for a shared sample. A 0% or 100% cell uses conservative binomial bounds. See the [calculation notes](DESIGN.md#comparing-two-percentages). |
| What is the probability or percentile? | Normal, t, F, chi-square, binomial, Poisson, uniform, exponential and geometric calculators |

Blank cells, NA, N/A, NaN and null are missing. Analyses use available complete cases for the required roles. Independent columns omit missing cells separately. Facets use the distinct values among plotted observations, including exact numeric values and a **Missing** group for blank facet cells. Missing group labels are distinct from the literal category “Missing”. Page through the grid when there are many levels. Color, size and shape share scales across facets. Missing style values have a separate legend entry and stay in the analysis. Summary SD uses n − 1 and quartiles use linear interpolation. For multiple regression the main interval and hypothesis refer to the first slope, conditional on other predictors. The shaded band in simple regression is pointwise for the conditional mean.

The app assumes individual observations and does not infer study design from data types. It cannot establish independence, random assignment or representativeness. The methods cover a broad introductory syllabus. More specialized methods such as mixed models, complex survey designs and multiple-comparison adjustments are outside this implementation.

Computation and storage use the user's browser resources. Large point plots thin the displayed marks while computing statistics from all complete cases. Charts limit the displayed categories and flag truncation. This is a teaching tool with automated numerical checks and browser walkthroughs. It has not been evaluated in a classroom.

## Sample provenance

Horst, Hill and Gorman (2020), [palmerpenguins](https://doi.org/10.5281/zenodo.3960218). Data collected by Kristen Gorman and Palmer Station LTER, released under CC0. The bundled CSV comes from the [package repository](https://github.com/allisonhorst/palmerpenguins/blob/main/inst/extdata/penguins.csv). The interface presents readable column names and units.

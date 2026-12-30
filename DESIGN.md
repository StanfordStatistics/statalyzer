# Statalyzer · From a plot to a statistical question

A student asks, “How much heavier are the male penguins in this sample, on average?” The answer is a difference in grams. Keep the group means and subtraction order visible. The student can stop there.

## What four existing workflows teach us

These observations come from published product guides. The potential difficulties are design hypotheses to test with students.

**[Minitab’s two-sample t dialog](https://support.minitab.com/en-us/minitab/help-and-how-to/statistics/basic-statistics/how-to/2-sample-t/perform-the-analysis/enter-your-data/)** accommodates grouped rows, separate columns and summaries. This flexibility helps once the analyst knows which procedure to open. The [Assistant](https://www.minitab.com/en-us/products/minitab/assistant/) also guides that choice through a decision tree. A student revisiting a result may need to reconstruct the reasoning behind it. Keep the study design editable alongside the answer.

**[JMP’s one-way analysis](https://www.jmp.com/support/help/en/19.2/jmp/example-of-oneway-analysis.shtml)** assigns a response and a factor, then offers inference through a red triangle. Its mean diamonds show uncertainty for each group. A student comparing two means might try to judge the difference by eye from their overlap. Give the difference its own interval, labeled with the subtraction order.

**[StatCrunch’s randomization tutorial](https://statcrunch.pearson.com/help/view?example=45)** lets students watch labels shuffle once before repeating the experiment. That makes the null hypothesis tangible. Defining two groups requires separate, case-sensitive filter expressions, creating opportunities to select the wrong rows. Let students pick observed labels and inspect the corresponding rows.

**[CODAP’s graph](https://codap.concord.org/how-to/getting-started-with-graphs/)** responds immediately to dragging a column onto an axis. [Formal tests](https://codap.concord.org/faqs/what-types-statistical-measures-can-i-explore-codap/) are available through a built-in plugin. That transition can interrupt the connection between a pattern and a claim about it. Keep the data points in view as the student changes the claim.

## One workspace for the table and graph

Dataset tabs run across the top because switching datasets changes both panes. The second row of tabs sits directly above the graph. Each plot asks a question of the same data. For example, duplicate a scatterplot and filter the copy to one species to compare it with the whole sample. A filter icon on the tab identifies the subset. Correcting an error in the table updates both plots.

The first screen asks students to open a dataset. They can choose a file, paste cells, use a public Google Sheet or open Palmer Penguins. Each choice adds a dataset with one blank plot. An instructor can skip this step with a link that names the dataset. Each dataset remembers its active plot. Tab labels follow the variables until the user assigns a name. Closing a dataset closes all its plots in one undoable step. Switching tabs leaves the undo history alone. The workspace lasts for the current page session.

The sample and imported tables open beside a blank plot. Each header shows a name, type icon and miniature distribution. Badges identify the axes and facets in use. Clicking the name edits it in place. Clicking the icon switches between categorical and quantitative. Conversion checks the entire column, including filtered rows. A nonnumeric entry leaves the column unchanged and the error points to the problem row. The arrow menu contains only sorting options.

Drag a header to assign a variable. Click a mark to locate the original observation or a cell to highlight its mark. Editing a suspicious value updates the plot and statistics in place. Filtering is a separate decision that changes which rows count.

A calculator below the table answers quick questions such as `mean(bill_length_mm)` while the column names stay in view. It follows the plot’s filters so it agrees with the statistics beside it, and it stores nothing. Saving a column is a separate step through **Add variable → Formula**, which uses every row by default. A checkbox applies the plot’s filters, and appears only when a filter is on and the formula has a summary, since other formulas give each row the same value either way. The filtered version leaves hidden rows blank, as saved residuals do, and the suggested name records the filter. Filters belong to the plot although they appear with the table, so the chips and the calculator name the plot and filtered headers carry an icon.

The table and graph have independent scrolling and a resizable divider. On a narrow phone, stack the table above the graph and keep the divider. Starting a drag brings the axes back into view even after the student has scrolled through a calculation. Keyboard users can pick up a focused header with Space, preview an edge with an arrow key, then drop with Enter or cancel with Escape.

**Code** opens a third pane on demand. Plotly.js draws the chart in the browser. The first Python example reads the plot CSV into a pandas DataFrame and uses Plotly Express. Dragging a column to an edge changes the corresponding argument. R reads the CSV into a data frame and draws an equivalent static chart with ggplot2. The companion CSV contains the variables needed for this view and respects filters and the visible facet page. A preview remains tentative until the drop.

Short examples let students see the relationship between a column and its role. Library defaults can change details such as bin edges or jitter. Python’s **Exact code** embeds the plotted values and Plotly settings, including calculated layers and custom styling, in a longer script.

## Proposal for simpler Statistics

The plot defines the variables in both versions of Statistics. Students assign the first axis before they see summary choices. A heading names the plotted variable or pair. With two axes, a switch distinguishes describing each variable individually from describing their relationship. To ask about another column, change an axis or create a second plot.

The regular interface uses a checklist. In the [working preview](https://stanfordstatistics.github.io/statalyzer/?stats=quick), buttons show the available statistics directly. With bill length by species, **Mean & SD** gives a result for each species. Switch to **Individual variables** and choose **Mean & SD** again for the overall bill length. Both results can remain visible.

![Two clicked means are numbered in order. The panel below shows the difference and the 95% confidence interval.](docs/statistics-preview.jpg)

| What the student sees | Available immediately | What follows |
| --- | --- | --- |
| Blank plot | Drop a variable on X or Y | The first chart reveals Statistics. |
| Bill length | **Mean & SD** and **Five-number summary** | Click a mean to estimate it. Each button toggles its own marks and columns. |
| Species | **Proportion (%)** | Each category gets one percentage. Click a percentage for an interval. |
| Bill length by Species | **Mean & SD** and **Five-number summary** | Click two means to estimate their difference, or compare medians descriptively. |
| Island and Species | **Proportion (%)** | Start **Within Species**. Change the denominator on the table or select two percentages for a difference. |
| Body mass vs. Flipper length | **Correlation (r)** and **Regression line** | After fitting a line, request R², slope or intercept. Comparable measurements also offer **Mean difference**, which asks about pairing. |

All choices start off. One click adds a result. A second click removes it. The active table appears first. The student can stop at the plot, the summary or the comparison. Confidence intervals still start from an estimate.

The main risk is that students may accept a default denominator without noticing it. To test the design, ask for the proportion of Adelie penguins that live on Biscoe, then the proportion of Biscoe penguins that are Adelie. Listen for which cases they say belong in the denominator. A shorter path is useful only if students can also explain the change.

## Two questions for the sample

**What does each variable look like?** Open **Statistics** below a plot. One axis gives the choices for that variable. With two axes, choose **Individual variables** to summarize the plotted columns separately. Each column uses its own nonmissing observations. A categorical variable has one choice, **Proportion (%)**.

For measurements, offer two independent choices. **Mean and standard deviation** pairs a mean marker with a bar extending one sample SD in each direction. **Five-number summary** adds a box whose edges are the quartiles, whose center line marks the median and whose whiskers reach the observed minimum and maximum. A student can match all five values to the table, including an extreme observation. Choosing both reveals how the two descriptions respond to skew or an outlier.

Keep observations visible. On a histogram or scatterplot, give each selected variable a narrow strip along its own measurement axis. On a grouped dot plot, place each group’s summaries beside its dots. A separate strip for the individual variable can include rows with missing group labels. Headings focus the explanation for a statistic. When one estimate is unambiguous, its heading also opens the same interval as clicking the value.

**How do two variables relate?** Put the variables on the axes and choose **Relationship**. The plot and the relationship summaries use rows with both values. Students can keep the individual summaries visible to see how the sample changes.

| Pair | Start with the pattern | Follow up |
| --- | --- | --- |
| Two categorical | A percentage table mirrors the heatmap with X in columns and Y in rows. Choose **Proportion (%)** and select the denominator above the table. | Click two percentages to see the difference and interval in percentage points. The table clears the comparison if the denominator changes. |
| Categorical and quantitative | Compare group means, medians and spreads. | Click two means for their difference and interval in the original units. Median comparisons remain descriptive. |
| Two quantitative | Inspect the direction, shape and outliers on the scatterplot. Selecting a regression line adds its equation to the table. | Pearson’s r describes the direction and strength of a linear relationship. R² gives the fraction of variation in Y accounted for by the fitted line. |

For example, with Species on X and Island on Y, 44 Adelie penguins were recorded on Biscoe. **Within Species** divides 44 by the 152 Adelie penguins (28.9%). **Within Island** divides the same 44 by the 168 penguins on Biscoe (26.2%). Naming the denominator helps students choose the percentage that answers their question.

Each plot’s summary shows the requested quantities. Edits and filters update the values. Changing an axis clears the selections and intervals on that plot. Duplicating a plot before changing its axes keeps the original analysis available.

### Comparing two percentages

One click opens the individual interval. A second click in the same percentage table immediately compares the two estimates. The selected values carry numbered markers, and the result table repeats both values in subtraction order alongside their difference and confidence bounds. A student can trace both terms back to the source cells, even when the displayed percentages happen to be identical.

The two cells must come from one table so that the definition of a percentage stays fixed. The row and column categories identify each cell even if the data are sorted. For categorical facets, colors or shapes, the same categories are compared separately within every observed combination.

* **Separate groups.** For percentages calculated from disjoint samples, use the [unpooled two-proportion standard error](https://online.stat.psu.edu/stat200/Lesson09). If the denominators have the same numerical size, the groups can still be different.
* **Shared observations.** Two categories in the same denominator are mutually exclusive. The app uses the [multinomial covariance](https://online.stat.psu.edu/stat504/Lesson01) to obtain the estimated variance of the difference, (p₁ + p₂ − (p₁ − p₂)²) / n. Two percentages of all pairs always share a denominator.
* **Boundary values.** At 0% or 100%, a plug-in variance can vanish. For a requested level of 1 − α, form two [Clopper–Pearson binomial intervals](https://stat.ethz.ch/R-manual/R-devel/library/stats/html/binom.test.html) at level 1 − α/2 using [Bonferroni’s method](https://www.itl.nist.gov/div898/handbook/prc/section4/prc473.htm). Subtract the second upper endpoint from the first lower endpoint, then the second lower endpoint from the first upper endpoint. The resulting bounds can be conservative. This adjustment covers the two proportions in the comparison. It does not adjust for a student searching across many comparisons.

## Where inference begins

Choosing **Mean and standard deviation** leaves the results descriptive. An underline identifies a value that supports an interval. Click the mean for one island to estimate its population mean. Click another island’s mean to estimate the first minus the second. Reversing the comparison updates both bounds. Clicking either selected value removes it and shows the remaining individual interval. The level starts at 95% and can be changed beside the result. One click on **×** clears the selection.

A proportion is the mean of an indicator. A percentage in a two-way table therefore supports the same interaction. The interval identifies the event and the group used as its denominator. The app chooses the calculation from what the user clicked and, for two measurement columns, how the user said the samples were collected. It names the method with the result. Medians, quartiles and measures of spread stay descriptive.

Keeping the confidence interval in a separate table also distinguishes uncertainty in an estimate from spread in the data. The existing plot bars keep their original meaning of one sample standard deviation on either side of the mean.

### What the evidence supports

| Evidence | Design consequence and limit |
| --- | --- |
| [Abbasnasab Sardareh and colleagues, Journal of Statistics and Data Science Education, 2026 issue](https://www.tandfonline.com/doi/full/10.1080/26939169.2025.2497550) randomly assigned 24 novice research students to a regression task in jamovi or SPSS. Gaze patterns and interviews favored simpler navigation and immediate output. Many differences were statistically inconclusive. | Offer a few relevant actions beside the observed quantity. The study compared whole applications on one task. The number of choices here is a prototype decision. |
| [Brumby and Zhuang, CHI 2015](https://discovery.ucl.ac.uk/id/eprint/1499240/) found that visual grouping helped people find known items when the grouping was meaningful. Visually grouping unrelated items hindered search. | Organize actions by goals that students can recognize. Looking up a familiar command and deciding which statistic answers a question are different tasks. A long, searchable list of actual column names can still be useful. |
| [Jeon, Shin and Elmqvist, IEEE VIS 2026](https://arxiv.org/abs/2607.15608) evaluated a tool that proposes chart edits based on the current visualization. Users expressed complex chart designs more successfully than with the comparison tools. | Show what the next action would change. During a drag, the two axis targets preview the resulting chart types. Extending this approach to inference is a design hypothesis. |
| [Zong, Khanal and Chen, EduVis 2026](https://ieeevis.org/year/2026/program/content/ccec9d32-74e8-4077-ab06-417b45c0e7cb/) observed 29 students. Chart selection rose from 67.2% to 78.3% on a delayed assessment after guided practice. The change in reasoning quality was inconclusive. | Students may reach a sensible chart without being able to defend an analysis. Ask about matching and show why each method fits. Test independent explanations separately from clicks. |
| [Statsplorer, CHI 2015](https://hci.rwth-aachen.de/publications/wacharamanotham2015a.pdf) studied guided visual statistics exercises and a lecture in different orders. Students who started with the tool performed better on the intermediate assessment. | Visual guidance is promising. The study did not isolate the effect of forcing every student through a graph before every test. |
| [Koonchanok and colleagues, CHI 2023](https://arxiv.org/abs/2301.12512) found that eliciting prior expectations reduced false discoveries in two experiments with noisy scatterplots. | Seeing a pattern can influence which claim gets tested. Keep p-values out of exploration, identify tests selected after looking as exploratory, and evaluate a future option to record a prediction before seeing the plot. The current warning has not been shown to reproduce the study’s effect. |

## What each drop means

Drag a header to the bottom edge for X or the left edge for Y. The first drop shows a distribution. A second axis reveals the relationship between two variables.

| Inputs | First view | Statistical question |
| --- | --- | --- |
| One numeric column | Histogram or dot plot, with summaries available through Statistics | Where is the center? How spread out are the observations? |
| One category | Bars showing counts | Which categories are most frequent? What proportion has a chosen outcome? |
| Number and category | Grouped dots oriented to match the axes | How far apart are the group means or medians? How much do the distributions overlap? |
| Two numbers | Scatterplot, with X as predictor and Y as response for a model | How strong is the linear association? Can X predict Y? If the quantities are comparable, are their measurements paired or independent? |
| Two categories | Count heatmap, with relative frequencies available | Do two X groups differ in the proportion of a chosen Y outcome? Are X and Y associated across the full table? |

The app preserves the physical axis even when there is only one variable. A single numeric Y gives a horizontal histogram. Moving it to X gives a vertical histogram. A mixed plot can rotate without changing which column contains the measurement. With two categories, swapping axes changes the denominator for conditional percentages. In a regression it changes the prediction target.

Drop a new header on an occupied edge to replace its variable. Drag an assigned header to the opposite edge to swap X and Y or swap the two facets. Each assigned variable becomes a label with a **×** on that edge. Facet labels sit outside the strips naming the groups. Calculated scales keep their own titles, such as Count or Residual. Remove their source variables from the legend or the inputs below the plot. Clearing, changing or swapping axes returns to exploration and removes the previous claim. Undo restores the prior state. Changing the plot style alone preserves the question.

### Show more variables in a plot

The first drag offers only X and Y. Subsequent drags preview the roles that make sense for the current chart. A histogram or bar chart offers **Color** for a categorical column. One bar represents several observations, so assigning an individual point’s size or shape would change the chart’s meaning. A student who wants to see those individual values can switch a histogram to a dot plot.

Colored histograms overlay translucent bars with common bin boundaries, even across panels. Colored bar charts place each color side by side at the corresponding category. If two categorical axes and a third color are present, the ticks show combinations of the two axes. Relative frequencies use each color’s total within its panel. Empty groups keep their places, so a missing combination never shifts a neighboring bar.

On point plots, **Color** supports a palette for categories or a gradient for numbers. **Size** scales symbol area between a visible minimum and maximum for quantitative values. **Shape** assigns distinct symbols to categories. The boxes label the column types they accept. Hovering previews the marks and releasing commits one undoable change. Keyboard shortcuts during a drag are C, S and H respectively.

A styled heatmap packs observations into their cells. Missing style values remain visible. With more than eight colors or six shapes, the most frequent categories get distinct symbols and remaining levels share an explicitly labeled key. All panels use the same mapping. Changing chart type clears incompatible styles. Removing the last axis clears all styles and facets.

### Compare panels

After placing at least one axis, drag a header to the top edge for column facets or to the right edge for row facets. Each direction takes one variable. During the drag, existing plots remain visible and gray rectangles preview the new panels. On drop, the panels share scales so the same distance represents the same change in every panel.

Each distinct value among plotted observations gets a row or column, including exact numeric values. A missing facet value appears as **Missing**. Large grids are paged. Paging changes which panels are visible. The result table always covers the entire filtered worksheet.

### Use the plot to define the analysis groups

Each categorical column mapped to a facet, color or shape contributes one grouping variable. Reusing the same column in two places gives students two visual cues for one variable. Every combination present in the filtered data has a separate analysis, even if several levels share a legend symbol. Numeric facets, gradients and point size leave the analysis groups unchanged.

For example, put Sex on X and Body mass on Y. Adding Species as a facet repeats the comparison of the sexes within each species. Adding Island as color repeats the comparison within each observed species and island. The order of subtraction and the event for proportion comparisons stay fixed throughout. A group that lacks the observations needed for a fit or comparison retains its row with an explanation.

The leading columns identify the groups. Each two-way table calculates percentages within its own group. Large sparse tables list only observed combinations. Two clicks within one group repeat that comparison across groups, with the clicked group first. Two clicks in different groups compare those particular sets of rows. Each interval has its own coverage level. The set of intervals has no simultaneous coverage guarantee.

**Download CSV** exports the table with all groups and the underlying numeric values. This is separate from **Code** and its companion CSV for reproducing a particular plot view.

### Decisions the data cannot make

* **Pairing.** Two numeric columns can represent measurements on the same subjects or independent samples. A scatterplot alone cannot establish a match. For a mean difference, matched pairs use within-row differences and independent samples use each column’s available values. If there are no complete pairs, students can still summarize the columns individually.
* **Comparability.** In the bundled data, subtracting millimeters from grams would make no sense. On imports, the app cannot reliably identify units or the meaning of a row. The comparison prompt asks the analyst to check both.
* **Groups and events.** Click the two means or percentages in subtraction order. The original estimates and their labels remain visible. A third click replaces the second estimate. Categorical color defines separate fits. Dropping quantitative headers into the model adds predictors to each fit.
* **Study design.** A graph can expose outliers or nonlinearity. It cannot establish independence, sampling validity or random assignment. A student who searched for a striking result should describe it as exploratory. A planned study should specify the question and analysis before inspecting outcomes.

### Try it with the penguins

1. Choose **Palmer Penguins**, drag **Species** to X and choose **Proportion (%)** under **Statistics**. Check that the percentages add up to about 100%. Open a new plot.
2. Drag **Body mass (g)** to the left edge and **Sex** to the bottom. Choose **Mean and standard deviation** for body mass by sex.
3. Click the male mean and then the female mean. The male − female difference is about 683 g. Its 95% Welch interval runs from 526 to 841 g. This comparison combines three species and cannot establish a causal effect.
4. Drag **Species** to the top edge. Does the gap look larger or smaller than 683 g in each species? Use **Undo** to return to the combined sample.
5. Change the level to 99% and describe how the interval changes. Reverse the comparison and explain what happens to the bounds.

## What to test with students

Compare three prototypes with the same data, calculations and output. One offers a searchable procedure list, one attaches inference to sample statistics below an automatically generated plot, and one requires an explicit graph review before the questions appear. Randomize the order and use matched datasets to avoid repeating the same answers. Include both students who know the conventional method names and students who describe goals in everyday language.

Ask students to compare two groups, interpret paired before-and-after measurements, and compare a proportion when the two groups have very different sizes. Include a task with a prewritten hypothesis and an open exploration of noise. Record inappropriate tests, pairing errors, reversed differences, wrong denominators, unplanned claims described as confirmatory, time to first defensible answer and requests for help. Ask students to explain each decision in their own words and repeat on new data later without suggested actions.

The primary criterion is whether students choose and explain an appropriate analysis on new data. A faster route that increases design errors fails. Require a separate graph review only if it improves interpretation or error detection beyond what the automatic graph achieves. This is a proposed study. The prototype has undergone software tests and browser walkthroughs only.

# Conditions and statistics

## Conditions

Conditions are a named list above the movies. Add a name, then assign movies by the Condition menu in each row, by
checking several movies and picking a condition, or by dragging movies onto a condition.

The order of the list is the order of the conditions in every chart, table, figure panel and Prism file. Change it
with the arrows on each row or by dragging the handle. Colors follow the order unless you choose your own:
click the color beside a condition to pick another, and use Reset colors to return to the defaults.

## Replicates

Each replicate unit contributes one value to a test.

- **Movie:** every movie is one replicate.
- **Experiment:** the movies of one experiment are averaged first, and the experiment is the replicate.

Tracks within a movie are never used as replicates. Single-track plots show the distribution of tracks in each
movie, with the movie values on top, for inspection only.

## Tests

- One-way ANOVA with Tukey-Kramer pairwise comparisons
- Kruskal-Wallis with Dunn's pairwise comparisons, Holm adjusted
- Permutation test, exact where the number of arrangements allows

## Effect sizes, all measures and design checks

- The pairwise table gives the 95% interval of each difference and Hedges g. With the rank test it gives Cliff's
  delta.
- **Every measure, adjusted for the number of measures** tests each measure and adjusts the p values across the
  measures (Holm), with eta squared or epsilon squared as the effect size.
- **Design checks** state whether the movies come from one experiment, and whether the conditions began with
  wounds of similar area. Closure in percent depends on the starting width; front speed per edge does not.

## All measures together

With three or more tracked movies, the Comparison view also shows the principal components of the movies over
every measure that all of them have. Measures are standardized first. One chart places the movies, with an outline
around each condition of three or more; the other gives the correlation of each measure with the first two
components. It is a description and not a test. See [Methods](../docs/METHODS.md) for the calculation.

## Before trusting a comparison

- Confirm that every movie is in the right condition. Loading folders, so that movies carry their folder names,
  helps.
- Confirm the calibration of every movie.
- Check whether condition is confounded with experiment or imaging day. If all movies of one condition come from
  one experiment, a difference between conditions cannot be separated from a difference between experiments.

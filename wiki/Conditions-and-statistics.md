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

## Before trusting a comparison

- Confirm that every movie is in the right condition. Loading folders, so that movies carry their folder names,
  helps.
- Confirm the calibration of every movie.
- Check whether condition is confounded with experiment or imaging day. If all movies of one condition come from
  one experiment, a difference between conditions cannot be separated from a difference between experiments.

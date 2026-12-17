# Changelog

## 0.18.2

- First public release.
- "Source" link to the repository in the top bar and the footer.

## 0.18.1

- Folders dropped on the Movies panel are read on a page opened from disk as well as on a served page.

## 0.18.0

- A folder of image sequences can be dropped or chosen with "Add a folder of image sequences". Every folder of
  numbered images becomes one movie, named after its folder. A folder with a generic name such as `images` takes
  the name of the folder above it. Images in different folders are no longer merged when their file names match.
- Comparison: wound-directed velocity is drawn as one chart per range of distance from the edge, with the
  conditions overlaid.
- Exported figures: the legend flows and wraps at its natural width, and can be turned off. With the title off, a
  panel that shows a single condition, distance range or healing phase carries that name as a short label.
- Polar plots follow the chart shape and text size.

## 0.17.0

- The order of the Conditions list sets the order of conditions in every chart, table, panel figure and Prism
  file. Rows have up and down arrows and a drag handle.
- Frame steps with too few substrate reference points are left uncorrected and flagged. Correcting them with the
  median motion of the whole field, the behavior from 0.12.0 to 0.16.0, lowered median speed on closing wounds,
  because the two sheets move toward each other. The whole-field fallback remains available under Analysis
  settings.

## 0.16.0

- Healing phases: time to first contact between the wound edges, markers for first contact and closure on time
  plots and maps, and wound-directed velocity and speed by distance from the edge within each phase. A switch
  turns the feature on and off.
- After closure, distance in the distance-by-time maps is measured from the position of the last cell-free zone.

## 0.15.0

- Comparison view: maps by distance and time per condition, the velocity field of a representative movie per
  condition, an overlay of the heading distributions, mean squared displacement and velocity correlation as
  condition curves, the order parameter over time, and a violin for each movie in the single-track plot.
- Figure controls: text size, chart shape (wide, square, narrow), line weight, and whether exported figures carry
  their title.

## 0.14.0

- Rules for comparison figures: a condition mean is drawn only where more than half of the condition's movies have
  a value; figure-panel columns stop when the last shown wound closes; the representative movie is chosen on the
  first measure that differs among the movies.

## 0.13.0

- Comparison view: single-track plots, profiles by distance from the wound edge, response depth, and heading
  distributions per condition. Mean velocity field in the Movie view. Additional GraphPad Prism tables.

## 0.12.0

- Session files: save and reopen results, conditions, calibration and settings without the images.
- Frame interval in minutes or seconds.

## 0.11.0

- Closure rule: a wound is counted as closed when no cell-free zone returns, or when the remaining area stays
  below a threshold share of its starting value and has stopped shrinking.
- Rotation of a movie by 90, 180 or 270 degrees.
- Condition mean with a shaded band of 1 SD or 1 SEM; chart style switches.

## 0.10.0 and earlier

- Overlay movie as MP4 and GIF; multi-panel still figures by condition; conditions as a named list.
- Reporter channel readout, signal-only movies, static photo series, nuclear tracking from a second channel.
- Tracking, cell-free zone, substrate-referenced drift correction, closure models, statistics, exports.

# Changelog

## 0.36.2

Outline corrections with the wand
- A Wand − click on an area that is already outside the cell-free zone is no longer recorded as a correction. The
  status line says that there is nothing to remove and points to Wand +. Before, the area was shaded, the movie was
  tracked again on Apply and the result did not change.
- Before corrections are applied, the yellow outline of the frame in view is drawn with them: the areas of Wand −
  taken out and the areas that Wand + found in that frame added.
- The status line reports what a click takes out of or adds to the zone, in percent of the field. A click that
  takes out more than half of the zone, adds more than a quarter of the field or selects more than 60% of the
  field is flagged as a large area for one click.

## 0.36.1

- The line "Analysis runs in this browser. Files are not uploaded." is removed from the top bar.

## 0.36.0

Manual outline, traced by handles
- Each click on the image lays a handle, and the outline is the polygon through the handles. A click on the first
  handle, a double-click or Enter closes the shape. Dragging across the image no longer draws a freehand line.
- A handle can be dragged to adjust it, while the shape is open and after it is closed. A click on an edge of a
  closed shape adds a handle there.
- Undo and Redo buttons act on the last step of the frame in view: a handle laid or moved, a shape closed, the
  frame cleared or marked as closed. Ctrl+Z and Ctrl+Shift+Z do the same.
- The button that marks a frame as closed now shows "100%" in place of a struck-through circle, which read as
  "not allowed". The note on such a frame reads "marked as 100% closed".
- Outlines traced with earlier versions open unchanged. A shape with more than 80 points, as a freehand trace
  has, is shown without handles and can be cleared and traced again.

## 0.35.1

- The agreement charts in the Comparison view are drawn at a readable width; they were confined to a narrow column.

## 0.35.0

Manual outline
- A manual outline is traced by the user on chosen frames of a movie: drag around the cell-free area and release,
  or click point by point and double-click. Nothing is detected, and nothing is filled in between frames. Frames
  without an outline are left out of the manual analysis.
- The frames to trace follow a plan (6 or 10 frames evenly spaced, or every 10th, 5th, 2nd or every frame), and
  arrows step through them. Any other frame can be traced as well. A frame can be marked as closed.
- The tracks and the automatic outline are hidden while tracing unless the user chooses to show them.
- A click just outside the image places a point on the image border, for wounds that run out of the field.
- Comparison view, "Manual outline against the automatic outline": per movie, the overlap of the two outlines on
  the traced frames (Dice coefficient, median and lowest) and the difference in cell-free area; a chart of the
  difference against the mean with one dot per traced frame; and, across movies, the bias and limits of agreement
  for closure rate, front speed, percent closed, mean closure and time to half closure, computed for both outlines
  from the traced frames alone.
- Export: a table with one row per traced frame (area by hand, automatic area, overlap). The analysis record and
  the session file hold the polygons, and the methods paragraph describes the comparison.

Outline corrections
- The wand and box tools are now named outline corrections in the page, the record and the methods paragraph, to
  keep them apart from a manual outline: a corrected outline is still drawn by the detector. The comparison of the
  corrected with the automatic analysis is titled "Corrected outline against the automatic outline".
- The bar under the movie switches between Outline corrections and Manual outline.

Page
- Tutorial: 17 steps, with separate steps for correcting the automatic outline and for tracing a manual one.

## 0.34.1

Outline by hand
- The outline tools are icon buttons in a bar under the movie, with the three steps (pick a tool, click or drag on
  the movie, apply) and a line that says what the current step does.
- Before the corrections are applied, the area of wand + is found again for whichever frame is in view, so that
  moving through the movie shows what would be added in each frame.
- "Apply to this movie" tracks the movie in view over all frames with its corrections and leaves the other movies
  as they were. The automatic analysis of the movie is reused when the tracking settings have not changed.
- In 0.34.0 the selection of a wand stayed as it was on the clicked frame while the movie moved on, and the
  corrections took effect only after Track all movies.

Page
- Tutorial: a step-by-step walk through one analysis with the example movies, from loading to the figure. Each of
  its 16 steps marks the part of the page it concerns and says what to do there, why, and how to read the result.
  It opens from the Tutorial button in the header.

## 0.34.0

Measures
- Local front speeds: each wound edge is divided into windows along the wound, the mean edge position in each window
  is fitted by a straight line against time, and the median over windows is reported with the variation between
  them (monolayer edge velocimetry, Bobadilla et al. 2019). A table lists every window.
- Edge roughness, and the starting width of the wound with its variation along the wound.
- Coverage of the first wound region: the share of the first cell-free zone, moved with the stage, that shows cell
  texture. It counts single cells that enter the wound ahead of the sheet.
- Mean closure over the movie, which is the area under the percent-closed curve divided by its duration.
- Time to half closure is given as not reached when the recording ends before it; the value from the fitted curve is
  shown beside it as an extrapolation. The comparison lists the movies that did not reach it.
- Spread of directed motion into the sheet, with the threshold of Zhang et al. (2017).
- Sheet expansion rate, the median divergence of the mean velocity field outside the first zone.

Outline by hand
- A box dragged on the movie excludes a region from the cell-free zone and from new tracks, or limits the zone to one
  region. The regions are applied when the movie is tracked again and are written into the analysis record and
  the methods paragraph.
- Wand −: a click on the movie selects the connected area whose texture is like that at the click (a bubble, a
  smear, a piece of debris) and removes it from the zone for the whole movie.
- Wand +: a click on bare substrate that the outline missed adds the connected smooth area around it to the zone.
  The area is grown again in every frame from the same point and is no longer added from the first frame in which
  cells have reached the point.
- The reach of a wand (narrow to widest, or automatic) sets how alike in texture a neighboring spot must be to join
  the selection. Undo removes the last correction.
- A movie with a correction by hand is analyzed twice, with the automatic outline and with the corrected one. The
  Comparison view has an Outline switch that sets which of the two every chart, table and export uses.
- "Outline by hand against the automatic outline" in the Comparison view sets the difference between the two
  analyses against their mean for the selected measure (Bland and Altman 1986) and lists, for every measure, the
  bias, its 95% interval, the limits of agreement and the largest difference. The limits need three movies.
- The analysis record, the session file and the methods paragraph carry both analyses and every correction.

Statistics
- Paired by experiment: when two or more experiments each hold every condition, the conditions are compared within
  experiments by a two-way analysis of variance without interaction and paired t tests with Holm adjustment.
- In the plot of single tracks, the shape of each movie's mark shows its experiment.
- Bar charts for the table of every measure: ticked measures are drawn as condition means with whiskers (SD, SEM or
  the 95% interval of the mean), the replicates as dots, and a bracket with the adjusted p value over each pair that
  differs. One click shows none, the significant ones, or all. The charts shown form the panel "Measures by
  condition" in the Figure view.

Figure view
- Columns: a panel can be placed below the previous one, so that several charts stand in a column beside a tall
  panel. Each panel has a Place setting (beside the previous, below the previous, on a new row). While no place has
  been chosen, tall stills take the next two panels as a column beside them.
- A panel made of several charts has an Across setting for how many stand side by side.
- The stills are drawn again at the width the layout gives them, so that their lettering has the figure's text size.
- The figure is laid out to its printed width at a text size in points. A new figure starts at two columns (183 mm)
  with 7 pt text. The panels are arranged to fit that width: a row takes as many panels as fit, a set of charts
  stands fewer across where needed, and the line above the preview warns when the figure is taller than a page.
  "Automatic" keeps the earlier behavior, in which the size follows the layout.
- Titles of panels wrap to the width of their panel.

Maps by distance and time
- The distance axis ends at the last band that holds a value, shared across the conditions of a comparison, and
  cells without a value are hatched so that they are not read as a low value.

Records and exchange
- Experiment description: cells, assay, substrate, medium, treatments, proliferation control, microscope and
  environment, after the minimum information about a cell migration experiment (MIACME). It is written into the
  analysis record and the session file.
- The analysis record carries the page settings, and a saved record or session can be applied to the page to repeat
  an analysis on new movies.
- Tracks for exchange: objects, links and tracks tables with a descriptor, in the biotracks layout.
- Command line: `--biotracks` writes the same tables, and local front speeds are written for strip wounds.

Validation
- Outline benchmark on the 54 manually outlined DA3 images of BBBC019 (SN15): median Dice 0.937 with the default
  settings. `benchmark/outline_masks.js` writes the masks, and `benchmark/real_data/` holds the per-image results.

Page
- The page always uses the light theme; the theme button and the dark styles are removed.
- Even illumination in the Movie view is off until it is switched on. The illumination correction of the analysis,
  under Tracking, is unchanged.

Fixes
- The per-frame table named the drift source of steps corrected along the wound, or with a stage jump removed, as
  undefined.

## 0.33.4

- The speed map draws nothing at the first image, which has no step before it, and nothing at the step of a stage
  jump, which the curves over time leave out as well.
- Multi-panel stills: the first column is always the first image.
- Each speed map is drawn from a new off-screen canvas, so that a browser cannot show the pixels of an earlier map.

## 0.33.3

- Multi-panel stills: a new option gives each movie three rows, the cell-free zone on the image, the tracks, and
  the speed map, with one speed scale for all rows.
- Fixed: after another movie was opened in the viewer, the Export view stayed locked with the note that exports
  unlock when every movie has been tracked. The same could happen after a video file was read.

## 0.33.2

Changes results:

- Cell-free zone under drift: the limit on where the zone may lie moves with the drift, and the rows or columns
  that this brought in from outside the field were left without a limit value, which cut the zone back from the
  border of the field by the size of the drift. They now take the value at the nearest border. Before, the area
  fell by a step of about 2% once the limit came into use at the sixth image.
- A region of cells that reaches the border of the field is never filled in as an island inside the wound.
- Focus: a frame is marked, and passed over as the baseline, only when its texture level is set apart from the main
  run of the movie by an abrupt change. A slow change over hours no longer counts. Before, a movie whose texture
  level rose slowly took its baseline up to a quarter of the way in, so its closure curve started above 100%.

Other changes:

- Multi-panel stills: track width is set in panel pixels, so tracks stay visible for small movies.
- Principal components, measures chart: the two components are drawn in blue and orange in place of two grays,
  with taller rows, and the longest label is shortened so that it is not cut off.

## 0.33.1

- Movie view: an Image menu shows dim movies with auto contrast (the default), brighter, or as recorded. It affects
  the display and exported pictures only.
- Movie view: Even illumination divides each displayed image by a low-pass copy of itself to remove broad gradients
  of light. It can be switched off, and the methods paragraph states the display settings in use.
- The example holds all four untreated and all four TGFb-treated wells, and its note names the cells, the imaging
  and the person who recorded them.
- Loading the example no longer leaves empty conditions named after the files, and the note under the link wraps
  inside the panel.

## 0.33.0

- Example movies load from a link in the Movies panel: four untreated and four TGFb-treated scratches from one
  plate, recorded by Rushil Kolipaka, 51 images over 25 hours each, with calibration stored in the files and conditions assigned (`example/`,
  CC BY 4.0).
- Pairwise comparisons report the 95% Welch interval of each difference and Hedges g, or Cliff's delta with the
  rank test.
- A table tests every measure and adjusts the p values across the measures (Holm), with eta squared or epsilon
  squared.
- Design checks state whether the movies come from one experiment and whether the conditions began with wounds of
  similar area. The per-movie table lists the starting area.
- `benchmark/sensitivity.js` reruns movies with one tracking setting changed at a time.

## 0.32.0

- Readouts from a reporter or signal channel are switched off in this release. The signal channel, the signal type,
  the signal-only mode, the signal color of tracks, the signal measures and the signal export no longer appear.
  Tracking on a nuclear marker stays. The code is kept and is listed in the roadmap with the way to switch it on.
- Files of one recording that are combined as channels take a tracking and a nuclear channel only.

## 0.31.0

- Movie view: tracks colored by speed now take the color of the speed at each moment along the trail, on a scale
  from dark (slow) to light (fast), in place of one shade of gold per track.
- Movie view: a speed map lays the mean local speed over the image as a soft color layer, cut at the cell-free
  outline.
- Four speed color scales, a settable top of the scale so that movies can share one, and a key on the image with
  the unit. Video, GIF and still exports carry them.
- Multi-panel stills with tracks follow the viewer's color choice; with speed colors all rows share one scale.
- Comparison view: principal components of the movies over all measures that every movie has, with a chart of the
  movies and a chart of the loadings. Both export as charts and as CSV.

## 0.30.1

- The along-wound drift rule now applies to wide wounds. A wound that covers most of the field comes near all
  four borders, and the test for its axis then returned no answer, which left those steps uncorrected. The axis
  is now the direction that the zone covers more fully.

## 0.30.0

This version changes results for movies with frame steps that have no usable substrate reference.

- Drift along the wound: in a wound that spans the field, a step without a usable substrate reference is
  corrected along the wound only, with the median motion of the cell sheets in that direction. A wound closes
  across its axis, so net motion of the sheets along it is taken as the stage. The component across the wound
  stays uncorrected. Before, such a step was left uncorrected in both directions.
- Stage jumps: a step without a usable reference in which the whole field shifts by more than 8 pixels, and by
  more than four times its usual shift, is corrected with the whole-field median. This removes the jump that
  some microscopes make after the first image of a run.
- A stage jump is marked whatever corrects it, and that step is left out of the curves and maps over time,
  because a jump comes with a change of focus that no shift removes. Track-level values still include it.
- Both rules are reported per movie in the drift row, the quality-control list and the methods paragraph, and
  both can be switched off from the command line (`driftAxis: false`, `jumpPx: 0`).

## 0.29.0

This version changes results for movies in which the points tracked inside the cell-free zone are not fixed to
the substrate.

- Drift: the substrate reference of a frame step is used only when its points move together. Points fixed to
  the dish share one displacement, so a step whose points disagree (median absolute deviation above 0.75 pixels
  and above a tenth of the shift) gets no estimate and is left uncorrected and flagged, like a step with too few
  points. Before, the median of such points was taken as the stage motion. In a wide, clean wound, where little
  but image noise is left to track inside the zone, this added a false drift to every track, raised speed and
  directionality, and cut the outlined zone at a straight edge.
- The quality-control list and the drift row say on how many steps the points did not move together, and the
  methods paragraph states the rule and the number of uncorrected steps.
- Pixel size and frame interval are read from the image description that EVOS microscopes write.

## 0.28.0

- A recording saved as one TIFF stack per channel is read as one movie. Files in the same folder that share the
  text before a channel token (c1, ch00, w2, C=0) are combined when they are added, the movie row says so, and
  the roles of the channels are guessed from the words in the file names (for example nuc, H2B, DAPI; ERK, KTR,
  GCaMP; phase). "Combine checked as channels" does the same by hand, and a combined movie can be split again.
- Fluorescence movies without a label-free image can be tracked: the tracking channel may be the nuclear
  channel itself, and a single-channel movie can be marked as showing nuclei. Nuclei are then detected and
  linked with guidance from the motion of the nuclear image.
- When motion is tracked on a nuclear image, no cell-free zone is outlined and the wound measures are not
  reported, since the texture-based outline is not reliable on such images.
- In a field without a cell-free zone, the drift row reads "no reference" and explains why.

## 0.27.2

- Figure view: the width, height and unit fields stay inside the options column, and the names of the quick
  sizes are short enough to read in full.

## 0.27.1

- The quick sizes of the Figure view name formats and no journals: single column (85 and 90 mm), 1.5 columns
  (120 mm), double column (175 and 183 mm), full page, the text area of US Letter and A4 pages, 16:9 and 4:3
  slides, and a poster panel. The width stays editable after a quick size is picked.
- The note on text size is general: it appears when text would print below 6 pt or above 12 pt.

## 0.27.0

- Figure view: the output size can be set. Width and height are given in inches, millimeters or pixels, with a
  PNG resolution of 150, 300 or 600 dpi; the height can be left empty to follow the layout.
- A fixed aspect ratio (1:1, 4:3, 3:2, 16:9, 2:1, 3:4, 2:3) sets the height from the width, and the layout
  aims for that shape.
- Quick sizes for common column, page and slide formats.
- The preview shows the canvas at the chosen size, and the line above it gives the size in pixels and the
  point size at which the text prints, with a note when the text would print too small or too large.
- SVG exports carry the physical size. Figure text size can be set up to 36.

## 0.26.0

- A condition mean no longer breaks where one movie lacks a single value: in a curve of 30 or more points, one
  or two missing points inside a movie's curve are filled on the straight line between their neighbors before
  the mean is taken. Longer gaps and distance profiles are left as they are.
- Maps by distance and time have round values on the distance axis.
- The titles of the three distance ranges are rounded (for example 0 to 150 µm); the note under each chart gives
  the exact range.
- The key of a velocity field is one line on a strip under the image, where it covers no arrows.
- On maps, the marker lines are drawn under their labels, and a label moves to the left of its line when the
  next marker is too close for it to fit.

## 0.25.0

- Map colors can be chosen in the chart style row: five palettes, or any colors for high values, zero and
  values below zero, with a button to swap high and low. The choice applies to every map by distance and time,
  on the page and in exports, and is saved in the session file.
- A map of wound-directed velocity with next to nothing below zero has a color bar from zero up. The colors of
  the cells are unchanged.
- "First contact" and "closed" markers that are drawn per condition are explained in a key above the chart and
  in exported figures; an assembled figure carries the key once.
- Marker labels on maps have a light backing, so that they stay readable over dark cells.
- Condition means are drawn only where every movie of the condition has a value, so the number of movies
  behind a curve no longer falls along it. The earlier rule, more than half of the movies, can be chosen in
  the comparison view.
- Velocity fields carry a key: the heading colors, the speed that the reference arrow stands for, and a note
  that the field is the mean over the movie.

## 0.24.0

- Condition colors can be chosen: click the color beside a condition to pick another, for example to match the
  color scheme of a paper. The choice applies to every chart, figure and export, follows the condition when it is
  renamed, and is saved in the session file. "Reset colors" returns to the defaults.
- Figure view: each checked panel has "Start a new row", to set the row breaks by hand, and a width (narrow to
  widest), which sets the share of its row that the panel takes.

## 0.23.0

- Figure view: a new tab with the list of panels beside a live preview of the lettered figure. Panels are checked
  on and off and dragged into order, in the list or directly in the preview, and the layout is redrawn at once.
- Options for the panel labels (A, a, A., a., (A), (a), a), or none), the text size of the figure, and its shape
  from tall to wide. The choices are saved in the session file.
- A chart widened to fill its row is no longer drawn at a reduced size.

## 0.22.0

- Summary figure: rows fill the width of the figure. Charts in a row that falls short are redrawn with wider
  plots, and shorter charts are redrawn to the height of their row, with text at the same size. Stills take the
  height of the charts beside them, and a row of stills alone is enlarged to the full width.

## 0.21.0

- Summary figure: the panels are chosen from a checklist (the stills, the selected measure, wound closure and
  every assembled set), lettered in the order listed. The layout adjusts to the number chosen: panels keep one
  text size and are packed into rows with the least empty room at a shape near 3:2.
- The conditions are named once, in the legend of the first panel that uses their colors.

## 0.20.0

- Assembled figures whose panels show the same measure (the distance ranges, the healing phases, and the maps of
  one measure across conditions) are drawn on a single vertical axis: the panels sit against one another, only
  the first carries the tick labels and axis title, and each keeps its own horizontal axis. Maps carry one color
  bar for the row.
- Summary figure: one lettered figure with stills of a representative movie per condition, wound closure,
  wound-directed velocity in three distance ranges, and its map for each condition. PNG and SVG.

## 0.19.0

- Assembled figures: charts meant to be read together are saved as one file, side by side at one size, with a
  label on each panel and a single legend when every panel has the same one. Each group of the Comparison view
  offers its sets (time courses, distance profiles, maps, distance ranges, healing phases, velocity fields,
  headings, motion statistics), and the Export view saves all of them as one ZIP.
- Maps of the same measure span one time axis across conditions, and heading plots use one radial scale.

## 0.18.3

- Charts that share a vertical axis now have identical axes: the three distance ranges of wound-directed velocity,
  and the three healing phases of each measure. The shared range covers every curve and band drawn, and the
  horizontal axes match as well.
- Labels of the first-contact and closure markers no longer overlap when the two markers are close together.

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

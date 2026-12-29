# User guide

This guide follows one analysis from loading movies to exporting figures. The definitions of the measures and the
rules behind them are in [METHODS.md](METHODS.md).

## 1. Open the tool

- **Online:** open [scratchtracker.org](https://scratchtracker.org).
- **Offline:** download `scratchtracker.html` and double-click it.

Both run entirely in the browser. Movies are not uploaded. A current version of Chrome or Edge is recommended;
Firefox and Safari work with the limits listed under [Troubleshooting](#12-troubleshooting).

The bar at the top has five views: **Movie**, **Comparison**, **Export**, **Figure** and **About and references**. The panel
on the left holds the movies, the conditions, the calibration and the analysis settings.

The **Tutorial** button at the top right walks through one analysis with the example movies. Each step marks the
part of the page it concerns and says what to do there, why the step exists and how to read what it shows.

## 2. Load movies

Drop files on the Movies panel, or click it to choose files.

| Input | How it loads |
|---|---|
| TIFF stack, GIF, AVI | One file is one movie. |
| MOV, MP4, M4V, WebM | One file is one movie, decoded by the browser. Use a TIFF stack when one exists. |
| Numbered images (`well1_000.tif`, `well1_001.tif`, ...) | Images that share a name stem form one movie. |
| A folder of image sequences | Drop the folder, or use **Add a folder of image sequences**. Each folder of numbered images becomes one movie, named after its folder. |
| Photos named with a time (`well3_24h.jpg`) | A static series: outlined photo by photo, with no tracking. |

A folder with a generic name such as `images` or `frames` takes the name of the folder above it, so
`SN29_L8/images/000.tif` loads as "SN29_L8". Loading whole folders is the most reliable way to keep track of which
movie is which. Loose images chosen without their folder load as "sequence", because the browser does not reveal
their path.

An image that cannot be read is skipped, and the movie row shows the number of frames that loaded.

## 3. Set the calibration

Under **Calibration**, enter the pixel size (µm per pixel) and the interval between frames (minutes or seconds).
These are defaults for every movie. A movie can carry its own values, read from ImageJ or OME-TIFF metadata or
typed in its row under **Calibration, rotation and analysis mode**.

Without calibration, lengths are reported in pixels and times in frames. Movies with different pixel sizes or
frame intervals should not be compared without calibration.

## 4. Define conditions

Conditions are a named list above the movies.

1. Type a name under **Conditions** and press **Add**.
2. Assign movies in any of three ways: choose the condition in a movie's Condition menu; check several movies and
   pick a condition for all of them; or drag movies onto a condition.
3. Put the conditions in the order you want. Use the arrows on each row or drag its handle. This order is used in
   every chart, table, figure panel and Prism file, and the first condition takes the first color.
4. To change a color, click the color beside the condition and pick another, for example to match the color
   scheme of a paper. The choice applies to every chart, figure and export. **Reset colors** returns to the
   defaults.

Renaming a condition renames it for every movie in it. New movies start in a condition guessed from the file name.

If the wounds do not all run the same way, rotate movies by 90, 180 or 270 degrees in their options so that
overlays, figure panels and heading plots agree.

## 5. Track

Press **Track all movies**. Tracking runs in the background and the status line reports progress. The defaults under
**Analysis settings** suit most phase-contrast movies; **More settings** holds the patch spacing, match window,
maximum displacement, closure threshold and related values. Change a setting and track again to apply it.

## 6. The Movie view

Select a movie in the list to see it.

- **Overlay.** The image with tracks, colored by heading by default, and the outline of the cell-free zone. Play the
  movie or drag the slider.
- **Outline corrections.** The bar under the movie holds the tools for correcting the automatic outline. The work
  has three steps: pick a tool, click or drag on the movie, and press **Apply to this movie**.
  - **Wand −** removes what a click selects. Click a bubble or a smear, and the connected area of like texture is
    taken out of the zone in every frame. It is shown in red. A click on an area that the outline already leaves out
    removes nothing: the status line says so and no correction is added. To count such an area as cell-free, use
    Wand + on it.
  - **Wand +** adds bare substrate that the outline missed. Click it, and the smooth area around the click joins
    the zone in each frame until cells reach that point. It is shown in green. Before Apply, the green area is a
    preview for the frame in view and is found again when you move to another frame.
  - Before Apply, the yellow outline of the frame in view already shows the corrections, and the status line reports
    how much of the field a click takes out of or adds to the zone. A click that changes a large area is flagged.
  - **Exclude a box** keeps a dragged region out of the zone, and **Limit to a box** confines the zone to one.
  - **Reach** sets how much a wand click takes in. If a selection is too large or too small, press undo, change
    the reach and click again.
  - **Apply to this movie** tracks the movie in view over all frames with the corrections. The other movies are
    not tracked again. Track all movies applies pending corrections as well.
  The corrections are written into the analysis record and named in the methods paragraph.
- **Two outlines.** A movie with any correction is analyzed twice when it is tracked, with the automatic outline
  and with the corrected one. In the Comparison view, **Outline** chooses which of the two the charts, tables and
  exports use, and the section **Corrected outline against the automatic outline** shows how far the corrections
  moved each measure: a chart of the difference against the mean for the selected measure, and a table of the
  bias, the limits of agreement and the largest difference for every measure.
- **Manual outline.** To check the automatic outline against your own judgment, switch the bar under the movie to
  **Manual outline**. This is separate from the corrections: nothing is detected, and you draw the wound yourself.
  1. Choose under **Frames** how many frames to trace. Six evenly spaced frames per movie is a reasonable start.
  2. On each planned frame, click along the edge of the cell-free area. Each click lays a handle, and the outline
     runs through the handles. Click the first handle to close the shape (a double-click or Enter also closes it).
     Where the wound runs out of the image, follow the image border. Trace every separate area. The arrows go to
     the next planned frame.
  3. Drag a handle to adjust it, before or after the shape is closed, and click an edge of a closed shape to add
     a handle. **Undo** and **Redo** act on the last handle laid or moved on the frame in view (Ctrl+Z and
     Ctrl+Shift+Z).
  4. Once the wound has closed, use the **100%** button (Mark this frame as closed) so that the frame counts
     with an area of zero.
  The tracks and the automatic outline are hidden while you trace, so that the outline comes from the image alone;
  untick **Hide the automatic result** to see them. Frames without an outline are not used, and nothing is filled
  in between frames. The Comparison view then shows, under **Manual outline against the automatic outline**, the
  overlap of the two outlines on each traced frame (Dice coefficient, 1 for identical outlines), the difference in
  cell-free area, and the agreement of closure measures computed from the traced frames. The Export view has a
  table with one row per traced frame.
- **Summary.** Beside closure and motion, the summary lists the wound edge (local front speed, roughness, starting
  width), the coverage of the first wound region, the mean closure over the movie, the spread of directed motion
  and the expansion rate of the sheet. Hover over a name for its definition.
  - **Image** sets how the picture is shown: auto contrast (the default), brighter, or as recorded. Auto contrast
    stretches the gray values of a dim movie and lifts its mid-tones, with one setting for all frames of a movie.
    It changes the display and the exported pictures only; tracking and every measure use the recorded values.
  - **Even illumination** divides each image by a heavily smoothed copy of itself, which removes broad gradients of
    light across the field. It is off until it is switched on. Like the Image menu it affects the display
    and the exported pictures only, and the methods paragraph states both settings. The analysis has its own
    illumination setting under Tracking.
  - **Color: speed** colors each piece of a trail by the speed at that moment, so a cell that slows down changes
    color along its own trail.
  - **Speed map** lays a soft color layer over the image: the mean speed of the tracks in each small area at the
    shown frame. It is cut at the cell-free outline and stays clear where there are no tracks.
  - **Speed colors** selects the scale (heat, violet to yellow, blue to yellow, blue to white). Every scale runs
    from dark for slow to light for fast, so it also reads in gray.
  - **Top of scale** is the speed at which the scale ends; faster motion takes the last color. Left empty, it is one
    and a half times the 95th percentile of track speed in the movie, rounded up. Enter the same value on each movie
    to compare movies by color. A key on the image gives the scale and the unit.
  - Video, GIF and still exports show what the viewer shows. Multi-panel stills with tracks follow the viewer's color
    choice, and with speed colors all rows share one scale.
- **Summary.** Three headline figures (wound closed, median speed, directionality) and a table of the other
  measures. Hover over a measure for its definition.
- **Quality control.** Frames that need a look: brightness changes, a lost wound outline, frame steps without a
  drift reference, heavy bridging of lost positions. Review these before reporting results.
- **Charts.** Cell-free area over time, sheet motion over time, profiles by distance from the wound edge, the mean
  velocity field, track headings, maps by distance and time, and the closure curve with its fitted shape.

## 7. The Comparison view

The Comparison view appears when at least two tracked movies exist.

1. Choose the **Measure** (median speed, directionality, velocity toward the wound, response depth, closure rate,
   front speed, time to half closure, and others).
2. Choose the **Replicate unit**: each movie, or each experiment as the mean of its movies. Tracks within a movie
   are never used as replicates.
   Under **Every measure**, tick a measure to draw it as bars: the condition mean, a whisker (SD, SEM or the 95%
   interval of the mean, chosen at the right), the replicates as dots, and a bracket with the adjusted p value
   over each pair that differs. The links above the table show none, the significant ones, or all. The charts
   on show become the panel **Measures by condition** in the Figure view.
   When two or more experiments each hold every condition, **Paired by experiment** compares the conditions within
   experiments, which removes day-to-day differences. Name the experiment of each movie in the Movies panel.
   Below the selected measure, **All measures together** shows the principal components of the movies over every
   measure that all of them have: one chart places the movies, the other shows which measures carry each component.
   It needs three movies and two measures, it is a description and not a test, and both charts export like any other.
   Under the pairwise comparisons, **Every measure, adjusted for the number of measures** tests each measure with
   the chosen test and gives a Holm-adjusted p value across the measures, with an effect size. **Design checks**
   say whether the movies come from one experiment and whether the conditions began with wounds of similar area.
   The pairwise table gives the 95% interval of each difference and Hedges g, or Cliff's delta for the rank test.
3. Choose the **Test**: one-way ANOVA with Tukey-Kramer, Kruskal-Wallis with Dunn (Holm), or a permutation test.
4. Choose how curves are drawn: each movie, or the condition mean with a band of 1 SD or 1 SEM.
   Condition means are drawn where every movie of the condition has a value; one or two missing time points
   within a movie are bridged. If movies differ in length and you
   want the curves to run on, set **Means are drawn where** to more than half of the movies.
5. Maps by distance and time take their colors from **Map colors** in the chart style row: pick a palette, or
   set the colors of high values, zero and values below zero yourself. **Swap high and low** exchanges the two
   ends. On maps of wound-directed velocity, high values are motion toward the wound.

A jump list at the top names the groups of charts:

- **Selected measure:** one value per replicate with the test, and for track-level measures every track with a
  violin per movie.
- **Over time:** wound closure, speed, wound-directed velocity and order parameter.
- **By distance from the wound edge:** profiles of wound-directed velocity, speed and directionality.
- **By distance and time:** one map per condition on a shared color scale, and wound-directed velocity in near,
  middle and far ranges with the conditions overlaid.
- **By healing phase:** profiles within phase 1 (until first contact), phase 2 (first contact to closure) and
  phase 3 (after closure).
- **On the field:** the mean velocity field of a representative movie per condition.
- **Direction of travel:** heading distributions, overlaid and per condition.
- **Motion statistics:** mean squared displacement and velocity correlation.

Below the charts are the test result with pairwise comparisons and a table of every movie.

## 8. Chart style

The **Chart style** strip above the charts applies to the page and to every exported figure:

| Control | Effect |
|---|---|
| Gridlines | Shows or hides gridlines. |
| Axis lines and ticks | Adds axis lines with tick marks. |
| Text | Text size, 8 to 20. Margins grow with it. |
| Shape | Wide, square or narrow panels. |
| Lines | Line weight. |
| Title in exported figures | With the title off, a panel that shows one condition, range or phase still carries a short label. |
| Legend in exported figures | Turn off for panels that will share one legend. |
| Healing phases | Markers for first contact and closure, and the by-phase charts and tables. |

All figures use Arial. The page and the exported figures have a light background and dark text.

## 9. Export

Every chart has **PNG**, **SVG** and **CSV** buttons in its corner: PNG for slides, SVG for editing in Illustrator
or Inkscape, and CSV for the plotted numbers.

Charts that are meant to be read together can be saved as one assembled figure. Under the heading of each group
in the Comparison view, a line beginning "As one figure" names a set of panels and offers PNG and SVG. The panels
are placed side by side on the scales they share, each with a label, and with a single legend when every panel
has the same one. Panels that show the same measure (the distance ranges, the healing phases, the maps of one
measure across conditions) share a single vertical axis, and maps share one color bar. The sets are the time courses, the profiles by distance, the maps of each measure
across conditions, the three distance ranges, the three healing phases, the velocity fields, the heading plots and
the motion statistics.

Under **Experiment description** in the Export view, enter what was done at the bench (cells, how the wound was
made, medium, treatments, proliferation control, microscope). It is saved in the analysis record and the session
file. **Settings from a record** applies a saved record or session to the page, to repeat an analysis on new
movies. **Tracks for exchange** writes the tracks of the movie in view as objects, links and tracks tables.

The **Export** view lists every other file with its format and a Save button:

- **Tables for GraphPad Prism:** a ZIP with one table per measure (one column per condition) and time courses,
  distance profiles, heading shares, healing-phase tables and single-track columns (one column per movie).
- **Comparison table, all tracks, analysis record:** the per-movie values, every track coordinate, and a JSON
  record of every setting.
- **Methods paragraph:** text written from the settings used, with the sources of the methods. Check each
  statement before it goes into a manuscript.
- **All figures:** every chart as one ZIP.
- **Assembled comparison figures:** every assembled figure as one ZIP.
- **Summary figure:** the lettered figure arranged in the Figure view (section 10).
- **Overlay movie:** MP4 at Standard or High quality, or GIF for slide software, with an optional time stamp and
  scale bar.
- **Figure panels:** the wound at evenly spaced times as a row of stills, for one movie or with one row per
  condition from a representative movie. Options: outline, tracks, percent closed, scale bar. The menu names the
  basis on which the representative movie was chosen; state it in the figure legend.
- **Session file:** results, conditions, calibration and settings in one file, without the images.
  **Open a saved session** restores it. Adding the original movies afterward rejoins them by name.

## 10. The Figure view

The **Figure** view builds one lettered figure from the comparison, for a manuscript or a slide, with a live
preview.

1. Check the panels to include: the stills of a representative movie per condition, the selected measure, wound
   closure, and any of the assembled sets.
2. Put them in order. Drag a row in the list, use its arrows, or drag a panel in the preview onto another panel.
   Letters follow the order.
3. For finer control, each checked panel has a **Place**: beside the previous panel, below it in the same column,
   or on a new row. Placing panels below one another builds a column, for example two charts beside the stills
   when these have three rows per condition. **Width** sets the share of its row that the column of a panel takes,
   and **Across**, for a panel made of several charts, sets how many of them stand side by side. While no place
   has been chosen, tall stills take the next two panels as a column beside them.
4. Set the **Panel labels** (A, a, A., a., (A), (a), a), or none), the **Text size** of the figure, and its
   **Shape** from tall to wide. The preview is redrawn after every change.
5. A new figure is laid out for two columns (183 mm) with text that prints at 7 pt. **Text in print** sets that
   size in points, and the panels are arranged to fit the width at it: larger text leaves room for fewer charts
   side by side, and the figure grows taller. The line above the preview gives the printed size and warns when
   the figure is taller than a page. Set the **Size** if the figure has to meet another stated size; **Automatic**
   lets the size follow the layout, for the screen. A column or page entry sets a common printed width,
   which you can then edit to the exact value in your journal's figure guideline; **Custom size** takes a width and an optional height in inches, millimeters or pixels, or a fixed
   **Aspect ratio**. The line above the preview gives the size in pixels and the point size at which the text
   will print. Column widths differ by a few millimeters between publishers, so check the guideline of
   your journal.
6. Save the figure as PNG, or as SVG to edit the panels in Illustrator or Inkscape.

Panels keep one text size, the stills included: they are drawn again at the width the layout gives them, so that
their time labels, row labels and keys have the figure's text size. Rows fill the width of the figure: charts are redrawn with wider plots where a row
falls short, and shorter charts are redrawn to the height of their row. Line weight, gridlines, axis lines, chart
shape and healing-phase markers follow the chart style of the Comparison view, and the stills follow the
figure-panel options of the Export view and need the images to be loaded. The choices are saved in the session
file.

## 11. Special cases

- **Nuclear channel.** In a two-channel TIFF, set the nuclear channel in the movie's options. Nuclei are tracked
  with guidance from the texture motion, and agreement between the two is reported.
- **Static photo series.** A few photos per well, named with their time, are outlined one by one. Width-based
  measures stay valid when the field of view moves between photos.

## 12. Troubleshooting

| Problem | What to do |
|---|---|
| "No movie found in those files" | A movie is a GIF, a TIFF stack, an AVI, a video file, or at least two numbered images. Vendor formats must be exported to TIFF. |
| A dropped folder is not read | Use **Add a folder of image sequences**. |
| Movies all load as "sequence" | Load the folders instead of the loose images, so that each movie takes its folder's name. |
| The outline of the cell-free zone is wrong | Adjust the Zone threshold under More settings, track again, and check the outline in the overlay. |
| The summary says drift correction was not applied on some steps | Too few fixed points were visible in the cell-free zone. Those steps keep any stage drift that occurred. |
| Conditions appear in the wrong order | Reorder the Conditions list. |
| Results differ between two runs | Check that the condition of every movie, the calibration, and the Measure, Replicate unit and Test menus match. |
| Safari does not read loose image files from the offline file | Use scratchtracker.org, or load a TIFF stack. |

# Figures and exports

## Every chart

Each chart has PNG, SVG and CSV buttons in its corner. Use PNG for slides, SVG for editing in Illustrator or
Inkscape, and CSV for the plotted numbers.

## Assembled figures

Charts that belong together can be saved as one figure. Under each group heading in the Comparison view, a line
beginning "As one figure" offers PNG and SVG for a set of panels: for example the three distance ranges, or the
maps of one measure for every condition. Panels are placed side by side on their shared scales, each with a
label, and with one legend when all panels have the same one. Panels that show the same measure share a single
vertical axis, and maps share one color bar. The Export view saves every set as one ZIP.

## The Figure view

The Figure view builds one lettered figure with a live preview. Check the panels to include, and drag them into
order in the list or directly in the preview. Set the panel labels (A, a, A., a., (A), (a), a), or none), the
text size and the shape of the figure from tall to wide. The colors of the maps by distance and time are set under Map colors in the chart style row,
as a palette or as your own colors for high values, zero and values below zero. The output size can be set in inches, millimeters or pixels, with a fixed aspect ratio or one of the
quick sizes for columns, pages and slides. Each checked panel can also start a new row and take a
larger or smaller share of its row. Rows fill the width of the figure and panels keep one
text size. Save it as PNG, or as SVG to edit the panels afterward.

## Chart style

The Chart style strip applies to the page and to every exported figure: gridlines, axis lines and ticks, text
size, panel shape (wide, square, narrow), line weight, title, legend and healing-phase markers. With the title
off, a panel that shows a single condition, distance range or phase still carries a short label. Turn the legend
off for panels that will share one legend in an assembled figure.

## Export view

| File | Contents |
|---|---|
| Tables for GraphPad Prism | One table per measure with a column per condition, plus time courses, distance profiles, heading shares, healing-phase tables and single-track columns. |
| Comparison table | One row per movie with every measure. |
| All tracks | Every track coordinate, with bridged positions flagged. |
| Analysis record | JSON with every setting and result. |
| Methods paragraph | Text written from the settings used, with sources. Check it before use. |
| All figures | Every chart in one ZIP. |
| Overlay movie | MP4 (Standard or High) or GIF, with optional time stamp and scale bar. |
| Figure panels | Stills at evenly spaced times, for one movie or one row per condition. |
| Session file | Results, conditions, calibration and settings, without the images. |

## Figure panels across conditions

One representative movie is shown per condition. By default it is the movie nearest the condition's median, and
the menu names the measure used. Another movie can be chosen. State the basis of the choice in the figure legend.

## Sessions

A session file reopens an analysis without tracking again. Adding the original movies afterward rejoins them to
the saved results by name, which brings back the image under the overlay.

## Three rows per condition

In the multi-panel stills, **Three rows per condition** draws each movie three times over the chosen time points:
the cell-free zone shaded on the image, the tracks, and the speed map. Tracks take the color choice of the Movie
view, and the speed map uses one scale for all rows. The first time point has no tracks or speed, because both
need an earlier image. The figure grows by three rows for each condition, so it suits studies with few conditions.

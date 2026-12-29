# Methods

This document states how ScratchTracker computes each result and which rules it applies. The tool also writes a
methods paragraph from the settings of each analysis (Export view), and the About and references view lists the
published source behind each step.

## Tracking

Cell motion is followed without segmenting cells. Features are placed on a grid of strong image corners
(Shi and Tomasi 1994) and followed from frame to frame by pyramidal Lucas-Kanade optical flow (Lucas and Kanade
1981; Bouguet 2001). Each step is checked by tracking forward and then backward; a point that does not return to
its start within a tolerance is dropped (Kalal et al. 2010). A position lost for a few frames can be carried
along the median motion of its neighbors; such bridged positions are flagged in the coordinate export and
excluded from the per-frame speed.

Each track follows a patch of cell texture about one match window wide. In a confluent, unlabeled sheet this
follows the cell under the point, but tracks are motion tracers and not a cell count.

When a nuclear channel is set, nuclei are detected and linked frame to frame. Each nucleus is first moved by the
local texture motion and then matched to the nearest detection.

## Cell-free zone and closure

The cell-free zone is found in every frame from local image texture, with a threshold chosen by Otsu's method
(Otsu 1979) on the logarithm of the texture measure. Wound closure is the reduction of the zone's area relative
to the first in-focus frame.

In a closing wound the zone may only lie inside the extent it had in the first five frames, widened by a margin.
That extent moves with the stage drift; where the drift brings rows or columns in from outside the field, they take
the extent at the nearest border, so that the zone is not cut back from the border of the field. A region of cells
that reaches the border of the field belongs to the sheet and is never counted as an island inside the wound.

A frame is taken as out of focus when its texture level is set apart from the main run of the movie by an abrupt
change between two neighboring frames (more than 15% of the larger value) and differs by more than 20% from the
nearest frames of that main run. Such frames are listed in the quality control, and the baseline for closure is
the first frame that is not among them, looked for within the first quarter of the movie. A slow change of the
texture level over hours, as cells spread after the scratch, is not a focus error and moves neither.

A wound is counted as closed, with an area of zero, in two cases:

1. no cell-free zone is found in any later frame; or
2. the remaining area stays below a threshold share of its starting value (10% by default; 0 turns the rule off)
   and changes by less than 2% of the starting value from then on.

A wound that is still shrinking at the end of the movie is never counted as closed. The measured area is kept
in the analysis record alongside the area after this rule.

**Closure rate** is the Theil-Sen slope (Sen 1968) of area against time up to closure, as a percentage of the
initial area per hour. **Front speed per edge** is the rate of area loss divided by twice the wound length, and is
meant for strip wounds with two advancing edges. **Closure curve shape** is the best of three descriptions of area against time (a constant rate, a
constant rate after a lag, and an exponential), chosen by the corrected Akaike information criterion (Hurvich
and Tsai 1989). **Time to half closure** is read from the data. When the movie ends first it is given as not reached, and the
value from the fitted curve is shown as an extrapolation; such a movie has no value in a comparison, and the design
checks name it. **Mean closure over the movie** is the area under the percent-closed curve divided by its duration,
which uses every frame and every movie; it is comparable between movies of the same length.

## Wound edge

For a wound that spans the field as a strip, the position of each of its two edges is read on every image line
that the wound crosses, in every frame from the baseline to first contact, with the stage drift across the wound
taken out. The outline is drawn on a grid of 4 analyzed pixels, which is the resolution of a single position.

- **Local front speed.** Each edge is divided into windows along the wound (40 analyzed pixels by default). In each
  window the mean edge position is fitted by a straight line against time by least squares, and the slope toward
  the wound is the local front speed, as in monolayer edge velocimetry (Bobadilla et al. 2019). A window needs a
  position in at least half of the frames. The movie value is the median over the windows of both edges, and the
  variation between windows (standard deviation divided by the mean) describes how unevenly the edge advances.
  Bobadilla et al. chose the window by an objective function and compared conditions on pooled windows; here the
  window is fixed and conditions are compared with one value per movie.
- **Edge roughness.** The root-mean-square distance of an edge from a straight line fitted to it along the wound,
  as the mean of the two edges in each frame and the median over frames.
- **Starting width.** The mean distance between the two edges in the baseline frame, with its standard deviation
  along the wound.

Image lines that cross a region excluded by hand, or that lie outside a limit drawn by hand, are left out.

## Coverage of the first wound region

The area of the cell-free zone follows the edge of the sheet. Cells that leave the sheet and enter the wound one by
one are not part of that edge, and the zone treats a textured patch that is cut off from the sheet as debris.
Coverage of the first wound region counts them: the zone of the baseline frame is carried along with the stage,
and in each frame the share of its mask cells whose texture exceeds the threshold of the zone is taken, on a
lightly smoothed texture map and before any rule about the shape of the zone. The share found in the baseline frame
itself, which is debris, is taken off, and the result is scaled so that the baseline reads 0 and a fully covered
region reads 100. A frame is used when at least half of the region is still in the field. This is the quantity that
plate imagers report as wound confluence (Schmidt et al. 2024). In a sheet that advances without shedding cells it
agrees with the percent closed.

## Outline corrections

Boxes drawn on the movie correct the outline. An excluded region is never part of the cell-free zone, in any frame,
and no new track starts in it. A limit is one box outside which no zone is accepted. Both are fixed in the image
and do not move with the stage. They are applied when the movie is tracked, and their coordinates, as shares of the
field, are part of the settings in the analysis record.

A wand selects by texture. The local texture energy that defines the zone is taken on a logarithmic scale, after a
floor at a tenth of the field median, and the selection is the 4-connected set of mask cells that are like the
clicked spot, whose level is read from the 5 x 5 cells around the click. The reach is the difference allowed on
that scale: 0.25, 0.5, 0.9 or 1.4, which are factors of about 1.3, 1.6, 2.5 and 4. The automatic setting uses 0.5
for wand − and 0.9 for wand +.

- Wand − takes cells within the reach of the median level, above or below it, in the frame that was clicked. The
  selection is removed from the zone in every frame and no new track starts in it.
- Wand + takes cells up to the reach above the 20th percentile of the neighborhood, starts from its smoothest
  cell, and closes enclosed holes smaller than 0.4% of the field, so that specks of debris on bare substrate do
  not break the selection. The selection is grown again in each frame from the same point and joined to the zone.
  It stops for good at the first frame in which the level around the point reaches the threshold of the zone,
  which is read as cells having arrived there.

A movie with any correction is tracked twice, once with the automatic outline alone and once with the
corrections, and both results are kept. The Outline switch in the Comparison view selects which one the charts,
statistics and exports use. The two are compared, measure by measure, as the difference (corrected minus automatic)
against the mean of the two (Bland and Altman 1986): the bias is the mean difference, its 95% interval comes from
the t distribution, and the limits of agreement are the bias ± 1.96 standard deviations of the differences. The
limits are given for three or more corrected movies. The comparison describes how far a correction moves a
measure; neither outline is a reference standard.

## Manual outline

A manual outline is a reference drawn by a person and is kept apart from the corrections above, in which the
detector still draws the outline. The user traces the cell-free area on chosen frames as one or more closed
polygons, stored as points in shares of the field. Each point is a handle laid by one click, and a handle can be
moved afterwards. No texture measure is used, and no outline is carried over or
interpolated between frames: a frame without an outline does not enter the manual analysis. A frame can be marked
as closed, which records a cell-free area of zero. The tracks and the automatic outline are hidden during tracing
by default.

The polygons of a frame are filled on the grid of the automatic mask (cells of 4 pixels) by the even-odd rule at
the cell centers. On each traced frame the manual and the automatic mask are compared by the Dice coefficient,
twice the shared area divided by the sum of the two areas (Dice 1945), and by the cell-free area as a share of the
field. The differences in area are set against the means of the two with the bias and the limits of agreement
(Bland and Altman 1986), with one point per traced frame; frames of one movie are not independent, so these limits
describe the traced frames and are not an interval for a new movie.

For the closure measures, both outlines are reduced to the traced frames and analyzed in the same way as a series of
photos: closure rate, front speed per edge from the mean width, percent closed at the last traced
frame, mean closure, and time to half closure. Both therefore rest on the same time points, and the automatic
values can differ from those of the full movie. Across movies the two are compared by the bias, its 95% interval
and the limits of agreement, which need three movies. Measures that depend on tracks are not part of the manual
analysis.

## Stage drift

Drift is estimated at each frame step from debris fixed to the substrate inside the cell-free zone, as the
median displacement of at least 15 such points, and removed from every track. This reference does not absorb the
motion of the cell sheet, as registration of the whole image does (Milde et al. 2012).

Points fixed to the substrate share one displacement, so the spread of the reference displacements in a step
is a test of the reference itself. A step is given no estimate when the median absolute deviation of its
reference displacements exceeds 0.75 pixels and a tenth of the shift, which happens in a clean wound where
little but image noise is left to track. A frame step with fewer than 15 reference points, or with points that fail this test, has no substrate
estimate. Two rules then apply. If the whole field shifts by more than 8 pixels in that step, and by more than
four times its usual shift, the step is a stage jump and the whole-field median is removed. Otherwise, in a
wound that spans the field, the median displacement of the cell sheets along the wound is removed in that
direction only: a wound closes across its axis, so net motion along it is attributed to the stage. The
component across the wound is not corrected. A step that neither rule covers is left uncorrected. A stage jump is marked whichever estimate removes it, and the step is left out of the curves and maps over time. Every case is flagged in the summary, the
quality-control panel, the per-frame table and the methods paragraph. Correcting such steps with the median
motion of the whole field is available as an option. It is off by default because, on a closing wound, the two
sheets move toward each other and the whole-field median is not the stage motion.

## Track-level measures

| Measure | Definition |
|---|---|
| Speed | Path length divided by duration, per track; the movie value is the median over tracks. |
| Directionality | Net displacement divided by path length; 1 is a straight path. |
| Velocity toward the wound | The component of velocity directed at the nearest cell-free area; negative means retreat. |
| Heading | The direction of the net displacement, in image orientation. |
| MSD exponent | The slope of mean squared displacement against lag on logarithmic axes; 1 is a random walk and 2 is straight-line motion. |

Tracks shorter than a set number of frames (6 by default) are excluded.

## Collective measures

- **Order parameter:** the length of the mean unit heading vector in each frame, from 0 (random headings) to 1
  (all aligned) (Vicsek et al. 1995). The movie value is the median over frames.
- **Velocity correlation length:** the separation at which the correlation of velocity fluctuations between pairs
  of tracks falls to 1/e (Petitjean et al. 2010).
- **Mean velocity field:** velocity averaged over the movie on a grid.
- **Sheet expansion rate:** the median divergence of the mean velocity field over grid cells that lie outside the
  zone of the baseline frame, by central differences, in percent of area per hour. A sheet that advances by
  spreading or by cell division gains area; a sheet that moves as a block does not. The measure does not tell
  spreading from division, and closure in a scratch assay reflects both as well as migration (Jonkman et al. 2014).

## Distance from the wound edge

Motion is averaged in bands at fixed distances behind the wound edge (12 bands of 40 analyzed pixels).

- **Profiles by distance:** wound-directed velocity, speed and directionality in each band, averaged over the
  frames in which the wound is open. The profile can be limited to the first hours of each movie.
- **Response depth:** the distance at which wound-directed velocity falls to half its value at the edge. It is
  undefined when the velocity has not fallen that far within the bands.
- **Maps by distance and time:** the band averages in each frame, in the manner of the velocity magnitude maps of
  Zaritsky et al. (2012). After the last frame with a cell-free zone, distance is measured from where that zone
  was.

- **Spread of directed motion:** in each band, motion counts as directed at the wound when the mean wound-directed
  velocity is at least 0.2588 of the mean speed, which corresponds to a heading within 75° of the wound, the
  threshold of Zhang et al. (2017). The onset in a band is the first of three consecutive frames above it. The
  distance of each band is fitted against its onset time by least squares, and the slope is the speed at which
  directed motion spreads into the sheet. It is reported when at least four bands have an onset, the onsets span
  more than two frames, the slope is positive and R² is at least 0.5. Zhang et al. followed the far end of the
  directed region frame by frame on a velocity field; the onset per band is used here because it does not depend
  on a run length in grid units.

## Healing phases

Following Zaritsky et al. (2012), healing is divided into phase 1, from the first in-focus frame to first
contact between the opposing wound edges; phase 2, from first contact to closure; and phase 3, after closure.

**First contact** is the first frame, confirmed by the next frame with a zone, in which the cell-free zone is
interrupted over at least 3% of its long axis. It is defined only when the first zone spans the field as a
strip. A zone that thins evenly along its whole length fragments shortly before it disappears, so first contact
then falls within a few frames of closure.

Speed and wound-directed velocity are averaged within each phase in each distance band, with every step weighted
equally and at least 30 steps per band.

For the 11 DA3 movies of Zaritsky et al. (2012), the first-contact frame found by the tool lies 0 to 6 frames
before the value annotated by the authors (`benchmark/real_data/da3_trace_per_movie.csv`).

## Display of images

Two steps change how an image is shown and exported, and neither enters the tracking or any measure.

- **Even illumination.** The image is averaged in blocks of 16 pixels, and the block image is smoothed three times
  with a box filter that reaches a tenth of the shorter side of the block image to each side. Three passes of a
  box filter approximate a Gaussian low-pass, so the result holds only the broad variation of brightness. The
  image is divided by this low-pass copy, interpolated back to full size, and multiplied by the mean brightness;
  the divisor is kept above a quarter of the mean. This is the same operation as suppressing the lowest spatial
  frequencies in a Fourier transform, done in image space, which avoids ringing at the border of the field.
- **Contrast.** Gray values are stretched between the 0.5th and 99.8th percentile of the first and last image of a
  movie, and a gamma brings the median to 32% of the range (50% with the brighter setting), with the gamma kept at
  or above 0.5 (0.35). One table serves all frames of a movie.

Both can be switched off in the Movie view, and the methods paragraph that the tool writes states which were in
use. Structures of intermediate size, such as a streak across a quarter of the field, are reduced and not removed,
because a narrower filter would also flatten the difference between the cell sheet and the wound.

## Statistics

Each replicate unit contributes one value: a movie, or an experiment as the mean of its movies. Tracks within a
movie are never treated as replicates; single-track plots show the distributions with the replicate values on
top (Lord et al. 2020).

- One-way ANOVA with Tukey-Kramer pairwise comparisons (Kramer 1956).
- Kruskal-Wallis (Kruskal and Wallis 1952) with Dunn's pairwise comparisons (Dunn 1964), Holm adjusted
  (Holm 1979).
- A permutation test, exact where the number of arrangements allows.

### Paired by experiment

When two or more named experiments each hold every condition, the conditions are also compared within
experiments. Each experiment gives one value per condition, the mean of its movies. A two-way analysis of variance
without interaction removes the differences between experiments, and each pair of conditions is compared by a
paired t test on the within-experiment differences, with a 95% interval and Holm adjustment across the pairs
(Lord et al. 2020 for the design). In the plot of single tracks, the shape of each movie's mark shows its
experiment.

### Effect sizes and their intervals

For each pair of conditions the tool reports the difference of means with a 95% Welch interval (Welch 1947), which
allows unequal variances and is not adjusted for the number of pairs. It also reports Hedges g, the difference in
pooled standard deviations with the small-sample correction (Hedges 1981); its interval uses the large-sample
standard error of g and is approximate with few replicates. With the rank test the tool reports Cliff's delta, the
share of pairs of replicates in which the second condition exceeds the first minus the share in which the first
exceeds the second (Cliff 1993). Across conditions the effect size is eta squared, the share of the variation
between replicates that lies between conditions, or epsilon squared, H / (N - 1), for the rank test.

### Adjustment across measures

The table of every measure tests each one with the chosen test and adjusts the p values for the number of measures
tested with Holm's procedure (Holm 1979). The measures are correlated, which makes this adjustment conservative.
The p value shown for the selected measure alone is not adjusted in this way.

### Design checks

The tool states when no experiment is named, or when all movies carry one experiment name; the movies are then
replicates within one experiment and the tests speak for that experiment. It also compares the cell-free area in
the first measured frame, as a share of the field, between conditions with a one-way ANOVA, and it flags the
comparison when p is below 0.05 or the condition means differ by more than a quarter. Closure in percent and the
time to half closure depend on the starting width; front speed per edge and the track measures do not.

### Sensitivity to the settings

`benchmark/sensitivity.js` tracks each movie with the default settings and with one setting changed at a time
(point spacing, window size, forward-backward tolerance, zone sensitivity and shortest track), and writes every
movie-level measure under each setting.

### Principal components

The Comparison view places the movies on the principal components of the movie-level measures (Pearson 1901;
Hotelling 1933). A measure enters if every tracked movie has a value for it and the values vary; the others are
named as left out. Each measure is centered and divided by its sample standard deviation, so the components are
those of the correlation matrix, found by Jacobi rotations. The charts give the score of each movie on the first
two components, the share of the total variance that each holds, and the loading of each measure as its
correlation with the component. The sign of a component is arbitrary and is set so that its largest loading is
positive. Several measures describe the same process (closure rate, front speed and the share closed, for
example), so the first component often reflects that shared process. The analysis describes the movies in hand
and tests nothing; with few movies the components change when one movie is added or removed.

## Rules for comparison figures

- A condition mean over time or distance is drawn only where more than half of the condition's movies have a
  value, and a curve is never extended beyond its own data.
- Maps of the same measure share one color scale and one time axis across conditions. Charts of the same measure
  across distance ranges or healing phases have identical axes. Heading plots use one radial scale.
- Figure-panel columns span from the start until the last of the shown wounds closes.
- The default representative movie of a condition is the one nearest the condition's median on the first of
  these that differs among its movies: final closure, time to half closure, time to closure, closure rate.

## Validation

`benchmark/` builds synthetic scratch-assay movies with exact ground truth from a real frame and scores the
tracker, the drift correction, the nuclear linking and the static mode. Its README states the
limits of that benchmark. `benchmark/real_data/` holds results on public movies.

**Outline against manual annotation.** BBBC019 (Zaritsky et al. 2013) holds 54 DIC images of wounded DA3 sheets
(set SN15) with manual outlines. Each image was outlined in the static mode with the default settings, and the
cell-free zone was compared with the manual one. The median Dice coefficient was 0.937 (quartiles 0.848 and 0.970)
and the median pixel accuracy 0.977. On the same images and by the same measure, the masks distributed with the
benchmark gave a median Dice of 0.911 for MultiCellSeg, 0.856 for TScratch and 0.838 for the method named Topman in
the benchmark; a second manual annotation of 10 of the images gave 0.954. In 5 images the Dice was below 0.5. In two of them
no zone was found, with 3% and 4% of the field cell-free, and in the other three the zone took in smooth cells
beside a wound that was nearly closed (3% to 8% of the field). These are single images, so the rules that follow a
zone through a movie do not apply to them. `benchmark/outline_masks.js` writes the masks, and the per-image values
are in `benchmark/real_data/bbbc019_sn15_outline_per_image.csv`.

## Records and exchange

The analysis record (JSON) holds, for every movie, the settings, the calibration, the values and the quality
control, together with the page settings and a description of the experiment. The description has the fields of
the minimum information about a cell migration experiment, MIACME 1.1 (Gonzalez-Beltran et al. 2020): cells, assay,
substrate, medium, treatments, proliferation control, microscope and environment, as free text; pixel size, frame
interval and frame count are taken from the movies. A record or a session file can be applied to the page, which
sets the settings and the description for a new analysis.

Tracks can be written in the biotracks layout of the same standard: a tabular data package of three tables,
objects (one row per position, with frame and coordinates), links (the objects of each link) and tracks (the links
of each track), with a JSON descriptor. A track here has one link, since patches neither divide nor merge.
Coordinates have the stage drift removed. The descriptor states that label-free tracks follow texture patches and
not single cells.

## References

- Bland JM, Altman DG. Statistical methods for assessing agreement between two methods of clinical measurement. Lancet. 1986;327(8476):307-310. doi:10.1016/S0140-6736(86)90837-8
- Bobadilla AVP, Arévalo J, Sarró E, Byrne HM, Maini PK, Carraro T, Balocco S, Meseguer A, Alarcón T. In vitro cell migration quantification method for scratch assays. J R Soc Interface. 2019;16(151):20180709. doi:10.1098/rsif.2018.0709
- Bouguet JY. Pyramidal implementation of the Lucas Kanade feature tracker: description of the algorithm. Intel Corporation, Microprocessor Research Labs; 2001.
- Cliff N. Dominance statistics: ordinal analyses to answer ordinal questions. Psychol Bull. 1993;114(3):494-509. doi:10.1037/0033-2909.114.3.494
- Dice LR. Measures of the amount of ecologic association between species. Ecology. 1945;26(3):297-302. doi:10.2307/1932409
- Dunn OJ. Multiple comparisons using rank sums. Technometrics. 1964;6(3):241-252. doi:10.1080/00401706.1964.10490181
- Gonzalez-Beltran AN, Masuzzo P, Ampe C, Bakker GJ, Besson S, Eibl RH, et al. Community standards for open cell migration data. GigaScience. 2020;9(5):giaa041. doi:10.1093/gigascience/giaa041
- Hedges LV. Distribution theory for Glass's estimator of effect size and related estimators. J Educ Stat. 1981;6(2):107-128. doi:10.3102/10769986006002107
- Holm S. A simple sequentially rejective multiple test procedure. Scand J Stat. 1979;6(2):65-70.
- Hotelling H. Analysis of a complex of statistical variables into principal components. J Educ Psychol. 1933;24(6):417-441. doi:10.1037/h0071325
- Hurvich CM, Tsai CL. Regression and time series model selection in small samples. Biometrika. 1989;76(2):297-307. doi:10.1093/biomet/76.2.297
- Jonkman JEN, Cathcart JA, Xu F, Bartolini ME, Amon JE, Stevens KM, Colarusso P. An introduction to the wound healing assay using live-cell microscopy. Cell Adh Migr. 2014;8(5):440-451. doi:10.4161/cam.36224
- Kalal Z, Mikolajczyk K, Matas J. Forward-backward error: automatic detection of tracking failures. 20th International Conference on Pattern Recognition. 2010:2756-2759. doi:10.1109/ICPR.2010.675
- Kramer CY. Extension of multiple range tests to group means with unequal numbers of replications. Biometrics. 1956;12(3):307. doi:10.2307/3001469
- Kruskal WH, Wallis WA. Use of ranks in one-criterion variance analysis. J Am Stat Assoc. 1952;47(260):583-621. doi:10.1080/01621459.1952.10483441
- Lord SJ, Velle KB, Mullins RD, Fritz-Laylin LK. SuperPlots: communicating reproducibility and variability in cell biology. J Cell Biol. 2020;219(6):e202001064. doi:10.1083/jcb.202001064
- Lucas BD, Kanade T. An iterative image registration technique with an application to stereo vision. Proceedings of the 7th International Joint Conference on Artificial Intelligence. 1981:674-679.
- Milde F, Franco D, Ferrari A, Kurtcuoglu V, Poulikakos D, Koumoutsakos P. Cell Image Velocimetry (CIV): boosting the automated quantification of cell migration in wound healing assays. Integr Biol. 2012;4(11):1437-1447. doi:10.1039/c2ib20113e
- Otsu N. A threshold selection method from gray-level histograms. IEEE Trans Syst Man Cybern. 1979;9(1):62-66. doi:10.1109/TSMC.1979.4310076
- Pearson K. On lines and planes of closest fit to systems of points in space. Philos Mag. 1901;2(11):559-572. doi:10.1080/14786440109462720
- Petitjean L, Reffay M, Grasland-Mongrain E, Poujade M, Ladoux B, Buguin A, Silberzan P. Velocity fields in a collectively migrating epithelium. Biophys J. 2010;98(9):1790-1800. doi:10.1016/j.bpj.2010.01.030
- Schmidt K, Lerm D, Schmidt A, Dickel N, Fiedler J, Thum T, Kunz M. Automated high-throughput live cell monitoring of scratch wound closure. Biomed Eng Comput Biol. 2024;15:11795972241295619. doi:10.1177/11795972241295619
- Sen PK. Estimates of the regression coefficient based on Kendall’s tau. J Am Stat Assoc. 1968;63(324):1379-1389. doi:10.1080/01621459.1968.10480934
- Shi J, Tomasi C. Good features to track. Proceedings of the IEEE Conference on Computer Vision and Pattern Recognition. 1994:593-600. doi:10.1109/CVPR.1994.323794
- Vicsek T, Czirók A, Ben-Jacob E, Cohen I, Shochet O. Novel type of phase transition in a system of self-driven particles. Phys Rev Lett. 1995;75(6):1226-1229. doi:10.1103/PhysRevLett.75.1226
- Welch BL. The generalization of 'Student's' problem when several different population variances are involved. Biometrika. 1947;34(1-2):28-35. doi:10.1093/biomet/34.1-2.28
- Zaritsky A, Manor N, Wolf L, Ben-Jacob E, Tsarfaty I. Benchmark for multi-cellular segmentation of bright field microscopy images. BMC Bioinformatics. 2013;14:319. doi:10.1186/1471-2105-14-319
- Zaritsky A, Natan S, Ben-Jacob E, Tsarfaty I. Emergence of HGF/SF-induced coordinated cellular motility. PLoS ONE. 2012;7(9):e44671. doi:10.1371/journal.pone.0044671
- Zhang Y, Xu G, Lee RM, Zhu Z, Wu J, Liao S, Zhang G, Sun Y, Mogilner A, Losert W, Pan T, Lin F, Xu Z, Zhao M. Collective cell migration has distinct directionality and speed dynamics. Cell Mol Life Sci. 2017;74(20):3841-3850. doi:10.1007/s00018-017-2553-6

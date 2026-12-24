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
and Tsai 1989). **Time to half closure** is read from the data, or from the fitted curve when the movie ends
first.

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

## Distance from the wound edge

Motion is averaged in bands at fixed distances behind the wound edge (12 bands of 40 analyzed pixels).

- **Profiles by distance:** wound-directed velocity, speed and directionality in each band, averaged over the
  frames in which the wound is open. The profile can be limited to the first hours of each movie.
- **Response depth:** the distance at which wound-directed velocity falls to half its value at the edge. It is
  undefined when the velocity has not fallen that far within the bands.
- **Maps by distance and time:** the band averages in each frame, in the manner of the velocity magnitude maps of
  Zaritsky et al. (2012). After the last frame with a cell-free zone, distance is measured from where that zone
  was.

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

## References

- Bouguet JY. Pyramidal implementation of the Lucas Kanade feature tracker: description of the algorithm. Intel Corporation, Microprocessor Research Labs; 2001.
- Cliff N. Dominance statistics: ordinal analyses to answer ordinal questions. Psychol Bull. 1993;114(3):494-509. doi:10.1037/0033-2909.114.3.494
- Dunn OJ. Multiple comparisons using rank sums. Technometrics. 1964;6(3):241-252. doi:10.1080/00401706.1964.10490181
- Hedges LV. Distribution theory for Glass's estimator of effect size and related estimators. J Educ Stat. 1981;6(2):107-128. doi:10.3102/10769986006002107
- Holm S. A simple sequentially rejective multiple test procedure. Scand J Stat. 1979;6(2):65-70.
- Hotelling H. Analysis of a complex of statistical variables into principal components. J Educ Psychol. 1933;24(6):417-441. doi:10.1037/h0071325
- Hurvich CM, Tsai CL. Regression and time series model selection in small samples. Biometrika. 1989;76(2):297-307. doi:10.1093/biomet/76.2.297
- Kalal Z, Mikolajczyk K, Matas J. Forward-backward error: automatic detection of tracking failures. 20th International Conference on Pattern Recognition. 2010:2756-2759. doi:10.1109/ICPR.2010.675
- Kramer CY. Extension of multiple range tests to group means with unequal numbers of replications. Biometrics. 1956;12(3):307. doi:10.2307/3001469
- Kruskal WH, Wallis WA. Use of ranks in one-criterion variance analysis. J Am Stat Assoc. 1952;47(260):583-621. doi:10.1080/01621459.1952.10483441
- Lord SJ, Velle KB, Mullins RD, Fritz-Laylin LK. SuperPlots: communicating reproducibility and variability in cell biology. J Cell Biol. 2020;219(6):e202001064. doi:10.1083/jcb.202001064
- Lucas BD, Kanade T. An iterative image registration technique with an application to stereo vision. Proceedings of the 7th International Joint Conference on Artificial Intelligence. 1981:674-679.
- Milde F, Franco D, Ferrari A, Kurtcuoglu V, Poulikakos D, Koumoutsakos P. Cell Image Velocimetry (CIV): boosting the automated quantification of cell migration in wound healing assays. Integr Biol. 2012;4(11):1437-1447. doi:10.1039/c2ib20113e
- Otsu N. A threshold selection method from gray-level histograms. IEEE Trans Syst Man Cybern. 1979;9(1):62-66. doi:10.1109/TSMC.1979.4310076
- Pearson K. On lines and planes of closest fit to systems of points in space. Philos Mag. 1901;2(11):559-572. doi:10.1080/14786440109462720
- Petitjean L, Reffay M, Grasland-Mongrain E, Poujade M, Ladoux B, Buguin A, Silberzan P. Velocity fields in a collectively migrating epithelium. Biophys J. 2010;98(9):1790-1800. doi:10.1016/j.bpj.2010.01.030
- Sen PK. Estimates of the regression coefficient based on Kendall’s tau. J Am Stat Assoc. 1968;63(324):1379-1389. doi:10.1080/01621459.1968.10480934
- Shi J, Tomasi C. Good features to track. Proceedings of the IEEE Conference on Computer Vision and Pattern Recognition. 1994:593-600. doi:10.1109/CVPR.1994.323794
- Vicsek T, Czirók A, Ben-Jacob E, Cohen I, Shochet O. Novel type of phase transition in a system of self-driven particles. Phys Rev Lett. 1995;75(6):1226-1229. doi:10.1103/PhysRevLett.75.1226
- Welch BL. The generalization of 'Student's' problem when several different population variances are involved. Biometrika. 1947;34(1-2):28-35. doi:10.1093/biomet/34.1-2.28
- Zaritsky A, Natan S, Ben-Jacob E, Tsarfaty I. Emergence of HGF/SF-induced coordinated cellular motility. PLoS ONE. 2012;7(9):e44671. doi:10.1371/journal.pone.0044671

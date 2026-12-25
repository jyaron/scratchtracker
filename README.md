# ScratchTracker

Label-free tracking of collective cell migration in scratch and wound-healing time-lapse movies.
ScratchTracker runs in a web browser with no installation and no upload, or from the command line with the same code.

**Use it now:** [scratchtracker.org](https://scratchtracker.org)

Developed by the Yaron Lab at Arizona State University.

## What it does

- Tracks cell motion in phase-contrast or bright-field movies without segmenting cells, by following texture
  patches with pyramidal Lucas-Kanade optical flow and a forward-backward check.
- Outlines the cell-free zone in every frame and reports wound closure, closure rate, front speed, time to half
  closure, time to first contact between the wound edges and time to closure.
- Reads each wound edge line by line: local front speeds in windows along the edge, edge roughness, and the width
  of the wound with its variation. Reports coverage of the first wound region, which counts single cells that enter
  the wound, and the mean closure over the movie.
- Lets the automatic outline be corrected with wand clicks that remove or add an area of like texture and boxes
  that exclude a region or limit the zone, keeps the automatic and the corrected analysis side by side, and
  reports their agreement.
- Takes a manual outline traced frame by frame as an independent reference, and reports its overlap and agreement
  with the automatic outline on the traced frames.
- Corrects stage drift using debris fixed to the substrate inside the cell-free zone.
- Reports per-track speed, directionality, heading and velocity toward the wound; per-frame speed and order
  parameter; velocity correlation length; the mean squared displacement exponent; a mean velocity field; and maps
  of motion by distance from the wound edge and time.
- Optionally tracks nuclei from a fluorescent nuclear marker, alone or beside a label-free channel.
- Analyzes static photo series, with a few time points and no tracking.
- Compares conditions across movies with one value per movie or per experiment: one-way ANOVA with Tukey-Kramer,
  Kruskal-Wallis with Dunn-Holm, or an exact permutation test; and within experiments, by paired tests, when each
  experiment holds every condition.
- Writes an analysis record with the settings and a description of the experiment (MIACME fields), which can be
  applied to new movies, and tracks as objects, links and tracks tables (biotracks layout).
- Exports figures (PNG, SVG), assembled multi-panel figures on shared axes, a lettered figure arranged in a live preview, the numbers
  behind every chart (CSV), tables laid out for GraphPad Prism, overlay movies (MP4, GIF), multi-panel still
  figures, a methods paragraph and a session file.

Files are processed in the browser tab and never leave the computer. The page makes no network request.

## Quick start

**In the browser.** Open [scratchtracker.org](https://scratchtracker.org), drop one or more movies on the Movies
panel, enter the pixel size and frame interval, and press **Track all movies**. The step-by-step
[user guide](docs/GUIDE.md) covers conditions, comparisons and exports. With no movie at hand, choose **Load the
example movies** in the Movies panel.

**Offline.** Download `scratchtracker.html` from this repository and double-click it. It is one self-contained file
that runs from disk.

**Command line.** Requires Node.js 18 or later and nothing else.

    node cli.js movie.tif --um 0.65 --dt 20 --out results
    node cli.js two_channel.tif --nuc-channel 1 --out results
    node cli.js photos.tif --static --times 0,6,12,24 --out results

## Input

- Animated GIF; TIFF stacks at 8, 16 or 32 bit, including two-channel ImageJ hyperstacks and OME-TIFF;
  uncompressed, JPEG or PNG AVI; numbered image sequences (TIFF, PNG, JPEG, BMP).
- A folder of image sequences: every folder of numbered images becomes one movie, named after its folder.
- MOV, MP4, M4V and WebM video, read through the browser's own decoder. Compressed video loses fine texture, so a
  TIFF stack is the better input when one exists.
- Pixel size and frame interval are read from ImageJ or OME metadata when present.
- Vendor formats (ND2, CZI, LIF) are not read; export them to TIFF from Fiji.

## Documentation

| Document | Contents |
|---|---|
| [User guide](docs/GUIDE.md) | Loading movies, calibration, conditions, the Movie and Comparison views, figures and exports |
| [Methods](docs/METHODS.md) | How each measure is computed, the rules applied, and the published sources |
| [Changelog](CHANGELOG.md) | Changes by version |
| [Roadmap](ROADMAP.md) | Features under consideration |
| [Benchmark](benchmark/README.md) | Synthetic movies with exact ground truth and the scripts that score the tool |
| `wiki/` | Source pages of the GitHub wiki, copied to the wiki by the workflow in `.github/workflows/wiki.yml` |

## Tests

    npm test            # 18 tests of the analysis code (Node.js only)
    npm run test:ui     # drives the built page in a browser

The browser test needs Python 3 with Playwright, Pillow and NumPy. Set `BROWSER` to `firefox` or `webkit` for the
other engines. In WebKit the page must be served over HTTP to read loose image files.

## Repository layout

| File | Role |
|---|---|
| `index.html` | The interface. Served at scratchtracker.org. |
| `tracker.js` | Decoders, optical flow, cell-free zone, drift, nuclei. Web Worker in the page; module in Node. |
| `metrics.js` | Measures, quality control, unit conversion, CSV writers. |
| `stats.js` | ANOVA, Tukey-Kramer, Kruskal-Wallis, Dunn-Holm, permutation tests, effect sizes, principal components. |
| `cli.js` | Command-line runner. |
| `build.js` | Builds `scratchtracker.html`, the single-file version. Run `node build.js` after changing a source file. |
| `scratchtracker.html` | Single-file build for offline use. |
| `utif.js`, `pako.min.js` | Third-party TIFF and inflate libraries (MIT; see `THIRD_PARTY.md`). |
| `tests/` | Unit tests and the browser test. |
| `benchmark/` | Synthetic benchmark, sensitivity script and results on public movies. |
| `example/` | The eight example movies that the page loads (CC BY 4.0). |

Browsers refuse to load the analysis script of `index.html` from disk, so the split version must be served, for
example with `python3 -m http.server`. The single-file build has no such limit.

## Limits

Texture patches follow the cell beneath them but are not segmented cells: they give no cell count and detect no
divisions. The drift reference assumes debris in the cell-free zone is fixed to the substrate and needs an open
zone in view; frame steps without enough reference points are left uncorrected and flagged. The statistics treat
each movie or experiment as one replicate; tracks within a movie are never used as replicates.

## Citing

A manuscript describing ScratchTracker is in preparation, and a preprint will be posted before submission. Until
then, please cite the software by name, version and web address, using the metadata in
[`CITATION.cff`](CITATION.cff). GitHub shows a "Cite this repository" button built from that file. This section
will be updated with the preprint when it is posted.

## License

ScratchTracker is released under the GNU General Public License, version 3 or any later version
(GPL-3.0-or-later). The text is in [`LICENSE`](LICENSE). UTIF.js and pako are included under the MIT license
(`THIRD_PARTY.md`). The example movies in `example/`, recorded by Rushil Kolipaka in
the Yaron Lab, are under the Creative Commons Attribution 4.0 International license (CC BY 4.0); see
`example/README.md`.

## Contact

Questions and bug reports: please open an [issue](https://github.com/jyaron/scratchtracker/issues).

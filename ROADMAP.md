# Roadmap

The items below are under consideration and are re-evaluated as the needs of users change. None is implemented.

## Motion and mechanics
- Strain rate, vorticity and swirl size from the patch tracks; a map of divergence (the movie-level value is in the tool)
- Non-affine rearrangement (D2min) as a jamming measure

## Wound edge
- Finger count and leader-cell positions
- A second annotator for manual outlines, to set the tool's agreement against the agreement between two people
- Editing the points of a traced shape (a shape is redrawn at present)
- Outline corrections from the command line (the page applies them; the command-line program does not yet)

## Reporters and labels
- Held back, code present: readouts from a reporter or signal channel (ΔF/F0, nuclear-to-cytoplasmic ratio,
  responding cells, signal by distance and time, signal wave speed, lead or lag against speed, and a signal-only
  mode for cells that stay put). They are checked on synthetic recordings only. They are switched off until they
  are validated on real recordings; `?signal=1` in the page address and `--experimental-signal` on the command
  line switch them on.
- FUCCI phase by distance from the edge; mitosis and division detection
- Viability dyes: dead-cell counts over time and position
- Two labeled populations tracked separately in one sheet
- Membrane or junction markers: cell area, aspect ratio, shape index; Voronoi estimates from nuclei
- Bleaching correction for signal channels
- Cell-density profiles from nuclei, to separate diffusivity from proliferation in a Fisher-KPP fit

## Assays and scale
- Plate-map manifests, dose-response fitting and EC50
- Models with experiments, wells and fields as nested levels
- Track exchange in GEFF, once a reader exists outside Python and Java
- Chemotaxis with a user-set reference direction; circular wounds and expanding islands as named modes
- Registration of overlapping static photos to a shared field

## Input
- Video decoding in the command-line runner
- ND2, CZI and LIF readers
- Pairing separate files as channels

## Segmentation
- Label-free cell segmentation in the browser

## Validation still needed on real data
- Outlines over time against manual outlines of a whole movie (BBBC019 gives single images)
- A cell line that enters the wound as single cells, to test coverage of the first wound region against closure
- Zaritsky 2015 wound-healing set (replicates across conditions)
- LFCT and Vasinkova 2025 (label-free plus nuclear channel)
- Cellocity known-translation set (drift)
- A wound movie with an ERK or calcium reporter (signal channel); candidates: SSBD 10.24631/ssbd.repos.2024.03.342, Dryad 10.5061/dryad.mn8cs
- A public endpoint photo series (static mode)

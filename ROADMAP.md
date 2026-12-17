# Roadmap

The items below are under consideration and are re-evaluated as the needs of users change. None is implemented.

## Motion and mechanics
- Strain rate, divergence, vorticity and swirl size from the patch tracks
- Non-affine rearrangement (D2min) as a jamming measure
- Mobilization wave: speed at which movement onset spreads from the edge into the sheet

## Wound edge
- Front roughness, finger count and leader-cell positions

## Reporters and labels
- FUCCI phase by distance from the edge; mitosis and division detection
- Viability dyes: dead-cell counts over time and position
- Two labeled populations tracked separately in one sheet
- Membrane or junction markers: cell area, aspect ratio, shape index; Voronoi estimates from nuclei
- Bleaching correction for signal channels
- Cell-density profiles from nuclei, to separate diffusivity from proliferation in a Fisher-KPP fit

## Assays and scale
- Plate-map manifests, dose-response fitting and EC50
- Chemotaxis with a user-set reference direction; circular wounds and expanding islands as named modes
- Registration of overlapping static photos to a shared field

## Input
- Video decoding in the command-line runner
- ND2, CZI and LIF readers
- Pairing separate files as channels

## Segmentation
- Label-free cell segmentation in the browser

## Validation still needed on real data
- Zaritsky 2015 wound-healing set (replicates across conditions)
- LFCT and Vasinkova 2025 (label-free plus nuclear channel)
- Cellocity known-translation set (drift)
- A wound movie with an ERK or calcium reporter (signal channel); candidates: SSBD 10.24631/ssbd.repos.2024.03.342, Dryad 10.5061/dryad.mn8cs
- A public endpoint photo series (static mode)

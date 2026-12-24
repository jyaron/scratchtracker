# Measures

Full definitions and sources are in the
[methods document](https://github.com/jyaron/scratchtracker/blob/main/docs/METHODS.md).

## Wound closure

| Measure | Meaning |
|---|---|
| Wound closed | Reduction of the cell-free area relative to the first in-focus frame. |
| Closure rate | Robust slope of area against time up to closure, as a percentage of the initial area per hour. |
| Front speed per edge | Rate of area loss divided by twice the wound length. |
| Local front speed | Each edge is divided into windows along the wound; the edge position in each window is fitted by a line against time. The median over windows is reported, with the variation between them. |
| Edge roughness | Root-mean-square distance of an edge from a straight line fitted to it. |
| Starting width | Width of the wound in the first in-focus frame, with its variation along the wound. |
| First wound region covered | Share of the first cell-free zone that shows cell texture. It counts single cells that enter the wound ahead of the sheet. |
| Mean closure over the movie | Area under the percent-closed curve divided by its duration. |
| Time to half closure | Time at which half of the initial area is covered. Given as not reached when the recording ends first. |
| Time to first contact | First frame in which the opposing edges touch. |
| Time to closure | First frame from which the wound is counted as closed. |
| Closure curve shape | Constant rate, constant rate after a lag, or exponential, whichever describes the area curve best. |

A wound is counted as closed when no cell-free zone returns, or when the remaining area stays below a threshold
(10% of the start by default) and has stopped shrinking.

## Motion

| Measure | Meaning |
|---|---|
| Median speed | Path length over duration, median over tracks. |
| Directionality | Net displacement over path length. 1 is a straight path. |
| Velocity toward the wound | Component of velocity directed at the nearest cell-free area. |
| MSD exponent | 1 is a random walk; 2 is straight-line motion. |
| Order parameter | Alignment of headings. 0 is random; 1 is all aligned. |
| Velocity correlation length | Distance over which neighboring cells move together. |
| Response depth | Distance from the edge at which wound-directed velocity falls to half its value at the edge. |
| Spread of directed motion | Speed at which motion directed at the wound spreads from the edge into the sheet. Not reported when it cannot be resolved. |
| Sheet expansion rate | Divergence of the mean velocity field outside the first zone. An indicator of spreading or division; it does not tell them apart. |

## Healing phases

Phase 1 runs from the first in-focus frame to first contact, phase 2 from first contact to closure, and phase 3
after closure. With the Healing phases switch on, time plots and maps carry markers for first contact and closure,
and the comparison shows profiles by distance within each phase.

## What a track is

Each track follows a patch of cell texture. In a confluent sheet this follows the cell under the point, but tracks
are motion tracers: they give no cell count and detect no divisions.

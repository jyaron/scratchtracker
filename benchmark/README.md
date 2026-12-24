# Synthetic benchmark

`synth_generate.py` builds a scratch-assay movie with exact ground truth from one real phase-contrast frame.
The tissue is warped by a known smooth displacement field and composited over a static substrate layer, so
cells advance over debris that stays fixed. Stage drift (random walk), focus jitter, gain changes, camera noise
and an optional cell-scale flicker are added. With `"nuclei": true` it also renders a nuclear channel whose
nuclei are carried by the same field, with known identities.

- `evaluate.py` scores every track step against the true motion of the material point under it, and can swap
  the tool's drift estimate for whole-image registration (`{"register": "every"}` or `{"register": "civ"}`).
  The registration comparator is a reimplementation of the published rule, not the original CIV code.
- `evaluate_nuclei.py` scores nuclear tracking: recall, identity switches and complete tracks, with and
  without flow-guided linking, at increasing speed.
- `evaluate_signal.py` (for the signal readouts that are switched off in this release, see ROADMAP.md) renders a reporter channel in which a wave of activation leaves the wound edge at a
  known speed, as a whole-cell intensity reporter or a translocation reporter, and scores wave speed, responder
  fraction and peak response.
- `evaluate_static.py` turns a synthetic movie into a photo series with a re-positioned field, varied exposure
  and focus, and scores area, width, closure and front speed in static mode.
- `sensitivity.js` tracks movies with the default settings and with one setting changed at a time, and writes
  every movie-level measure under each setting (`node benchmark/sensitivity.js <outDir> <movie> ...`).
- `run_all.py` runs ten conditions on two base frames and writes `synthetic_validation_results.csv`.

    python3 synth_generate.py frames.npy out '{"T":30,"speed":2.0,"drift_sd":1.5,"noise_sd":3,"seed":1}'
    python3 evaluate.py out '{"drift":"auto"}'
    python3 run_all.py
    python3 evaluate_nuclei.py

`frames.npy` is a uint8 array (frames, height, width) of a real movie; it is not distributed here.
Requirements: Python 3 with numpy, scipy, opencv-python and tifffile; Node.js 18 or later.

Limit: the tissue texture is a warped copy of one frame, so cells do not change shape, divide or change
contrast, and nuclei move exactly with the texture. Errors here are a lower bound on errors in real movies.

## Outline against manual annotation

`outline_masks.js` outlines single photos in the static mode and writes one mask per photo:

    node benchmark/outline_masks.js <folder of TIFF images> <output folder>

It was run on the 54 DIC images of set SN15 of BBBC019 (Zaritsky et al. 2013, doi:10.1186/1471-2105-14-319;
https://bbbc.broadinstitute.org/BBBC019) with the default settings. The Dice coefficient and the pixel accuracy of
the cell-free zone against the manual outline are in `real_data/bbbc019_sn15_outline_per_image.csv`, beside the same
measures for the masks of TScratch, Topman and MultiCellSeg that the benchmark distributes, and
`real_data/bbbc019_sn15_outline_summary.csv` gives the medians. The images are not redistributed here.

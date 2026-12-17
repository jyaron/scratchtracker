# Results on public movies

The movies are from the wound-healing data of Zaritsky et al. (PLoS ONE 2012;7:e44671), deposited in GigaDB:
DA3 and MDCK monolayers with and without HGF/SF, 1.24 µm per pixel and 14.5 minutes per frame. The images are
not redistributed here.

| File | Contents |
|---|---|
| `da3_trace_per_movie.csv` | Every comparison measure for 11 DA3 movies (6 control, 5 with HGF/SF), computed under three rule sets: `nofb_m0101` (version 0.10.1 measures, no whole-field drift fallback), `nofb_m017` (current measures, no fallback) and `fb_m017` (current measures with the fallback on). `tContact` and `tClose` are the frames of first contact and closure. |
| `drift_modes_v0.12.0.txt` | Median speed of three other example stacks (not from the public deposit) under substrate-referenced, whole-field and no drift correction. |
| `results_v0.6.0.txt` | Comparison of the cell-free zone and of per-step displacements with the region masks and motion fields that ship with three of the movies (SN77_L8, DKWH7_L18, DKWH7_L19). |

The reference masks and motion fields are outputs of another algorithm, not manual annotation, so agreement with
them is a consistency check and not an accuracy figure. The zone settings of version 0.5.0 were chosen using those
three movies, so the zone figures in `results_v0.6.0.txt` are fitted and not held out.

Two images in the deposit could not be read (`SN29_L1/images/041.tif` and `SN29_L9/images/081.tif`); the tool
skips them.

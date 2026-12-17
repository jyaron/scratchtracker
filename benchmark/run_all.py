import json, subprocess, csv, sys
sys.path.insert(0, '.'); from evaluate import score
conds = [('clean', dict(drift_sd=0, noise_sd=0, focus=False), {}),
 ('standard', dict(), {}),
 ('standard, correction off', dict(), {'drift': 'none'}),
 ('standard, whole-field correction', dict(), {'drift': 'global'}),
 ('standard, whole-image registration every frame', dict(), {'register': 'every'}),
 ('standard, whole-image registration above 2.5 px (CIV rule)', dict(), {'register': 'civ'}),
 ('camera noise sd 10', dict(noise_sd=10), {}),
 ('static flicker sd 8', dict(flicker_sd=8), {}),
 ('fast, 5 px/frame', dict(speed=5.0, T=20), {}),
 ('large drift sd 4', dict(drift_sd=4.0), {})]
rows = []; made = {}
for bi, seed in ((0, 1), (30, 2)):
    for label, gen, par in conds:
        key = json.dumps([bi, gen], sort_keys=True)
        if key not in made:
            made[key] = 'm%02d' % len(made)
            subprocess.run(['python3', '-I', 'synth_generate.py', '../frames.npy', made[key], json.dumps(dict(gen, base_index=bi, seed=seed))], check=True, stdout=subprocess.DEVNULL)
        r = score(made[key], par); r = dict(condition=label, base_frame=bi, **r); rows.append(r); print(label, bi, r['step_err_median_px'], r['step_err_p95_px'], r['speed_bias_pct'], r['stage_drift_step_rmse_px'], flush=True)
with open('synthetic_validation_results.csv', 'w', newline='') as f:
    w = csv.DictWriter(f, fieldnames=list(rows[0])); w.writeheader(); w.writerows(rows)

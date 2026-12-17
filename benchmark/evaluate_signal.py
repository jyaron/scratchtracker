"""Score the signal-channel readout against synthetic ground truth (wave speed, peak response, responder fraction, N/C ratio change)."""
import numpy as np, json, subprocess, csv, os
rows = []
for kind, ws, reach in (('calcium', 6, 350), ('calcium', 12, 350), ('calcium', 20, 350), ('calcium', 12, 150), ('ratio', 12, 350)):
    name = 'sg_%s_%d_%d' % (kind, ws, reach)
    subprocess.run(['python3', '-I', 'synth_generate.py', '../frames.npy', name, json.dumps(dict(T=30, speed=2.0, nuclei=True, signal=kind, wave_speed=float(ws), sig_reach=float(reach), seed=5))], check=True, stdout=subprocess.DEVNULL)
    subprocess.run(['node', '../cli.js', name + '_3ch.tif', '--nuc-channel', '1', '--signal-channel', '2', '--signal-type', 'ratio' if kind == 'ratio' else 'intensity', '--um', '1', '--dt', '60', '--out', 'sigout'], check=True, stdout=subprocess.DEVNULL)
    s = json.load(open('sigout/%s_3ch_summary.json' % name))['signal']; tr = np.load(name + '_truth.npz')
    pos = tr['nucpos']; T, H, W = tr['shape']; inside = ((pos[..., 0] >= 20) & (pos[..., 0] < W - 20) & (pos[..., 1] >= 20) & (pos[..., 1] < H - 20)).all(0)
    true_resp = 100 * float((tr['sig_resp'] & (tr['sig_ta'] <= T - 1))[inside].mean())
    rows.append(dict(reporter=kind, true_wave_px_per_frame=ws, measured_wave_px_per_frame=s['wave_speed'], wave_fit_r2=s['wave_fit_r2'], true_responders_pct=round(true_resp, 1), measured_responders_pct=s['responders_pct'],
        true_peak=('dF/F0 up to 2.0' if kind == 'calcium' else 'N/C rises about 4.5-fold'), measured_median_peak=s['median_peak'], cells=s['tracks']))
    print(rows[-1], flush=True)
    for f in (name + '_3ch.tif', name + '_2ch.tif', name + '.tif', name + '.bin', name + '_nuc.bin'): os.remove(f)
with open('signal_validation_results.csv', 'w', newline='') as f:
    w = csv.DictWriter(f, fieldnames=list(rows[0])); w.writeheader(); w.writerows(rows)

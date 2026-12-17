"""Score the static photo-series mode: a few time points, each photographed with a different field position, exposure and focus."""
import numpy as np, json, subprocess, csv, cv2, tifffile
rows = []
for base, seed in ((0, 11), (30, 12)):
    name = 'st%d' % base
    subprocess.run(['python3', '-I', 'synth_generate.py', '../frames.npy', name, json.dumps(dict(T=30, speed=2.5, drift_sd=0, base_index=base, seed=seed, save_masks=True))], check=True, stdout=subprocess.DEVNULL)
    fr = tifffile.imread(name + '.tif'); gm = np.load(name + '_truth.npz')['gapmask']; T, H, W = fr.shape; rng = np.random.default_rng(seed)
    idx = [0, 4, 8, 14, 20, 29]; hours = [0, 4, 8, 14, 20, 29]; cw, ch = 1100, 820
    for label, vary in (('same field and exposure', False), ('re-positioned field, varied exposure and focus', True)):
        imgs, tA, tW = [], [], []
        for i in idx:
            ox, oy = (int(rng.integers(0, W - cw)), int(rng.integers(0, H - ch))) if vary else ((W - cw) // 2, (H - ch) // 2)
            im = fr[i, oy:oy + ch, ox:ox + cw].astype(np.float32); m = gm[i, oy:oy + ch, ox:ox + cw]
            if vary:
                yy, xx = np.mgrid[0:ch, 0:cw]; g = rng.uniform(0.75, 1.25); vg = 1 - rng.uniform(0.1, 0.3) * (((xx - cw * rng.uniform(0.3, 0.7)) / cw) ** 2 + ((yy - ch * rng.uniform(0.3, 0.7)) / ch) ** 2)
                im = cv2.GaussianBlur(im * g * vg, (0, 0), rng.uniform(0.5, 1.6)) + rng.normal(0, 3, im.shape)
            imgs.append(np.clip(im, 0, 255).astype(np.uint8)); tA.append(100 * m.mean()); tW.append(m.sum() / ch)
        tifffile.imwrite(name + '_photos.tif', np.array(imgs))
        subprocess.run(['node', '../cli.js', name + '_photos.tif', '--static', '--times', ','.join(map(str, hours)), '--out', 'stout'], check=True, stdout=subprocess.DEVNULL)
        est = list(csv.DictReader(open('stout/%s_photos_frame_summary.csv' % name))); s = json.load(open('stout/%s_photos_summary.json' % name))
        eA = np.array([float(r['cell_free_pct_of_field']) for r in est]); eW = np.array([float(r['mean_wound_width_px']) for r in est]); tA = np.array(tA); tW = np.array(tW)
        tslope = np.polyfit(hours, tW, 1)[0]
        rows.append(dict(base_frame=base, photos=label, time_points=len(idx), area_error_pct_points_mean=round(float(np.abs(eA - tA).mean()), 2), area_error_pct_points_max=round(float(np.abs(eA - tA).max()), 2),
            width_error_pct_mean=round(float((np.abs(eW - tW) / tW).mean() * 100), 2), true_closed_pct=round(float(100 * (1 - tA[-1] / tA[0])), 1), measured_closed_pct=round(s['values']['closed']['value'], 1),
            true_front_speed_px_per_h=round(float(-tslope / 2), 3), measured_front_speed_px_per_h=s['values']['front']['value'], best_model=s['closure_fit']['best_model']))
        print(rows[-1], flush=True)
with open('static_validation_results.csv', 'w', newline='') as f:
    w = csv.DictWriter(f, fieldnames=list(rows[0])); w.writeheader(); w.writerows(rows)

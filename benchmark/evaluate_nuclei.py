"""Score nuclear tracking against synthetic ground-truth identities."""
import numpy as np, json, sys, subprocess, csv
from scipy.spatial import cKDTree

def score(name, params):
    tr = np.load(name + '_truth.npz'); T, H, W = tr['shape']; pos = tr['nucpos']
    subprocess.run(['node', 'run_tracker.js', name + '.bin', str(T), str(H), str(W), json.dumps(params), name + '_nout.json', name + '_nuc.bin'], check=True)
    R = json.load(open(name + '_nout.json')); X = np.array(R['X']); Y = np.array(R['Y']); FL = np.array(R['FL']); t0 = np.array(R['t0']); ln = np.array(R['len']); kind = np.array(R['kind'])
    off = np.concatenate([[0], np.cumsum(ln)]); nuc = np.where(kind == 2)[0]
    inside = (pos[..., 0] >= 10) & (pos[..., 0] < W - 10) & (pos[..., 1] >= 10) & (pos[..., 1] < H - 10)
    trees = [cKDTree(pos[t]) for t in range(T)]
    links = switches = det = 0; owner = {}                       # owner[(truth id)] -> list of track ids per frame
    cover = np.full((T, pos.shape[1]), -1, int)
    for q in nuc:
        ids = []
        for k in range(ln[q]):
            t = t0[q] + k
            if FL[off[q] + k]: ids.append(-2); continue           # bridged position, not a detection
            d, j = trees[t].query([X[off[q] + k], Y[off[q] + k]])
            ids.append(j if d < 4 else -1)
            if d < 4: cover[t, j] = q; det += 1
        real = [i for i in ids if i != -2]
        for a, b in zip(real[:-1], real[1:]):
            if a >= 0 and b >= 0: links += 1; switches += a != b
    full = inside.all(0); complete = 0
    for j in np.where(full)[0]:
        c = cover[:, j]; v, n = np.unique(c[c >= 0], return_counts=True)
        if len(n) and n.max() >= 0.9 * T: complete += 1
    ndet = sum(R['nNuc'])
    return dict(movie=name, guided=params.get('nucGuide', True), true_nuclei=int(inside.sum() / T), recall_pct=round(100 * det / inside.sum(), 2),
        identity_switch_pct=round(100 * switches / max(1, links), 3), complete_tracks_pct=round(100 * complete / max(1, full.sum()), 1), nuclear_tracks=int(len(nuc)))

if __name__ == '__main__':
    rows = []
    for speed, T in ((2, 30), (5, 20), (8, 20), (12, 14)):
        name = 'n%02d' % speed
        subprocess.run(['python3', '-I', 'synth_generate.py', '../frames.npy', name, json.dumps(dict(T=T, speed=float(speed), nuclei=True, seed=3))], check=True, stdout=subprocess.DEVNULL)
        for guide in (True, False):
            r = dict(speed_px_per_frame=speed, **score(name, dict(useNuc=True, nucGuide=guide, maxDisp=max(25, 2.5 * speed)))); rows.append(r); print(r, flush=True)
    with open('nuclear_validation_results.csv', 'w', newline='') as f:
        w = csv.DictWriter(f, fieldnames=list(rows[0])); w.writeheader(); w.writerows(rows)

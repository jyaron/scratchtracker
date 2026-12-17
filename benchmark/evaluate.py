"""Score tracker output against the synthetic ground truth."""
import numpy as np, json, sys, subprocess, cv2, csv

def bil(f, x, y):
    H, W = f.shape; x = np.clip(x, 0, W - 1.001); y = np.clip(y, 0, H - 1.001)
    x0 = np.floor(x).astype(int); y0 = np.floor(y).astype(int); fx = x - x0; fy = y - y0
    return f[y0, x0] * (1 - fx) * (1 - fy) + f[y0, x0 + 1] * fx * (1 - fy) + f[y0 + 1, x0] * (1 - fx) * fy + f[y0 + 1, x0 + 1] * fx * fy

def advance(wx, wy, qx, qy, t):
    """True position at frame t+1 of the material point seen at (qx,qy) in frame t (drift-free coordinates)."""
    X = qx - t * bil(wx, qx, qy); Y = qy - t * bil(wy, qx, qy)
    nx, ny = qx.copy(), qy.copy()
    for _ in range(40): nx, ny = X + (t + 1) * bil(wx, nx, ny), Y + (t + 1) * bil(wy, nx, ny)
    return nx, ny, X, Y

def register(name, T, H, W, rule):
    """Whole-image registration as in earlier tools: normalized cross-correlation of the central 80% of the frame against the next frame.
    rule='every': shift applied at every step. rule='civ': applied only when the mean field velocity exceeds 2.5 px/frame (Milde 2012)."""
    F = np.fromfile(name + '.bin', np.uint8).reshape(T, H, W); out = np.zeros((T, 2)); m = 16
    y0, y1, x0, x1 = int(0.1 * H), int(0.9 * H), int(0.1 * W), int(0.9 * W)
    for t in range(T - 1):
        tpl = F[t, y0 + m:y1 - m, x0 + m:x1 - m]; r = cv2.matchTemplate(F[t + 1, y0:y1, x0:x1], tpl, cv2.TM_CCOEFF_NORMED)
        _, _, _, (px, py) = cv2.minMaxLoc(r)
        def sub(v, i, n):
            if 0 < i < n - 1:
                a, b, c = v[i - 1], v[i], v[i + 1]; d = a - 2 * b + c
                return i + (0.5 * (a - c) / d if d != 0 else 0)
            return i
        dx = sub(r[py, :], px, r.shape[1]) - m; dy = sub(r[:, px], py, r.shape[0]) - m
        out[t + 1] = out[t] + ((dx, dy) if rule == 'every' or np.hypot(dx, dy) > 2.5 else (0, 0))
    return out

def score(name, params):
    params = dict(params); reg = params.pop('register', None)
    if reg: params['drift'] = 'none'
    tr = np.load(name + '_truth.npz'); T, H, W = tr['shape']; wx, wy, D = tr['wx'], tr['wy'], tr['drift']
    subprocess.run(['node', 'run_tracker.js', name + '.bin', str(T), str(H), str(W), json.dumps(params), name + '_out.json'], check=True)
    R = json.load(open(name + '_out.json'))
    X = np.array(R['X']); Y = np.array(R['Y']); FL = np.array(R['FL']); t0 = np.array(R['t0']); ln = np.array(R['len']); kind = np.array(R['kind'])
    Dh = np.array(R['drift']).reshape(-1, 2); off = np.concatenate([[0], np.cumsum(ln)])
    if reg: Dh = register(name, T, H, W, reg)
    tid = np.repeat(np.arange(len(ln)), ln); k = np.arange(len(X)) - off[tid]; t = t0[tid] + k
    last = k == ln[tid] - 1; cell = kind[tid] == 0
    i = np.where(~last & cell)[0]; j = i + 1; ti = t[i]
    # estimated step in drift-corrected coordinates; true step of the material point under the track
    ex = (X[j] - Dh[ti + 1, 0]) - (X[i] - Dh[ti, 0]); ey = (Y[j] - Dh[ti + 1, 1]) - (Y[i] - Dh[ti, 1])
    qx, qy = X[i] - D[ti, 0], Y[i] - D[ti, 1]
    nx, ny, MX, MY = advance(wx, wy, qx, qy, ti)
    tx, ty = nx - qx, ny - qy
    ok = (MX > 5) & (MX < W - 5) & (MY > 5) & (MY < H - 5) & (bil(tr['tissue0'].astype(np.float32), MX, MY) > 0.99)  # material inside the frame and inside tissue
    obs = ok & (FL[i] == 0) & (FL[j] == 0)
    err = np.hypot(ex - tx, ey - ty); tsp = np.hypot(tx, ty); esp = np.hypot(ex, ey)
    ang = np.degrees(np.abs(np.angle(np.exp(1j * (np.arctan2(ey, ex) - np.arctan2(ty, tx))))))
    # whole-track position error: integrate truth from each track's start
    long = np.where((ln >= 15) & (kind == 0))[0]; pe = []
    o = off[long]; s0 = t0[long]; L = ln[long]
    cx, cy = X[o] - D[s0, 0], Y[o] - D[s0, 1]; sx, sy = cx.copy(), cy.copy()
    _, _, MX0, MY0 = advance(wx, wy, cx, cy, s0)
    keep = (MX0 > 5) & (MX0 < W - 5) & (MY0 > 5) & (MY0 < H - 5) & (bil(tr['tissue0'].astype(np.float32), MX0, MY0) > 0.99)
    for s in range(int(L.max()) - 1):                                  # integrate the true trajectory from each track start
        act = s < L - 1
        a, b, _, _ = advance(wx, wy, cx[act], cy[act], s0[act] + s); cx[act], cy[act] = a, b
    te = s0 + L - 1
    estx = (X[o + L - 1] - Dh[te, 0]) - (X[o] - Dh[s0, 0]); esty = (Y[o + L - 1] - Dh[te, 1]) - (Y[o] - Dh[s0, 1])
    pe = (np.hypot(estx - (cx - sx), esty - (cy - sy)) / (L - 1))[keep]
    dstep = np.diff(Dh, axis=0) - np.diff(D, axis=0)
    g = np.array(R['gapFrac'])
    lens = ln[kind == 0]
    return dict(movie=name, drift_mode=('registration: ' + reg) if reg else params.get('drift', 'auto'), cell_tracks=int((kind == 0).sum()), median_track_frames=float(np.median(lens)),
        steps_scored=int(obs.sum()), bridged_pct=round(100 * float((FL[cell] > 0).mean()), 2),
        step_err_median_px=round(float(np.median(err[obs])), 3), step_err_p95_px=round(float(np.percentile(err[obs], 95)), 3),
        bridged_step_err_median_px=round(float(np.median(err[ok & ~obs])), 3) if (ok & ~obs).sum() > 20 else '',
        true_speed_median_px=round(float(np.median(tsp[obs])), 3), speed_bias_pct=round(100 * float(np.median(esp[obs]) / np.median(tsp[obs]) - 1), 2),
        heading_err_median_deg=round(float(np.median(ang[obs])), 2),
        track_drift_px_per_frame_median=round(float(np.median(pe)), 4) if len(pe) else '',
        stage_drift_step_rmse_px=round(float(np.sqrt((dstep ** 2).sum(1).mean())), 3), stage_drift_final_err_px=round(float(np.hypot(*(Dh[-1] - D[-1]))), 2),
        gap_area_err_pct_points_mean=round(100 * float(np.mean(np.abs(g - tr['gapfrac']))), 2), gap_true_first_last='%.1f->%.1f' % (100 * tr['gapfrac'][0], 100 * tr['gapfrac'][-1]), gap_est_first_last='%.1f->%.1f' % (100 * g[0], 100 * g[-1]))

if __name__ == '__main__':
    rows = [score(sys.argv[1], json.loads(sys.argv[2]) if len(sys.argv) > 2 else {})]
    for k, v in rows[0].items(): print(f'{k:36s} {v}')

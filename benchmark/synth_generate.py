"""Synthetic scratch-assay movies with exact ground truth.

A real phase-contrast frame is split into a tissue layer and a static substrate layer.
The tissue layer is warped by a smooth, known displacement field and composited over the
substrate, so cells advance over fixed debris in the cell-free zone. Stage drift, focus
jitter, gain changes and camera noise are then added.

Backward map used for rendering: frame_t(x) = base(x - t*w(x)), so the material point that
sits at x in frame t started at X = x - t*w(x). Ground-truth motion of any point is obtained
by solving x = X + t*w(x) (see truth.py).
"""
import numpy as np, cv2, json, sys, tifffile

def tissue_mask(a):
    """Independent segmentation of the base frame (local SD, Otsu), not the tracker's method."""
    f = a.astype(np.float32); m = cv2.blur(f, (15, 15)); s = cv2.blur(f * f, (15, 15)) - m * m
    sd = cv2.GaussianBlur(np.sqrt(np.maximum(s, 0)), (0, 0), 6)
    lo = np.percentile(sd, 5); g = (sd < 1.8 * lo).astype(np.uint8)
    g = cv2.morphologyEx(g, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (25, 25)))
    n, lab, st, _ = cv2.connectedComponentsWithStats(g)
    g = (lab == 1 + np.argmax(st[1:, 4])).astype(np.uint8)            # largest cell-free region
    g = cv2.morphologyEx(g, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (61, 61)))
    n, lab, st, _ = cv2.connectedComponentsWithStats(1 - g)           # fill small tissue islands
    for k in range(1, n):
        if st[k, 4] < 0.01 * g.size: g[lab == k] = 1
    return 1 - g

def velocity_field(H, W, gap, speed, seed):
    """Smooth field w (px/frame): closure toward the gap centerline plus flow along the wound."""
    rng = np.random.default_rng(seed)
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    cols = np.where(gap.any(0))[0]; cx = 0.5 * (cols.min() + cols.max())
    close = -np.tanh((xx - cx) / 260.0)                               # +x on the left, -x on the right
    ph = rng.uniform(0, 2 * np.pi, 4)
    swirl_x = 0.35 * np.sin(2 * np.pi * yy / 900 + ph[0]) * np.cos(2 * np.pi * xx / 1500 + ph[1])
    along = -(0.6 + 0.4 * np.sin(2 * np.pi * xx / 1700 + ph[2]) * np.cos(2 * np.pi * yy / 1300 + ph[3]))
    wx = speed * (0.8 * close + swirl_x); wy = speed * along
    return wx.astype(np.float32), wy.astype(np.float32)

def make(base, T=30, speed=2.0, drift_sd=1.5, noise_sd=3.0, focus=True, flicker_sd=0.0, seed=0, nuclei=False, nuc_spacing=26, signal=None, wave_speed=12.0, sig_amp=2.0, sig_tau=6.0, sig_reach=350.0, save_masks=False):
    rng = np.random.default_rng(seed + 1000)
    H, W = base.shape; tm = tissue_mask(base); gap = 1 - tm
    wx, wy = velocity_field(H, W, gap, speed, seed)
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    soft = cv2.GaussianBlur(tm.astype(np.float32), (0, 0), 2)
    basef = base.astype(np.float32)
    drift = np.zeros((T, 2), np.float32)
    if drift_sd > 0: drift[1:] = np.cumsum(rng.normal(0, drift_sd, (T - 1, 2)), 0)
    frames, gapfrac, gmasks = [], [], []
    flick = np.zeros((H, W), np.float32)
    def blob():                                                       # cell-scale intensity fluctuation that does not move with the tissue
        g = cv2.GaussianBlur(rng.normal(0, 1, (H, W)).astype(np.float32), (0, 0), 5); return g / g.std()
    for t in range(T):
        mx, my = xx - t * wx, yy - t * wy
        tis = cv2.remap(basef, mx, my, cv2.INTER_CUBIC, borderMode=cv2.BORDER_REFLECT)
        m = cv2.remap(soft, mx, my, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
        img = m * tis + (1 - m) * basef * (1 - 0)                     # tissue over static substrate
        img = np.where(gap.astype(bool) | (m > 0.02), img, basef)
        gapfrac.append(float(((m < 0.5) & gap.astype(bool)).mean()))
        if save_masks: gmasks.append(cv2.warpAffine(((m < 0.5) & gap.astype(bool)).astype(np.uint8), np.float32([[1, 0, drift[t, 0]], [0, 1, drift[t, 1]]]), (W, H), flags=cv2.INTER_NEAREST, borderMode=cv2.BORDER_REPLICATE))
        A = np.float32([[1, 0, drift[t, 0]], [0, 1, drift[t, 1]]])
        img = cv2.warpAffine(img, A, (W, H), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REFLECT)
        if flicker_sd > 0:
            flick = 0.7 * flick + np.sqrt(1 - 0.49) * flicker_sd * blob(); img = img + flick * soft
        if focus: img = cv2.GaussianBlur(img, (0, 0), 0.3 + 0.7 * rng.random())
        img = img * (1 + rng.normal(0, 0.02)) + rng.normal(0, noise_sd, img.shape)
        frames.append(np.clip(img, 0, 255).astype(np.uint8))
    out = dict(wx=wx, wy=wy, drift=drift, gapfrac=np.array(gapfrac), tissue0=tm)
    nuc = None
    if nuclei:                                                        # one Gaussian nucleus per cell, carried by the same displacement field
        pts = []; g = nuc_spacing
        for y in np.arange(g / 2, H, g):
            for x in np.arange(g / 2, W, g):
                px, py = x + rng.uniform(-0.3, 0.3) * g, y + rng.uniform(-0.3, 0.3) * g
                if 0 <= px < W and 0 <= py < H and tm[int(py), int(px)] and cv2.erode(tm, np.ones((9, 9), np.uint8))[int(py), int(px)]: pts.append((px, py))
        X0 = np.array(pts, np.float32); amp = rng.uniform(90, 200, len(X0)); pos = np.zeros((T, len(X0), 2), np.float32); nuc = []
        def bil(f, x, y):
            x = np.clip(x, 0, W - 1.001); y = np.clip(y, 0, H - 1.001); x0 = np.floor(x).astype(int); y0 = np.floor(y).astype(int); fx = x - x0; fy = y - y0
            return f[y0, x0] * (1 - fx) * (1 - fy) + f[y0, x0 + 1] * fx * (1 - fy) + f[y0 + 1, x0] * (1 - fx) * fy + f[y0 + 1, x0 + 1] * fx * fy
        for t in range(T):
            x, y = X0[:, 0].copy(), X0[:, 1].copy()
            for _ in range(40): x, y = X0[:, 0] + t * bil(wx, x, y), X0[:, 1] + t * bil(wy, x, y)
            pos[t, :, 0] = x + drift[t, 0]; pos[t, :, 1] = y + drift[t, 1]
            img = np.zeros((H, W), np.float32)
            for (cx, cy), a in zip(pos[t], amp):
                if not (8 <= cx < W - 8 and 8 <= cy < H - 8): continue
                x0, y0 = int(cx) - 8, int(cy) - 8; yy2, xx2 = np.mgrid[y0:y0 + 17, x0:x0 + 17]
                img[y0:y0 + 17, x0:x0 + 17] += a * np.exp(-((xx2 - cx) ** 2 + (yy2 - cy) ** 2) / (2 * 3.5 ** 2))
            img = img * (1 - 0.01 * t) + 12 + rng.normal(0, max(noise_sd, 2.0), img.shape)   # mild bleaching and camera noise
            nuc.append(np.clip(img, 0, 255).astype(np.uint8))
        out['nucpos'] = pos; nuc = np.array(nuc)
        if signal:                                                    # reporter channel: a wave of activation leaves the wound edge at t = 0 and travels into the sheet
            d0 = cv2.distanceTransform(tm, cv2.DIST_L2, 5)[np.clip(X0[:, 1].astype(int), 0, H - 1), np.clip(X0[:, 0].astype(int), 0, W - 1)]
            ta = d0 / wave_speed; resp = d0 <= sig_reach; sig = []
            for t in range(T):
                on = (t >= ta) & resp; act = np.where(on, np.exp(-(t - ta) / sig_tau), 0.0)
                img = np.zeros((H, W), np.float32)
                for i, (cx, cy) in enumerate(pos[t]):
                    if not (20 <= cx < W - 20 and 20 <= cy < H - 20): continue
                    x0, y0 = int(cx) - 20, int(cy) - 20; yy2, xx2 = np.mgrid[y0:y0 + 41, x0:x0 + 41]; r2 = (xx2 - cx) ** 2 + (yy2 - cy) ** 2
                    if signal == 'calcium': img[y0:y0 + 41, x0:x0 + 41] += 400.0 * (1 + sig_amp * act[i]) * np.exp(-r2 / (2 * 6.0 ** 2))          # whole-cell dye, F = F0 (1 + A e^(-(t - ta)/tau))
                    else:                                                                                                                # translocation: nucleus fills, cytoplasm empties
                        img[y0:y0 + 41, x0:x0 + 41] += 300.0 * (1 - 0.5 * act[i]) * np.exp(-r2 / (2 * 9.0 ** 2)) + 300.0 * (0.2 + 1.6 * act[i]) * np.exp(-r2 / (2 * 3.0 ** 2))
                sig.append(np.clip(img + 200 + rng.normal(0, 8, img.shape), 0, 65535).astype(np.uint16))
            out['sig_ta'] = ta; out['sig_resp'] = resp; out['sig_d0'] = d0; out['signal'] = np.array(sig)
    if save_masks: out['gapmask'] = np.array(gmasks)
    return np.array(frames), out, nuc

if __name__ == '__main__':
    src, out = sys.argv[1], sys.argv[2]
    kw = json.loads(sys.argv[3]) if len(sys.argv) > 3 else {}
    bi = kw.pop('base_index', 0)
    base = np.load(src)[bi] if src.endswith('.npy') else tifffile.imread(src)[bi]
    fr, tr, nuc = make(base, **kw)
    if nuc is not None:
        nuc.tofile(out + '_nuc.bin')
        if 'signal' in tr:
            sg = tr.pop('signal'); tifffile.imwrite(out + '_3ch.tif', np.stack([fr.astype(np.uint16), nuc.astype(np.uint16), sg], 1), imagej=True, resolution=(1 / 0.65, 1 / 0.65), metadata={'axes': 'TCYX', 'unit': 'um', 'finterval': 60})
        tifffile.imwrite(out + '_2ch.tif', np.stack([fr, nuc], 1), imagej=True, resolution=(1 / 0.65, 1 / 0.65), metadata={'axes': 'TCYX', 'unit': 'um', 'finterval': 1200})
    tifffile.imwrite(out + '.tif', fr)
    fr.tofile(out + '.bin')
    np.savez_compressed(out + '_truth.npz', **tr, shape=np.array(fr.shape))
    print(out, fr.shape, 'gap %.3f -> %.3f' % (tr['gapfrac'][0], tr['gapfrac'][-1]))

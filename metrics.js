/* ScratchTracker. Copyright (C) 2026 the ScratchTracker authors, Yaron Lab, Arizona State University.
   SPDX-License-Identifier: GPL-3.0-or-later. This program comes with no warranty; see the LICENSE file. */
/* Metrics for ScratchTracker. Shared by the page and the command-line tool.
   All internal quantities are in analysis pixels and frames; units() gives the conversion factors. */
'use strict';
const Metrics = (() => {
  const med = a => { if (!a.length) return NaN; const s = Float64Array.from(a).sort(), m = s.length >> 1; return s.length & 1 ? s[m] : (s[m - 1] + s[m]) / 2; };
  const quant = (a, q) => { if (!a.length) return NaN; const s = Float64Array.from(a).sort(); return s[Math.min(s.length - 1, Math.floor(q * s.length))]; };
  /* times: optional array of acquisition times in hours (static photo series); it overrides the frame interval */
  function units(um, dt, scale, times) {
    um = um > 0 ? +um : 0; dt = dt > 0 ? +dt : 0; scale = scale || 1; const irr = !!(times && times.length), has = irr || dt > 0;
    const tOf = irr ? f => { const i = Math.max(0, Math.min(times.length - 1, Math.floor(f))), j = Math.min(times.length - 1, i + 1); return times[i] + (times[j] - times[i]) * (f - i); } : f => dt ? f * dt / 60 : f;
    return { um, dt, scale, irregular: irr, hasTime: has, LF: scale * (um || 1), TF: irr ? 1 : dt ? 60 / dt : 1, lenU: um ? 'µm' : 'px', timeU: has ? 'h' : 'frame', spdU: (um ? 'µm' : 'px') + '/' + (has ? 'h' : 'frame'), tOf, tU: has ? 'h' : 'frames' };
  }
  /* Closure curve models on y = area / initial area against time since the first point. Chosen by AICc. */
  function fitClosure(tv, y) {
    const pts = []; for (let i = 0; i < tv.length; i++) if (isFinite(y[i]) && isFinite(tv[i])) pts.push([tv[i] - tv[0], y[i]]); const n = pts.length; if (n < 3) return null;
    const tmax = pts[n - 1][0]; if (!(tmax > 0)) return null; const mean = pts.reduce((a, p) => a + p[1], 0) / n, sst = pts.reduce((a, p) => a + (p[1] - mean) ** 2, 0);
    const sse = f => pts.reduce((a, p) => a + (p[1] - Math.max(0, f(p[0]))) ** 2, 0), out = [];
    const done = (name, np, f, par, t50) => { const e = sse(f); if (n - np - 1 <= 0) return; out.push(Object.assign({ name, np, sse: e, r2: sst > 0 ? 1 - e / sst : NaN, aicc: n * Math.log(Math.max(e, 1e-12) / n) + 2 * np + 2 * np * (np + 1) / (n - np - 1), t50, f }, par)); };
    { let a = 0, b = 0; for (const [t, v] of pts) { a += t * (1 - v); b += t * t; } const k = a / b; done('constant rate', 1, t => 1 - k * t, { k, lag: 0 }, k > 0 ? 0.5 / k : NaN); }
    { let lo = 0, hi = 20 / tmax; const g = k => sse(t => Math.exp(-k * t)), ph = (Math.sqrt(5) - 1) / 2; let c = hi - ph * (hi - lo), d = lo + ph * (hi - lo); for (let i = 0; i < 80; i++) { if (g(c) < g(d)) hi = d; else lo = c; c = hi - ph * (hi - lo); d = lo + ph * (hi - lo); } const k = (lo + hi) / 2; done('exponential', 1, t => Math.exp(-k * t), { k, lag: 0 }, k > 0 ? Math.LN2 / k : NaN); }
    { let best = null; for (let i = 0; i <= 80; i++) { const L = 0.85 * tmax * i / 80; let a = 0, b = 0; for (const [t, v] of pts) if (t > L) { a += (t - L) * (1 - v); b += (t - L) ** 2; } if (!(b > 0)) continue; const k = a / b, e = sse(t => t <= L ? 1 : 1 - k * (t - L)); if (!best || e < best.e) best = { e, k, L }; }
      if (best) { const { k, L } = best; done('lag then constant rate', 2, t => t <= L ? 1 : 1 - k * (t - L), { k, lag: L }, k > 0 ? L + 0.5 / k : NaN); } }
    if (!out.length) return null; out.sort((a, b) => a.aicc - b.aicc); return { n, models: out, best: out[0], t0: tv[0] };
  }

  // Distance from the wound edge at which a profile falls to half its value at the edge (the larger of the first two bands).
  // reach is the far side of the last band with data; depth is NaN when the profile never falls that far within reach.
  function halfDepth(vals, bw) { const e = Math.max(...vals.slice(0, 2).filter(isFinite)); let depth = NaN, reach = NaN; if (!(e > 0)) return { depth, reach, edge: e };
    for (let b = 1; b < vals.length; b++) { if (!isFinite(vals[b])) break; reach = (b + 1) * bw; if (isFinite(vals[b - 1]) && vals[b - 1] > e / 2 && vals[b] <= e / 2) { depth = (b - 0.5 + (vals[b - 1] - e / 2) / (vals[b - 1] - vals[b])) * bw; break; } }
    return { depth, reach, edge: e }; }
  function compute(R, meta, opt) {
    opt = opt || {};
    const tv = opt.times && opt.times.length === R.T ? Array.from(opt.times) : Array.from({ length: R.T }, (_, t) => t), isStatic = !!R.isStatic;
    const { X, Y, FL, t0, len, kind, drift, masks, mw, mh, mq, T } = R, nT = len.length, W0 = meta.W, H0 = meta.H;
    const off = new Int32Array(nT + 1); for (let i = 0; i < nT; i++) off[i + 1] = off[i] + len[i];
    const minLen = Math.max(2, opt.minLen | 0 || 6), hasNuc = !!R.hasNuc && Array.prototype.some.call(kind, k => k === 2);
    const srcKind = hasNuc && opt.source !== 'patch' ? 2 : 0;
    const sx = (o, k, t) => X[o + k] - drift[2 * t], sy = (o, k, t) => Y[o + k] - drift[2 * t + 1];
    // distance (mask cells) from each tissue cell to the cell-free zone, per frame
    const dist = [], anyGap = Array.prototype.some.call(R.hasGap, v => v);
    for (let t = 0; t < T; t++) {
      if (!R.hasGap[t]) { dist.push(null); continue; }
      const d = new Float32Array(mw * mh), m = masks.subarray(t * mw * mh, (t + 1) * mw * mh);
      for (let i = 0; i < d.length; i++) d[i] = m[i] ? 0 : 1e6;
      for (let y = 0; y < mh; y++) for (let x = 0; x < mw; x++) { const i = y * mw + x; let v = d[i]; if (x > 0) v = Math.min(v, d[i - 1] + 1); if (y > 0) { v = Math.min(v, d[i - mw] + 1); if (x > 0) v = Math.min(v, d[i - mw - 1] + 1.414); if (x < mw - 1) v = Math.min(v, d[i - mw + 1] + 1.414); } d[i] = v; }
      for (let y = mh - 1; y >= 0; y--) for (let x = mw - 1; x >= 0; x--) { const i = y * mw + x; let v = d[i]; if (x < mw - 1) v = Math.min(v, d[i + 1] + 1); if (y < mh - 1) { v = Math.min(v, d[i + mw] + 1); if (x < mw - 1) v = Math.min(v, d[i + mw + 1] + 1.414); if (x > 0) v = Math.min(v, d[i + mw - 1] + 1.414); } d[i] = v; }
      dist.push(d);
    }
    // After the last frame with a cell-free zone, distance for the maps is measured from where that zone was (the seam of the closed wound).
    let lastZone = -1; for (let t = 0; t < T; t++) if (dist[t]) lastZone = t;
    const seam = lastZone >= 0 && lastZone < T - 1 ? dist[lastZone] : null;
    const dAt = (d, x, y) => d[Math.max(0, Math.min(mh - 1, y)) * mw + Math.max(0, Math.min(mw - 1, x))];
    const towardD = (d, px, py, out) => { if (!d) return false; const x = Math.floor(px / mq), y = Math.floor(py / mq);
      const gx = dAt(d, x + 3, y) - dAt(d, x - 3, y), gy = dAt(d, x, y + 3) - dAt(d, x, y - 3), g = Math.hypot(gx, gy); if (g < 0.5) return false; out[0] = -gx / g; out[1] = -gy / g; return true; };
    const toward = (t, px, py, out) => towardD(dist[t], px, py, out);

    const fSpeed = new Float64Array(T), fIn = new Float64Array(T), fN = new Int32Array(T), fNin = new Int32Array(T), fTracks = new Int32Array(T), fBr = new Int32Array(T), fUx = new Float64Array(T), fUy = new Float64Array(T);
    const KB = 40, NB = 12, kS = new Float64Array(NB * T), kV = new Float64Array(NB * T), kN = new Int32Array(NB * T), kNv = new Int32Array(NB * T);
    const LAG = 15, msd = new Float64Array(LAG + 1), msdN = new Float64Array(LAG + 1);
    const tracks = [], u = [0, 0], stepsByFrame = Array.from({ length: T }, () => []); // [x, y, vx, vy] per valid step of analyzed tracks
    for (let i = 0; i < nT; i++) {
      if (kind[i] !== srcKind || len[i] < minLen) continue;
      const o = off[i], n = len[i]; let path = 0, sin = 0, nin = 0, bridged = 0;
      for (let k = 0; k < n; k++) { fTracks[t0[i] + k]++; if (FL[o + k]) { bridged++; fBr[t0[i] + k]++; } }
      for (let k = 0; k < n - 1; k++) { const t = t0[i] + k, vx = sx(o, k + 1, t + 1) - sx(o, k, t), vy = sy(o, k + 1, t + 1) - sy(o, k, t), sp = Math.hypot(vx, vy);
        path += sp;
        if (!FL[o + k] && !FL[o + k + 1] && !(R.jump && R.jump[t + 1])) { fSpeed[t] += sp; fN[t]++; if (sp > 1e-6) { fUx[t] += vx / sp; fUy[t] += vy / sp; } stepsByFrame[t].push(X[o + k], Y[o + k], vx, vy);
          const dK = dist[t] || (seam && t > lastZone ? seam : null); let b = -1; if (dK) { b = Math.floor(dAt(dK, Math.floor(X[o + k] / mq), Math.floor(Y[o + k] / mq)) * mq / KB); if (b >= NB) b = -1; }
          if (b >= 0) { kS[b * T + t] += sp; kN[b * T + t]++; }
          if (toward(t, X[o + k], Y[o + k], u)) { const c = vx * u[0] + vy * u[1]; sin += c; nin++; fIn[t] += c; fNin[t]++; if (b >= 0) { kV[b * T + t] += c; kNv[b * T + t]++; } }
          else if (!dist[t] && b >= 0 && towardD(dK, X[o + k], Y[o + k], u)) { kV[b * T + t] += vx * u[0] + vy * u[1]; kNv[b * T + t]++; } } }
      for (let L = 1; L <= LAG && L < n; L++) for (let k = 0; k + L < n; k += L) { const ta = t0[i] + k, dx = sx(o, k + L, ta + L) - sx(o, k, ta), dy = sy(o, k + L, ta + L) - sy(o, k, ta); msd[L] += dx * dx + dy * dy; msdN[L]++; }
      const te = t0[i] + n - 1, nx = sx(o, n - 1, te) - sx(o, 0, t0[i]), ny = sy(o, n - 1, te) - sy(o, 0, t0[i]), net = Math.hypot(nx, ny);
      const d0 = dist[t0[i]] ? dAt(dist[t0[i]], Math.floor(X[o] / mq), Math.floor(Y[o] / mq)) * mq : NaN;
      tracks.push({ id: i, t0: t0[i], n, path, net, nx, ny, speed: path / (n - 1), dirn: path > 0 ? net / path : 0, ang: (Math.atan2(-ny, nx) * 180 / Math.PI + 360) % 360, vin: nin ? sin / nin : NaN, d0, bridged });
    }
    // wound area: 3-frame median removes single dim or defocused frames; Theil-Sen slope against frame number
    const rawA = Array.from(R.gapFrac, (f, t) => R.hasGap[t] ? f * W0 * H0 : NaN);
    const area = isStatic ? rawA.slice() : rawA.map((v, t) => { const w = [rawA[t - 1], v, rawA[t + 1]].filter(isFinite); return isFinite(v) && w.length === 3 ? med(w) : v; });
    const firstGap = area.findIndex(isFinite);
    // the baseline is the first frame with a zone that is in focus: an out-of-focus opening run reads the edge further in and would bias every figure that refers to the first frame
    // Frames whose focus differs. The texture level of a movie can change slowly for hours (cells spread, the dish warms), and such a trend is no focus error.
    // A frame is marked only when it belongs to a run that is set apart from the main run of the movie by an abrupt change between two neighboring frames
    // (more than 15% of the larger value) and whose level differs by more than 20% from the main run's frames nearest to it.
    const focusOff = new Uint8Array(T); if (R.sharp && !isStatic) { const s = R.sharp, segs = []; let a = 0; for (let t = 1; t <= T; t++) if (t === T || !(s[t] > 0) || !(s[t - 1] > 0) || Math.abs(s[t] - s[t - 1]) / Math.max(s[t], s[t - 1]) > 0.15) { segs.push([a, t - 1]); a = t; }
      const main = segs.reduce((p, q) => (q[1] - q[0] > p[1] - p[0] ? q : p), segs[0] || [0, -1]);
      for (const g of segs) { if (g === main) continue; const near = []; for (let k = 0; k < 5; k++) { const t = g[1] < main[0] ? main[0] + k : main[1] - k; if (t >= main[0] && t <= main[1] && s[t] > 0) near.push(s[t]); } const lv = med(near), own = med(Array.from(s.subarray(g[0], g[1] + 1)).filter(v => v > 0)); if (lv > 0 && own > 0 && Math.abs(own - lv) / lv > 0.2) for (let t = g[0]; t <= g[1]; t++) focusOff[t] = 1; } }
    let base = firstGap; if (base >= 0) { let b = base; while (b < T - 1 && b - base < T / 4 && (!isFinite(area[b]) || focusOff[b])) b++; if (isFinite(area[b]) && !focusOff[b]) base = b; }
    // Closure. A wound is counted as closed (area 0) from the frame after the last one in which a zone was found, when no zone returns, and from the first frame
    // after which the remaining area stays below closeFrac of the baseline and changes by less than 2 points of it (a residue that has stopped shrinking).
    const closeFrac = opt.closeFrac == null ? 0.1 : opt.closeFrac, areaMeasured = area.slice(); let tClose = -1, closeWhy = '', residual = NaN;
    if (base >= 0 && area[base] > 0) { const aB = area[base]; let lastGap = -1; for (let t = 0; t < T; t++) if (isFinite(area[t])) lastGap = t;
      if (lastGap < T - 1 && lastGap > base && (R.gapEnd === 'closed' || T - 1 - lastGap >= 3 || isStatic)) { tClose = lastGap + 1; closeWhy = 'limit'; residual = area[lastGap] / aB; }
      if (closeFrac > 0) for (let t = base + 1; t <= lastGap; t++) { if (!isFinite(area[t])) continue; let hi = -Infinity, lo = Infinity, n = 0; for (let u = t; u <= lastGap; u++) if (isFinite(area[u])) { const v = area[u] / aB; if (v > hi) hi = v; if (v < lo) lo = v; n++; }
        if (hi <= closeFrac && hi - lo <= 0.02 && (n >= 3 || tClose === lastGap + 1)) { tClose = t; closeWhy = 'plateau'; residual = hi; break; } if (hi > closeFrac && lo > closeFrac) continue; }
      if (tClose >= 0) for (let t = tClose; t < T; t++) area[t] = 0; }
    // First contact between the opposing edges of a strip wound: the first frame, confirmed by the next frame with a zone, in which the cell-free zone
    // is interrupted along its long axis over at least 3% of that axis. It is defined only when the first zone spans the field in one direction.
    let tContact = -1, stripAxis = '';
    if (base >= 0 && !isStatic) { const m0 = masks.subarray(base * mw * mh, (base + 1) * mw * mh), cH = new Uint8Array(mw), rH = new Uint8Array(mh); let nc = 0, nr = 0;
      for (let y = 0; y < mh; y++) for (let x = 0; x < mw; x++) if (m0[y * mw + x]) { cH[x] = 1; rH[y] = 1; }
      for (let x = 0; x < mw; x++) nc += cH[x]; for (let y = 0; y < mh; y++) nr += rH[y];
      stripAxis = nc >= 0.9 * mw && nr < 0.9 * mh ? 'x' : nr >= 0.9 * mh && nc < 0.9 * mw ? 'y' : '';
      if (stripAxis) { const n = stripAxis === 'x' ? mw : mh, has0 = stripAxis === 'x' ? cH : rH, need = Math.max(2, Math.round(0.03 * n));
        const bridged = t => { const m = masks.subarray(t * mw * mh, (t + 1) * mw * mh); let run = 0; for (let i = 0; i < n; i++) { let z = 0; if (has0[i]) { if (stripAxis === 'x') { for (let y = 0; y < mh; y++) if (m[y * mw + i]) { z = 1; break; } } else for (let x = 0; x < mw; x++) if (m[i * mw + x]) { z = 1; break; } } else z = 1; if (z) run = 0; else if (++run >= need) return true; } return false; };
        const zf = []; for (let t = base + 1; t < (tClose >= 0 ? tClose : T); t++) if (R.hasGap[t]) zf.push(t);
        for (let j = 0; j < zf.length; j++) if (bridged(zf[j]) && (j + 1 >= zf.length || bridged(zf[j + 1]))) { tContact = zf[j]; break; }
        if (tContact < 0 && tClose >= 0) tContact = tClose; } }
    const endFit = tClose >= 0 ? tClose + 1 : T;
    let slope = NaN; { const sl = []; for (let a = 0; a < endFit; a++) if (isFinite(area[a])) for (let b = a + 1; b < endFit; b++) if (isFinite(area[b]) && tv[b] > tv[a]) sl.push((area[b] - area[a]) / (tv[b] - tv[a])); if (sl.length >= 1) slope = med(sl); }
    let front = NaN;
    if (firstGap >= 0 && isFinite(slope)) { // long-axis extent of the first cell-free zone -> per-edge front speed for strip wounds
      const m = masks.subarray(firstGap * mw * mh, (firstGap + 1) * mw * mh); let cx = 0, cy = 0, c = 0;
      for (let i = 0; i < m.length; i++) if (m[i]) { cx += i % mw; cy += (i / mw) | 0; c++; }
      cx /= c; cy /= c; let a = 0, b = 0, d = 0; for (let i = 0; i < m.length; i++) if (m[i]) { const x = i % mw - cx, y = ((i / mw) | 0) - cy; a += x * x; b += x * y; d += y * y; }
      const vertical = d >= a, lines = new Uint8Array(vertical ? mh : mw); for (let i = 0; i < m.length; i++) if (m[i]) lines[vertical ? (i / mw) | 0 : i % mw] = 1;
      let nl = 0; for (const v of lines) nl += v; front = -slope / (2 * nl * mq); // wound length = image rows (or columns) that the wound crosses
    }
    let width = null;
    if (isStatic && R.width) { width = Array.from(R.width); const sl = []; for (let a = 0; a < T; a++) if (isFinite(width[a])) for (let b = a + 1; b < T; b++) if (isFinite(width[b]) && tv[b] > tv[a]) sl.push((width[b] - width[a]) / (tv[b] - tv[a])); front = sl.length ? -med(sl) / 2 : NaN; } // photos need not share a field of view, so width is the robust measure
    const a0 = base >= 0 ? area[base] : NaN, rel = area.map(v => v / a0), lastA = area.filter(isFinite).pop();
    const closed = isFinite(a0) ? (1 - lastA / a0) * 100 : NaN, fit = base >= 0 ? fitClosure(tv.slice(base, endFit), rel.slice(base, endFit)) : null;
    let t50 = NaN; for (let t = firstGap + 1; t < T && firstGap >= 0; t++) if (isFinite(rel[t]) && rel[t] <= 0.5) { let p = t - 1; while (p > firstGap && !isFinite(rel[p])) p--; t50 = tv[p] + (rel[p] - 0.5) / (rel[p] - rel[t]) * (tv[t] - tv[p]) - tv[firstGap]; break; }
    // polar order parameter per frame: length of the mean unit velocity vector (1 = all moving the same way)
    const fOrder = Array.from({ length: T }, (_, t) => fN[t] >= 10 ? Math.hypot(fUx[t], fUy[t]) / fN[t] : NaN);
    // velocity correlation length: distance at which the correlation of velocity fluctuations falls to 1/e
    const CB = 20, CN = 25, cs = new Float64Array(CN), cn = new Float64Array(CN); let c0 = 0, c0n = 0;
    { const fr = []; for (let t = 0; t < T - 1; t++) if (stepsByFrame[t].length >= 4 * 50) fr.push(t); const stride = Math.max(1, Math.ceil(fr.length / 12));
      for (let q = 0; q < fr.length; q += stride) { const s = stepsByFrame[fr[q]]; let n = s.length / 4, mx = 0, my = 0; for (let i = 0; i < n; i++) { mx += s[4 * i + 2]; my += s[4 * i + 3]; } mx /= n; my /= n;
        const st = Math.max(1, Math.ceil(n / 2500)); // subsample very dense fields
        for (let i = 0; i < n; i += st) { const xi = s[4 * i], yi = s[4 * i + 1], ui = s[4 * i + 2] - mx, vi = s[4 * i + 3] - my; c0 += ui * ui + vi * vi; c0n++;
          for (let j = i + st; j < n; j += st) { const dx = s[4 * j] - xi, dy = s[4 * j + 1] - yi; if (dx > 500 || dx < -500 || dy > 500 || dy < -500) continue; const b = Math.floor(Math.hypot(dx, dy) / CB); if (b >= CN) continue; cs[b] += ui * (s[4 * j + 2] - mx) + vi * (s[4 * j + 3] - my); cn[b]++; } } } }
    let corrLen = NaN; const corr = [];
    if (c0n > 0 && c0 > 0) { const v0 = c0 / c0n; let prevR = 0, prevC = 1; for (let b = 0; b < CN; b++) { if (cn[b] < 30) continue; const c = cs[b] / cn[b] / v0, r = (b + 0.5) * CB; corr.push([r, c]); if (isNaN(corrLen) && c < 1 / Math.E) corrLen = prevC > c ? prevR + (prevC - 1 / Math.E) / (prevC - c) * (r - prevR) : r; prevR = r; prevC = c; } }
    // mean squared displacement exponent over lags 1..10 frames (1 = random walk, 2 = straight-line motion)
    let alpha = NaN; { let sxx = 0, sxy = 0, sxm = 0, sym = 0, n = 0; for (let L = 1; L <= 10; L++) if (msdN[L] >= 30 && msd[L] > 0) { const lx = Math.log(L), ly = Math.log(msd[L] / msdN[L]); sxm += lx; sym += ly; sxx += lx * lx; sxy += lx * ly; n++; } if (n >= 4) alpha = (n * sxy - sxm * sym) / (n * sxx - sxm * sxm); }
    // time-averaged profiles by distance from the wound edge, and the depth to which the sheet responds
    let prof = null, depth = NaN, depthMax = NaN;
    if (anyGap) { const sp = [], vi = [], st = [], dr = [], dn = [], dA = Array.from({ length: NB }, () => []);
      const pEnd = opt.profEnd > 0 ? Math.min(T, Math.max(2, Math.round(opt.profEnd))) : T; // profiles can be limited to the first frames, so that movies are compared over the same period
      for (const tk of tracks) if (isFinite(tk.d0) && tk.t0 < pEnd) { const b = Math.floor(tk.d0 / KB); if (b >= 0 && b < NB) dA[b].push(tk.dirn); }
      for (let b = 0; b < NB; b++) { let s = 0, c = 0, v = 0, cv = 0; for (let t = 0; t < pEnd; t++) { if (!dist[t]) continue; s += kS[b * T + t]; c += kN[b * T + t]; v += kV[b * T + t]; cv += kNv[b * T + t]; }
        sp.push(c >= 50 ? s / c : NaN); vi.push(cv >= 50 ? v / cv : NaN); st.push(c); dr.push(dA[b].length >= 10 ? med(dA[b]) : NaN); dn.push(dA[b].length); }
      prof = { bw: KB, nb: NB, speed: sp, vin: vi, dirn: dr, steps: st, tracks: dn, frames: pEnd, limited: pEnd < T }; const hd = halfDepth(vi, KB); depth = hd.depth; depthMax = hd.reach; }
    // time-averaged velocity on a grid over the field
    const FG = Math.max(24, Math.round(Math.max(W0, H0) / 28)), fgw = Math.ceil(W0 / FG), fgh = Math.ceil(H0 / FG), fu = new Float64Array(fgw * fgh), fv = new Float64Array(fgw * fgh), fc = new Int32Array(fgw * fgh);
    for (let t = 0; t < T; t++) { const s = stepsByFrame[t]; for (let i = 0; i < s.length; i += 4) { const c = Math.max(0, Math.min(fgh - 1, Math.floor(s[i + 1] / FG))) * fgw + Math.max(0, Math.min(fgw - 1, Math.floor(s[i] / FG))); fu[c] += s[i + 2]; fv[c] += s[i + 3]; fc[c]++; } }
    const field = { g: FG, gw: fgw, gh: fgh, u: Array.from(fu, (v, i) => fc[i] >= 8 ? v / fc[i] : NaN), v: Array.from(fv, (v, i) => fc[i] >= 8 ? v / fc[i] : NaN), n: Array.from(fc) };
    // kymographs: distance from the wound edge by time
    const kymo = anyGap ? { bw: KB, nb: NB, speed: Float32Array.from(kS, (v, i) => kN[i] >= 5 ? v / kN[i] : NaN), vin: Float32Array.from(kV, (v, i) => kNv[i] >= 5 ? v / kNv[i] : NaN) } : null;
    if (kymo && seam) kymo.seamFrom = lastZone + 1;
    // ----- the wound edge of a strip wound, line by line -----
    // For every image line that the wound crosses, the position of its two edges across the wound, with stage drift taken out. From these:
    // local front speeds in windows along each edge (monolayer edge velocimetry, Bobadilla et al. 2019), the roughness of the edge, and the width with its variation.
    const lsq = (xs, ys) => { const n = xs.length; if (n < 2) return null; let sx = 0, sy = 0, sxx = 0, sxy = 0; for (let i = 0; i < n; i++) { sx += xs[i]; sy += ys[i]; sxx += xs[i] * xs[i]; sxy += xs[i] * ys[i]; } const d = n * sxx - sx * sx; if (!(d > 0)) return null; const b = (n * sxy - sx * sy) / d, a = (sy - b * sx) / n; let ss = 0, st = 0; const my = sy / n; for (let i = 0; i < n; i++) { ss += (ys[i] - a - b * xs[i]) ** 2; st += (ys[i] - my) ** 2; } return { a, b, r2: st > 0 ? 1 - ss / st : NaN, rms: Math.sqrt(ss / n) }; };
    const fRough = new Array(T).fill(NaN), fWidth = new Array(T).fill(NaN), fWidthSd = new Array(T).fill(NaN); let edge = null, frontLoc = NaN, frontCV = NaN, rough = NaN, width0 = NaN, width0cv = NaN;
    if (stripAxis && base >= 0) { const horiz = stripAxis === 'x', along = horiz ? mw : mh, across = horiz ? mh : mw, tEnd = tContact >= 0 ? tContact : tClose >= 0 ? tClose : T, pA = new Float32Array(along * T).fill(NaN), pB = new Float32Array(along * T).fill(NaN), cell = mw * mh;
      // image lines that cross a region excluded by hand, or that lie outside a limit drawn by hand, are left out: the outline there is not the edge of the sheet
      const skip = new Uint8Array(along), rg = R.params && R.params.regions; if (rg) { const lo = r => Math.min(r[horiz ? 0 : 1], r[horiz ? 2 : 3]) * along, hi = r => Math.max(r[horiz ? 0 : 1], r[horiz ? 2 : 3]) * along; for (const r of rg.exclude || []) for (let i = Math.max(0, Math.floor(lo(r))); i < Math.min(along, Math.ceil(hi(r))); i++) skip[i] = 1; if (rg.limit) for (let i = 0; i < along; i++) if (i < Math.floor(lo(rg.limit)) || i >= Math.ceil(hi(rg.limit))) skip[i] = 1; }
      if (R.off) for (let i = 0; i < along; i++) for (let j = 0; j < across && !skip[i]; j++) if ((horiz ? R.off[j * mw + i] : R.off[i * mw + j]) === 1) skip[i] = 1; // areas taken out with the wand
      for (let t = base; t < tEnd; t++) { if (!R.hasGap[t]) continue; const m = masks.subarray(t * cell, (t + 1) * cell), dp = drift[2 * t + (horiz ? 1 : 0)] / mq, la = [], lA = [], lB = [], wd = [];
        for (let i = 0; i < along; i++) { if (skip[i]) continue; let a = -1, b = -1; for (let j = 0; j < across; j++) if (horiz ? m[j * mw + i] : m[i * mw + j]) { if (a < 0) a = j; b = j; } if (a < 0) continue; pA[i * T + t] = a - dp; pB[i * T + t] = b + 1 - dp; la.push(i); lA.push(a); lB.push(b + 1); wd.push(b + 1 - a); }
        if (la.length >= 8) { const fa = lsq(la, lA), fb = lsq(la, lB), mu = wd.reduce((p, q) => p + q, 0) / wd.length; if (fa && fb) fRough[t] = (fa.rms + fb.rms) / 2 * mq; fWidth[t] = mu * mq; fWidthSd[t] = Math.sqrt(wd.reduce((p, q) => p + (q - mu) ** 2, 0) / (wd.length - 1)) * mq; } }
      const EW = Math.max(2, Math.round((opt.edgeWin > 0 ? opt.edgeWin : 40) / mq)), local = [], minPts = Math.max(4, Math.ceil(0.5 * (tEnd - base)));
      for (let w0 = 0; w0 + EW <= along; w0 += EW) for (const [P, sign] of [[pA, 1], [pB, -1]]) { const xs = [], ys = []; for (let t = base; t < tEnd; t++) { let s = 0, n = 0; for (let i = w0; i < w0 + EW; i++) { const v = P[i * T + t]; if (isFinite(v)) { s += v; n++; } } if (n >= EW / 2) { xs.push(tv[t]); ys.push(s / n); } }
        if (xs.length < minPts) continue; const f = lsq(xs, ys); if (f) local.push({ at: (w0 + EW / 2) * mq, side: sign > 0 ? 0 : 1, v: sign * f.b * mq, r2: f.r2 }); }
      if (local.length >= 4) { const v = local.map(o => o.v), mu = v.reduce((p, q) => p + q, 0) / v.length, sd = Math.sqrt(v.reduce((p, q) => p + (q - mu) ** 2, 0) / (v.length - 1)); frontLoc = med(v); frontCV = Math.abs(mu) > 1e-9 ? sd / Math.abs(mu) : NaN; }
      rough = med(fRough.filter(isFinite)); width0 = fWidth[base]; width0cv = fWidth[base] > 0 ? fWidthSd[base] / fWidth[base] : NaN;
      edge = { win: EW * mq, local, frames: [base, tEnd] }; }
    // ----- coverage of the first wound region -----
    // The share of the zone of the baseline frame, carried along with the stage, whose mask cells show cell texture; what showed texture there in the baseline frame (debris) is taken off.
    // Unlike the area of the zone, it counts single cells that enter the wound ahead of the sheet.
    let fCover = null, cover = NaN;
    if (R.tex && base >= 0 && !isStatic) { const cell = mw * mh, m0 = masks.subarray(base * cell, (base + 1) * cell); let n0 = 0; for (let i = 0; i < cell; i++) n0 += m0[i]; const raw = new Array(T).fill(NaN);
      for (let t = base; t < T && n0 > 0; t++) { const sx = Math.round((drift[2 * t] - drift[2 * base]) / mq), sy = Math.round((drift[2 * t + 1] - drift[2 * base + 1]) / mq), tx = R.tex.subarray(t * cell, (t + 1) * cell); let n = 0, c = 0;
        for (let y = 0; y < mh; y++) { const yy = y + sy; if (yy < 0 || yy >= mh) continue; for (let x = 0; x < mw; x++) { if (!m0[y * mw + x]) continue; const xx = x + sx; if (xx < 0 || xx >= mw) continue; n++; c += tx[yy * mw + xx]; } }
        if (n >= 0.5 * n0) raw[t] = c / n; }
      const c0 = raw[base]; if (isFinite(c0) && c0 < 0.9) { fCover = raw.map((v, t) => { const w = [raw[t - 1], v, raw[t + 1]].filter(isFinite); const s = isFinite(v) && w.length === 3 ? med(w) : v; return isFinite(s) ? Math.max(0, (s - c0) / (1 - c0)) * 100 : NaN; }); fCover[base] = 0; cover = fCover.filter(isFinite).pop(); } }
    // ----- mean closure over the movie: the area under the percent-closed curve divided by its duration -----
    let auc = NaN; if (base >= 0 && isFinite(a0) && a0 > 0) { let s = 0, pt = -1; for (let t = base; t < T; t++) { if (!isFinite(area[t])) continue; if (pt >= 0) s += ((1 - area[pt] / a0) + (1 - area[t] / a0)) / 2 * (tv[t] - tv[pt]); pt = t; } if (pt > base && tv[pt] > tv[base]) auc = s / (tv[pt] - tv[base]) * 100; }
    // ----- spread of directed motion into the sheet -----
    // In each band behind the edge, motion counts as directed at the wound when the mean wound-directed velocity is at least cos 75 degrees (0.2588) of the mean speed,
    // the threshold of Zhang et al. 2017. The onset in a band is the first of three consecutive frames above it; band distance is regressed on onset time.
    let mobil = { speed: NaN, r2: NaN, onsets: [], why: 'no cell-free zone' };
    if (anyGap && base >= 0 && !isStatic) { const on = [], dirAt = (b, t) => { const i = b * T + t; return kN[i] >= 5 && kNv[i] >= 5 && kS[i] > 0 ? (kV[i] / kNv[i]) / (kS[i] / kN[i]) : NaN; };
      for (let b = 0; b < NB; b++) for (let t = base; t + 2 < T - 1; t++) if (dirAt(b, t) >= 0.2588 && dirAt(b, t + 1) >= 0.2588 && dirAt(b, t + 2) >= 0.2588) { on.push([tv[t] - tv[base], (b + 0.5) * KB]); break; }
      mobil.onsets = on; const f = on.length >= 4 ? lsq(on.map(o => o[0]), on.map(o => o[1])) : null, span = on.length ? Math.max(...on.map(o => o[0])) - Math.min(...on.map(o => o[0])) : 0;
      if (on.length < 4) mobil.why = 'directed motion began in fewer than four bands';
      else if (!f || span < 2 * (tv[Math.min(T - 1, base + 1)] - tv[base])) mobil.why = 'directed motion began in every band within two frames, faster than the frame interval resolves';
      else if (!(f.b > 0) || !(f.r2 >= 0.5)) mobil.why = 'the onset of directed motion does not advance steadily with distance from the edge';
      else { mobil.speed = f.b; mobil.r2 = f.r2; mobil.why = ''; } }
    // ----- expansion of the sheet: divergence of the mean velocity field, over grid cells outside the first zone -----
    let diverg = NaN; { const dv = new Array(fgw * fgh).fill(NaN), vals = [], m0 = base >= 0 ? masks.subarray(base * mw * mh, (base + 1) * mw * mh) : null;
      for (let y = 1; y < fgh - 1; y++) for (let x = 1; x < fgw - 1; x++) { const i = y * fgw + x, a = field.u[i + 1], b = field.u[i - 1], c = field.v[i + fgw], d = field.v[i - fgw]; if (!isFinite(a) || !isFinite(b) || !isFinite(c) || !isFinite(d)) continue; dv[i] = (a - b + c - d) / (2 * FG);
        if (m0 && m0[Math.min(mh - 1, Math.floor((y + 0.5) * FG / mq)) * mw + Math.min(mw - 1, Math.floor((x + 0.5) * FG / mq))]) continue; vals.push(dv[i]); }
      field.div = dv; if (vals.length >= 12) diverg = med(vals); }
    // Healing phases after Zaritsky et al. 2012: 1, from the first in-focus frame to first contact; 2, from first contact to closure; 3, after closure.
    // Band averages weight every step equally within a phase and need at least 30 steps.
    let phase = null;
    if (kymo && base >= 0 && (tContact >= 0 || tClose >= 0)) { const e1 = tContact >= 0 ? tContact : tClose, e2 = tClose >= 0 ? tClose : T, bnd = [base, e1, tContact >= 0 ? e2 : e1, T - 1], speed = [], vin = [], steps = [];
      for (let p = 0; p < 3; p++) { const a = bnd[p], z = bnd[p + 1], sp = [], vi = [], st = []; for (let b = 0; b < NB; b++) { let s = 0, c = 0, v = 0, cv = 0; for (let t = a; t < z; t++) { s += kS[b * T + t]; c += kN[b * T + t]; v += kV[b * T + t]; cv += kNv[b * T + t]; } sp.push(c >= 30 ? s / c : NaN); vi.push(cv >= 30 ? v / cv : NaN); st.push(c); } speed.push(sp); vin.push(vi); steps.push(st); }
      phase = { bw: KB, nb: NB, bounds: bnd, speed, vin, steps }; }
    // agreement between texture-patch motion and nuclear motion, when both exist
    let agreement = null;
    if (hasNuc) { const G = 32, gw = Math.ceil(W0 / G), ex = [], ev = [], pairs = []; let sxy = 0, sxx = 0, syy = 0, mxs = 0, mys = 0, np = 0;
      const byF = Array.from({ length: T }, () => new Map());
      for (let i = 0; i < nT; i++) { if (kind[i] !== 0) continue; const o = off[i]; for (let k = 0; k < len[i] - 1; k++) { if (FL[o + k] || FL[o + k + 1]) continue; const t = t0[i] + k, c = Math.floor(Y[o + k] / G) * gw + Math.floor(X[o + k] / G), m = byF[t]; if (!m.has(c)) m.set(c, []); m.get(c).push(o + k, t); } }
      for (let i = 0; i < nT; i++) { if (kind[i] !== 2 || len[i] < minLen) continue; const o = off[i]; for (let k = 0; k < len[i] - 1; k++) { if (FL[o + k] || FL[o + k + 1]) continue; const t = t0[i] + k, x = X[o + k], y = Y[o + k], cx = Math.floor(x / G), cy = Math.floor(y / G); let best = 625, bi = -1;
          for (let j = cy - 1; j <= cy + 1; j++) for (let q = cx - 1; q <= cx + 1; q++) { const l = byF[t].get(j * gw + q); if (!l) continue; for (let z = 0; z < l.length; z += 2) { const p = l[z], d = (X[p] - x) ** 2 + (Y[p] - y) ** 2; if (d < best) { best = d; bi = p; } } }
          if (bi < 0) continue; const nvx = sx(o, k + 1, t + 1) - sx(o, k, t), nvy = sy(o, k + 1, t + 1) - sy(o, k, t), pvx = (X[bi + 1] - drift[2 * t + 2]) - (X[bi] - drift[2 * t]), pvy = (Y[bi + 1] - drift[2 * t + 3]) - (Y[bi] - drift[2 * t + 1]);
          ex.push(Math.hypot(nvx - pvx, nvy - pvy)); ev.push(Math.hypot(nvx, nvy)); pairs.push(nvx, pvx, nvy, pvy); } }
      for (let i = 0; i < pairs.length; i += 2) { mxs += pairs[i]; mys += pairs[i + 1]; np++; } mxs /= np; mys /= np;
      for (let i = 0; i < pairs.length; i += 2) { const a = pairs[i] - mxs, b = pairs[i + 1] - mys; sxy += a * b; sxx += a * a; syy += b * b; }
      if (ex.length >= 20) agreement = { n: ex.length, medDiff: med(ex), medStep: med(ev), r: sxx > 0 && syy > 0 ? sxy / Math.sqrt(sxx * syy) : NaN }; }
    // signal channel read out along the analyzed tracks
    let signal = null;
    if (R.hasSig && R.SIG) { const ratio = R.sigType !== 'intensity', thr = opt.sigThr > 0 ? +opt.sigThr : ratio ? 0.3 : 0.5, SG = R.SIG; const floor = Math.max(1e-6, 3 * (R.sigSd ? med(Array.from(R.sigSd)) : 0));
      const fS = new Float64Array(T), fSn = new Int32Array(T), fAct = new Int32Array(T), kG = new Float64Array(NB * T), kGn = new Int32Array(NB * T), LM = 10, xs = new Float64Array(2 * LM + 1), xn = new Int32Array(2 * LM + 1), peaks = []; let resp = 0, nTr = 0;
      for (const tr of tracks) { const o = off[tr.id], n = tr.n, v = []; for (let k = 0; k < n; k++) if (isFinite(SG[o + k])) v.push(SG[o + k]); if (v.length < Math.min(5, n)) { tr.sigPeak = NaN; continue; }
        const base = quant(v, 0.1); if (!ratio && !(base > floor)) { tr.sigPeak = NaN; continue; } // a track with no baseline signal above noise is not a labeled cell
        const sv = new Float64Array(n); let pk = -Infinity, pkK = 0; for (let k = 0; k < n; k++) { const x = SG[o + k], val = ratio ? x : (x - base) / base; sv[k] = val; if (!isFinite(val)) continue; if (val > pk) { pk = val; pkK = k; }
          const t = tr.t0 + k, act = ratio ? val - base >= thr : val >= thr; fS[t] += val; fSn[t]++; if (act) fAct[t]++;
          if (dist[t]) { const b = Math.floor(dAt(dist[t], Math.floor(X[o + k] / mq), Math.floor(Y[o + k] / mq)) * mq / KB); if (b < NB) { kG[b * T + t] += val; kGn[b * T + t]++; } } }
        tr.sigBase = base; tr.sigPeak = pk; tr.sigPeakFrame = tr.t0 + pkK; tr.responder = ratio ? pk - base >= thr : pk >= thr; peaks.push(pk); nTr++; if (tr.responder) resp++;
        if (n >= 12) { const m = n - 1, sp = new Float64Array(m); let ok = true; for (let k = 0; k < m; k++) { const t = tr.t0 + k; sp[k] = Math.hypot(sx(o, k + 1, t + 1) - sx(o, k, t), sy(o, k + 1, t + 1) - sy(o, k, t)); if (!isFinite(sv[k])) ok = false; }
          if (ok) { const L = Math.min(LM, Math.floor(m / 3)); for (let l = -L; l <= L; l++) { let a = 0, b = 0, c = 0; const i0 = Math.max(0, -l), i1 = Math.min(m, m - l); for (let k = i0; k < i1; k++) { a += sv[k]; b += sp[k + l]; c++; } a /= c; b /= c; let sab = 0, saa = 0, sbb = 0; for (let k = i0; k < i1; k++) { const u1 = sv[k] - a, u2 = sp[k + l] - b; sab += u1 * u2; saa += u1 * u1; sbb += u2 * u2; } if (saa > 1e-12 && sbb > 1e-12) { xs[l + LM] += sab / Math.sqrt(saa * sbb); xn[l + LM]++; } } } } }
      const kym = Float32Array.from(kG, (v, i) => kGn[i] >= 5 ? v / kGn[i] : NaN);
      // wave speed: per distance band, the time at which the band-mean signal first reaches half of its rise; distance regressed on that time
      const act = []; let amax = 0; const amp = []; for (let b = 0; b < NB; b++) { const sr = []; for (let t = 0; t < T; t++) { const v = kym[b * T + t]; if (isFinite(v)) sr.push(v); } const lo = sr.length >= 4 ? quant(sr, 0.2) : NaN, hi = sr.length >= 4 ? Math.max(...sr) : NaN; amp.push([lo, hi]); if (hi - lo > amax) amax = hi - lo; } // baseline is the 20th percentile of the band's series, so a single low frame cannot fake a rise
      for (let b = 0; b < NB; b++) { const [lo, hi] = amp[b]; if (!(hi - lo >= 0.25 * amax) || !(amax > 0)) continue; const half = lo + 0.5 * (hi - lo); let prev = NaN, pt = -1;
        for (let t = 0; t < T; t++) { const v = kym[b * T + t]; if (!isFinite(v)) continue; if (v >= half) { const ta = isFinite(prev) && prev < half ? tv[pt] + (half - prev) / (v - prev) * (tv[t] - tv[pt]) : tv[t]; act.push([ta, (b + 0.5) * KB]); break; } prev = v; pt = t; } }
      let wave = NaN, waveR2 = NaN; if (act.length >= 4) { const n = act.length; let st = 0, sd = 0, stt = 0, std = 0, sdd = 0; for (const [t, d] of act) { st += t; sd += d; stt += t * t; std += t * d; sdd += d * d; } const vt = stt - st * st / n, vd = sdd - sd * sd / n, cv = std - st * sd / n; if (vt > 1e-9 && vd > 0) { waveR2 = cv * cv / (vt * vd); const sl = []; for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if (Math.abs(act[j][0] - act[i][0]) > 1e-9) sl.push((act[j][1] - act[i][1]) / (act[j][0] - act[i][0])); const ts = med(sl); if (ts > 0 && waveR2 >= 0.5) wave = ts; } } // Theil-Sen slope, reported only when distance and activation time are clearly related
      const xc = []; let bl = NaN, br = 0; for (let l = -LM; l <= LM; l++) if (xn[l + LM] >= 20) { const r = xs[l + LM] / xn[l + LM]; xc.push([l, r, xn[l + LM]]); if (Math.abs(r) > Math.abs(br)) { br = r; bl = l; } }
      signal = { type: R.sigType, thr, tracks: nTr, peak: med(peaks), responders: nTr ? resp / nTr * 100 : NaN, fMean: Array.from(fS, (v, t) => fSn[t] >= 5 ? v / fSn[t] : NaN), fActive: Array.from(fAct, (v, t) => fSn[t] >= 5 ? v / fSn[t] * 100 : NaN), kymo: anyGap ? kym : null, wave, waveR2, activation: act, xcorr: xc, lag: Math.abs(br) >= 0.1 ? bl : NaN, corr: isFinite(bl) ? br : NaN }; } // a lead or lag is reported only when the correlation is at least 0.1 in size
    // quality-control flags
    const qc = [], add = (t, issue) => qc.push({ frame: t + 1, issue }), mT = med(Array.from(fTracks).filter(v => v > 0));
    if (tClose >= 0) add(tClose, closeWhy === 'plateau' ? 'wound counted as closed from here: the remaining cell-free area, ' + (residual * 100).toFixed(1) + '% of the start, stayed below the ' + Math.round(closeFrac * 100) + '% closure threshold and had stopped shrinking' : 'wound counted as closed from here: no cell-free zone was found in any later frame');
    if (R.gapEnd === 'absent') add(0, 'no cell-free zone in the first 5 frames, so none was followed; untick the closing-wound option if a zone opens later');
    const shMed = R.sharp && !isStatic ? med(Array.from(R.sharp).filter(v => v > 0)) : 0;
    if (base > firstGap && firstGap >= 0) add(base, 'used as the baseline for percent closed and the closure model, because the focus of the frames before it differed');
    for (let t = 0; t < T; t++) {
      if (focusOff[t]) add(t, 'focus differs from the neighboring part of the movie (texture level changes abruptly, by more than 20%); the cell-free edge reads a few pixels further in when out of focus');
      if (R.fmean && !isStatic) { const nb = [R.fmean[t - 2], R.fmean[t - 1], R.fmean[t + 1], R.fmean[t + 2]].filter(isFinite), m = med(nb); if (nb.length === 4 && m > 0 && Math.abs(R.fmean[t] - m) / m > 0.12) add(t, 'brightness differs from neighboring frames by more than 12%'); }
      if (anyGap && !R.hasGap[t]) add(t, 'cell-free zone not found');
      if (isFinite(rawA[t]) && isFinite(area[t]) && Math.abs(rawA[t] - area[t]) > 0.02 * W0 * H0) add(t, 'cell-free area is an outlier against neighboring frames');
      if (t > 0 && !R.signalOnly && R.params.drift === 'auto' && R.driftSrc[t] === 2) add(t, 'too few substrate reference points; whole-field motion was used to correct drift for this step');
      if (t > 0 && !R.signalOnly && R.jump && R.jump[t]) add(t, 'the whole field shifted by ' + Math.hypot(R.drift[2 * t] - R.drift[2 * t - 2], R.drift[2 * t + 1] - R.drift[2 * t - 1]).toFixed(1) + ' px in the step to this frame, a stage jump; the shift was removed' + (R.driftSrc[t] === 4 ? ' as whole-field motion' : R.driftSrc[t] === 1 ? ' with the substrate reference' : '') + ', and the step is left out of the curves and maps over time');
      if (t > 0 && !R.signalOnly && R.params.drift === 'auto' && anyGap && !R.driftSrc[t]) add(t, R.refBad && R.refBad[t] ? 'the points tracked inside the cell-free zone did not move together, so they were not taken as fixed to the substrate; drift not corrected for this step' : 'too few substrate reference points; drift not corrected for this step');
      if (fTracks[t] >= 20 && fBr[t] / fTracks[t] > 0.2) add(t, 'more than 20% of tracked positions are bridged');
      if (!isStatic && mT > 0 && t >= minLen && t < T - minLen && fTracks[t] < 0.5 * mT) add(t, 'fewer than half the usual number of tracks');
    }
    return { tracks, off, minLen, anyGap, area, areaMeasured, base, tClose, closeWhy, residual, closeFrac, rawA, slope, front, firstGap, srcKind, hasNuc, isStatic, tv, width, closed, t50, fit, signal,
      fSpeed: Array.from(fSpeed, (v, t) => fN[t] ? v / fN[t] : NaN), fIn: Array.from(fIn, (v, t) => fNin[t] >= 10 ? v / fNin[t] : NaN), fTracks, fOrder,
      order: med(fOrder.filter(isFinite)), corrLen, corr, alpha, msd: Array.from(msd, (v, L) => msdN[L] >= 30 ? v / msdN[L] : NaN), kymo, prof, depth, depthMax, field, tContact, stripAxis, phase, agreement, qc,
      edge, frontLoc, frontCV, rough, width0, width0cv, fRough, fWidth, fWidthSd, fCover, cover, auc, mobil, diverg, t50Reached: isFinite(t50), observed: firstGap >= 0 ? tv[T - 1] - tv[firstGap] : NaN,
      p95: quant(tracks.map(t => t.speed), 0.95) || 1 };
  }

  const KEYS = {
    speed: { label: 'Median speed', track: t => t.speed, unit: U => U.spdU, k: U => U.LF * U.TF },
    dirn: { label: 'Directionality', track: t => t.dirn, unit: () => '', k: () => 1 },
    vin: { label: 'Velocity toward the wound', track: t => t.vin, unit: U => U.spdU, k: U => U.LF * U.TF },
    depth: { label: 'Response depth from the wound edge', unit: U => U.lenU },
    closure: { label: 'Closure rate', unit: U => '% of initial area/' + U.timeU },
    front: { label: 'Front speed per edge', unit: U => U.spdU },
    frontLoc: { label: 'Local front speed (median of edge windows)', unit: U => U.spdU },
    frontCV: { label: 'Variation of local front speeds (SD / mean)', unit: () => '' },
    rough: { label: 'Edge roughness', unit: U => U.lenU },
    cover: { label: 'First wound region covered at the last time point', unit: () => '%' },
    auc: { label: 'Mean closure over the movie (area under the curve)', unit: () => '%' },
    mobil: { label: 'Spread of directed motion into the sheet', unit: U => U.spdU },
    diverg: { label: 'Sheet expansion rate (divergence)', unit: U => '%/' + U.timeU },
    order: { label: 'Order parameter', unit: () => '' },
    corrLen: { label: 'Velocity correlation length', unit: U => U.lenU },
    alpha: { label: 'MSD exponent', unit: () => '' },
    closed: { label: 'Wound closed at the last time point', unit: () => '%' },
    t50: { label: 'Time to half closure', unit: U => U.timeU === 'h' ? 'h' : 'frames' },
    sigPeak: { label: 'Peak signal', unit: () => '' },
    sigResp: { label: 'Responding cells', unit: () => '%' },
    sigWave: { label: 'Signal wave speed', unit: U => U.spdU },
    sigLag: { label: 'Signal lead over motion', unit: U => U.dt ? 'min' : 'frames' } };
  function movieValue(M, key, U) {
    const c = KEYS[key];
    if (c.track) return M.tracks.length ? med(M.tracks.map(c.track).filter(isFinite)) * c.k(U) : NaN;
    if (key === 'order') return M.order; if (key === 'alpha') return M.alpha; if (key === 'corrLen') return M.corrLen * U.LF;
    if (key === 'frontLoc') return M.frontLoc * U.LF * U.TF; if (key === 'frontCV') return M.frontCV; if (key === 'rough') return M.rough * U.LF; if (key === 'cover') return M.cover; if (key === 'auc') return M.auc; if (key === 'mobil') return M.mobil ? M.mobil.speed * U.LF * U.TF : NaN; if (key === 'diverg') return M.diverg * 100 * U.TF;
    if (key === 'depth') return M.depth * U.LF; if (key === 'closed') return M.closed; if (key === 't50') return M.t50 / U.TF;
    if (key.startsWith('sig')) { const g = M.signal; if (!g) return NaN; return key === 'sigPeak' ? g.peak : key === 'sigResp' ? g.responders : key === 'sigWave' ? g.wave * U.LF * U.TF : g.lag * (U.dt || 1); }
    if (!M.anyGap || !isFinite(M.slope)) return NaN;
    return key === 'closure' ? -M.slope / M.area[M.firstGap] * 100 * U.TF : M.front * U.LF * U.TF;
  }

  const asc = s => s.replace('µ', 'u').replace('/', '_per_');
  function csvTracks(R, M, U) {
    const k = U.scale, sg = R.hasSig && R.SIG, rows = ['track_id,kind,frame,' + (U.hasTime ? 'time_h,' : '') + 'x_px,y_px,x_stab_px,y_stab_px,' + (U.um ? 'x_stab_um,y_stab_um,' : '') + 'bridged' + (sg ? (R.sigType === 'ratio' ? ',nuclear_cytoplasmic_ratio' : R.sigType === 'ratio_cn' ? ',cytoplasmic_nuclear_ratio' : ',signal_minus_background') : '')], names = ['patch', 'reference', 'nucleus'];
    const emit = i => { const o = M.off[i]; for (let j = 0; j < R.len[i]; j++) { const t = R.t0[i] + j, x = R.X[o + j], y = R.Y[o + j], sx = x - R.drift[2 * t], sy = y - R.drift[2 * t + 1];
      rows.push(i + ',' + names[R.kind[i]] + ',' + (t + 1) + ',' + (U.hasTime ? U.tOf(t).toFixed(4) + ',' : '') + (x * k).toFixed(2) + ',' + (y * k).toFixed(2) + ',' + (sx * k).toFixed(2) + ',' + (sy * k).toFixed(2) + ',' + (U.um ? (sx * U.LF).toFixed(3) + ',' + (sy * U.LF).toFixed(3) + ',' : '') + R.FL[o + j] + (sg ? ',' + (isFinite(R.SIG[o + j]) ? R.SIG[o + j].toFixed(4) : '') : '')); } };
    for (let i = 0; i < R.len.length; i++) if (R.kind[i] === 1 || R.len[i] >= M.minLen) emit(i);
    return rows.join('\n') + '\n';
  }
  function csvSummary(M, U) {
    const sU = asc(U.spdU), lU = U.um ? 'um' : 'px';
    const rows = ['track_id,kind,first_frame,n_frames,path_length_' + lU + ',net_displacement_' + lU + ',mean_speed_' + sU + ',net_velocity_' + sU + ',directionality,heading_deg_ccw_from_right,velocity_toward_wound_' + sU + ',start_distance_from_edge_' + lU + ',bridged_positions' + (M.signal ? ',signal_baseline,signal_peak,signal_peak_frame,responder' : '')];
    for (const t of M.tracks) rows.push([t.id, M.srcKind === 2 ? 'nucleus' : 'patch', t.t0 + 1, t.n, (t.path * U.LF).toFixed(3), (t.net * U.LF).toFixed(3), (t.speed * U.LF * U.TF).toFixed(4), (t.net / (t.n - 1) * U.LF * U.TF).toFixed(4), t.dirn.toFixed(4), t.ang.toFixed(1), isFinite(t.vin) ? (t.vin * U.LF * U.TF).toFixed(4) : '', isFinite(t.d0) ? (t.d0 * U.LF).toFixed(1) : '', t.bridged].concat(M.signal ? (isFinite(t.sigPeak) ? [t.sigBase.toFixed(4), t.sigPeak.toFixed(4), t.sigPeakFrame + 1, t.responder ? 1 : 0] : ['', '', '', '']) : []).join(','));
    return rows.join('\n') + '\n';
  }
  function csvFrames(R, M, U, meta) {
    const sU = asc(U.spdU), lU = U.um ? 'um' : 'px', k2 = U.LF * U.LF, A = meta.W * meta.H, f = (v, d) => isFinite(v) ? v.toFixed(d) : '';
    const rows = ['frame,' + (U.hasTime ? 'time_h,' : '') + 'cell_free_area_' + lU + '2,cell_free_pct_of_field,' + (M.width ? 'mean_wound_width_' + lU + ',' : '') + (M.edge ? 'wound_width_' + lU + ',wound_width_sd_' + lU + ',edge_roughness_' + lU + ',' : '') + (M.fCover ? 'first_wound_region_covered_pct,' : '') + (M.signal ? 'mean_signal,responding_pct,' : '') + 'tracks,mean_speed_' + sU + ',mean_velocity_toward_wound_' + sU + ',order_parameter,cumulative_drift_x_px,cumulative_drift_y_px,drift_source,qc_flags'];
    for (let t = 0; t < R.T; t++) { const last = t === R.T - 1, flags = M.qc.filter(q => q.frame === t + 1).map(q => q.issue).join('; ');
      rows.push([t + 1].concat(U.hasTime ? [U.tOf(t).toFixed(4)] : [], [f(M.area[t] * k2, 1), f(M.area[t] / A * 100, 2)], M.width ? [f(M.width[t] * U.LF, 1)] : [], M.edge ? [f(M.fWidth[t] * U.LF, 1), f(M.fWidthSd[t] * U.LF, 1), f(M.fRough[t] * U.LF, 2)] : [], M.fCover ? [f(M.fCover[t], 1)] : [], M.signal ? [f(M.signal.fMean[t], 4), f(M.signal.fActive[t], 1)] : [], [M.fTracks[t], last ? '' : f(M.fSpeed[t] * U.LF * U.TF, 4), last ? '' : f(M.fIn[t] * U.LF * U.TF, 4), last ? '' : f(M.fOrder[t], 3), (R.drift[2 * t] * U.scale).toFixed(2), (R.drift[2 * t + 1] * U.scale).toFixed(2), t ? ['none', 'substrate', 'whole_field', 'along_the_wound', 'stage_jump_removed'][R.driftSrc[t]] || '' : '', '"' + flags + '"']).join(',')); }
    return rows.join('\n') + '\n';
  }
  // local front speeds, one row per window along each edge
  function csvEdge(M, U) { const sU = asc(U.spdU), lU = U.um ? 'um' : 'px', rows = ['edge,position_along_wound_' + lU + ',window_' + lU + ',front_speed_' + sU + ',r2'];
    for (const o of (M.edge ? M.edge.local : [])) rows.push([o.side ? 'far' : 'near', (o.at * U.LF).toFixed(1), (M.edge.win * U.LF).toFixed(1), (o.v * U.LF * U.TF).toFixed(4), isFinite(o.r2) ? o.r2.toFixed(3) : ''].join(',')); return rows.join('\n') + '\n'; }
  /* Tracks in the biotracks layout of the Cell Migration Standardisation Organisation (Gonzalez-Beltran et al. 2020): a tabular data package of
     objects (one row per position), links (which objects belong to one link) and tracks (which links belong to one track). A patch track neither splits nor merges, so each track is one link. */
  function biotracks(R, M, U, info) {
    const obj = ['cmso_object_id,cmso_frame_id,cmso_x_coord,cmso_y_coord'], lnk = ['cmso_link_id,cmso_object_id'], trk = ['cmso_track_id,cmso_link_id']; let id = 0, L = 0;
    for (const t of M.tracks) { const o = M.off[t.id]; for (let j = 0; j < t.n; j++) { const f = t.t0 + j; obj.push(id + ',' + f + ',' + ((R.X[o + j] - R.drift[2 * f]) * U.LF).toFixed(3) + ',' + ((R.Y[o + j] - R.drift[2 * f + 1]) * U.LF).toFixed(3)); lnk.push(L + ',' + id); id++; } trk.push(L + ',' + L); L++; }
    const fld = (name, type, description) => ({ name, type, description }), res = (name, path, fields, pk) => ({ name, path, format: 'csv', mediatype: 'text/csv', schema: Object.assign({ fields }, pk ? { primaryKey: pk } : {}) });
    const pkg = { name: 'cmso_tracks', title: (info && info.title) || 'ScratchTracker tracks', profile: 'tabular-data-package', cmso_spec_version: '0.1', author_institute: (info && info.institute) || '', software: 'ScratchTracker ' + ((info && info.version) || ''),
      space_unit: U.um ? 'micron' : 'pixel', time_unit: 'frame', frame_interval_min: U.dt || null, coordinates: 'stage drift removed; origin at the top left of the first image', objects_are: M.srcKind === 2 ? 'nuclei' : 'texture patches, which follow the sheet and are not single cells',
      resources: [res('cmso_objects_table', 'objects.csv', [fld('cmso_object_id', 'integer', 'position of one tracked point in one frame'), fld('cmso_frame_id', 'integer', 'frame, counted from 0'), fld('cmso_x_coord', 'number', 'x'), fld('cmso_y_coord', 'number', 'y')], 'cmso_object_id'),
        Object.assign(res('cmso_links_table', 'links.csv', [fld('cmso_link_id', 'integer', 'link'), fld('cmso_object_id', 'integer', 'object in the link')]), { schema: { fields: [fld('cmso_link_id', 'integer', 'link'), fld('cmso_object_id', 'integer', 'object in the link')], foreignKeys: [{ fields: 'cmso_object_id', reference: { datapackage: '', resource: 'cmso_objects_table', fields: 'cmso_object_id' } }] } }), res('cmso_tracks_table', 'tracks.csv', [fld('cmso_track_id', 'integer', 'track'), fld('cmso_link_id', 'integer', 'link in the track')])] };
    return { 'objects.csv': obj.join('\n') + '\n', 'links.csv': lnk.join('\n') + '\n', 'tracks.csv': trk.join('\n') + '\n', 'dp.json': JSON.stringify(pkg, null, 2) };
  }
  /* ---------- manual outlines ---------- */
  // Polygons, as lists of [x, y] in shares of the field, filled on the mask grid by the even-odd rule at the centers of the cells. Several polygons are joined.
  function rasterPolys(polys, mw, mh) { const out = new Uint8Array(mw * mh);
    for (const p of polys || []) { if (!p || p.length < 3) continue; const n = p.length;
      for (let j = 0; j < mh; j++) { const y = (j + 0.5) / mh, xs = []; for (let i = 0; i < n; i++) { const a = p[i], b = p[(i + 1) % n]; if ((a[1] <= y) !== (b[1] <= y)) xs.push(a[0] + (y - a[1]) * (b[0] - a[0]) / (b[1] - a[1])); }
        xs.sort((u, v) => u - v); for (let k = 0; k + 1 < xs.length; k += 2) { const x0 = Math.max(0, Math.ceil(xs[k] * mw - 0.5)), x1 = Math.min(mw - 1, Math.floor(xs[k + 1] * mw - 0.5)); for (let x = x0; x <= x1; x++) out[j * mw + x] = 1; } } }
    return out; }
  // A result of the same shape as a static photo series, from one mask per chosen frame. It carries the area and the mean width of the cell-free zone and no tracks.
  function staticFrom(list, mw, mh, W, H, mq) { const T = list.length, cell = mw * mh, masks = new Uint8Array(cell * T), gapFrac = new Float32Array(T), hasGap = new Uint8Array(T), width = new Float32Array(T).fill(NaN), e = new Float32Array(0);
    for (let t = 0; t < T; t++) { const m = list[t]; let c = 0, cx = 0, cy = 0; for (let i = 0; i < cell; i++) if (m[i]) { c++; cx += i % mw; cy += (i / mw) | 0; } if (!c) continue; masks.set(m, t * cell); gapFrac[t] = c / cell; hasGap[t] = 1; cx /= c; cy /= c;
      let sxx = 0, syy = 0; for (let i = 0; i < cell; i++) if (m[i]) { const x = i % mw - cx, y = ((i / mw) | 0) - cy; sxx += x * x; syy += y * y; } const vertical = syy >= sxx, lines = new Uint8Array(vertical ? mh : mw); for (let i = 0; i < cell; i++) if (m[i]) lines[vertical ? (i / mw) | 0 : i % mw] = 1; let nl = 0; for (const v of lines) nl += v; width[t] = c * mq / nl; }
    return { X: e, Y: e, FL: new Uint8Array(0), SIG: null, sigBg: new Float32Array(T), hasSig: false, sigType: 'intensity', t0: new Int32Array(0), len: new Int32Array(0), kind: new Uint8Array(0), drift: new Float32Array(2 * T), driftSrc: new Uint8Array(T), nRef: new Int32Array(T), nAct: new Int32Array(T), nNuc: new Int32Array(T), fmean: new Float32Array(T), hasNuc: false, isStatic: true, width, masks, mw, mh, mq, gapFrac, hasGap, W, H, T, params: { static: true }, why: {} }; }
  // Dice coefficient of two masks: twice the shared area over the sum of the two areas. Two empty masks agree fully.
  function dice(a, b) { let na = 0, nb = 0, ab = 0; for (let i = 0; i < a.length; i++) { if (a[i]) na++; if (b[i]) { nb++; if (a[i]) ab++; } } return na + nb ? 2 * ab / (na + nb) : 1; }
  return { fitClosure, halfDepth, med, quant, units, compute, KEYS, movieValue, csvTracks, csvSummary, csvFrames, csvEdge, biotracks, rasterPolys, staticFrom, dice };
})();
if (typeof module !== 'undefined') module.exports = Metrics;

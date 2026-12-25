'use strict';
const test = require('node:test'), assert = require('node:assert');
const T = require('../tracker.js'), Stats = require('../stats.js'), Metrics = require('../metrics.js');
const close = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, (msg || '') + ' expected ' + b + ' got ' + a);

/* deterministic textured image, shifted by a known sub-pixel amount */
function rng(seed) { let s = seed >>> 0; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }
function texture(W, H, seed) { const r = rng(seed), blobs = []; for (let i = 0; i < 900; i++) blobs.push([r() * (W + 80) - 40, r() * (H + 80) - 40, 2 + r() * 3, 40 + r() * 120]); return blobs; }
function render(blobs, W, H, dx, dy, gap, noiseSeed) { const f = new Float32Array(W * H).fill(30), r = rng(noiseSeed || 1);
  for (const [bx, by, s, a] of blobs) { if (gap && bx > gap[0] && bx < gap[1]) continue; const cx = bx + dx, cy = by + dy, R = Math.ceil(3 * s);
    for (let y = Math.max(0, Math.floor(cy - R)); y <= Math.min(H - 1, Math.ceil(cy + R)); y++) for (let x = Math.max(0, Math.floor(cx - R)); x <= Math.min(W - 1, Math.ceil(cx + R)); x++) f[y * W + x] += a * Math.exp(-((x - cx) ** 2 + (y - cy) ** 2) / (2 * s * s)); }
  const g = new Uint8Array(W * H); for (let i = 0; i < g.length; i++) g[i] = Math.max(0, Math.min(255, f[i] + (r() - 0.5) * 4)); return g; }

test('Lucas-Kanade tracks recover a known uniform translation', () => {
  const W = 320, H = 240, b = texture(W, H, 7), frames = []; for (let t = 0; t < 8; t++) frames.push(render(b, W, H, 1.7 * t, -0.6 * t, null, t + 1));
  const R = T.runTracking(frames, W, H, { drift: 'none', findGap: false }), M = Metrics.compute(R, { W, H }, { minLen: 4 });
  assert.ok(M.tracks.length > 50, 'enough tracks');
  close(Metrics.med(M.tracks.map(t => t.nx / (t.n - 1))), 1.7, 0.05, 'x step'); close(Metrics.med(M.tracks.map(t => t.ny / (t.n - 1))), -0.6, 0.05, 'y step');
  close(M.order, 1, 0.02, 'order parameter of uniform motion'); close(M.alpha, 2, 0.05, 'MSD exponent of straight-line motion');
});

test('whole-field drift mode removes a pure stage translation', () => {
  const W = 320, H = 240, b = texture(W, H, 11), frames = [], d = [[0, 0], [2.2, -1.1], [1.4, 0.9], [3.9, 2.0], [3.1, 0.2], [5.0, -0.7]];
  for (let t = 0; t < d.length; t++) frames.push(render(b, W, H, d[t][0], d[t][1], null, t + 5));
  const R = T.runTracking(frames, W, H, { drift: 'global', findGap: false });
  for (let t = 0; t < d.length; t++) { close(R.drift[2 * t], d[t][0], 0.08, 'drift x frame ' + t); close(R.drift[2 * t + 1], d[t][1], 0.08, 'drift y frame ' + t); }
});

test('nucleus detection finds isolated blobs at sub-pixel accuracy', () => {
  const W = 200, H = 160, pts = [[40.3, 50.7], [120.5, 40.2], [90.1, 110.6], [160.8, 120.4]], g = new Uint8Array(W * H).fill(10);
  for (const [cx, cy] of pts) for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const v = 150 * Math.exp(-((x - cx) ** 2 + (y - cy) ** 2) / (2 * 3.5 * 3.5)); if (v > 0.5) g[y * W + x] = Math.min(255, g[y * W + x] + v); }
  const det = T.detectNuclei(g, W, H, 12, 4); assert.strictEqual(det.length, pts.length);
  for (const [cx, cy] of pts) { const best = Math.min(...det.map(d => Math.hypot(d.x - cx, d.y - cy))); assert.ok(best < 0.5, 'nucleus within half a pixel, got ' + best); }
});

test('TIFF metadata: ImageJ and OME descriptions give pixel size, interval and channels', () => {
  const ij = T.tiffMeta({ t270: ['ImageJ=1.53t\nimages=60\nchannels=2\nframes=30\nhyperstack=true\nunit=micron\nfinterval=600\n'], t282: [[1538462, 1000000]] });
  assert.strictEqual(ij.nC, 2); close(ij.dtmin, 10, 1e-9); close(ij.umpx, 0.65, 1e-4);
  const ome = T.tiffMeta({ t270: ['<?xml version="1.0"?><OME xmlns="x"><Image><Pixels SizeC="1" SizeT="20" PhysicalSizeX="0.325" PhysicalSizeXUnit="µm" TimeIncrement="2" TimeIncrementUnit="min"/></Image></OME>'] });
  close(ome.umpx, 0.325, 1e-9); close(ome.dtmin, 2, 1e-9); assert.strictEqual(ome.nC, 1);
  const none = T.tiffMeta({}); assert.strictEqual(none.umpx, null); assert.strictEqual(none.dtmin, null);
});

test('AVI parser reads an uncompressed bottom-up 8-bit frame', () => {
  const W = 4, H = 2, u32 = v => [v & 255, (v >> 8) & 255, (v >> 16) & 255, (v >>> 24) & 255], cc = s => [...s].map(c => c.charCodeAt(0));
  const pal = []; for (let i = 0; i < 256; i++) pal.push(i, i, i, 0);
  const strf = [...u32(40), ...u32(W), ...u32(H), 1, 0, 8, 0, ...u32(0), ...u32(W * H), ...u32(0), ...u32(0), ...u32(256), ...u32(0), ...pal];
  const frame = [5, 6, 7, 8, 1, 2, 3, 4]; // bottom row first
  const movi = [...cc('movi'), ...cc('00db'), ...u32(8), ...frame], hdrl = [...cc('hdrl'), ...cc('strf'), ...u32(strf.length), ...strf];
  const body = [...cc('AVI '), ...cc('LIST'), ...u32(hdrl.length), ...hdrl, ...cc('LIST'), ...u32(movi.length), ...movi], buf = new Uint8Array([...cc('RIFF'), ...u32(body.length), ...body]);
  const a = T.parseAVI(buf); assert.strictEqual(a.W, W); assert.strictEqual(a.H, H); assert.strictEqual(a.chunks.length, 1);
  assert.deepStrictEqual(Array.from(T.aviRawFrame(buf, a, a.chunks[0][0])), [1, 2, 3, 4, 5, 6, 7, 8]);
});

/* reference values below were computed with SciPy 1.18 */
const G = [{ name: 'a', values: [1, 2, 3.2, 2] }, { name: 'b', values: [2.5, 3.9, 4.1, 3.3] }, { name: 'c', values: [6, 5.2, 7.1, 3.9] }];
test('studentized range distribution matches SciPy', () => {
  for (const [q, k, df, sf] of [[3.5, 3, 6, 0.1054], [4.2, 4, 12, 0.049918], [2.0, 2, 4, 0.2302], [5.5, 6, 20, 0.01015], [3.0, 3, 2, 0.28835], [8, 5, 3, 0.042043], [3.3, 8, 60, 0.29327]]) close(1 - Stats.ptukey(q, k, df), sf, 2e-6, 'q=' + q);
});
test('one-way ANOVA with Tukey-Kramer matches SciPy', () => {
  const r = Stats.oneWay([{ name: 'a', values: [1, 2, 3.2] }, { name: 'b', values: [2.5, 3.9, 4.1, 3.3] }, { name: 'c', values: [6, 5.2, 7.1] }]);
  close(r.F, 15.3149, 1e-4); close(r.p, 2.7764e-3, 1e-7); close(r.pairs[0].p, 0.184769, 1e-5); close(r.pairs[1].p, 0.002434, 1e-5); close(r.pairs[2].p, 0.015906, 1e-5);
});
test('Kruskal-Wallis with Dunn-Holm matches SciPy', () => {
  const r = Stats.kruskal(G); close(r.H, 8.43398, 1e-5); close(r.p, 0.014743, 1e-6); close(r.pairs[0].raw, 0.1272, 1e-5); close(r.pairs[1].raw, 0.0037, 1e-5); close(r.pairs[1].p, 0.01109, 1e-5); close(r.pairs[0].p, 0.2544, 1e-4);
});
test('exact permutation test matches SciPy', () => {
  const r = Stats.permutation(G); assert.strictEqual(r.exact, true); assert.strictEqual(r.n, 34650); close(r.p, 0.001385, 1e-6);
  close(r.pairs[0].raw, 0.05714, 1e-5); close(r.pairs[1].raw, 0.02857, 1e-5); close(r.pairs[2].raw, 0.08571, 1e-5);
  close(Stats.permutation([{ name: 'a', values: [1, 2, 3] }, { name: 'b', values: [4, 5, 6.5] }]).p, 0.1, 1e-12);
});
test('unit conversion', () => { const U = Metrics.units(0.65, 20, 2); close(U.LF, 1.3, 1e-12); close(U.TF, 3, 1e-12); assert.strictEqual(U.spdU, 'µm/h'); assert.strictEqual(Metrics.units(0, 0, 1).spdU, 'px/frame'); });

test('closure models: parameters are recovered and the generating model is chosen', () => {
  const tv = Array.from({ length: 16 }, (_, i) => i * 2);
  const e = Metrics.fitClosure(tv, tv.map(t => Math.exp(-0.07 * t))); assert.strictEqual(e.best.name, 'exponential'); close(e.best.k, 0.07, 1e-4); close(e.best.t50, Math.LN2 / 0.07, 0.02);
  const l = Metrics.fitClosure(tv, tv.map(t => t <= 6 ? 1 : 1 - 0.04 * (t - 6))); assert.strictEqual(l.best.name, 'lag then constant rate'); close(l.best.k, 0.04, 2e-3); close(l.best.lag, 6, 0.4);
  const c = Metrics.fitClosure(tv, tv.map(t => 1 - 0.02 * t)); assert.strictEqual(c.best.name, 'constant rate'); close(c.best.k, 0.02, 1e-9);
  assert.strictEqual(Metrics.fitClosure([0, 1], [1, 0.9]), null);
});

test('static series: each photo is outlined on its own and width follows the true gap', () => {
  const W = 480, H = 320, b = texture(W, H, 21), r = rng(77); for (let i = 0; i < 2600; i++) b.push([r() * W, r() * H, 2 + (i % 3), 60 + (i % 50)]); // dense, cell-like texture
  const gaps = [[120, 360], [150, 330], [180, 300]], frames = gaps.map((g, i) => render(b, W, H, 0, 0, g, 40 + i));
  const R = T.runStatic(frames, W, H, {}), M = Metrics.compute(R, { W, H }, { times: [0, 12, 24] });
  assert.ok(M.isStatic && M.tracks.length === 0); assert.deepStrictEqual(Array.from(R.hasGap), [1, 1, 1]);
  // the outline sits a fixed margin inside the texture edge, so changes in width are tested, not absolute width
  close(R.width[0] - R.width[1], 60, 15, 'width change, photos 1 to 2'); close(R.width[1] - R.width[2], 60, 15, 'width change, photos 2 to 3');
  assert.ok(M.closed > 35 && M.closed < 70, 'closed ' + M.closed); close(-(R.width[2] - R.width[0]) / 24 / 2, M.front, 0.5, 'front speed per hour');
});

test('signal and motion: a known lead of the signal over speed is recovered', () => {
  const N = 60, n = 40, T2 = n, np = N * n, X = new Float32Array(np), Y = new Float32Array(np), SIG = new Float32Array(np), FL = new Uint8Array(np), r = rng(5);
  for (let i = 0; i < N; i++) { const s = new Float64Array(n); for (let p = 0; p < 3; p++) { const c = 4 + Math.floor(r() * (n - 12)); for (let k = c; k < Math.min(n, c + 4); k++) s[k] += 1 + r(); }
    let x = 50 + 3 * i; for (let k = 0; k < n; k++) { X[i * n + k] = x; Y[i * n + k] = 20 + 5 * i; SIG[i * n + k] = 100 * (1 + s[k]) + r(); x += 1 + 2 * (k >= 3 ? s[k - 3] : 0) + 0.05 * r(); } } // speed follows signal 3 frames later
  const R = { X, Y, FL, SIG, hasSig: true, sigType: 'intensity', sigSd: new Float32Array(T2).fill(1), t0: new Int32Array(N), len: new Int32Array(N).fill(n), kind: new Uint8Array(N), drift: new Float32Array(2 * T2), driftSrc: new Uint8Array(T2), masks: new Uint8Array(4 * T2), mw: 2, mh: 2, mq: 4, T: T2, hasGap: new Uint8Array(T2), gapFrac: new Float32Array(T2), params: { drift: 'none' } };
  const M = Metrics.compute(R, { W: 400, H: 400 }, { minLen: 6 });
  assert.strictEqual(M.signal.lag, 3); assert.ok(M.signal.corr > 0.6, 'correlation ' + M.signal.corr); assert.ok(M.signal.responders > 90);
});

test('signal-only: a wave leaving a wound is timed on motionless cells', () => {
  const T = require('../tracker.js'), Mx = require('../metrics.js'), M = Mx.Metrics || Mx;
  const W = 480, H = 240, N = 110, v = 4, frames = []; let s = 7; const rnd = () => (s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  const cells = []; for (let y = 8; y < H - 6; y += 10) for (let x = 60; x < W - 6; x += 10) cells.push([x + rnd() * 3, y + rnd() * 3]); // wound occupies x < 50
  for (let t = 0; t < N; t++) { const f = new Uint8Array(W * H).fill(8); for (let i = 0; i < f.length; i++) f[i] += rnd() * 3;
    for (const [cx, cy] of cells) { const on = t >= (cx - 50) / v + 5, a = on ? 60 + 150 * Math.exp(-(t - ((cx - 50) / v + 5)) / 40) : 60; for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) { const d = i * i + j * j; if (d <= 9) { const p = (Math.round(cy) + j) * W + Math.round(cx) + i; f[p] = Math.min(255, f[p] + a * Math.exp(-d / 6)); } } }
    frames.push(f); }
  const R = T.runSignal(frames, W, H, { nucDiam: 7, nucSens: 2 }, null, null), m = M.compute(R, { W, H, scale: 1 }, { minLen: 6, source: 'nuc' });
  assert.ok(R.signalOnly && R.len.length > 0.8 * cells.length && R.len.length < 1.2 * cells.length, 'cells found: ' + R.len.length + ' of ' + cells.length);
  assert.ok(m.signal && Math.abs(m.signal.wave - v) / v < 0.25, 'wave speed ' + (m.signal && m.signal.wave) + ' against ' + v);
  assert.ok(m.signal.responders > 80, 'responders ' + m.signal.responders);
});

test('closure: a residue that stops shrinking, and a zone that disappears, both count as closed', () => {
  const W = 160, H = 120, b = texture(W, H, 11), frames = []; for (let t = 0; t < 30; t++) frames.push(render(b, W, H, 0.3 * t, 0, null, t + 1));
  const R = T.runTracking(frames, W, H, { drift: 'none', findGap: false }), n = R.T, set = (f, has) => { R.gapFrac = Float32Array.from(f); R.hasGap = Uint8Array.from(has); };
  // falls from 30% of the field to a flat residue of 6% of the start at frame 20
  set(Array.from({ length: n }, (_, t) => (t < 20 ? 0.3 * (1 - 0.047 * t) : 0.3 * 0.06)), new Array(n).fill(1));
  let M = Metrics.compute(R, { W, H }, { minLen: 4 }); assert.ok(M.tClose >= 19 && M.tClose <= 21, 'plateau closure frame ' + M.tClose); assert.strictEqual(M.closeWhy, 'plateau'); close(M.closed, 100, 1e-9); assert.strictEqual(M.area[n - 1], 0); assert.ok(M.areaMeasured[n - 1] > 0);
  M = Metrics.compute(R, { W, H }, { minLen: 4, closeFrac: 0 }); assert.strictEqual(M.tClose, -1); close(M.closed, 94, 0.5);
  // still shrinking at the end: not closed, even below the threshold
  set(Array.from({ length: n }, (_, t) => 0.3 * (1 - t / (n + 1))), new Array(n).fill(1)); M = Metrics.compute(R, { W, H }, { minLen: 4 }); assert.strictEqual(M.tClose, -1);
  // the zone is lost after frame 17 and never returns
  set(Array.from({ length: n }, (_, t) => (t <= 17 ? 0.3 * (1 - 0.05 * t) : 0)), Array.from({ length: n }, (_, t) => (t <= 17 ? 1 : 0))); R.gapEnd = 'closed';
  M = Metrics.compute(R, { W, H }, { minLen: 4, closeFrac: 0 }); assert.strictEqual(M.tClose, 18); assert.strictEqual(M.closeWhy, 'limit'); close(M.closed, 100, 1e-9); assert.ok(M.slope < 0);
});

test('response depth: where a distance profile falls to half its edge value', () => {
  let r = Metrics.halfDepth([4, 4, 3, 1, 0.5, 0.2], 40); close(r.depth, 120, 1e-9); close(r.edge, 4, 1e-12);   // crosses 2 halfway between the centers of band 2 (100) and band 3 (140)
  r = Metrics.halfDepth([4, 3.9, 3.8, 3.7], 40); assert.ok(isNaN(r.depth)); close(r.reach, 160, 1e-9);        // never falls: depth undefined, reach given
  r = Metrics.halfDepth([2, 4, 1.5, NaN, 0.1], 40); close(r.depth, 60 + (4 - 2) / (4 - 1.5) * 40, 1e-9);      // edge value is the larger of the first two bands; stops at missing data
  r = Metrics.halfDepth([-1, -0.5, 0.2], 40); assert.ok(isNaN(r.depth) && isNaN(r.reach));                    // no motion toward the wound at the edge
});

test('healing phases: first contact, closure and band averages within each phase', () => {
  const W = 160, H = 120, b = texture(W, H, 21), frames = []; for (let t = 0; t < 30; t++) frames.push(render(b, W, H, 0.4 * t, 0, null, t + 1));
  const R = T.runTracking(frames, W, H, { drift: 'none', findGap: false }), n = R.T, mq = R.mq || 4, mw = R.mw || Math.ceil(W / mq), mh = R.mh || Math.ceil(H / mq);
  R.mq = mq; R.mw = mw; R.mh = mh; R.masks = new Uint8Array(n * mw * mh); R.gapFrac = new Float32Array(n); R.hasGap = new Uint8Array(n); R.gapEnd = 'closed';
  // a horizontal strip that narrows; from frame 10 the edges touch over the middle fifth of its length; from frame 20 no zone is left
  for (let t = 0; t < 20; t++) { const half = Math.max(1, Math.round((mh / 4) * (1 - t / 22))); let c = 0;
    for (let y = Math.floor(mh / 2) - half; y < Math.floor(mh / 2) + half; y++) for (let x = 0; x < mw; x++) { if (t >= 10 && x >= 0.4 * mw && x < 0.6 * mw) continue; R.masks[t * mw * mh + y * mw + x] = 1; c++; }
    R.gapFrac[t] = c / (mw * mh); R.hasGap[t] = 1; }
  const M = Metrics.compute(R, { W, H }, { minLen: 4, closeFrac: 0 });
  assert.strictEqual(M.stripAxis, 'x'); assert.strictEqual(M.tContact, 10); assert.strictEqual(M.tClose, 20); assert.deepStrictEqual(M.phase.bounds, [M.base, 10, 20, n - 1]); assert.strictEqual(M.kymo.seamFrom, 20);
  // the texture moves at 0.4 px per frame everywhere, so every phase reads that speed in the band at the edge, including phase 3, where distance refers to the last zone
  for (let p = 0; p < 3; p++) close(M.phase.speed[p][0], 0.4, 0.06);
  // a zone that does not span the field has no first contact
  R.masks.fill(0); for (let t = 0; t < 20; t++) { let c = 0; for (let y = 10; y < 18; y++) for (let x = 10; x < 20; x++) { R.masks[t * mw * mh + y * mw + x] = 1; c++; } R.gapFrac[t] = c / (mw * mh) * (1 - t / 25); }
  const M2 = Metrics.compute(R, { W, H }, { minLen: 4, closeFrac: 0 }); assert.strictEqual(M2.stripAxis, ''); assert.strictEqual(M2.tContact, -1); assert.strictEqual(M2.tClose, 20);
});

test('the page script compiles', () => {
  const html = require('fs').readFileSync(require('path').join(__dirname, '..', 'index.html'), 'utf8'), blocks = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
  assert.ok(blocks.length >= 1); for (const b of blocks) new (require('vm').Script)(b, { filename: 'index.html inline script' });
});

test('a wound without a usable substrate reference is corrected along its axis, and a stage jump is removed whole', () => {
  const W = 400, H = 300, r = rng(21), blobs = []; for (let i = 0; i < 1400; i++) { const x = r() * (W + 80) - 40; if (x > 150 && x < 250) continue; blobs.push([x, r() * (H + 120) - 60, 2 + r() * 3, 40 + r() * 120]); }
  const frames = [], n = 12, jump = [-11, 9], vy = 0.6, vin = 0.8;
  for (let t = 0; t < n; t++) { const f = new Float32Array(W * H).fill(30), q = rng(t + 3), sx = t ? jump[0] : 0, sy = (t ? jump[1] : 0) + vy * t;
    for (const [bx, by, s, a] of blobs) { const cx = bx + sx + (bx < 200 ? vin : -vin) * t, cy = by + sy, R = Math.ceil(3 * s);
      for (let y = Math.max(0, Math.floor(cy - R)); y <= Math.min(H - 1, Math.ceil(cy + R)); y++) for (let x = Math.max(0, Math.floor(cx - R)); x <= Math.min(W - 1, Math.ceil(cx + R)); x++) f[y * W + x] += a * Math.exp(-((x - cx) ** 2 + (y - cy) ** 2) / (2 * s * s)); }
    const g = new Uint8Array(W * H); for (let i = 0; i < g.length; i++) g[i] = Math.max(0, Math.min(255, f[i] + (q() - 0.5) * 4)); frames.push(g); }
  const R = T.runTracking(frames, W, H, {}), src = Array.from(R.driftSrc);
  assert.strictEqual(src[1], 4, 'the first step is taken as a stage jump (sources ' + src.join('') + ')');
  { const mw = R.mw, mh = R.mh, m = R.masks.subarray((n - 1) * mw * mh, n * mw * mh); let top = 0, bot = 0; for (let x = 0; x < mw; x++) { top += m[x]; bot += m[(mh - 1) * mw + x]; } assert.ok(top > 0 && bot > 0, 'after the field has drifted along the wound, the zone still reaches the top and bottom borders (' + top + ', ' + bot + ')'); }
  close(R.drift[2], jump[0], 1.0, 'jump x'); close(R.drift[3], jump[1] + vy, 0.3, 'jump y');
  assert.ok(src.slice(2).every(v => v === 3), 'later steps are corrected along the wound (sources ' + src.join('') + ')');
  close(R.drift[2 * (n - 1) + 1] - R.drift[3], vy * (n - 2), 0.3, 'drift along the wound'); close(R.drift[2 * (n - 1)], R.drift[2], 1e-6, 'no correction across the wound after the jump');
  const off = R.driftAxis === false; assert.ok(!off);
  const R0 = T.runTracking(frames, W, H, { driftAxis: false, jumpPx: 0 }); assert.ok(Array.from(R0.driftSrc).every(v => v === 0 || v === 1), 'both rules can be switched off');
});

test('principal components: variances, shares, loadings and scores of a known table', () => {
  // two measures that move together and a third that does not; the result is checked against the defining equations
  const rows = [[1, 2.1, 5], [2, 3.9, 1], [3, 6.2, 4], [4, 7.8, 2], [5, 10.1, 6], [6, 11.9, 3]], P = Stats.pca(rows);
  const n = rows.length, p = 3, mean = [0, 1, 2].map(j => rows.reduce((a, r) => a + r[j], 0) / n), sd = mean.map((m, j) => Math.sqrt(rows.reduce((a, r) => a + (r[j] - m) ** 2, 0) / (n - 1))), Z = rows.map(r => r.map((v, j) => (v - mean[j]) / sd[j])), C = (i, j) => Z.reduce((a, z) => a + z[i] * z[j], 0) / (n - 1);
  close(P.values.reduce((a, b) => a + b, 0), p, 1e-9, 'variances sum to the number of measures'); assert.ok(P.values[0] >= P.values[1] && P.values[1] >= P.values[2], 'components are ordered');
  for (let c = 0; c < p; c++) { const v = P.vectors[c]; close(v.reduce((a, x) => a + x * x, 0), 1, 1e-9, 'unit vector'); for (let i = 0; i < p; i++) close([0, 1, 2].reduce((a, j) => a + C(i, j) * v[j], 0), P.values[c] * v[i], 1e-9, 'eigenvector equation'); }
  for (let c = 0; c < p; c++) { const s = P.scores.map(r => r[c]); close(s.reduce((a, b) => a + b, 0), 0, 1e-9, 'scores are centered'); close(s.reduce((a, b) => a + b * b, 0) / (n - 1), P.values[c], 1e-9, 'score variance is the component variance'); }
  close(P.scores.reduce((a, r) => a + r[0] * r[1], 0), 0, 1e-9, 'components are uncorrelated');
  assert.ok(P.explained[0] > 0.6 && Math.abs(P.loadings[0][0]) > 0.95 && Math.abs(P.loadings[0][1]) > 0.95, 'the two measures that move together carry the first component');
  assert.strictEqual(Stats.pca([[1, 2], [2, 2], [3, 2]]), null, 'a measure without variation is refused');
});

test('effect sizes: critical t, Welch interval, Hedges g, Cliff delta and Holm adjustment', () => {
  // critical values from standard t tables
  close(Stats.tCrit(0.05, 4), 2.776445, 1e-5, 't(4)'); close(Stats.tCrit(0.05, 10), 2.228139, 1e-5, 't(10)'); close(Stats.tCrit(0.05, 1e7), 1.959964, 1e-4, 'normal limit'); close(Stats.tCrit(0.01, 6), 3.707428, 1e-5, 't(6), 1%');
  const a = [3.1, 2.7, 3.3, 3.0], b = [7.2, 8.8, 7.3, 6.6], e = Stats.effect(a, b);
  // worked by hand: means 3.025 and 7.475; sums of squares 0.1875 and 2.6275, so variances 0.0625 and 2.6275 / 3
  const v1 = 0.0625, v2 = 2.6275 / 3, se = Math.sqrt(v1 / 4 + v2 / 4), df = (v1 / 4 + v2 / 4) ** 2 / (((v1 / 4) ** 2 + (v2 / 4) ** 2) / 3), tc = Stats.tCrit(0.05, df);
  close(e.diff, 4.45, 1e-9, 'difference'); close(e.df, df, 1e-9, 'Satterthwaite df'); close(e.lo, 4.45 - tc * se, 1e-9, 'lower'); close(e.hi, 4.45 + tc * se, 1e-9, 'upper'); assert.ok(e.df > 3 && e.df < 6);
  const sp = Math.sqrt((3 * v1 + 3 * v2) / 6), J = 1 - 3 / (4 * 8 - 9); close(e.g, J * 4.45 / sp, 1e-9, 'Hedges g'); assert.ok(e.gLo < e.g && e.g < e.gHi && e.gLo > 0);
  close(e.cliff, 1, 1e-12, 'every b above every a'); close(Stats.effect([1, 2, 3], [2, 3, 4]).cliff, (6 - 1) / 9, 1e-12, 'Cliff delta with ties');
  assert.strictEqual(Stats.effect([1], [2, 3]), null);
  const h = Stats.holm([0.01, 0.04, NaN, 0.03, 0.005]); close(h[4], 0.02, 1e-12); close(h[0], 0.03, 1e-12); close(h[3], 0.06, 1e-12); close(h[1], 0.06, 1e-12); assert.ok(Number.isNaN(h[2]));
  const r = Stats.oneWay([{ name: 'a', values: a }, { name: 'b', values: b }]); close(r.eta2, r.F * r.d1 / (r.F * r.d1 + r.d2), 1e-9, 'eta squared from F');
});

test('focus flags follow abrupt changes of texture level and ignore a slow trend', () => {
  const W = 160, H = 120, b = texture(W, H, 11), frames = []; for (let t = 0; t < 40; t++) frames.push(render(b, W, H, 0.3 * t, 0, null, t + 1));
  const R = T.runTracking(frames, W, H, { drift: 'none', findGap: false }), n = R.T; R.gapFrac = Float32Array.from({ length: n }, (_, t) => 0.3 * (1 - 0.01 * t)); R.hasGap = new Uint8Array(n).fill(1);
  const flagged = M => M.qc.filter(q => /focus differs/.test(JSON.stringify(q))).length;
  R.sharp = Float32Array.from({ length: n }, (_, t) => 0.4 + 0.6 * Math.min(1, t / 24)); let M = Metrics.compute(R, { W, H }, { minLen: 4 });
  assert.strictEqual(M.base, 0, 'a slow rise of the texture level leaves the baseline on the first frame'); assert.strictEqual(flagged(M), 0, 'and marks no frame');
  R.sharp = Float32Array.from({ length: n }, (_, t) => (t < 5 ? 0.45 : 1)); M = Metrics.compute(R, { W, H }, { minLen: 4 });
  assert.strictEqual(M.base, 5, 'five blurred frames at the start move the baseline to the first sharp frame'); assert.strictEqual(flagged(M), 5, 'and are marked');
  R.sharp = Float32Array.from({ length: n }, (_, t) => (t === 20 ? 0.5 : 1)); M = Metrics.compute(R, { W, H }, { minLen: 4 }); assert.strictEqual(M.base, 0); assert.strictEqual(flagged(M), 1, 'a single blurred frame in the middle is marked');
});

test('wound edge of a strip that narrows at a known rate: local front speeds, roughness, width, mean closure and coverage', () => {
  const W = 160, H = 160, b = texture(W, H, 21), frames = []; for (let t = 0; t < 30; t++) frames.push(render(b, W, H, 0.4 * t, 0, null, t + 1));
  const R = T.runTracking(frames, W, H, { drift: 'none', findGap: false }), n = R.T, mq = R.mq, mw = R.mw, mh = R.mh, cell = mw * mh;
  R.masks = new Uint8Array(n * cell); R.gapFrac = new Float32Array(n); R.hasGap = new Uint8Array(n); R.gapEnd = 'closed'; R.tex = new Uint8Array(n * cell).fill(1);
  // a horizontal strip whose two edges each advance by 0.4 mask cells (1.6 px) per frame; no zone is left from frame 20
  const half = t => Math.round(12 - 0.4 * t);
  for (let t = 0; t < 20; t++) { let c = 0; for (let y = mh / 2 - half(t); y < mh / 2 + half(t); y++) for (let x = 0; x < mw; x++) { R.masks[t * cell + y * mw + x] = 1; R.tex[t * cell + y * mw + x] = 0; c++; } R.gapFrac[t] = c / cell; R.hasGap[t] = 1; }
  const M = Metrics.compute(R, { W, H }, { minLen: 4, closeFrac: 0 });
  assert.strictEqual(M.stripAxis, 'x'); assert.strictEqual(M.edge.local.length, 2 * Math.floor(mw / 10)); close(M.frontLoc, 1.6, 0.12, 'local front speed'); assert.ok(M.frontCV < 0.05); close(M.rough, 0, 1e-6, 'roughness of a straight edge');
  close(M.width0, 24 * mq, 1e-6, 'starting width'); close(M.width0cv, 0, 1e-9); close(M.front, 1.6, 0.15, 'front speed from area');
  close(M.fCover[10], (1 - half(10) / 12) * 100, 0.5, 'coverage at frame 10'); assert.strictEqual(M.cover, 100); assert.ok(M.auc > 30 && M.auc < 80); assert.ok(!M.t50Reached === false);
  close(Metrics.movieValue(M, 'frontLoc', Metrics.units(0.5, 30, 2)), M.frontLoc * 1 * 2, 1e-9); // 0.5 µm/px at scale 2, two frames per hour
  // a uniform translation neither expands nor contracts the sheet
  if (isFinite(M.diverg)) close(M.diverg, 0, 0.01, 'divergence');
  // a rough edge reads rougher, and lines that cross a region excluded by hand are left out
  for (let t = 0; t < 20; t++) for (let x = 0; x < mw; x += 2) R.masks[t * cell + (mh / 2 - half(t) - 1) * mw + x] = 1;
  const M2 = Metrics.compute(R, { W, H }, { minLen: 4, closeFrac: 0 }); close(M2.rough, 1, 0.05, 'roughness'); // every other line of one edge lies one mask cell (4 px) out: 2 px root mean square on that edge, none on the other
  R.params.regions = { exclude: [[0, 0, 0.5, 0.2]], limit: null }; const M3 = Metrics.compute(R, { W, H }, { minLen: 4, closeFrac: 0 }); assert.strictEqual(M3.edge.local.length, Math.floor(mw / 10)); assert.ok(M3.edge.local.every(o => o.at >= W / 2));
  const bt = Metrics.biotracks(R, M, Metrics.units(0.5, 30, 1), { title: 't', version: 'x' }), nObj = M.tracks.reduce((s, t) => s + t.n, 0);
  assert.strictEqual(bt['objects.csv'].trim().split('\n').length, nObj + 1); assert.strictEqual(bt['links.csv'].trim().split('\n').length, nObj + 1); assert.strictEqual(bt['tracks.csv'].trim().split('\n').length, M.tracks.length + 1); assert.strictEqual(JSON.parse(bt['dp.json']).resources.length, 3);
});

test('regions drawn by hand: an excluded region is never zone, and a limit keeps the zone inside one box', () => {
  const W = 480, H = 320, b = texture(W, H, 21), r = rng(77); for (let i = 0; i < 2600; i++) b.push([r() * W, r() * H, 2 + (i % 3), 60 + (i % 50)]);
  const f = render(b, W, H, 0, 0, [150, 330], 40), R0 = T.runStatic([f], W, H, {}), mw = R0.mw, mh = R0.mh, count = (R, y0, y1) => { let c = 0; for (let y = y0; y < y1; y++) for (let x = 0; x < mw; x++) c += R.masks[y * mw + x]; return c; };
  assert.ok(count(R0, 0, mh / 2) > 200 && count(R0, mh / 2, mh) > 200);
  const R1 = T.runStatic([f], W, H, { regions: { exclude: [[0, 0, 1, 0.5]], limit: null } }); assert.strictEqual(count(R1, 0, mh / 2), 0); assert.strictEqual(count(R1, mh / 2, mh), count(R0, mh / 2, mh)); close(R1.gapFrac[0], count(R1, 0, mh) / (mw * mh), 1e-6);
  const R2 = T.runStatic([f], W, H, { regions: { exclude: [], limit: [0, 0.5, 1, 1] } }); assert.strictEqual(count(R2, 0, mh / 2), 0); assert.ok(count(R2, mh / 2, mh) > 200);
  assert.strictEqual(T.regionMasks({}, 10, 10), null);
});

test('conditions compared within experiments: blocked analysis of variance and paired t tests', () => {
  const B = Stats.blocked(['a', 'b'], [[1, 2], [2, 4], [3, 5]]), p = B.pairs[0];
  close(p.diff, 5 / 3, 1e-12); close(p.t, 5, 1e-9); assert.strictEqual(p.df, 2); close(p.raw, 0.037749551, 1e-6); close(B.F, 25, 1e-9); close(B.p, p.raw, 1e-9); close(p.lo, 5 / 3 - 4.302652730 / 3, 1e-5); close(p.hi, 5 / 3 + 4.302652730 / 3, 1e-5);
  const C = Stats.blocked(['a', 'b', 'c'], [[1, 2, 4], [2, 4, 5], [3, 5, 9], [2, 2, 6]]); assert.strictEqual(C.d1, 2); assert.strictEqual(C.d2, 6); assert.strictEqual(C.pairs.length, 3); assert.ok(C.pairs.every(q => q.p >= q.raw - 1e-12));
  close(C.F, 19.4516, 0.001); // sums of squares by hand: conditions 33.5 over 2 degrees of freedom, blocks 17.5833, residual 5.1667 over 6
  assert.strictEqual(Stats.blocked(['a', 'b'], [[1, 2]]), null); assert.strictEqual(Stats.blocked(['a', 'b'], [[1, NaN], [2, 3]]), null);
});

test('wand: the area of like texture around a click, removed for good or added until cells reach the point', () => {
  const W = 480, H = 320, b = texture(W, H, 21), r = rng(77); for (let i = 0; i < 2600; i++) b.push([r() * W, r() * H, 2 + (i % 3), 60 + (i % 50)]);
  const f = render(b, W, H, 0, 0, [150, 330], 40), pyr = T.buildPyr(T.flatField(f, W, H), W, H, 2), tx = T.texEnergy(pyr), mw = tx.mw, mh = tx.mh, inGap = i => { const x = (i % mw) * 4; return x >= 150 && x < 330; };
  // a click in the gap selects the gap and stays out of the sheet; a click in the sheet stays out of the middle of the gap
  const g1 = T.wandFill(tx.ef, mw, mh, 0.5, 0.5, 0.5); let n = 0, inside = 0, gapCells = 0; for (let i = 0; i < g1.length; i++) { if (inGap(i)) gapCells++; if (g1[i]) { n++; if (inGap(i)) inside++; } }
  assert.ok(inside / n > 0.93, 'share of the selection inside the gap ' + inside / n); assert.ok(inside / gapCells > 0.8, 'share of the gap selected ' + inside / gapCells);
  const g2 = T.wandFill(tx.ef, mw, mh, 0.1, 0.5, 0.5); assert.strictEqual(g2[Math.floor(mh / 2) * mw + Math.floor(mw / 2)], 0); assert.ok(T.wandFill(tx.ef, mw, mh, 0.5, 0.5, 0.25).reduce((a, v) => a + v, 0) <= n);
  // minus: the photo's zone is gone where the wand selected
  const R0 = T.runStatic([f], W, H, {}), R1 = T.runStatic([f], W, H, { regions: { exclude: [], limit: null, wands: [{ x: 0.5, y: 0.5, t: 0, sign: -1, tol: 0.5 }] } });
  assert.ok(R0.gapFrac[0] > 0.25); assert.ok(R1.gapFrac[0] < 0.1 * R0.gapFrac[0], 'zone left after a minus wand: ' + R1.gapFrac[0]);
  // plus: a zone that was emptied comes back from a click on bare substrate, and a click on cells adds nothing and stops the wand
  const g = T.gapMask(pyr, 1, null), full = g.mask.reduce((a, v) => a + v, 0); g.mask.fill(0); g.has = false; const stop = [-1, -1];
  T.addWands(g, [{ x: 0.5, y: 0.5, t: 0, sign: 1, tol: 0.5 }, { x: 0.1, y: 0.5, t: 0, sign: 1, tol: 0.5 }], stop, 7);
  assert.ok(g.has && g.mask.reduce((a, v) => a + v, 0) > 0.8 * full); assert.deepStrictEqual(stop, [-1, 7]);
});

test('agreement of two analyses: bias, its interval and the limits of agreement', () => {
  const s = Stats.blandAltman([10, 12, 9, 14, 11, NaN], [9, 12.5, 8, 12, 11.5, 3]); // differences 1, -0.5, 1, 2, -0.5; the pair with a missing value is left out
  assert.strictEqual(s.n, 5); close(s.bias, 0.6, 1e-12); close(s.sd, Math.sqrt(4.7 / 4), 1e-12); close(s.lo, 0.6 - 1.96 * Math.sqrt(1.175), 1e-12); close(s.hi, 0.6 + 1.96 * Math.sqrt(1.175), 1e-12);
  close(s.ciHi - s.bias, 2.776445 * Math.sqrt(1.175 / 5), 1e-5); assert.strictEqual(s.maxAbs, 2);
  const two = Stats.blandAltman([1, 2], [1, 3]); assert.ok(isNaN(two.lo) && isFinite(two.ciLo)); assert.strictEqual(Stats.blandAltman([NaN], [1]), null);
});

test('manual outline: polygons filled on the mask grid, closure from the traced frames, and overlap', () => {
  const mw = 40, mh = 30, rect = (x0, x1) => [[[x0, 0], [x1, 0], [x1, 1], [x0, 1]]], a = Metrics.rasterPolys(rect(0.25, 0.75), mw, mh);
  assert.strictEqual(a.reduce((s, v) => s + v, 0), 20 * mh); assert.strictEqual(a[10], 1); assert.strictEqual(a[9], 0); assert.strictEqual(a[29], 1); assert.strictEqual(a[30], 0);
  // a triangle covers half of its bounding box, two shapes are joined, and a shape of two points is ignored
  const tri = Metrics.rasterPolys([[[0, 0], [1, 0], [0, 1]]], 100, 100).reduce((s, v) => s + v, 0); assert.ok(Math.abs(tri - 5000) <= 100, 'triangle cells ' + tri);
  assert.strictEqual(Metrics.rasterPolys([rect(0, 0.25)[0], rect(0.5, 0.75)[0], [[0, 0], [1, 1]]], mw, mh).reduce((s, v) => s + v, 0), 20 * mh);
  // overlap: identical masks 1, a strip against one of half its width inside it 2/3, two empty masks 1, disjoint masks 0
  const b = Metrics.rasterPolys(rect(0.25, 0.5), mw, mh), none = new Uint8Array(mw * mh); close(Metrics.dice(a, a), 1, 1e-12); close(Metrics.dice(a, b), 2 / 3, 1e-12); assert.strictEqual(Metrics.dice(none, none), 1); assert.strictEqual(Metrics.dice(b, Metrics.rasterPolys(rect(0.6, 0.9), mw, mh)), 0);
  // a strip traced at 0, 5 and 10 h that narrows from half the field to a tenth: area, width and a closure rate of 8% of the first area per hour
  const ws = [0.5, 0.3, 0.1], R = Metrics.staticFrom(ws.map(w => Metrics.rasterPolys(rect(0.5 - w / 2, 0.5 + w / 2), mw, mh)), mw, mh, 160, 120, 4);
  assert.ok(R.isStatic && R.T === 3); close(R.gapFrac[0], 0.5, 1e-6); close(R.gapFrac[2], 0.1, 1e-6); close(R.width[0], 80, 1e-6); close(R.width[2], 16, 1e-6);
  const times = [0, 5, 10], M = Metrics.compute(R, { W: 160, H: 120, scale: 1 }, { minLen: 6, times }), U = Metrics.units(0, 0, 1, times);
  close(Metrics.movieValue(M, 'closure', U), 8, 1e-6); close(Metrics.movieValue(M, 'closed', U), 80, 1e-6); close(Metrics.movieValue(M, 'front', U), 3.2, 1e-6);
});

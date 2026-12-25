/* ScratchTracker. Copyright (C) 2026 the ScratchTracker authors, Yaron Lab, Arizona State University.
   SPDX-License-Identifier: GPL-3.0-or-later. This program comes with no warranty; see the LICENSE file. */
/* Cell-sheet tracker core. Runs as a Web Worker in the page and as a plain module in Node (tests).
   Pipeline: decode stack -> 8-bit gray frames -> per frame: image pyramid, cell-free-zone mask,
   Shi-Tomasi feature detection, pyramidal Lucas-Kanade with forward-backward check,
   drift estimate from substrate debris in the cell-free zone. */
'use strict';
const IS_WORKER = typeof importScripts === 'function';

/* ---------- GIF decoder (composited to gray) ---------- */
function decodeGIF(buf, onFrame) {
  const u16 = p => buf[p] | (buf[p + 1] << 8);
  const sig = String.fromCharCode(buf[0], buf[1], buf[2]);
  if (sig !== 'GIF') throw new Error('Not a GIF file');
  const W = u16(6), H = u16(8);
  let p = 13;
  const grayLUT = (off, n) => { const l = new Uint8Array(256); for (let i = 0; i < n; i++) l[i] = (buf[off + 3 * i] * 77 + buf[off + 3 * i + 1] * 150 + buf[off + 3 * i + 2] * 29) >> 8; return l; };
  let gct = null;
  if (buf[10] & 0x80) { const n = 2 << (buf[10] & 7); gct = grayLUT(p, n); p += 3 * n; }
  const canvas = new Uint8Array(W * H);
  let prevCopy = null, transp = -1, disposal = 0, delay = 0, count = 0;
  const prefix = new Uint16Array(4096), suffix = new Uint8Array(4096), stack = new Uint8Array(4097);
  while (p < buf.length) {
    const b = buf[p++];
    if (b === 0x3B) break;
    if (b === 0x21) {
      const label = buf[p++];
      if (label === 0xF9) { const f = buf[p + 1]; disposal = (f >> 2) & 7; delay = u16(p + 2) * 10; transp = (f & 1) ? buf[p + 4] : -1; }
      while (true) { const s = buf[p++]; if (!s || p >= buf.length) break; p += s; }
      continue;
    }
    if (b !== 0x2C) continue;
    const fx = u16(p), fy = u16(p + 2), fw = u16(p + 4), fh = u16(p + 6), fl = buf[p + 8]; p += 9;
    let lut = gct;
    if (fl & 0x80) { const n = 2 << (fl & 7); lut = grayLUT(p, n); p += 3 * n; }
    if (!lut) lut = new Uint8Array(256).map((_, i) => i);
    const interlaced = !!(fl & 0x40);
    const minCode = buf[p++];
    let q = p, total = 0;
    while (true) { const s = buf[q++]; if (!s || q > buf.length) break; total += s; q += s; }
    const data = new Uint8Array(total); let o = 0;
    while (true) { const s = buf[p++]; if (!s || p > buf.length) break; data.set(buf.subarray(p, p + s), o); o += s; p += s; }
    const npx = fw * fh, idx = new Uint8Array(npx);
    // LZW
    {
      const clear = 1 << minCode, eoi = clear + 1;
      let codeSize = minCode + 1, codeMask = (1 << codeSize) - 1, avail = clear + 2, old = -1;
      for (let i = 0; i < clear; i++) { prefix[i] = 0; suffix[i] = i; }
      let bits = 0, datum = 0, bi = 0, first = 0, top = 0, pi = 0;
      while (pi < npx) {
        if (top === 0) {
          if (bits < codeSize) { if (bi >= data.length) break; datum |= data[bi++] << bits; bits += 8; continue; }
          let code = datum & codeMask; datum >>= codeSize; bits -= codeSize;
          if (code > avail || code === eoi) break;
          if (code === clear) { codeSize = minCode + 1; codeMask = (1 << codeSize) - 1; avail = clear + 2; old = -1; continue; }
          if (old === -1) { stack[top++] = suffix[code]; old = code; first = code; continue; }
          const inCode = code;
          if (code === avail) { stack[top++] = first; code = old; }
          while (code > clear) { stack[top++] = suffix[code]; code = prefix[code]; }
          first = suffix[code]; stack[top++] = first;
          if (avail < 4096) { prefix[avail] = old; suffix[avail] = first; avail++; if ((avail & codeMask) === 0 && avail < 4096) { codeSize++; codeMask += avail; } }
          old = inCode;
        }
        top--; idx[pi++] = stack[top];
      }
    }
    if (disposal === 3) prevCopy = canvas.slice();
    const rowOf = [];
    if (interlaced) { for (const [s, st] of [[0, 8], [4, 8], [2, 4], [1, 2]]) for (let y = s; y < fh; y += st) rowOf.push(y); }
    for (let r = 0; r < fh; r++) {
      const y = (interlaced ? rowOf[r] : r) + fy; if (y >= H) continue;
      const src = r * fw, dst = y * W + fx, wmax = Math.min(fw, W - fx);
      if (transp < 0) for (let x = 0; x < wmax; x++) canvas[dst + x] = lut[idx[src + x]];
      else for (let x = 0; x < wmax; x++) { const v = idx[src + x]; if (v !== transp) canvas[dst + x] = lut[v]; }
    }
    onFrame(canvas, W, H, delay, count++);
    if (disposal === 2) { for (let y = fy; y < Math.min(H, fy + fh); y++) canvas.fill(0, y * W + fx, y * W + Math.min(W, fx + fw)); }
    else if (disposal === 3 && prevCopy) canvas.set(prevCopy);
    transp = -1; disposal = 0;
  }
  return { W, H, count };
}

/* ---------- TIFF (via UTIF) ---------- */
function decodeTIFF(arrayBuf, UTIFlib) {
  const ifds = UTIFlib.decode(arrayBuf);
  const out = []; let W = 0, H = 0;
  for (const ifd of ifds) {
    if (!ifd.t256 || !ifd.t257) continue;
    if (ifd.t254 && (ifd.t254[0] & 1)) continue; // reduced-resolution page
    UTIFlib.decodeImage(arrayBuf, ifd);
    const w = ifd.width, h = ifd.height;
    if (!W) { W = w; H = h; } else if (w !== W || h !== H) continue;
    const bps = ifd.t258 ? ifd.t258[0] : 1, spp = ifd.t277 ? ifd.t277[0] : 1, pm = ifd.t262 ? ifd.t262[0] : 1;
    const fmt = ifd.t339 ? ifd.t339[0] : 1, d = ifd.data, n = w * h;
    let raw;
    if (pm <= 1 && spp >= 1 && (bps === 16 || bps === 32) && d.length >= n * spp * bps / 8) {
      const al = d.byteOffset % (bps / 8) === 0 ? d : d.slice();
      const v = bps === 16 ? (fmt === 2 ? new Int16Array(al.buffer, al.byteOffset, n * spp) : new Uint16Array(al.buffer, al.byteOffset, n * spp))
        : (fmt === 3 ? new Float32Array(al.buffer, al.byteOffset, n * spp) : new Uint32Array(al.buffer, al.byteOffset, n * spp));
      raw = new Float32Array(n);
      if (spp === 1) for (let i = 0; i < n; i++) raw[i] = v[i]; else for (let i = 0; i < n; i++) raw[i] = v[i * spp];
      if (pm === 0) for (let i = 0; i < n; i++) raw[i] = -raw[i];
      out.push({ raw });
    } else if (pm === 1 && spp === 1 && bps === 8 && d.length >= n) {
      out.push({ g8: new Uint8Array(d.buffer, d.byteOffset, n).slice() });
    } else {
      const rgba = UTIFlib.toRGBA8(ifd), g = new Uint8Array(n);
      for (let i = 0; i < n; i++) g[i] = (rgba[4 * i] * 77 + rgba[4 * i + 1] * 150 + rgba[4 * i + 2] * 29) >> 8;
      out.push({ g8: g });
    }
    ifd.data = null;
  }
  return { W, H, pages: out, meta: tiffMeta(ifds[0] || {}) };
}
/* Calibration and channel count from an ImageJ, OME-TIFF or EVOS description. Values are null when the file does not state them. */
function tiffMeta(ifd) {
  const one = v => Array.isArray(v) ? v[0] : v, d = ifd.t270 ? String(one(ifd.t270)) : '', m = { nC: 1, umpx: null, dtmin: null, source: '' };
  const num = re => { const x = d.match(re); return x ? parseFloat(x[1]) : null; }, str = re => { const x = d.match(re); return x ? x[1] : ''; };
  const lenUm = u => /^(micron|um|µm|μm|\\u00B5m)/i.test(u) ? 1 : /^nm/i.test(u) ? 1e-3 : /^mm/i.test(u) ? 1e3 : /^cm/i.test(u) ? 1e4 : 0;
  const tMin = u => /^(ms|millis)/i.test(u) ? 1 / 60000 : /^min/i.test(u) ? 1 : /^h/i.test(u) ? 60 : 1 / 60;
  if (/<OME[\s>]/.test(d)) {
    m.source = 'OME'; m.nC = num(/SizeC="(\d+)"/) || 1;
    const px = num(/PhysicalSizeX="([\d.eE+-]+)"/), pu = str(/PhysicalSizeXUnit="([^"]+)"/) || 'µm'; if (px && lenUm(pu)) m.umpx = px * lenUm(pu);
    const ti = num(/TimeIncrement="([\d.eE+-]+)"/), tu = str(/TimeIncrementUnit="([^"]+)"/) || 's'; if (ti) m.dtmin = ti * tMin(tu);
  } else if (/ImageJ=/.test(d)) {
    m.source = 'ImageJ'; m.nC = num(/channels=(\d+)/) || 1;
    const fi = num(/finterval=([\d.eE+-]+)/); if (fi) m.dtmin = fi * tMin(str(/tunit=(\S+)/) || 'sec');
    let xr = one(ifd.t282); if (Array.isArray(xr)) xr = xr[1] ? xr[0] / xr[1] : 0; const k = lenUm(str(/unit=(\S+)/)); if (xr > 0 && k) m.umpx = k / xr;
  } else if (/MicronsPerPixel="/.test(d)) { // EVOS microscopes write the pixel size and the time-lapse interval as attributes of the image description
    m.source = 'EVOS'; const px = num(/MicronsPerPixel="([\d.eE+-]+)"/); if (px > 0) m.umpx = px;
    const iv = num(/TimeLapse_IntervalDurationSeconds="([\d.eE+-]+)"/); if (iv > 0) m.dtmin = iv / 60;
  }
  return m;
}
/* ---------- AVI (uncompressed, MJPEG or PNG frames, as written by ImageJ) ---------- */
function parseAVI(buf) {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength), cc = o => String.fromCharCode(buf[o], buf[o + 1], buf[o + 2], buf[o + 3]);
  if (cc(0) !== 'RIFF' || cc(8) !== 'AVI ') throw new Error('Not an AVI file');
  const out = { W: 0, H: 0, bits: 0, comp: '', palette: null, topDown: false, chunks: [] };
  const walk = (o, end) => { while (o + 8 <= end) { const id = cc(o), sz = dv.getUint32(o + 4, true), body = o + 8;
      if (id === 'RIFF' || id === 'LIST') walk(body + 4, Math.min(end, body + sz));
      else if (id === 'strf' && !out.W) { out.W = dv.getInt32(body + 4, true); const h = dv.getInt32(body + 8, true); out.H = Math.abs(h); out.topDown = h < 0; out.bits = dv.getUint16(body + 14, true);
        const c = dv.getUint32(body + 16, true); out.comp = c === 0 ? 'raw' : cc(body + 16).trim().toUpperCase();
        if (out.bits <= 8) { let n = dv.getUint32(body + 32, true) || 256; n = Math.min(n, (sz - 40) >> 2); if (n > 0) { out.palette = new Uint8Array(256); for (let i = 0; i < n; i++) { const q = body + 40 + 4 * i; out.palette[i] = (buf[q + 2] * 77 + buf[q + 1] * 150 + buf[q] * 29) >> 8; } } } }
      else if (/^\d\d(db|dc)$/.test(id) && sz > 0) out.chunks.push([body, sz]);
      o = body + sz + (sz & 1); } };
  walk(0, buf.length);
  if (!out.W || !out.chunks.length) throw new Error('No video frames were found in this AVI file');
  return out;
}
function aviRawFrame(buf, a, off) { // uncompressed DIB or Y800 frame -> gray
  const { W, H, bits } = a, g = new Uint8Array(W * H), bpp = bits >> 3, y8 = a.comp === 'Y800' || a.comp === 'GREY' || a.comp === 'Y8', stride = y8 ? W : (W * bpp + 3) & ~3, flip = !(a.topDown || y8);
  for (let y = 0; y < H; y++) { const r = off + (flip ? H - 1 - y : y) * stride, o = y * W;
    if (bpp === 1) { if (a.palette && !y8) for (let x = 0; x < W; x++) g[o + x] = a.palette[buf[r + x]]; else for (let x = 0; x < W; x++) g[o + x] = buf[r + x]; }
    else for (let x = 0; x < W; x++) { const q = r + x * bpp; g[o + x] = (buf[q + 2] * 77 + buf[q + 1] * 150 + buf[q] * 29) >> 8; } }
  return g;
}
/* Map high-bit-depth pages to 8 bit with one shared 0.1-99.9 percentile window. */
function normalizePages(pages) {
  const raws = pages.filter(p => p.raw); if (!raws.length) return;
  const samp = []; const per = Math.max(1, Math.floor(raws.length * raws[0].raw.length / 400000));
  for (const p of raws) for (let i = 0; i < p.raw.length; i += per) samp.push(p.raw[i]);
  const s = Float32Array.from(samp).sort();
  const lo = s[Math.floor(s.length * 0.001)], hi = s[Math.min(s.length - 1, Math.floor(s.length * 0.999))];
  const k = hi > lo ? 255 / (hi - lo) : 1;
  for (const p of raws) { const g = new Uint8Array(p.raw.length); for (let i = 0; i < g.length; i++) { const v = (p.raw[i] - lo) * k; g[i] = v < 0 ? 0 : v > 255 ? 255 : v; } p.g8 = g; p.raw = null; }
}
// quarter-turn rotation of one frame; rot is 90 (clockwise), 180 or 270
function rotateFrame(g, w, h, rot) { if (rot !== 90 && rot !== 180 && rot !== 270) return { g, w, h }; const o = new g.constructor(g.length), q = rot === 180, W2 = q ? w : h, H2 = q ? h : w;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const v = g[y * w + x]; if (q) o[(h - 1 - y) * w + (w - 1 - x)] = v; else if (rot === 90) o[x * W2 + (h - 1 - y)] = v; else o[(w - 1 - x) * W2 + y] = v; } return { g: o, w: W2, h: H2 }; }
function boxDown(g, W, H, s) {
  if (s === 1) return g;
  const w = Math.floor(W / s), h = Math.floor(H / s), o = new Uint8Array(w * h), inv = 1 / (s * s);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let a = 0; for (let j = 0; j < s; j++) { const r = (y * s + j) * W + x * s; for (let i = 0; i < s; i++) a += g[r + i]; } o[y * w + x] = a * inv; }
  return o;
}
function boxDownF(src, W, H, s) { // float version, for quantitative signal channels
  const w = Math.floor(W / s), h = Math.floor(H / s), o = new Float32Array(w * h), inv = 1 / (s * s);
  if (s === 1) { o.set(src.subarray(0, w * h)); return o; }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let a = 0; for (let j = 0; j < s; j++) { const r = (y * s + j) * W + x * s; for (let i = 0; i < s; i++) a += src[r + i]; } o[y * w + x] = a * inv; }
  return o;
}
const pickScale = (W, H) => Math.max(1, Math.ceil(Math.sqrt(W * H / 2.2e6)));

/* ---------- image helpers ---------- */
function down(img, w, h) {
  const w2 = (w + 1) >> 1, h2 = (h + 1) >> 1, tmp = new Float32Array(w2 * h), out = new Float32Array(w2 * h2);
  for (let y = 0; y < h; y++) { const r = y * w, ro = y * w2;
    for (let x2 = 0; x2 < w2; x2++) { const x = 2 * x2, a = x >= 2 ? x - 2 : 0, b = x >= 1 ? x - 1 : 0, c = x + 1 < w ? x + 1 : w - 1, d = x + 2 < w ? x + 2 : w - 1;
      tmp[ro + x2] = (img[r + a] + 4 * img[r + b] + 6 * img[r + x] + 4 * img[r + c] + img[r + d]) * 0.0625; } }
  for (let y2 = 0; y2 < h2; y2++) { const y = 2 * y2, a = (y >= 2 ? y - 2 : 0) * w2, b = (y >= 1 ? y - 1 : 0) * w2, m = y * w2, c = (y + 1 < h ? y + 1 : h - 1) * w2, d = (y + 2 < h ? y + 2 : h - 1) * w2, ro = y2 * w2;
    for (let x = 0; x < w2; x++) out[ro + x] = (tmp[a + x] + 4 * tmp[b + x] + 6 * tmp[m + x] + 4 * tmp[c + x] + tmp[d + x]) * 0.0625; }
  return { img: out, w: w2, h: h2 };
}
function grad(I, w, h) {
  const Ix = new Float32Array(w * h), Iy = new Float32Array(w * h);
  for (let y = 0; y < h; y++) { const m = y * w, u = (y > 0 ? y - 1 : 0) * w, d = (y + 1 < h ? y + 1 : h - 1) * w;
    for (let x = 0; x < w; x++) { const l = x > 0 ? x - 1 : 0, r = x + 1 < w ? x + 1 : w - 1;
      Ix[m + x] = (3 * (I[u + r] - I[u + l]) + 10 * (I[m + r] - I[m + l]) + 3 * (I[d + r] - I[d + l])) * 0.03125;
      Iy[m + x] = (3 * (I[d + l] - I[u + l]) + 10 * (I[d + x] - I[u + x]) + 3 * (I[d + r] - I[u + r])) * 0.03125; } }
  return { Ix, Iy };
}
function buildPyr(g8, W, H, levels) {
  const pyr = []; let img = new Float32Array(W * H); for (let i = 0; i < img.length; i++) img[i] = g8[i];
  let w = W, h = H;
  for (let l = 0; l < levels; l++) { const g = grad(img, w, h); pyr.push({ w, h, I: img, Ix: g.Ix, Iy: g.Iy });
    if (l < levels - 1) { const d = down(img, w, h); img = d.img; w = d.w; h = d.h; } }
  return pyr;
}
function samplePatch(img, w, h, cx, cy, r, out) {
  const x0 = Math.floor(cx), y0 = Math.floor(cy), fx = cx - x0, fy = cy - y0;
  const w00 = (1 - fx) * (1 - fy), w10 = fx * (1 - fy), w01 = (1 - fx) * fy, w11 = fx * fy, n = 2 * r + 1; let k = 0;
  if (x0 - r >= 0 && y0 - r >= 0 && x0 + r + 1 < w && y0 + r + 1 < h) {
    for (let j = -r; j <= r; j++) { let p = (y0 + j) * w + x0 - r; for (let i = 0; i < n; i++, p++) out[k++] = w00 * img[p] + w10 * img[p + 1] + w01 * img[p + w] + w11 * img[p + w + 1]; }
  } else {
    for (let j = -r; j <= r; j++) { let ya = y0 + j, yb = ya + 1; ya = ya < 0 ? 0 : ya >= h ? h - 1 : ya; yb = yb < 0 ? 0 : yb >= h ? h - 1 : yb;
      for (let i = -r; i <= r; i++) { let xa = x0 + i, xb = xa + 1; xa = xa < 0 ? 0 : xa >= w ? w - 1 : xa; xb = xb < 0 ? 0 : xb >= w ? w - 1 : xb;
        out[k++] = w00 * img[ya * w + xa] + w10 * img[ya * w + xb] + w01 * img[yb * w + xa] + w11 * img[yb * w + xb]; } }
  }
}
let _T, _Tx, _Ty, _J, _r = -1; const _bufs = new Map();
const lkOut = { x: 0, y: 0, ok: false, res: 0 };
function lk(A, B, x, y, r, g0x, g0y, top) {
  if (_r !== r) { let b = _bufs.get(r); if (!b) { const n = (2 * r + 1) ** 2; b = [new Float32Array(n), new Float32Array(n), new Float32Array(n), new Float32Array(n)]; _bufs.set(r, b); } [_T, _Tx, _Ty, _J] = b; _r = r; }
  const n = _T.length; lkOut.ok = false;
  if (top === undefined) top = A.length - 1;
  let gx = (g0x || 0) / (1 << top), gy = (g0y || 0) / (1 << top);
  for (let l = top; l >= 0; l--) {
    const a = A[l], b = B[l], s = 1 / (1 << l), px = x * s, py = y * s;
    samplePatch(a.I, a.w, a.h, px, py, r, _T); samplePatch(a.Ix, a.w, a.h, px, py, r, _Tx); samplePatch(a.Iy, a.w, a.h, px, py, r, _Ty);
    let gxx = 0, gxy = 0, gyy = 0;
    for (let i = 0; i < n; i++) { const tx = _Tx[i], ty = _Ty[i]; gxx += tx * tx; gxy += tx * ty; gyy += ty * ty; }
    const det = gxx * gyy - gxy * gxy, minEig = (gxx + gyy - Math.sqrt((gxx - gyy) ** 2 + 4 * gxy * gxy)) / (2 * n);
    if (minEig < 0.004 || det <= 0) { if (l === 0) return lkOut; gx *= 2; gy *= 2; continue; }
    for (let it = 0; it < 20; it++) {
      samplePatch(b.I, b.w, b.h, px + gx, py + gy, r, _J);
      let bx = 0, by = 0;
      for (let i = 0; i < n; i++) { const d = _J[i] - _T[i]; bx += d * _Tx[i]; by += d * _Ty[i]; }
      const dx = -(gyy * bx - gxy * by) / det, dy = -(gxx * by - gxy * bx) / det;
      gx += dx; gy += dy;
      if (dx * dx + dy * dy < 0.0009) break;
    }
    if (l > 0) { gx *= 2; gy *= 2; }
    else { samplePatch(b.I, b.w, b.h, px + gx, py + gy, r, _J); let e = 0; for (let i = 0; i < n; i++) e += Math.abs(_J[i] - _T[i]); lkOut.res = e / n; }
  }
  const nx = x + gx, ny = y + gy, W = A[0].w, H = A[0].h;
  if (!(nx >= 3 && ny >= 3 && nx < W - 3 && ny < H - 3)) return lkOut;
  lkOut.x = nx; lkOut.y = ny; lkOut.ok = true; return lkOut;
}
function boxBlur(src, w, h, r) {
  const tmp = new Float32Array(w * h), out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) { let a = 0, c = 0; const ro = y * w;
    for (let x = 0; x <= r && x < w; x++) { a += src[ro + x]; c++; }
    for (let x = 0; x < w; x++) { tmp[ro + x] = a / c; const add = x + r + 1, sub = x - r; if (add < w) { a += src[ro + add]; c++; } if (sub >= 0) { a -= src[ro + sub]; c--; } } }
  for (let x = 0; x < w; x++) { let a = 0, c = 0;
    for (let y = 0; y <= r && y < h; y++) { a += tmp[y * w + x]; c++; }
    for (let y = 0; y < h; y++) { out[y * w + x] = a / c; const add = y + r + 1, sub = y - r; if (add < h) { a += tmp[add * w + x]; c++; } if (sub >= 0) { a -= tmp[sub * w + x]; c--; } } }
  return out;
}
function morph(m, w, h, r, erode) { // square structuring element; outside counts as "same as edge"
  const tmp = new Uint8Array(w * h), out = new Uint8Array(w * h), t = erode ? 0 : 1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let v = 1 - t; const a = Math.max(0, x - r), b = Math.min(w - 1, x + r); for (let i = a; i <= b; i++) if (m[y * w + i] === t) { v = t; break; } tmp[y * w + x] = v; }
  for (let y = 0; y < h; y++) { const a = Math.max(0, y - r), b = Math.min(h - 1, y + r); for (let x = 0; x < w; x++) { let v = 1 - t; for (let j = a; j <= b; j++) if (tmp[j * w + x] === t) { v = t; break; } out[y * w + x] = v; } }
  return out;
}
function components(m, w, h, val) { // 4-connected components of cells equal to val
  const lab = new Int32Array(w * h), sizes = [0], stack = new Int32Array(w * h); let n = 0;
  for (let s = 0; s < w * h; s++) { if (m[s] !== val || lab[s]) continue; n++; let top = 0, cnt = 0; stack[top++] = s; lab[s] = n;
    while (top) { const p = stack[--top]; cnt++; const x = p % w;
      if (x > 0 && m[p - 1] === val && !lab[p - 1]) { lab[p - 1] = n; stack[top++] = p - 1; }
      if (x < w - 1 && m[p + 1] === val && !lab[p + 1]) { lab[p + 1] = n; stack[top++] = p + 1; }
      if (p >= w && m[p - w] === val && !lab[p - w]) { lab[p - w] = n; stack[top++] = p - w; }
      if (p < w * (h - 1) && m[p + w] === val && !lab[p + w]) { lab[p + w] = n; stack[top++] = p + w; } }
    sizes.push(cnt); }
  return { lab, sizes };
}

/* ---------- cell-free zone ---------- */
const MQ = 4; // mask cell = MQ x MQ processing pixels
/* Texture energy per mask cell, one pyramid level down: e is the raw mean gradient magnitude and ef a lightly smoothed copy. */
function texEnergy(pyr) {
  const W = pyr[0].w, H = pyr[0].h, mw = Math.floor(W / MQ), mh = Math.floor(H / MQ), L = pyr[1] || pyr[0], q = pyr[1] ? MQ >> 1 : MQ, w = L.w;
  const e = new Float32Array(mw * mh);
  for (let y = 0; y < mh; y++) for (let x = 0; x < mw; x++) { let a = 0; for (let j = 0; j < q; j++) { const r = Math.min(L.h - 1, y * q + j) * w; for (let i = 0; i < q; i++) { const c = r + Math.min(w - 1, x * q + i); a += Math.abs(L.Ix[c]) + Math.abs(L.Iy[c]); } } e[y * mw + x] = a / (q * q); }
  return { e, ef: boxBlur(e, mw, mh, 1), mw, mh };
}
/* Wand: the connected mask cells around a clicked point whose texture is like that at the point. Texture is compared on a logarithmic scale, after the
   same floor that the zone uses (a tenth of the field median); tol is the difference allowed (0.5 is a factor of about 1.6). x and y are shares of the field.
   The level of the clicked spot is read from the 5 x 5 cells around it, so that a single odd cell does not set it.
   A minus wand (sign < 0, or none) takes cells within tol of the median level on either side: a smooth patch, or a textured piece of debris.
   A plus wand (sign > 0) is for bare substrate: the level is the 20th percentile of the neighborhood, cells up to tol above it are taken, the fill starts from
   the smoothest cell of the neighborhood, and small holes left by debris are closed. Returns the mask, with .seed (clicked cell), .ref (level used) and .fl. */
function wandFill(ef, mw, mh, x, y, tol, sign) {
  const s = Float32Array.from(ef).sort(), fl = Math.max(1e-9, 0.1 * s[s.length >> 1]), lv = i => Math.log(Math.max(ef[i], fl)), sx = Math.max(0, Math.min(mw - 1, Math.floor(x * mw))), sy = Math.max(0, Math.min(mh - 1, Math.floor(y * mh))), seed = sy * mw + sx, plus = sign > 0;
  const nb = []; for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) { const xx = sx + i, yy = sy + j; if (xx >= 0 && xx < mw && yy >= 0 && yy < mh) nb.push([lv(yy * mw + xx), yy * mw + xx]); } nb.sort((a, b) => a[0] - b[0]);
  const T = tol > 0 ? tol : 0.5, ref = plus ? nb[Math.floor(nb.length * 0.2)][0] : nb[nb.length >> 1][0], start = plus ? nb[0][1] : seed, okc = k => (plus ? lv(k) <= ref + T : Math.abs(lv(k) - ref) <= T);
  const out = new Uint8Array(mw * mh), st = [start]; out[start] = 1;
  while (st.length) { const i = st.pop(), cx = i % mw, cy = (i / mw) | 0; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const xx = cx + dx, yy = cy + dy; if (xx < 0 || xx >= mw || yy < 0 || yy >= mh) continue; const k = yy * mw + xx; if (out[k] || !okc(k)) continue; out[k] = 1; st.push(k); } }
  if (plus) { const c = components(out, mw, mh, 0), edge = new Uint8Array(c.sizes.length), minIsl = 0.004 * mw * mh; for (let xx = 0; xx < mw; xx++) { if (!out[xx]) edge[c.lab[xx]] = 1; const k = (mh - 1) * mw + xx; if (!out[k]) edge[c.lab[k]] = 1; } for (let yy = 0; yy < mh; yy++) { const a = yy * mw, b = a + mw - 1; if (!out[a]) edge[c.lab[a]] = 1; if (!out[b]) edge[c.lab[b]] = 1; }
    for (let i = 0; i < out.length; i++) if (!out[i] && !edge[c.lab[i]] && c.sizes[c.lab[i]] < minIsl) out[i] = 1; }
  out.seed = seed; out.ref = ref; out.fl = fl; return out;
}
function gapMask(pyr, sens, prev, shrink, env, cap, sat, held) {
  // texture energy is measured one pyramid level down, where camera noise is largely averaged out but cell-scale texture survives
  const W = pyr[0].w, H = pyr[0].h, mw = Math.floor(W / MQ), mh = Math.floor(H / MQ), L = pyr[1] || pyr[0], q = pyr[1] ? MQ >> 1 : MQ, w = L.w;
  const tx0 = texEnergy(pyr); let e = tx0.e; const ef = tx0.ef; // ef is the lightly smoothed copy, used at the end to place the edge
  e = boxBlur(boxBlur(e, mw, mh, 3), mw, mh, 3);
  // saturated or featureless patches have almost no texture at all; left alone they form a class of their own and the cut falls between them and
  // ordinary bare substrate. Values under a tenth of the field median are raised to it.
  let lvl = 1; { const smp = []; for (let i = 0; i < e.length; i += 7) smp.push(e[i]); smp.sort((p, q) => p - q); const lo = 0.1 * smp[smp.length >> 1]; lvl = smp[Math.floor(smp.length * 0.9)] || 1; for (let i = 0; i < e.length; i++) if (e[i] < lo) e[i] = lo; }
  // lvl, the 90th percentile, is the texture level of the sheet in this frame; it rises and falls with focus
  let mx = 0; for (let i = 0; i < e.length; i++) if (e[i] > mx) mx = e[i];
  // texture energy is heavy-tailed (debris, rounded cells), so the two classes are separated on a logarithmic scale
  const eps = mx / 1000 || 1e-6, l0 = Math.log(eps), hist = new Float64Array(256), k = mx > 0 ? 255.999 / (Math.log(mx + eps) - l0) : 0, val = b => Math.exp(b / k + l0) - eps;
  for (let i = 0; i < e.length; i++) hist[((Math.log(e[i] + eps) - l0) * k) | 0]++;
  let sum = 0, tot = e.length; for (let i = 0; i < 256; i++) sum += i * hist[i];
  let sb = 0, wb = 0, best = 0, thr = 0; const mu = sum / tot; let varT = 0; for (let i = 0; i < 256; i++) varT += hist[i] * (i - mu) ** 2;
  for (let i = 0; i < 256; i++) { wb += hist[i]; if (!wb) continue; const wf = tot - wb; if (!wf) break; sb += i * hist[i]; const d = sb / wb - (sum - sb) / wf, v = wb * wf * d * d; if (v > best) { best = v; thr = i; } }
  const eta = varT > 0 ? best / tot / varT : 0; // Otsu separability, 0..1
  const otsu = val(thr + 1);
  // the zone ends at the class boundary on the logarithmic scale. Once the wound has closed, that boundary only separates rough sheet from smooth sheet,
  // so it may not rise above the level found while the wound was open (cap).
  const cut0 = otsu * sens, cut = cap > 0 ? Math.min(cut0, cap * lvl) : cut0; /* cap is a share of the sheet level, so a change of focus moves both together */ let lo = 0, nlo = 0, hi = 0, nhi = 0;
  let m = new Uint8Array(mw * mh);
  for (let i = 0; i < e.length; i++) { if (e[i] < cut) m[i] = 1; if (e[i] < otsu) { lo += e[i]; nlo++; } else { hi += e[i]; nhi++; } }
  const contrast = nlo && nhi ? (hi / nhi) / Math.max(1e-6, lo / nlo) : 1;
  // cells by texture alone, on the fine map and before any rule about the shape of the zone: 1 where a mask cell carries cell-scale texture
  const tex = new Uint8Array(mw * mh); for (let i = 0; i < tex.length; i++) if (ef[i] >= cut) tex[i] = 1;
  const empty = { mw, mh, mask: new Uint8Array(mw * mh), inner: new Uint8Array(mw * mh), frac: 0, has: false, eta, contrast, cut: cut0 / lvl, lvl, tex, ef, cutAbs: cut };
  // no clearly flat region: treat the field as confluent. A zone that is already being followed needs less contrast to continue than a new one needs to start.
  if (contrast < (prev && shrink ? 1.5 : 2.0)) return empty;
  // a wound closes: flat, texture-poor cells must not join the zone, so it stays inside where it was over the last 10 frames (prev, widened by 2 mask cells)
  // and inside its early extent (env). Ten frames, not one, so that a zone missed in a few dim or defocused frames can return.
  if (prev && shrink) { const lim = morph(prev, mw, mh, 2, false); for (let i = 0; i < m.length; i++) if (!lim[i] || (env && !env[i])) m[i] = 0; }
  // a patch clipped to black or white carries no texture either way, so it keeps the state it had in the previous frame
  if (sat && held) for (let i = 0; i < m.length; i++) if (sat[i]) m[i] = held[i];
  m = morph(morph(m, mw, mh, 2, true), mw, mh, 2, false);
  let c = components(m, mw, mh, 1); const minGap = (prev ? 0.002 : 0.01) * mw * mh; // a zone being followed may shrink to a thin strip before it closes
  const seen = new Uint8Array(c.sizes.length); // a cell-free region must continue one from the previous frame; a new detached patch is a dim or defocused frame, not a new wound
  if (prev) for (let i = 0; i < m.length; i++) if (m[i] && prev[i]) seen[c.lab[i]] = 1;
  for (let i = 0; i < m.length; i++) if (m[i] && (c.sizes[c.lab[i]] < minGap || (prev && !seen[c.lab[i]]))) m[i] = 0;
  c = components(m, mw, mh, 0); const minIsl = 0.004 * mw * mh;
  // cells reach the wound only from its edges, so in a closing wound a textured patch that is cut off from the sheet (debris, or a floating cell) stays part of the zone
  const open_ = new Uint8Array(c.sizes.length); if (env && shrink) for (let i = 0; i < m.length; i++) if (!m[i] && !env[i]) open_[c.lab[i]] = 1;
  // a region of cells that reaches the border of the field is part of the sheet and never an island inside the wound, whatever the envelope covers
  if (env && shrink) { for (let x = 0; x < mw; x++) { if (!m[x]) open_[c.lab[x]] = 1; const j = (mh - 1) * mw + x; if (!m[j]) open_[c.lab[j]] = 1; } for (let y = 0; y < mh; y++) { const i0 = y * mw, i1 = i0 + mw - 1; if (!m[i0]) open_[c.lab[i0]] = 1; if (!m[i1]) open_[c.lab[i1]] = 1; } }
  for (let i = 0; i < m.length; i++) if (!m[i] && (c.sizes[c.lab[i]] < minIsl || (env && shrink && !open_[c.lab[i]]))) m[i] = 1;
  // the smoothing that makes the zone robust also pulls its edge inward; the edge is taken back out, one mask cell at a time, over cells that are smooth on the fine map
  for (let k = 0; k < 4; k++) { const d = morph(m, mw, mh, 1, false); let ch = 0; for (let i = 0; i < m.length; i++) if (d[i] && !m[i] && ef[i] < cut && !(sat && held && sat[i]) && (!env || !shrink || env[i])) { m[i] = 1; ch++; } if (!ch) break; }
  let area = 0; for (let i = 0; i < m.length; i++) area += m[i];
  const frac = area / m.length;
  if (frac < (prev ? 0.002 : 0.01) || frac > 0.97) return empty;
  return { mw, mh, mask: m, inner: morph(m, mw, mh, 6, true), frac, has: true, eta, contrast, cut: cut0 / lvl, lvl, tex, ef, cutAbs: cut };
}
/* Regions drawn by the user, as [x0, y0, x1, y1] in shares of the field: P.regions.exclude is a list of regions left out of the zone and of new tracks,
   and P.regions.limit is one region outside which no zone is accepted. Returns null when there are none. */
function regionMasks(P, mw, mh) {
  const rg = P && P.regions; if (!rg || (!(rg.exclude && rg.exclude.length) && !rg.limit)) return null;
  const off = new Uint8Array(mw * mh), box = r => [Math.max(0, Math.floor(Math.min(r[0], r[2]) * mw)), Math.max(0, Math.floor(Math.min(r[1], r[3]) * mh)), Math.min(mw, Math.ceil(Math.max(r[0], r[2]) * mw)), Math.min(mh, Math.ceil(Math.max(r[1], r[3]) * mh))];
  if (rg.limit) { const [a, b, c, d] = box(rg.limit); for (let y = 0; y < mh; y++) for (let x = 0; x < mw; x++) if (x < a || x >= c || y < b || y >= d) off[y * mw + x] = 2; }
  for (const r of rg.exclude || []) { const [a, b, c, d] = box(r); for (let y = b; y < d; y++) for (let x = a; x < c; x++) off[y * mw + x] = 1; }
  return off; // 1 = excluded region, 2 = outside the limit
}
/* Plus wands (P.regions.wands with sign > 0) add to the zone in every frame: the area is grown again from the clicked point on that frame's texture.
   A plus wand stops for good at the first frame in which its clicked point shows cell texture; stop[k] then holds that frame. */
function addWands(g, wands, stop, t, onlyT) {
  if (!wands || !g.ef) return g; let ch = false;
  wands.forEach((w, k) => { if (!(w.sign > 0) || stop[k] >= 0 || (onlyT && (w.t | 0) !== t)) return; const f = wandFill(g.ef, g.mw, g.mh, w.x, w.y, w.tol, 1); if (f.ref >= Math.log(Math.max(g.cutAbs, f.fl))) { if (!onlyT) stop[k] = t; return; } for (let i = 0; i < f.length; i++) if (f[i] && !g.mask[i]) { g.mask[i] = 1; ch = true; } });
  if (ch) { let a = 0; for (let i = 0; i < g.mask.length; i++) a += g.mask[i]; g.frac = a / g.mask.length; g.has = g.frac >= 0.002; if (g.has) g.inner = morph(g.mask, g.mw, g.mh, 6, true); for (let i = 0; i < g.mask.length; i++) if (g.mask[i]) g.tex[i] = 0; }
  return g;
}
function clipZone(g, off) {
  if (!off || !g.has) return g; if (!g.mask.some(v => v)) return g; const m = g.mask; let area = 0; for (let i = 0; i < m.length; i++) { if (off[i]) m[i] = 0; area += m[i]; }
  g.frac = area / m.length; if (g.frac < 0.002) { g.has = false; g.frac = 0; g.inner = new Uint8Array(m.length); } else g.inner = morph(m, g.mw, g.mh, 6, true);
  return g;
}

/* ---------- feature detection ---------- */
function detect(pyr, gap, pts, P, counts) {
  const L = pyr[1] || pyr[0], sc = pyr[1] ? 2 : 1, w = L.w, h = L.h, n = w * h;
  const xx = new Float32Array(n), xy = new Float32Array(n), yy = new Float32Array(n);
  for (let i = 0; i < n; i++) { const a = L.Ix[i], b = L.Iy[i]; xx[i] = a * a; xy[i] = a * b; yy[i] = b * b; }
  const bxx = boxBlur(xx, w, h, 1), bxy = boxBlur(xy, w, h, 1), byy = boxBlur(yy, w, h, 1), E = xx;
  let mx = 0; for (let i = 0; i < n; i++) { const a = bxx[i], c = byy[i], b = bxy[i]; const v = (a + c - Math.sqrt((a - c) * (a - c) + 4 * b * b)) * 0.5; E[i] = v; if (v > mx) mx = v; }
  // robust reference level: 99.5th percentile, so one saturated blob does not set the bar
  const smp = []; for (let i = 0; i < n; i += 37) smp.push(E[i]); smp.sort((a, b) => a - b);
  const ref = Math.min(mx, smp[Math.floor(smp.length * 0.995)] * 2) || mx;
  const thrCell = ref * P.quality, thrRef = thrCell * 0.3, margin = Math.ceil(8 / sc);
  const cand = [];
  for (let y = margin; y < h - margin; y++) for (let x = margin; x < w - margin; x++) { const i = y * w + x, v = E[i]; if (v < thrRef) continue;
    if (v < E[i - 1] || v < E[i + 1] || v < E[i - w] || v < E[i + w] || v <= E[i - w - 1] || v <= E[i + w + 1] || v < E[i - w + 1] || v < E[i + w - 1]) continue; cand.push(i); }
  cand.sort((a, b) => E[b] - E[a]);
  const W = pyr[0].w, H = pyr[0].h, cs = P.spacing, gw = Math.ceil(W / cs) + 1, gh = Math.ceil(H / cs) + 1;
  const head = new Int32Array(gw * gh).fill(-1), nxt = [], gxs = [], gys = [];
  const put = (x, y) => { const c = Math.floor(y / cs) * gw + Math.floor(x / cs); nxt.push(head[c]); head[c] = gxs.length; gxs.push(x); gys.push(y); };
  for (const p of pts) put(p.x, p.y);
  const d2 = cs * cs, fresh = [];
  for (const i of cand) {
    const x = (i % w) * sc + (sc - 1) * 0.5, y = Math.floor(i / w) * sc + (sc - 1) * 0.5;
    let kind = 0;
    if (gap.has) { const mi = Math.min(gap.mh - 1, Math.floor(y / MQ)) * gap.mw + Math.min(gap.mw - 1, Math.floor(x / MQ)); if (gap.inner[mi]) kind = 1; else if (gap.mask[mi]) continue; }
    if (kind === 0) { if (E[i] < thrCell || counts.cell >= P.maxCells) continue; } else if (counts.ref >= P.maxRef) continue;
    const cx = Math.floor(x / cs), cy = Math.floor(y / cs); let ok = true;
    for (let j = cy - 1; j <= cy + 1 && ok; j++) { if (j < 0 || j >= gh) continue; for (let ii = cx - 1; ii <= cx + 1 && ok; ii++) { if (ii < 0 || ii >= gw) continue; for (let q = head[j * gw + ii]; q >= 0; q = nxt[q]) { const dx = gxs[q] - x, dy = gys[q] - y; if (dx * dx + dy * dy < d2) { ok = false; break; } } } }
    if (!ok) continue;
    put(x, y); fresh.push({ x, y, kind }); if (kind) counts.ref++; else counts.cell++;
  }
  return fresh;
}
const median = a => { if (!a.length) return 0; const s = Float64Array.from(a).sort(), m = s.length >> 1; return s.length & 1 ? s[m] : (s[m - 1] + s[m]) / 2; };

/* ---------- nuclei (optional fluorescent channel) ---------- */
function detectNuclei(g8, W, H, diam, sens) {
  let f = new Float32Array(W * H); for (let i = 0; i < f.length; i++) f[i] = g8[i];
  const r1 = Math.max(1, Math.round(diam / 8)), r2 = Math.max(r1 + 2, Math.round(diam / 2.2));
  let a = f, b = f; for (let k = 0; k < 3; k++) { a = boxBlur(a, W, H, r1); b = boxBlur(b, W, H, r2); }
  const dog = a; for (let i = 0; i < dog.length; i++) dog[i] -= b[i];
  const smp = []; for (let i = 0; i < dog.length; i += 53) smp.push(Math.abs(dog[i])); smp.sort((x, y) => x - y);
  const thr = Math.max(0.5, sens * 1.4826 * smp[smp.length >> 1]), k = Math.max(2, Math.round(diam / 3)), out = [];
  for (let y = k + 1; y < H - k - 1; y++) for (let x = k + 1; x < W - k - 1; x++) { const v = dog[y * W + x]; if (v < thr) continue; let top = true;
    for (let j = -k; j <= k && top; j++) { const r = (y + j) * W + x; for (let i = -k; i <= k; i++) { const u = dog[r + i]; if (u > v || (u === v && (j < 0 || (j === 0 && i < 0)))) { top = false; break; } } }
    if (!top) continue; let sx = 0, sy = 0, sw = 0; for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) { const u = dog[(y + j) * W + x + i]; if (u > 0) { sx += u * i; sy += u * j; sw += u; } }
    out.push({ x: x + sx / sw, y: y + sy / sw }); }
  return out;
}

/* ---------- illumination ---------- */
// Divide the frame by its own heavily smoothed copy. Texture strength scales with local brightness, so under uneven illumination
// a dim part of the sheet would otherwise read like bare substrate and receive few tracking points.
function flatField(g, W, H) {
  const s = 16, w = Math.ceil(W / s), h = Math.ceil(H / s), sm = new Float32Array(w * h), cn = new Float32Array(w * h);
  let tot = 0; for (let y = 0; y < H; y++) { const r = (y / s | 0) * w, o = y * W; for (let x = 0; x < W; x++) { const v = g[o + x]; sm[r + (x / s | 0)] += v; cn[r + (x / s | 0)]++; tot += v; } }
  for (let i = 0; i < sm.length; i++) sm[i] /= cn[i] || 1;
  const bg = boxBlur(boxBlur(sm, w, h, 4), w, h, 4), M = 128, // a fixed level, so texture is comparable between frames of different exposure
     out = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) { const fy = Math.min(h - 1, Math.max(0, (y + 0.5) / s - 0.5)), y0 = fy | 0, y1 = Math.min(h - 1, y0 + 1), ty = fy - y0;
    for (let x = 0; x < W; x++) { const fx = Math.min(w - 1, Math.max(0, (x + 0.5) / s - 0.5)), x0 = fx | 0, x1 = Math.min(w - 1, x0 + 1), tx = fx - x0;
      const b = (bg[y0 * w + x0] * (1 - tx) + bg[y0 * w + x1] * tx) * (1 - ty) + (bg[y1 * w + x0] * (1 - tx) + bg[y1 * w + x1] * tx) * ty;
      const v = M + (g[y * W + x] - b) * Math.sqrt(M / (b + 1)); out[y * W + x] = v > 255 ? 255 : v; } }
  return out;
}

/* ---------- main tracking loop ---------- */
function runTracking(frames, W, H, params, progress, nucFrames, sigFrames) {
  const P = Object.assign({ nucDiam: 12, nucSens: 4, nucGuide: true, spacing: 18, win: 21, quality: 0.02, fbTol: 1.5, bridge: 2, maxDisp: 25, drift: 'auto', driftFallback: false, refSpread: 0.75, refRel: 0.1, driftAxis: true, jumpPx: 8, gapSens: 1.0, findGap: true, gapShrink: true, flatField: true, maxCells: 8000, maxRef: 400 }, params);
  const r0 = Math.max(3, (P.win - 1) >> 1), r1 = Math.round(r0 * 1.7), T = frames.length;
  let levels = 1; while (levels < 5 && Math.min(W, H) / (1 << levels) >= 48) levels++;
  const noGap = { has: false, frac: 0, mw: Math.floor(W / MQ), mh: Math.floor(H / MQ), eta: 0, contrast: 1 };
  // with gapShrink the zone must be present within the first 5 frames, may only shrink, and stays closed once it has been absent for 3 frames
  let prevMask = null, miss = 0, gapDone = false, gapEnd = '';
  // the zone also stays inside its extent over the first 5 frames in which it was found (widened by 6 mask cells for edge retraction, and moved with the stage)
  // splits up to 32 cells across in that extent are bridged, since a corrupt early frame can cut the zone in two
  let envN = 0, envAcc = null, env0 = null, cutCap = 0; const last = [], cuts = []; let regOff = regionMasks(P, noGap.mw, noGap.mh);
  // minus wands are worked out once, on the frame that was clicked, and then hold for the whole movie like an excluded box
  const wands = P.regions && P.regions.wands && P.regions.wands.length ? P.regions.wands : null, wandStop = wands ? wands.map(() => -1) : [];
  if (wands) for (const w of wands) { if (w.sign > 0) continue; const tx = texEnergy(buildPyr(P.flatField ? flatField(frames[Math.max(0, Math.min(T - 1, w.t | 0))], W, H) : frames[Math.max(0, Math.min(T - 1, w.t | 0))], W, H, 2)), f = wandFill(tx.ef, tx.mw, tx.mh, w.x, w.y, w.tol); if (!regOff) regOff = new Uint8Array(f.length); for (let i = 0; i < f.length; i++) if (f[i]) regOff[i] = 1; }
  const plusAlive = () => !!wands && wands.some((w, k) => w.sign > 0 && wandStop[k] < 0);
  const satOf = f => { const w = noGap.mw, h = noGap.mh, o = new Uint8Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let n = 0; for (let j = 0; j < MQ; j++) for (let i = 0; i < MQ; i++) { const v = f[(y * MQ + j) * W + x * MQ + i]; if (v <= 1 || v >= 254) n++; } if (n >= MQ * MQ - 1) o[y * w + x] = 1; } return o; };
  const gapOf = (pyr, t) => { if (!P.findGap || gapDone) return noGap; let env = null;
    if (env0) { const sx = Math.round(drift[2 * t] / MQ), sy = Math.round(drift[2 * t + 1] / MQ), w = noGap.mw, h = noGap.mh; env = new Uint8Array(w * h);
      // rows and columns that the shift brings in from outside the field take the envelope of the nearest border; left empty, they would cut the zone back from the border by the size of the drift
      for (let y = 0; y < h; y++) { const yy = Math.min(h - 1, Math.max(0, y - sy)); for (let x = 0; x < w; x++) { const xx = Math.min(w - 1, Math.max(0, x - sx)); env[y * w + x] = env0[yy * w + xx]; } } }
    // the limit is the union of the last 10 zones
    let pm = prevMask; if (P.gapShrink && last.length > 1) { pm = new Uint8Array(prevMask.length); for (const q of last) for (let i = 0; i < pm.length; i++) pm[i] |= q[i]; }
    const g = clipZone(addWands(gapMask(pyr, P.gapSens, pm, P.gapShrink, env, P.gapShrink ? cutCap : 0, P.gapShrink && prevMask ? satOf(frames[t]) : null, prevMask), wands, wandStop, t), regOff);
    if (g.has && P.gapShrink && !env0) { if (!envAcc) envAcc = new Uint8Array(g.mask.length); for (let i = 0; i < envAcc.length; i++) envAcc[i] |= g.mask[i]; cuts.push(g.cut); if (++envN >= 5) { cutCap = 1.15 * median(cuts); const c = 16; env0 = morph(morph(morph(envAcc, noGap.mw, noGap.mh, 6 + c, false), noGap.mw, noGap.mh, c, true), noGap.mw, noGap.mh, 0, false); } }
    if (g.has) { prevMask = g.mask; miss = 0; last.push(g.mask); if (last.length > 10) last.shift(); } else if (P.gapShrink && ++miss >= (prevMask ? 3 : 5) && !plusAlive()) { gapDone = true; gapEnd = prevMask ? 'closed' : 'absent'; }
    return g; };
  const FF = f => P.flatField ? flatField(f, W, H) : f;
  let pyrA = buildPyr(FF(frames[0]), W, H, levels), gap = gapOf(pyrA, 0);
  const mw = noGap.mw, mh = noGap.mh, masks = new Uint8Array(mw * mh * T), gapFrac = new Float32Array(T), hasGap = new Uint8Array(T);
  const drift = new Float32Array(2 * T), driftSrc = new Uint8Array(T), nRef = new Int32Array(T), nAct = new Int32Array(T), refBad = new Uint8Array(T), jump = new Uint8Array(T), shiftHist = [];
  // which way a zone that spans the field runs: 'y' when it reaches the top and the bottom of the image, 'x' when it reaches the left and the right, null otherwise
  const stripAxisOf = (m, w, h) => { let x0 = w, x1 = -1, y0 = h, y1 = -1; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (m[y * w + x]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } if (x1 < 0) return null; const vy = y0 <= 0.15 * h && y1 >= 0.85 * h - 1, vx = x0 <= 0.15 * w && x1 >= 0.85 * w - 1, fy = (y1 - y0 + 1) / h, fx = (x1 - x0 + 1) / w; return vy && (!vx || fy >= fx + 0.1) ? 'y' : vx && (!vy || fx >= fy + 0.1) ? 'x' : null; }; // a wide wound can come near all four borders: its axis is then the direction it covers more fully // within 15% of both borders counts as reaching them, since the zone is held in the coordinates of the first frame and drift moves its ends out of view
  const tex = new Uint8Array(mw * mh * T).fill(1); // texture map per frame; all 1 once the zone is no longer looked for
  const sharp = new Float32Array(T); const saveGap = t => { sharp[t] = gap.lvl || 0; if (gap.tex) tex.set(gap.tex, t * mw * mh); if (gap.has) { masks.set(gap.mask, t * mw * mh); gapFrac[t] = gap.frac; hasGap[t] = 1; } };
  saveGap(0);
  const tracks = []; let active = [];
  const born = (list, t) => { for (const f of list) { if (regOff && regOff[Math.min(mh - 1, Math.floor(f.y / MQ)) * mw + Math.min(mw - 1, Math.floor(f.x / MQ))] === 1) continue; const tr = { kind: f.kind, t0: t, x: f.x, y: f.y, xs: [f.x], ys: [f.y], fl: [0], coast: 0 }; tracks.push(tr); active.push(tr); } };
  born(detect(pyrA, gap, active, P, { cell: 0, ref: 0 }), 0);
  nAct[0] = active.filter(a => !a.kind).length;
  const useNuc = !!(nucFrames && nucFrames.length === T), nNuc = new Int32Array(T), fmean = new Float32Array(T); let nucActive = [];
  const meanOf = f => { let a = 0, c = 0; for (let i = 0; i < f.length; i += 17) { a += f[i]; c++; } return a / c; }; fmean[0] = meanOf(frames[0]);
  const nucBorn = (list, t) => { for (const d of list) { const tr = { kind: 2, t0: t, x: d.x, y: d.y, xs: [d.x], ys: [d.y], fl: [0], coast: 0 }; tracks.push(tr); nucActive.push(tr); } };
  if (useNuc) { nucBorn(detectNuclei(nucFrames[0], W, H, P.nucDiam, P.nucSens), 0); nNuc[0] = nucActive.length; }
  const fx = [], fy = [], why = { retry: 0, bridged: 0, disp: 0, merge: 0 };
  for (let t = 0; t < T - 1; t++) {
    const pyrB = buildPyr(FF(frames[t + 1]), W, H, levels);
    const n = active.length, ok = new Uint8Array(n); fx.length = fy.length = n;
    const fbt2 = P.fbTol * P.fbTol;
    const attempt = (a, i, gx, gy, top, r = r0) => { const f = lk(pyrA, pyrB, a.x, a.y, r, gx, gy, top); if (!f.ok) return false; const nx = f.x, ny = f.y;
      const b = lk(pyrB, pyrA, nx, ny, r, a.x - nx, a.y - ny, top); if (!b.ok) return false; const ex = b.x - a.x, ey = b.y - a.y; if (ex * ex + ey * ey > fbt2) return false;
      fx[i] = nx; fy[i] = ny; return true; };
    for (let i = 0; i < n; i++) if (attempt(active[i], i)) ok[i] = 1;
    { // second chance for lost points: restart from the local sheet motion; if that fails too, carry the point along it for a few frames
      const gs = 48, gw2 = Math.ceil(W / gs), gh2 = Math.ceil(H / gs), cell = Array.from({ length: gw2 * gh2 }, () => []);
      for (let i = 0; i < n; i++) if (ok[i] && !active[i].kind) cell[Math.floor(active[i].y / gs) * gw2 + Math.floor(active[i].x / gs)].push(i);
      for (let i = 0; i < n; i++) { const a = active[i]; if (ok[i] || a.kind) continue;
        const cx = Math.floor(a.x / gs), cy = Math.floor(a.y / gs), nx = [], ny = [];
        for (let j = Math.max(0, cy - 1); j <= Math.min(gh2 - 1, cy + 1); j++) for (let k = Math.max(0, cx - 1); k <= Math.min(gw2 - 1, cx + 1); k++) for (const q of cell[j * gw2 + k]) { if (ok[q] !== 1) continue; const b = active[q], dx = b.x - a.x, dy = b.y - a.y; if (dx * dx + dy * dy < 60 * 60) { nx.push(fx[q] - b.x); ny.push(fy[q] - b.y); } }
        if (nx.length < 3) continue;
        const mx = median(nx), my = median(ny);
        if (attempt(a, i, mx, my, Math.min(1, levels - 1), r1)) { ok[i] = 3; why.retry++; continue; }
        if ((a.coast | 0) >= P.bridge) continue;
        const px = a.x + mx, py = a.y + my; if (!(px >= 3 && py >= 3 && px < W - 3 && py < H - 3)) continue;
        fx[i] = px; fy[i] = py; ok[i] = 2; }
      for (let i = 0; i < n; i++) if (ok[i] === 3) ok[i] = 1;
    }
    // texture motion of this step, kept to guide nuclear linking
    const gsF = 48, gwF = Math.ceil(W / gsF), ghF = Math.ceil(H / gsF), fcell = useNuc ? Array.from({ length: gwF * ghF }, () => []) : null, fpx = [], fpy = [], fdx = [], fdy = [];
    if (useNuc) for (let i = 0; i < n; i++) if (ok[i] === 1 && !active[i].kind) { const a = active[i]; fcell[Math.min(ghF - 1, Math.floor(a.y / gsF)) * gwF + Math.min(gwF - 1, Math.floor(a.x / gsF))].push(fpx.length); fpx.push(a.x); fpy.push(a.y); fdx.push(fx[i] - a.x); fdy.push(fy[i] - a.y); }
    let ddx = 0, ddy = 0, src = 0; const rx = [], ry = [], ax = [], ay = [], cx = [], cy = [];
    for (let i = 0; i < n; i++) if (ok[i] === 1) { const a = active[i]; if (a.kind) { rx.push(fx[i] - a.x); ry.push(fy[i] - a.y); } else { cx.push(fx[i] - a.x); cy.push(fy[i] - a.y); } ax.push(fx[i] - a.x); ay.push(fy[i] - a.y); }
    nRef[t] = rx.length;
    // Points fixed to the substrate share one displacement, so their spread is at the level of tracking noise. Where the points of a step disagree with each other
    // (median absolute deviation above refSpread pixels, or above a tenth of the shift itself for a large jump), they are not features of the substrate, as in a clean
    // wound where only image noise is left to track, and their median is not the stage motion: the step is then treated as having no reference.
    if (P.drift === 'auto' && rx.length >= 15) { const mx = median(rx), my = median(ry), sp = Math.max(median(rx.map(v => Math.abs(v - mx))), median(ry.map(v => Math.abs(v - my)))); if (sp <= Math.max(P.refSpread, P.refRel * Math.hypot(mx, my))) { ddx = mx; ddy = my; src = 1; } else refBad[t] = 1; }
    if (!src && (P.drift === 'global' || (P.drift === 'auto' && P.driftFallback === true)) && ax.length >= 15) { ddx = median(ax); ddy = median(ay); src = 2; } // optional: with too few substrate points, the whole-field median stands in for that step. Off by default, because the median of two sheets moving toward each other is not the stage motion and biased speed on closing wounds.
    // A step that still has no estimate is helped in two cases, each recorded under its own source code so that every result says what was done.
    // 4, stage jump: the whole field moved by more than jumpPx pixels in one step, and by more than four times its usual shift once there are steps to compare with. Cells do
    //    not move that far together between frames, so the shift is the stage (as after the first image of a run, while the plate settles), and it is removed whole.
    // 3, along the wound: a wound that spans the field closes across its axis, so the median motion of the cell sheets along that axis is taken as the stage motion in that
    //    direction. The component across the wound, which is the migration itself, stays uncorrected.
    if (ax.length >= 15) { const wx = median(ax), wy = median(ay), mag = Math.hypot(wx, wy), usual = shiftHist.length >= 3 ? median(shiftHist) : 0, isJump = P.jumpPx > 0 && mag > P.jumpPx && mag > 4 * usual;
      if (isJump) jump[t + 1] = 1; else shiftHist.push(mag); // a jump is marked whatever corrects it, so that the step can be left out of the curves over time: a jump comes with a change of focus that no shift removes
      if (!src && P.drift === 'auto') { if (isJump) { ddx = wx; ddy = wy; src = 4; }
        else if (P.driftAxis !== false && gap.has && cx.length >= 30) { const axis = stripAxisOf(gap.mask, mw, mh); if (axis === 'y') { ddy = median(cy); src = 3; } else if (axis === 'x') { ddx = median(cx); src = 3; } } } }
    drift[2 * (t + 1)] = drift[2 * t] + ddx; drift[2 * (t + 1) + 1] = drift[2 * t + 1] + ddy; driftSrc[t + 1] = src;
    gap = gapOf(pyrB, t + 1); saveGap(t + 1);
    const keep = [], cs = 4, gw = Math.ceil(W / cs), occ = new Uint8Array(gw * Math.ceil(H / cs)), md2 = P.maxDisp * P.maxDisp, counts = { cell: 0, ref: 0 };
    for (let i = 0; i < n; i++) { if (!ok[i]) continue; const a = active[i]; const dx = fx[i] - a.x - ddx, dy = fy[i] - a.y - ddy; if (dx * dx + dy * dy > md2) { why.disp++; continue; }
      if (a.kind) { if (!gap.has) continue; const mi = Math.min(mh - 1, Math.floor(fy[i] / MQ)) * mw + Math.min(mw - 1, Math.floor(fx[i] / MQ)); if (!gap.inner[mi]) continue; }
      const c = Math.floor(fy[i] / cs) * gw + Math.floor(fx[i] / cs); if (occ[c]) { why.merge++; continue; } occ[c] = 1; // tracks are in birth order, so the older one survives a merge
      a.x = fx[i]; a.y = fy[i]; a.xs.push(a.x); a.ys.push(a.y); if (ok[i] === 2) { a.coast = (a.coast | 0) + 1; a.fl.push(1); why.bridged++; } else { a.coast = 0; a.fl.push(0); } keep.push(a); if (a.kind) counts.ref++; else counts.cell++; }
    active = keep;
    born(detect(pyrB, gap, active, P, counts), t + 1);
    nAct[t + 1] = counts.cell; pyrA = pyrB; fmean[t + 1] = meanOf(frames[t + 1]);
    if (useNuc) {
      const det = detectNuclei(nucFrames[t + 1], W, H, P.nucDiam, P.nucSens), gate = P.nucGuide ? Math.max(4, 0.6 * P.nucDiam) : P.maxDisp, g2 = gate * gate;
      const gs = Math.max(8, Math.ceil(gate)), gw = Math.ceil(W / gs) + 1, gh = Math.ceil(H / gs) + 1, cell = new Map();
      det.forEach((d, j) => { const c = Math.floor(d.y / gs) * gw + Math.floor(d.x / gs); if (!cell.has(c)) cell.set(c, []); cell.get(c).push(j); });
      const nx = [], ny = [];
      const pred = nucActive.map(a => { let ux = ddx, uy = ddy;
        if (P.nucGuide) { const cx = Math.floor(a.x / gsF), cy = Math.floor(a.y / gsF); nx.length = ny.length = 0;
          for (let j = Math.max(0, cy - 1); j <= Math.min(ghF - 1, cy + 1); j++) for (let k = Math.max(0, cx - 1); k <= Math.min(gwF - 1, cx + 1); k++) for (const q of fcell[j * gwF + k]) { const dx = fpx[q] - a.x, dy = fpy[q] - a.y; if (dx * dx + dy * dy < 3600) { nx.push(fdx[q]); ny.push(fdy[q]); } }
          if (nx.length >= 3) { ux = median(nx); uy = median(ny); } }
        return [a.x + ux, a.y + uy]; });
      const pairs = [];
      pred.forEach((p, i) => { const cx = Math.floor(p[0] / gs), cy = Math.floor(p[1] / gs); for (let j = cy - 1; j <= cy + 1; j++) for (let k = cx - 1; k <= cx + 1; k++) { const l = cell.get(j * gw + k); if (!l) continue; for (const q of l) { const dx = det[q].x - p[0], dy = det[q].y - p[1], d2 = dx * dx + dy * dy; if (d2 <= g2) pairs.push([d2, i, q]); } } });
      pairs.sort((a, b) => a[0] - b[0]); const tUsed = new Uint8Array(nucActive.length), dUsed = new Uint8Array(det.length), keepN = [];
      for (const [, i, q] of pairs) { if (tUsed[i] || dUsed[q]) continue; tUsed[i] = dUsed[q] = 1; const a = nucActive[i]; a.x = det[q].x; a.y = det[q].y; a.xs.push(a.x); a.ys.push(a.y); a.fl.push(0); a.coast = 0; keepN.push(a); }
      nucActive.forEach((a, i) => { if (tUsed[i] || a.coast >= P.bridge) return; const p = pred[i]; if (!(p[0] >= 3 && p[1] >= 3 && p[0] < W - 3 && p[1] < H - 3)) return; a.x = p[0]; a.y = p[1]; a.xs.push(a.x); a.ys.push(a.y); a.fl.push(1); a.coast++; keepN.push(a); });
      nucActive = keepN; nucBorn(det.filter((_, q) => !dUsed[q]), t + 1); nNuc[t + 1] = det.length;
    }
    if (progress) progress((t + 1) / (T - 1));
  }
  for (const tr of tracks) while (tr.fl.length > 1 && tr.fl[tr.fl.length - 1]) { tr.fl.pop(); tr.xs.pop(); tr.ys.pop(); }
  const good = tracks.filter(tr => tr.xs.length >= 2); let np = 0; for (const tr of good) np += tr.xs.length;
  // optional signal channel, read out along every track in the cell's own frame of reference
  const hasSig = !!(sigFrames && sigFrames.length === T), SIG = hasSig ? new Float32Array(np).fill(NaN) : null, sigBg = new Float32Array(T), sigSd = new Float32Array(T), sigType = P.sigType === 'ratio' || P.sigType === 'ratio_cn' ? P.sigType : 'intensity';
  if (hasSig) {
    const cell = mw * mh, rP = Math.max(2, P.sigRadius || Math.round(r0 * 0.6)), rN = Math.max(1.5, 0.35 * P.nucDiam), rC1 = 0.65 * P.nucDiam, rC2 = 1.05 * P.nucDiam;
    for (let t = 0; t < T; t++) { const f = sigFrames[t], v = []; // background: median inside the cell-free zone, else the 5th percentile of the frame
      if (hasGap[t]) { const m = morph(masks.subarray(t * cell, (t + 1) * cell), mw, mh, 4, true); for (let i = 0; i < cell; i += 3) if (m[i]) v.push(f[Math.min(H - 1, ((i / mw) | 0) * MQ + 1) * W + Math.min(W - 1, (i % mw) * MQ + 1)]); }
      if (v.length >= 50) { sigBg[t] = median(v); sigSd[t] = 1.4826 * median(v.map(x => Math.abs(x - sigBg[t]))); } else { const q = []; for (let i = 0; i < f.length; i += 101) q.push(f[i]); q.sort((a, b) => a - b); sigBg[t] = q[Math.floor(q.length * 0.05)]; sigSd[t] = Math.max(0, (q[Math.floor(q.length * 0.1)] - q[Math.floor(q.length * 0.01)]) / 1.05); } } // spread of the dimmest pixels as a noise estimate
    const region = (f, x, y, r1, r2) => { const R = Math.ceil(r2), x0 = Math.round(x), y0 = Math.round(y), a1 = r1 * r1, a2 = r2 * r2; let s = 0, n = 0;
      for (let j = -R; j <= R; j++) { const yy = y0 + j; if (yy < 0 || yy >= H) continue; for (let i = -R; i <= R; i++) { const xx = x0 + i; if (xx < 0 || xx >= W) continue; const d = (xx - x) * (xx - x) + (yy - y) * (yy - y); if (d < a1 || d > a2) continue; s += f[yy * W + xx]; n++; } } return n ? s / n : NaN; };
    let o2 = 0; for (const tr of good) { for (let k = 0; k < tr.xs.length; k++) { const t = tr.t0 + k, f = sigFrames[t], x = tr.xs[k], y = tr.ys[k], bg = sigBg[t];
        if (tr.kind === 1) continue;
        if (sigType !== 'intensity') { if (tr.kind === 2) { const n = region(f, x, y, 0, rN) - bg, c = region(f, x, y, rC1, rC2) - bg, lim = Math.max(1e-6, 3 * sigSd[t]); SIG[o2 + k] = sigType === 'ratio' ? (c > lim && n > 0 ? n / c : NaN) : (n > lim && c > 0 ? c / n : NaN); } } // kinase translocation reporters are read as cytoplasm over nucleus // the ratio is undefined where the cytoplasmic ring holds no signal above noise
        else SIG[o2 + k] = region(f, x, y, 0, tr.kind === 2 ? Math.max(rN, 2) : rP) - bg; } o2 += tr.xs.length; }
  }
  const X = new Float32Array(np), Y = new Float32Array(np), FL = new Uint8Array(np), t0 = new Int32Array(good.length), len = new Int32Array(good.length), kind = new Uint8Array(good.length);
  let o = 0; good.forEach((tr, i) => { t0[i] = tr.t0; len[i] = tr.xs.length; kind[i] = tr.kind; X.set(tr.xs, o); Y.set(tr.ys, o); FL.set(tr.fl, o); o += tr.xs.length; });
  return { X, Y, FL, SIG, sigBg, sigSd, hasSig, sigType, t0, len, kind, drift, driftSrc, refBad, jump, nRef, nAct, nNuc, fmean, hasNuc: useNuc, masks, tex, wandStop, off: regOff, mw, mh, mq: MQ, gapFrac, hasGap, gapEnd, sharp, W, H, T, params: P, why };
}

/* ---------- static photo series: wound outline only, no tracking ---------- */
/* ---------- signal-only movies ---------- */
// A reporter or dye movie in which the cells stay put (a calcium wave after wounding, for example). Nothing is tracked: cells are found once on the
// brightest-value projection, the cell-free zone is outlined once on the same image, and the signal of every cell is read over time at its fixed position.
// The result has the same shape as a tracking result, with one motionless track per cell, so the signal measures and exports are shared.
function runSignal(frames, W, H, params, progress, sigFrames) {
  const P = Object.assign({ nucDiam: 12, nucSens: 4, gapSens: 1.0, findGap: true }, params), T = frames.length, n = W * H;
  const sf = sigFrames && sigFrames.length === T ? sigFrames : frames, mx = new Uint8Array(n), fmean = new Float32Array(T);
  let lo = Infinity, hi = -Infinity; for (let t = 0; t < T; t++) { const f = sf[t]; let a = 0; for (let i = 0; i < n; i += 7) { const v = f[i]; if (v < lo) lo = v; if (v > hi) hi = v; a += v; } fmean[t] = a / Math.ceil(n / 7); }
  const k = hi > lo ? 255 / (hi - lo) : 1, mxF = new Float32Array(n).fill(-Infinity);
  for (let t = 0; t < T; t++) { const f = sf[t]; for (let i = 0; i < n; i++) if (f[i] > mxF[i]) mxF[i] = f[i]; if (progress) progress(0.3 * (t + 1) / T); }
  for (let i = 0; i < n; i++) mx[i] = Math.max(0, Math.min(255, (mxF[i] - lo) * k));
  const MW = Math.floor(W / MQ), MH = Math.floor(H / MQ), cellN = MW * MH; let g = { has: false, frac: 0, mask: new Uint8Array(cellN) };
  if (P.findGap) { const q = gapMask(buildPyr(mx, W, H, 2), P.gapSens, null); if (q.has) g = q; }
  const inGap = (x, y) => g.has && g.mask[Math.min(MH - 1, Math.floor(y / MQ)) * MW + Math.min(MW - 1, Math.floor(x / MQ))];
  const cells = detectNuclei(mx, W, H, P.nucDiam, P.nucSens).filter(c => !inGap(c.x, c.y)), N = cells.length;
  const masks = new Uint8Array(cellN * T), gapFrac = new Float32Array(T), hasGap = new Uint8Array(T);
  if (g.has) for (let t = 0; t < T; t++) { masks.set(g.mask, t * cellN); gapFrac[t] = g.frac; hasGap[t] = 1; }
  const X = new Float32Array(N * T), Y = new Float32Array(N * T), FL = new Uint8Array(N * T), SIG = new Float32Array(N * T), t0 = new Int32Array(N), len = new Int32Array(N).fill(T), kind = new Uint8Array(N).fill(2);
  const sigBg = new Float32Array(T), sigSd = new Float32Array(T), r = Math.max(2, 0.35 * P.nucDiam), R = Math.ceil(r), r2 = r * r, inner = g.has ? morph(g.mask, MW, MH, 4, true) : null;
  const offs = []; for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) if (i * i + j * j <= r2) offs.push([i, j]);
  for (let t = 0; t < T; t++) { const f = sf[t], v = []; // background: median inside the cell-free zone, else the 5th percentile of the frame
    if (inner) for (let i = 0; i < cellN; i += 3) if (inner[i]) v.push(f[Math.min(H - 1, ((i / MW) | 0) * MQ + 1) * W + Math.min(W - 1, (i % MW) * MQ + 1)]);
    if (v.length >= 50) { sigBg[t] = median(v); sigSd[t] = 1.4826 * median(v.map(x => Math.abs(x - sigBg[t]))); }
    else { const q = []; for (let i = 0; i < n; i += 101) q.push(f[i]); q.sort((a, b) => a - b); sigBg[t] = q[Math.floor(q.length * 0.05)]; sigSd[t] = Math.max(0, (q[Math.floor(q.length * 0.1)] - q[Math.floor(q.length * 0.01)]) / 1.05); }
    for (let c = 0; c < N; c++) { const x0 = Math.round(cells[c].x), y0 = Math.round(cells[c].y); let s = 0, m = 0; for (const [i, j] of offs) { const xx = x0 + i, yy = y0 + j; if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue; s += f[yy * W + xx]; m++; }
      SIG[c * T + t] = m ? s / m - sigBg[t] : NaN; X[c * T + t] = cells[c].x; Y[c * T + t] = cells[c].y; }
    if (progress) progress(0.3 + 0.7 * (t + 1) / T); }
  return { X, Y, FL, SIG, sigBg, sigSd, hasSig: true, sigType: 'intensity', t0, len, kind, drift: new Float32Array(2 * T), driftSrc: new Uint8Array(T), nRef: new Int32Array(T), nAct: new Int32Array(T), nNuc: new Int32Array(T).fill(N), fmean, hasNuc: true, signalOnly: true,
    masks, mw: MW, mh: MH, mq: MQ, gapFrac, hasGap, gapEnd: '', W, H, T, params: P, why: { retry: 0, bridged: 0, disp: 0, merge: 0 } };
}

function runStatic(frames, W, H, params, progress) {
  const P = Object.assign({ gapSens: 1.0 }, params, { static: true, drift: 'none' }), T = frames.length, mw = Math.floor(W / MQ), mh = Math.floor(H / MQ);
  const masks = new Uint8Array(mw * mh * T), gapFrac = new Float32Array(T), hasGap = new Uint8Array(T), fmean = new Float32Array(T), width = new Float32Array(T).fill(NaN), regOff = regionMasks(P, mw, mh), wands = P.regions && P.regions.wands && P.regions.wands.length ? P.regions.wands : null;
  for (let t = 0; t < T; t++) {
    let off = regOff; const g0 = addWands(gapMask(buildPyr(P.flatField === false ? frames[t] : flatField(frames[t], W, H), W, H, 2), P.gapSens, null), wands, [], t, true);
    if (wands) for (const w of wands) { if (w.sign > 0 || (w.t | 0) !== t || !g0.ef) continue; const f = wandFill(g0.ef, mw, mh, w.x, w.y, w.tol); off = off ? off.slice() : new Uint8Array(f.length); for (let i = 0; i < f.length; i++) if (f[i]) off[i] = 1; }
    const g = clipZone(g0, off); // every photo is segmented on its own: the field of view may differ between time points
    let a = 0; for (let i = 0; i < frames[t].length; i += 17) a += frames[t][i]; fmean[t] = a / Math.ceil(frames[t].length / 17);
    if (g.has) { masks.set(g.mask, t * mw * mh); gapFrac[t] = g.frac; hasGap[t] = 1;
      const m = g.mask; let cx = 0, cy = 0, c = 0; for (let i = 0; i < m.length; i++) if (m[i]) { cx += i % mw; cy += (i / mw) | 0; c++; } cx /= c; cy /= c;
      let sxx = 0, sxy = 0, syy = 0; for (let i = 0; i < m.length; i++) if (m[i]) { const x = i % mw - cx, y = ((i / mw) | 0) - cy; sxx += x * x; sxy += x * y; syy += y * y; }
      const vertical = syy >= sxx, lines = new Uint8Array(vertical ? mh : mw); for (let i = 0; i < m.length; i++) if (m[i]) lines[vertical ? (i / mw) | 0 : i % mw] = 1;
      let nl = 0; for (const v of lines) nl += v; width[t] = c * MQ / nl; } // mean width over the image rows (or columns) that the wound crosses
    if (progress) progress((t + 1) / T);
  }
  const e = new Float32Array(0);
  return { X: e, Y: e, FL: new Uint8Array(0), SIG: null, sigBg: new Float32Array(T), hasSig: false, sigType: 'intensity', t0: new Int32Array(0), len: new Int32Array(0), kind: new Uint8Array(0), drift: new Float32Array(2 * T), driftSrc: new Uint8Array(T), nRef: new Int32Array(T), nAct: new Int32Array(T), nNuc: new Int32Array(T), fmean, hasNuc: false, isStatic: true, width, masks, mw, mh, mq: MQ, gapFrac, hasGap, W, H, T, params: P, why: {} };
}

/* ---------- worker glue ---------- */
if (IS_WORKER) {
  let frames = [], nuc = [], sig = [], W = 0, H = 0, scale = 1, UTIFok = false, info = {}, skipped = 0;
  const natural = (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
  let ROT = 0; const turn = (g, w, h) => rotateFrame(g, w, h, ROT);
  const fit = (g0, w0, h0) => { const { g, w, h } = turn(g0, w0, h0); if (!W) { scale = pickScale(w, h); W = Math.floor(w / scale); H = Math.floor(h / scale); self.postMessage(Object.assign({ type: 'meta', W, H, scale, srcW: w, srcH: h }, info)); }
    else if (Math.floor(w / scale) !== W || Math.floor(h / scale) !== H) { skipped++; return null; } return scale === 1 ? g.slice() : boxDown(g, w, h, scale); };
  const push = (g, w, h, delay) => { const f = fit(g, w, h); if (!f) return; frames.push(f); const copy = f.slice(); self.postMessage({ type: 'frame', i: frames.length - 1, data: copy.buffer, delay: delay || 0 }, [copy.buffer]); };
  const skew = p => { const v = p.raw || p.g8; let m = 0, n = 0; for (let i = 0; i < v.length; i += 31) { m += v[i]; n++; } m /= n; let s2 = 0, s3 = 0; for (let i = 0; i < v.length; i += 31) { const d = v[i] - m; s2 += d * d; s3 += d * d * d; } s2 /= n; return s2 > 0 ? s3 / n / Math.pow(s2, 1.5) : 0; };
  const bitmapGray = async blob => { let bmp; try { bmp = await createImageBitmap(blob); } catch (e) { throw new Error(self.location && /^(blob|file):/.test(self.location.protocol) && self.origin === 'null' ? 'This browser cannot read image files while the page is opened straight from disk. Use the hosted page, or serve the folder with a local web server.' : 'An image could not be decoded: ' + (e && e.message || e)); } const cv = new OffscreenCanvas(bmp.width, bmp.height), cx = cv.getContext('2d', { willReadFrequently: true });
    cx.drawImage(bmp, 0, 0); const d = cx.getImageData(0, 0, bmp.width, bmp.height).data, g = new Uint8Array(bmp.width * bmp.height);
    for (let i = 0; i < g.length; i++) g[i] = (d[4 * i] * 77 + d[4 * i + 1] * 150 + d[4 * i + 2] * 29) >> 8; const r = { g, w: bmp.width, h: bmp.height }; bmp.close(); return r; };
  async function load(files, opt) {
    frames = []; nuc = []; sig = []; skipped = 0; W = H = 0; info = { nC: 1, umpx: null, dtmin: null, metaSource: '', labelCh: 0, nucCh: -1, sigCh: -1 }; opt = opt || {}; ROT = [90, 180, 270].includes(+opt.rot) ? +opt.rot : 0; files = Array.from(files); if (!opt.keepOrder && !opt.chans) files.sort(natural); const chans = !!opt.chans && files.length >= 2;
    for (let k = 0; k < files.length; k++) {
      const f = files[k], name = f.name.toLowerCase();
      self.postMessage({ type: 'progress', stage: 'Reading ' + f.name, frac: k / files.length });
      if (/\.gif$/.test(name) || f.type === 'image/gif') { decodeGIF(new Uint8Array(await f.arrayBuffer()), (g, w, h, d, i) => { push(g, w, h, d); if (i % 5 === 0) self.postMessage({ type: 'progress', stage: 'Decoding GIF, frame ' + (i + 1), frac: -1 }); }); }
      else if (/\.tiff?$/.test(name) || f.type === 'image/tiff') {
        if (!UTIFok) { if (typeof self.UTIF === 'undefined') importScripts('pako.min.js', 'utif.js'); UTIFok = true; }
        const t = decodeTIFF(await f.arrayBuffer(), self.UTIF), nC = chans ? files.length : k === 0 && t.pages.length >= 2 * t.meta.nC ? t.meta.nC : info.nC, valid = c => c != null && c >= 0 && c < nC;
        if (k === 0) { info.nC = nC; info.umpx = t.meta.umpx; info.dtmin = t.meta.dtmin; info.metaSource = t.meta.source;
          let lab = opt.labelCh, nu = opt.nucCh;
          if (nC > 1 && lab == null && !chans) { const sk = []; for (let c = 0; c < nC; c++) sk.push(skew(t.pages[c])); nu = sk.indexOf(Math.max(...sk)); if (!(sk[nu] > 1)) nu = -1; lab = nu === 0 ? 1 : 0; } // a sparse, bright-spot channel is taken as nuclear
          info.labelCh = nC > 1 ? Math.min(nC - 1, lab | 0) : 0; info.nucCh = nC > 1 && valid(nu) ? nu : -1; // the nuclear channel may be the tracking channel itself, for movies without a label-free image
          const sg = opt.sigCh; info.sigCh = nC > 1 && valid(sg) && sg !== info.labelCh ? sg : -1; }
        // one channel's pages at a time: raw values for the signal (before display normalization), normalized images for tracking and for nuclei
        const take = (pg, c) => { if (c === info.sigCh) for (const p0 of pg) { const r = turn(p0.raw ? p0.raw : Float32Array.from(p0.g8), t.W, t.H); if (W && (Math.floor(r.w / scale) !== W || Math.floor(r.h / scale) !== H)) continue; const sc = W ? scale : pickScale(r.w, r.h); sig.push(boxDownF(r.g, r.w, r.h, sc)); }
          if (c === info.labelCh) { normalizePages(pg); for (const p of pg) push(p.g8, t.W, t.H, 0); } else if (c === info.nucCh) { normalizePages(pg); for (const p of pg) { const g = fit(p.g8, t.W, t.H); if (g) nuc.push(g); } } };
        if (chans) take(t.pages, k); else { if (info.sigCh >= 0) take(t.pages.filter((_, i) => i % nC === info.sigCh), info.sigCh); take(t.pages.filter((_, i) => i % nC === info.labelCh), info.labelCh); if (info.nucCh >= 0 && info.nucCh !== info.labelCh) take(t.pages.filter((_, i) => i % nC === info.nucCh), info.nucCh); }
      } else if (/\.avi$/.test(name)) {
        const buf = new Uint8Array(await f.arrayBuffer()), a = parseAVI(buf), rawOK = a.comp === 'raw' || a.comp === 'DIB' || a.comp === 'RGB' || a.comp === 'RAW' || a.comp === 'Y800' || a.comp === 'GREY' || a.comp === 'Y8';
        if (!rawOK && a.comp !== 'MJPG' && a.comp !== 'PNG' && a.comp !== 'MPNG') throw new Error('This AVI uses the ' + a.comp + ' codec, which browsers cannot decode. Re-save it from ImageJ as uncompressed or JPEG AVI, or as a TIFF stack.');
        for (let i = 0; i < a.chunks.length; i++) { const [o, n] = a.chunks[i];
          if (rawOK) push(aviRawFrame(buf, a, o), a.W, a.H, 0); else { const r = await bitmapGray(new Blob([buf.subarray(o, o + n)], { type: a.comp === 'MJPG' ? 'image/jpeg' : 'image/png' })); push(r.g, r.w, r.h, 0); }
          if (i % 10 === 0) self.postMessage({ type: 'progress', stage: 'Decoding AVI, frame ' + (i + 1), frac: i / a.chunks.length }); }
      } else { const r = await bitmapGray(f); push(r.g, r.w, r.h, 0); }
    }
    if (frames.length < 2) throw new Error(frames.length ? 'Only one frame was found. Tracking needs a time series of at least two frames.' : 'No readable frames were found in the selected files.');
    if (chans && (info.nucCh >= 0 && info.nucCh !== info.labelCh && nuc.length !== frames.length || info.sigCh >= 0 && sig.length !== frames.length)) throw new Error('The files combined as channels do not hold the same number of frames at the same size (' + frames.length + ' in the tracking channel' + (nuc.length ? ', ' + nuc.length + ' nuclear' : '') + (sig.length ? ', ' + sig.length + ' signal' : '') + '). Split them and check which files belong together.');
    if (info.nC === 1 && opt.nucCh === 0) info.nucCh = 0; // a single-channel movie declared to show nuclei
    if (info.nucCh >= 0 && info.nucCh === info.labelCh) nuc = frames; else if (nuc.length !== frames.length) { nuc = []; info.nucCh = -1; }
    if (sig.length !== frames.length) { sig = []; info.sigCh = -1; }
    self.postMessage(Object.assign({ type: 'loaded', n: frames.length, skipped }, info));
  }
  self.onmessage = async ev => {
    const m = ev.data;
    try {
      if (m.type === 'load') await load(m.files, m.opt);
      else if (m.type === 'track') {
        let last = 0; const prog = f => { const now = Date.now(); if (now - last > 80) { last = now; self.postMessage({ type: 'progress', stage: m.params.static ? 'Outlining' : 'Tracking', frac: f }); } };
        const res = m.params.signalOnly ? runSignal(frames, W, H, m.params, prog, sig.length ? sig : null) : m.params.static ? runStatic(frames, W, H, m.params, prog) : runTracking(frames, W, H, m.params, prog, m.params.useNuc && nuc.length ? nuc : null, m.params.useSig && sig.length ? sig : null);
        self.postMessage({ type: 'result', res }, [res.masks.buffer]);
      }
      else if (m.type === 'wand') { const f = frames[Math.max(0, Math.min(frames.length - 1, m.t | 0))]; if (!f) throw new Error('the images of this movie are not loaded'); const tx = texEnergy(buildPyr(m.flatField === false ? f : flatField(f, W, H), W, H, 2)), mk = wandFill(tx.ef, tx.mw, tx.mh, m.x, m.y, m.tol, m.sign); let stopped = false; if (m.sign > 0) { const g = gapMask(buildPyr(m.flatField === false ? f : flatField(f, W, H), W, H, 2), m.gapSens || 1, null); stopped = !!(g && g.cutAbs > 0 && mk.ref >= Math.log(Math.max(g.cutAbs, mk.fl))); } self.postMessage({ type: 'result', res: { mask: mk, mw: tx.mw, mh: tx.mh, stop: stopped } }); }
    } catch (e) { self.postMessage({ type: 'error', message: String(e && e.message || e) }); }
  };
} else if (typeof module !== 'undefined') {
  module.exports = { regionMasks, texEnergy, wandFill, addWands, rotateFrame, flatField, runSignal, runStatic, boxDownF, decodeGIF, decodeTIFF, tiffMeta, parseAVI, aviRawFrame, detectNuclei, normalizePages, buildPyr, gapMask, runTracking, lk, boxDown, pickScale };
}

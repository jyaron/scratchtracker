#!/usr/bin/env node
/* ScratchTracker. Copyright (C) 2026 the ScratchTracker authors, Yaron Lab, Arizona State University.
   SPDX-License-Identifier: GPL-3.0-or-later. This program comes with no warranty; see the LICENSE file. */
/* Command-line runner: the same tracking and metrics code as the browser tool, for batch and reproducible runs.
   node cli.js movie.tif [more movies] [--um 0.65] [--dt 20] [--out results] [--params '{"spacing":18}'] [--label-channel 0] [--nuc-channel 1] [--min-len 6] */
'use strict';
const fs = require('fs'), path = require('path');
const T = require('./tracker.js'), Metrics = require('./metrics.js');
const VERSION = require('./package.json').version;
function args(argv) { const o = { files: [] }, flags = ['static', 'signal-only', 'experimental-signal', 'biotracks']; for (let i = 0; i < argv.length; i++) { const a = argv[i]; if (a.startsWith('--')) { const k = a.slice(2); o[k] = flags.includes(k) ? true : argv[++i]; } else o.files.push(a); } return o; }
function loadMovie(file, opt) {
  const b = fs.readFileSync(file), ext = path.extname(file).toLowerCase(), info = { nC: 1, umpx: null, dtmin: null, metaSource: '' };
  let frames = [], nuc = [], sig = [], W = 0, H = 0;
  if (ext === '.gif') T.decodeGIF(new Uint8Array(b), (g, w, h) => { W = w; H = h; frames.push(g.slice()); });
  else if (ext === '.tif' || ext === '.tiff') {
    const sb = { pako: require('./pako.min.js') }; sb.self = sb; sb.window = sb; // load the bundled UTIF.js as a browser script so it needs no installed packages
    require('vm').runInNewContext(fs.readFileSync(path.join(__dirname, 'utif.js'), 'utf8'), sb); const UTIF = sb.UTIF;
    const t = T.decodeTIFF(b.buffer.slice(b.byteOffset, b.byteOffset + b.length), UTIF), nC = t.pages.length >= 2 * t.meta.nC ? t.meta.nC : 1;
    Object.assign(info, { nC, umpx: t.meta.umpx, dtmin: t.meta.dtmin, metaSource: t.meta.source }); W = t.W; H = t.H;
    const lab = +(opt['label-channel'] || 0), nu = opt['nuc-channel'] != null ? +opt['nuc-channel'] : -1;
    const L = t.pages.filter((_, i) => i % nC === lab); T.normalizePages(L); frames = L.map(p => p.g8);
    const sg = opt['signal-channel'] != null ? +opt['signal-channel'] : -1;
    if (sg >= 0 && sg < nC && sg !== lab) sig = t.pages.filter((_, i) => i % nC === sg).map(p => p.raw ? Float32Array.from(p.raw) : Float32Array.from(p.g8)); // raw values, before display normalization
    if (nu >= 0 && nu < nC && nu !== lab) { const N = t.pages.filter((_, i) => i % nC === nu); T.normalizePages(N); nuc = N.map(p => p.g8); }
  } else if (ext === '.avi') { const buf = new Uint8Array(b), a = T.parseAVI(buf); if (!['raw', 'DIB', 'RGB', 'RAW', 'Y800', 'GREY', 'Y8'].includes(a.comp)) throw new Error('The command-line tool reads uncompressed AVI only (found ' + a.comp + ').'); W = a.W; H = a.H; frames = a.chunks.map(c => T.aviRawFrame(buf, a, c[0])); }
  else throw new Error('Unsupported file type: ' + ext);
  const rot = +opt.rotate || 0; if (rot) { if (![90, 180, 270].includes(rot)) throw new Error('--rotate takes 90, 180 or 270'); const tr = f => T.rotateFrame(f, W, H, rot).g; frames = frames.map(tr); nuc = nuc.map(tr); sig = sig.map(tr); if (rot !== 180) { const w = W; W = H; H = w; } }
  const scale = T.pickScale(W, H); if (scale > 1) { frames = frames.map(f => T.boxDown(f, W, H, scale)); nuc = nuc.map(f => T.boxDown(f, W, H, scale)); sig = sig.map(f => T.boxDownF(f, W, H, scale)); }
  return { frames, nuc, sig, W: Math.floor(W / scale), H: Math.floor(H / scale), scale, srcW: W, srcH: H, info };
}
function run(file, opt) {
  const mv = loadMovie(file, opt), params = Object.assign({}, opt.params ? JSON.parse(opt.params) : {}, mv.nuc.length ? { useNuc: true } : {}, mv.sig.length ? { useSig: true, sigType: ['ratio', 'ratio_cn'].includes(opt['signal-type']) ? opt['signal-type'] : 'intensity' } : {});
  const times = opt.times ? String(opt.times).split(',').map(Number) : null; if (times && times.length !== mv.frames.length) throw new Error('--times lists ' + times.length + ' values for ' + mv.frames.length + ' frames');
  const res = opt['signal-only'] ? T.runSignal(mv.frames, mv.W, mv.H, Object.assign({ nucSens: 2 }, params), null, mv.sig.length ? mv.sig : null) : opt.static ? T.runStatic(mv.frames, mv.W, mv.H, params) : T.runTracking(mv.frames, mv.W, mv.H, params, null, mv.nuc.length ? mv.nuc : null, mv.sig.length ? mv.sig : null), meta = { W: mv.W, H: mv.H };
  const M = Metrics.compute(res, meta, { minLen: +(opt['min-len'] || 6), times, sigThr: opt['signal-threshold'] ? +opt['signal-threshold'] : 0, closeFrac: opt['close-below'] != null ? Math.max(0, +opt['close-below'] / 100) : undefined, profEnd: opt['profile-frames'] ? +opt['profile-frames'] : 0 });
  const U = Metrics.units(opt.um != null ? +opt.um : mv.info.umpx, opt.dt != null ? +opt.dt : mv.info.dtmin, mv.scale, times);
  const values = {}; for (const k of Object.keys(Metrics.KEYS)) { const v = Metrics.movieValue(M, k, U); values[k] = { value: isFinite(v) ? +v.toPrecision(6) : null, unit: Metrics.KEYS[k].unit(U) }; }
  const summary = { tool: 'scratchtracker', version: VERSION, file: path.basename(file), frames: res.T, width_px: mv.srcW, height_px: mv.srcH, analysis_scale: mv.scale, channels: mv.info.nC,
    calibration: { um_per_px: U.um || null, min_per_frame: U.dt || null, source: opt.um != null || opt.dt != null ? 'command line' : mv.info.metaSource || 'none' },
    mode: opt.static ? 'static photo series' : 'time-lapse', times_h: times, parameters: res.params, half_closure_reached: M.anyGap ? !!M.t50Reached : null, spread_of_directed_motion_note: M.mobil && M.mobil.why ? M.mobil.why : null, statistics_from: opt.static ? 'wound outline only' : M.srcKind === 2 ? 'nuclei' : 'texture patches', tracks_analyzed: M.tracks.length, values,
    closure_fit: M.fit && { best_model: M.fit.best.name, time_unit: U.hasTime ? 'h' : 'frame', models: M.fit.models.map(m => ({ name: m.name, rate_per_time: +(m.k * U.TF).toPrecision(5), lag: +(m.lag / U.TF).toPrecision(5), half_closure_time: isFinite(m.t50) ? +(m.t50 / U.TF).toPrecision(5) : null, r2: +m.r2.toFixed(4), aicc: +m.aicc.toFixed(2) })) },
    signal: M.signal && { type: M.signal.type, tracks: M.signal.tracks, median_peak: +M.signal.peak.toFixed(4), responders_pct: +M.signal.responders.toFixed(2), wave_speed: isFinite(M.signal.wave) ? +(M.signal.wave * U.LF * U.TF).toPrecision(5) : null, wave_speed_unit: U.spdU, wave_fit_r2: isFinite(M.signal.waveR2) ? +M.signal.waveR2.toFixed(3) : null, lead_over_motion_frames: isFinite(M.signal.lag) ? M.signal.lag : null, correlation_at_that_lag: isFinite(M.signal.corr) ? +M.signal.corr.toFixed(3) : null },
    patch_nucleus_agreement: M.agreement && { steps_compared: M.agreement.n, median_difference_px: +M.agreement.medDiff.toFixed(3), median_nuclear_step_px: +M.agreement.medStep.toFixed(3), correlation: +M.agreement.r.toFixed(4) },
    qc_flags: M.qc };
  const out = opt.out || '.', base = path.join(out, path.basename(file).replace(/\.[^.]+$/, '')); fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(base + '_summary.json', JSON.stringify(summary, null, 2));
  fs.writeFileSync(base + '_tracks.csv', Metrics.csvTracks(res, M, U)); fs.writeFileSync(base + '_track_summary.csv', Metrics.csvSummary(M, U)); fs.writeFileSync(base + '_frame_summary.csv', Metrics.csvFrames(res, M, U, meta));
  if (M.edge && M.edge.local.length) fs.writeFileSync(base + '_local_front_speeds.csv', Metrics.csvEdge(M, U));
  if (opt.biotracks && M.tracks.length) { const dir = base + '_biotracks'; fs.mkdirSync(dir, { recursive: true }); for (const [name, data] of Object.entries(Metrics.biotracks(res, M, U, { title: path.basename(file), version: VERSION }))) fs.writeFileSync(path.join(dir, name), data); }
  return summary;
}
if (require.main === module) {
  const o = args(process.argv.slice(2));
  // Readouts from a signal channel are held back in this release; the code is kept and runs with --experimental-signal.
  if (!o['experimental-signal'] && ['signal-channel', 'signal-type', 'signal-only', 'signal-threshold'].some(k => o[k] != null)) { console.error('Signal readouts are switched off in this release. Add --experimental-signal to run them; they are not validated on real recordings yet.'); process.exit(1); }
  if (!o.files.length) { console.error('usage: node cli.js movie.tif [more movies] [--um µm/px] [--dt min/frame] [--out dir] [--params json] [--label-channel n] [--nuc-channel n] [--static] [--times h0,h1,...] [--min-len n] [--rotate 90|180|270] [--close-below percent] [--profile-frames n]'); process.exit(1); }
  for (const f of o.files) { const s = run(f, o); console.log(s.file + ': ' + s.tracks_analyzed + ' tracks; ' + Object.entries(s.values).map(([k, v]) => k + '=' + v.value + (v.unit ? ' ' + v.unit : '')).join(', ')); }
}
module.exports = { run, loadMovie };

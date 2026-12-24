// Sensitivity of the movie-level measures to the tracking settings: each movie is tracked with the default settings and with one setting changed at a time.
// node benchmark/sensitivity.js <outDir> <movie> [more movies]     a movie is a TIFF stack or a folder of single-image TIFFs
// Writes one JSON file per movie: { movie, variants: { name: { measure: value, tracks } } }. Values are in pixels and frames; ratios to the default need no calibration.
const fs = require('fs'), path = require('path'), APP = process.env.ST_APP || path.join(__dirname, '..');
const T = require(path.join(APP, 'tracker.js')), Mx = require(path.join(APP, 'metrics.js'));
const sb = { pako: require(path.join(APP, 'pako.min.js')) }; sb.self = sb; sb.window = sb; require('vm').runInNewContext(fs.readFileSync(path.join(APP, 'utif.js'), 'utf8'), sb);
const VARIANTS = [['default', {}, 6], ['spacing 14', { spacing: 14 }, 6], ['spacing 24', { spacing: 24 }, 6], ['window 15', { win: 15 }, 6], ['window 27', { win: 27 }, 6], ['forward-backward tolerance 1.0', { fbTol: 1.0 }, 6], ['forward-backward tolerance 2.5', { fbTol: 2.5 }, 6],
  ['zone sensitivity 0.8', { gapSens: 0.8 }, 6], ['zone sensitivity 1.2', { gapSens: 1.2 }, 6], ['shortest track 4', null, 4], ['shortest track 10', null, 10]];
const [outDir, ...movies] = process.argv.slice(2); if (!outDir || !movies.length) { console.error('usage: node benchmark/sensitivity.js <outDir> <movie> [more movies]'); process.exit(1); }
const read = f => { const b = fs.readFileSync(f); return T.decodeTIFF(b.buffer.slice(b.byteOffset, b.byteOffset + b.length), sb.UTIF); };
fs.mkdirSync(outDir, { recursive: true });
for (const mv of movies) {
  const t0 = Date.now(); let pages = [], W = 0, H = 0;
  if (fs.statSync(mv).isDirectory()) { for (const f of fs.readdirSync(mv).filter(f => /\.tiff?$/i.test(f) && !f.startsWith('.')).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))) { let t; try { t = read(path.join(mv, f)); } catch (e) { continue; } if (t.pages[0]) { W = t.W; H = t.H; pages.push(t.pages[0]); } } }
  else { const t = read(mv); W = t.W; H = t.H; pages = t.pages; }
  T.normalizePages(pages); let frames = pages.map(p => p.g8); const scale = T.pickScale(W, H); if (scale > 1) { frames = frames.map(f => T.boxDown(f, W, H, scale)); W = Math.floor(W / scale); H = Math.floor(H / scale); }
  const out = { movie: mv, images: frames.length, W, H, scale, variants: {} }; let base = null;
  for (const [name, P, minLen] of VARIANTS) {
    const res = P ? T.runTracking(frames.map(f => f.slice()), W, H, P, null, null, null) : base; if (name === 'default') base = res;
    const M = Mx.compute(res, { W, H }, { minLen }), U = Mx.units(0, 0, scale), row = { tracks: M.tracks.length };
    for (const k of Object.keys(Mx.KEYS)) { if (k.startsWith('sig')) continue; let v; try { v = Mx.movieValue(M, k, U); } catch (e) { v = NaN; } row[k] = Number.isFinite(v) ? +v.toPrecision(7) : null; }
    out.variants[name] = row; }
  out.seconds = (Date.now() - t0) / 1000; fs.writeFileSync(path.join(outDir, path.basename(path.dirname(path.resolve(mv))).replace(/[^A-Za-z0-9]+/g, '_') + '__' + path.basename(mv).replace(/[^A-Za-z0-9]+/g, '_') + '.json'), JSON.stringify(out)); console.log(mv, 'done in', out.seconds.toFixed(0), 's');
}

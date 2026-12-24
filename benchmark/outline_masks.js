// Wound outlines for single photos, for comparison with manually outlined images (for example BBBC019, Zaritsky et al. 2013).
// node benchmark/outline_masks.js <imageDir> <outDir> [--params '{"gapSens":1}']
// Each TIFF in imageDir is treated as one photo in the static mode. Writes <name>.pgm (255 = cell-free zone, 0 = cells) at the size of the photo,
// and masks.json with the size, the analysis scale and the share of the field that is cell-free.
const fs = require('fs'), path = require('path'), APP = process.env.ST_APP || path.join(__dirname, '..');
const T = require(path.join(APP, 'tracker.js'));
const sb = { pako: require(path.join(APP, 'pako.min.js')) }; sb.self = sb; sb.window = sb; require('vm').runInNewContext(fs.readFileSync(path.join(APP, 'utif.js'), 'utf8'), sb);
const a = process.argv.slice(2), pi = a.indexOf('--params'), params = pi >= 0 ? JSON.parse(a[pi + 1]) : {}, [dir, out] = a.filter((v, i) => pi < 0 || (i !== pi && i !== pi + 1));
if (!dir || !out) { console.error("usage: node benchmark/outline_masks.js <imageDir> <outDir> [--params json]"); process.exit(1); }
fs.mkdirSync(out, { recursive: true }); const rows = [];
for (const f of fs.readdirSync(dir).filter(f => /\.tiff?$/i.test(f) && !f.startsWith('.')).sort()) {
  const b = fs.readFileSync(path.join(dir, f)), t = T.decodeTIFF(b.buffer.slice(b.byteOffset, b.byteOffset + b.length), sb.UTIF); T.normalizePages(t.pages);
  const W0 = t.W, H0 = t.H, scale = T.pickScale(W0, H0), g = scale > 1 ? T.boxDown(t.pages[0].g8, W0, H0, scale) : t.pages[0].g8, W = Math.floor(W0 / scale), H = Math.floor(H0 / scale);
  const R = T.runStatic([g], W, H, params), q = R.mq * scale, m = new Uint8Array(W0 * H0);
  if (R.hasGap[0]) for (let y = 0; y < H0; y++) { const my = Math.min(R.mh - 1, Math.floor(y / q)); for (let x = 0; x < W0; x++) if (R.masks[my * R.mw + Math.min(R.mw - 1, Math.floor(x / q))]) m[y * W0 + x] = 255; }
  const name = f.replace(/\.tiff?$/i, ''); fs.writeFileSync(path.join(out, name + '.pgm'), Buffer.concat([Buffer.from('P5\n' + W0 + ' ' + H0 + '\n255\n'), Buffer.from(m.buffer)]));
  rows.push({ image: name, width: W0, height: H0, scale, zone_found: !!R.hasGap[0], cell_free_share: +R.gapFrac[0].toFixed(5) });
}
fs.writeFileSync(path.join(out, 'masks.json'), JSON.stringify({ parameters: params, images: rows }, null, 1)); console.log(rows.length, 'photos;', rows.filter(r => r.zone_found).length, 'with a zone');

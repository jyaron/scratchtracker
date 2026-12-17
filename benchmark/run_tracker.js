// node run_tracker.js movie.bin T H W '{"drift":"auto"}' out.json [nuclei.bin]
const fs = require('fs'), path = require('path'), T = require(path.join(__dirname, '..', 'tracker.js'));
const [, , bin, nT, H, W, params, out, nucBin] = process.argv;
const rd = f => { const buf = fs.readFileSync(f), a = []; for (let t = 0; t < +nT; t++) a.push(new Uint8Array(buf.buffer, buf.byteOffset + t * H * W, H * W)); return a; };
const r = T.runTracking(rd(bin), +W, +H, JSON.parse(params || '{}'), null, nucBin ? rd(nucBin) : null);
fs.writeFileSync(out, JSON.stringify({ X: Array.from(r.X), Y: Array.from(r.Y), FL: Array.from(r.FL), t0: Array.from(r.t0), len: Array.from(r.len), kind: Array.from(r.kind), drift: Array.from(r.drift), gapFrac: Array.from(r.gapFrac), nNuc: Array.from(r.nNuc) }));

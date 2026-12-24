/* Small statistics kit: one-way ANOVA and Tukey-Kramer pairwise comparisons. */
'use strict';
const Stats = (() => {
  const lgamma = x => { const c = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5]; let y = x, t = x + 5.5; t -= (x + 0.5) * Math.log(t); let s = 1.000000000190015; for (let j = 0; j < 6; j++) s += c[j] / ++y; return -t + Math.log(2.5066282746310005 * s / x); };
  function betai(a, b, x) { // regularized incomplete beta
    if (x <= 0) return 0; if (x >= 1) return 1;
    const bt = Math.exp(lgamma(a + b) - lgamma(a) - lgamma(b) + a * Math.log(x) + b * Math.log(1 - x));
    const cf = (a, b, x) => { let qab = a + b, qap = a + 1, qam = a - 1, c = 1, d = 1 - qab * x / qap; if (Math.abs(d) < 1e-30) d = 1e-30; d = 1 / d; let h = d;
      for (let m = 1; m <= 300; m++) { const m2 = 2 * m; let aa = m * (b - m) * x / ((qam + m2) * (a + m2)); d = 1 + aa * d; if (Math.abs(d) < 1e-30) d = 1e-30; c = 1 + aa / c; if (Math.abs(c) < 1e-30) c = 1e-30; d = 1 / d; h *= d * c;
        aa = -(a + m) * (qab + m) * x / ((a + m2) * (qap + m2)); d = 1 + aa * d; if (Math.abs(d) < 1e-30) d = 1e-30; c = 1 + aa / c; if (Math.abs(c) < 1e-30) c = 1e-30; d = 1 / d; const del = d * c; h *= del; if (Math.abs(del - 1) < 3e-14) break; } return h; };
    return x < (a + 1) / (a + b + 2) ? bt * cf(a, b, x) / a : 1 - bt * cf(b, a, 1 - x) / b;
  }
  const fSf = (F, d1, d2) => F <= 0 ? 1 : betai(d2 / 2, d1 / 2, d2 / (d2 + d1 * F));
  function erfc(x) { const z = Math.abs(x), t = 2 / (2 + z), ty = 4 * t - 2; const c = [-1.3026537197817094, 6.4196979235649026e-1, 1.9476473204185836e-2, -9.561514786808631e-3, -9.46595344482036e-4, 3.66839497852761e-4, 4.2523324806907e-5, -2.0278578112534e-5, -1.624290004647e-6, 1.303655835580e-6, 1.5626441722e-8, -8.5238095915e-8, 6.529054439e-9, 5.059343495e-9, -9.91364156e-10, -2.27365122e-10, 9.6467911e-11, 2.394038e-12, -6.886027e-12, 8.94487e-13, 3.13092e-13, -1.12708e-13, 3.81e-16, 7.106e-15, -1.523e-15, -9.4e-17, 1.21e-16, -2.8e-17];
    let d = 0, dd = 0; for (let j = c.length - 1; j > 0; j--) { const tmp = d; d = ty * d - dd + c[j]; dd = tmp; } const r = t * Math.exp(-z * z + 0.5 * (c[0] + ty * d) - dd); return x >= 0 ? r : 2 - r; }
  const Phi = x => 0.5 * erfc(-x / Math.SQRT2);
  function rangeCdf(w, k) { // P(range of k standard normals < w)
    if (w <= 0) return 0; const n = 240, a = -8, b = 8 + w, h = (b - a) / n; let s = 0;
    for (let i = 0; i <= n; i++) { const z = a + i * h, f = Math.exp(-0.5 * z * z) * Math.pow(Math.max(0, Phi(z) - Phi(z - w)), k - 1); s += f * (i === 0 || i === n ? 1 : i % 2 ? 4 : 2); }
    return Math.min(1, k * s * h / 3 / Math.sqrt(2 * Math.PI));
  }
  function ptukey(q, k, df) { // studentized range CDF
    if (q <= 0) return 0; if (df > 5000) return rangeCdf(q, k);
    const lc = Math.log(2) + (df / 2) * Math.log(df / 2) - lgamma(df / 2), up = Math.sqrt((df + 10 * Math.sqrt(2 * df) + 40) / df), n = 400, h = up / n; let s = 0;
    for (let i = 1; i <= n; i++) { const x = i * h, f = Math.exp(lc + (df - 1) * Math.log(x) - df * x * x / 2) * rangeCdf(q * x, k); s += f * (i === n ? 1 : i % 2 ? 4 : 2); }
    return Math.min(1, s * h / 3);
  }
  /* groups: [{name, values[]}] -> ANOVA across groups with n>=2, plus Tukey-Kramer pairs */
  function oneWay(groups) {
    const g = groups.map(x => ({ name: x.name, v: x.values.filter(Number.isFinite) })).filter(x => x.v.length >= 2);
    const k = g.length, N = g.reduce((a, x) => a + x.v.length, 0); if (k < 2 || N - k < 2) return null;
    const mean = v => v.reduce((a, b) => a + b, 0) / v.length; g.forEach(x => { x.m = mean(x.v); x.n = x.v.length; });
    const gm = g.reduce((a, x) => a + x.m * x.n, 0) / N; let ssb = 0, ssw = 0;
    for (const x of g) { ssb += x.n * (x.m - gm) ** 2; for (const v of x.v) ssw += (v - x.m) ** 2; }
    const d1 = k - 1, d2 = N - k, mse = ssw / d2; if (!(mse > 0)) return null;
    const F = ssb / d1 / mse, pairs = [];
    for (let i = 0; i < k; i++) for (let j = i + 1; j < k; j++) { const q = Math.abs(g[i].m - g[j].m) / Math.sqrt(mse / 2 * (1 / g[i].n + 1 / g[j].n)); pairs.push({ a: g[i].name, b: g[j].name, diff: g[j].m - g[i].m, q, p: Math.max(0, 1 - ptukey(q, k, d2)) }); }
    return { k, N, d1, d2, F, p: fSf(F, d1, d2), mse, eta2: ssb / (ssb + ssw), pairs, groups: g };
  }
  function gammq(a, x) { // regularized upper incomplete gamma
    if (x <= 0) return 1;
    if (x < a + 1) { let ap = a, sum = 1 / a, del = sum; for (let n = 0; n < 500; n++) { ap++; del *= x / ap; sum += del; if (Math.abs(del) < Math.abs(sum) * 1e-15) break; } return 1 - sum * Math.exp(-x + a * Math.log(x) - lgamma(a)); }
    let b = x + 1 - a, c = 1e300, d = 1 / b, h = d;
    for (let i = 1; i < 500; i++) { const an = -i * (i - a); b += 2; d = an * d + b; if (Math.abs(d) < 1e-300) d = 1e-300; c = b + an / c; if (Math.abs(c) < 1e-300) c = 1e-300; d = 1 / d; const del = d * c; h *= del; if (Math.abs(del - 1) < 1e-15) break; }
    return Math.exp(-x + a * Math.log(x) - lgamma(a)) * h;
  }
  const chi2Sf = (x, df) => gammq(df / 2, x / 2);
  /* Kruskal-Wallis across groups with n>=2, plus Dunn pairwise tests (tie-corrected), Holm-adjusted */
  function kruskal(groups) {
    const g = groups.map(x => ({ name: x.name, v: x.values.filter(Number.isFinite) })).filter(x => x.v.length >= 2);
    const k = g.length, N = g.reduce((a, x) => a + x.v.length, 0); if (k < 2 || N - k < 2) return null;
    const all = []; g.forEach((x, gi) => x.v.forEach(v => all.push({ v, gi }))); all.sort((a, b) => a.v - b.v);
    let ties = 0; for (let i = 0; i < N;) { let j = i; while (j + 1 < N && all[j + 1].v === all[i].v) j++; const r = (i + j) / 2 + 1, t = j - i + 1; for (let q = i; q <= j; q++) all[q].r = r; ties += t * t * t - t; i = j + 1; }
    g.forEach(x => { x.n = x.v.length; x.rs = 0; }); for (const a of all) g[a.gi].rs += a.r; g.forEach(x => { x.mr = x.rs / x.n; const s = x.v.slice().sort((a, b) => a - b), m = s.length >> 1; x.med = s.length & 1 ? s[m] : (s[m - 1] + s[m]) / 2; });
    const C = 1 - ties / (N * N * N - N); if (!(C > 0)) return null;
    let Hs = 0; for (const x of g) Hs += x.rs * x.rs / x.n; const H = (12 / (N * (N + 1)) * Hs - 3 * (N + 1)) / C;
    const sig2 = N * (N + 1) / 12 - ties / (12 * (N - 1)), pairs = [];
    for (let i = 0; i < k; i++) for (let j = i + 1; j < k; j++) { const z = (g[j].mr - g[i].mr) / Math.sqrt(sig2 * (1 / g[i].n + 1 / g[j].n)); pairs.push({ a: g[i].name, b: g[j].name, diff: g[j].med - g[i].med, z, raw: erfc(Math.abs(z) / Math.SQRT2) }); }
    const ord = pairs.map((_, i) => i).sort((a, b) => pairs[a].raw - pairs[b].raw); let run = 0;
    ord.forEach((pi, r) => { run = Math.max(run, Math.min(1, (pairs.length - r) * pairs[pi].raw)); pairs[pi].p = run; });
    return { k, N, df: k - 1, H, p: chi2Sf(H, k - 1), pairs, groups: g };
  }
  /* Permutation test on the ANOVA F statistic. Exact (all distinct relabelings) when there are at most `limit` of them, otherwise Monte Carlo with a fixed seed. Pairwise tests permute the two conditions only; Holm-adjusted. */
  function permTest(values, sizes, limit, seed) {
    const N = values.length, k = sizes.length, stat = lab => { const s = new Float64Array(k); for (let i = 0; i < N; i++) s[lab[i]] += values[i]; let q = 0; for (let g = 0; g < k; g++) q += s[g] * s[g] / sizes[g]; return q; }; // monotone in F for fixed data
    const lab0 = []; sizes.forEach((n, g) => { for (let i = 0; i < n; i++) lab0.push(g); }); const obs = stat(lab0), eps = 1e-9 * Math.abs(obs) + 1e-12;
    let total = 1, rem = N; for (const n of sizes) { let c = 1; for (let i = 0; i < n; i++) c = c * (rem - i) / (i + 1); total *= c; rem -= n; if (total > 1e12) break; }
    if (total <= limit) { let ge = 0, cnt = 0; const lab = new Int8Array(N).fill(-1), left = sizes.slice();
      const rec = i => { if (i === N) { cnt++; if (stat(lab) >= obs - eps) ge++; return; } for (let g = 0; g < k; g++) if (left[g] > 0) { left[g]--; lab[i] = g; rec(i + 1); left[g]++; } };
      rec(0); return { p: ge / cnt, n: cnt, exact: true }; }
    let st = seed >>> 0 || 12345; const rnd = () => { st ^= st << 13; st >>>= 0; st ^= st >>> 17; st ^= st << 5; st >>>= 0; return st / 4294967296; };
    const B = 20000, lab = lab0.slice(); let ge = 0; for (let b = 0; b < B; b++) { for (let i = N - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)), t = lab[i]; lab[i] = lab[j]; lab[j] = t; } if (stat(lab) >= obs - eps) ge++; }
    return { p: (ge + 1) / (B + 1), n: B, exact: false };
  }
  function permutation(groups, limit) {
    limit = limit || 200000;
    const g = groups.map(x => ({ name: x.name, v: x.values.filter(Number.isFinite) })).filter(x => x.v.length >= 2), k = g.length, N = g.reduce((a, x) => a + x.v.length, 0); if (k < 2 || N - k < 2) return null;
    const mean = v => v.reduce((a, b) => a + b, 0) / v.length; g.forEach(x => { x.n = x.v.length; x.m = mean(x.v); });
    const all = permTest([].concat(...g.map(x => x.v)), g.map(x => x.n), limit, 1), pairs = [];
    for (let i = 0; i < k; i++) for (let j = i + 1; j < k; j++) { const r = permTest(g[i].v.concat(g[j].v), [g[i].n, g[j].n], limit, 7 + i * 31 + j); pairs.push({ a: g[i].name, b: g[j].name, diff: g[j].m - g[i].m, raw: r.p, exact: r.exact, n: r.n }); }
    const ord = pairs.map((_, i) => i).sort((a, b) => pairs[a].raw - pairs[b].raw); let run = 0; ord.forEach((pi, r) => { run = Math.max(run, Math.min(1, (pairs.length - r) * pairs[pi].raw)); pairs[pi].p = run; });
    return { k, N, p: all.p, exact: all.exact, n: all.n, pairs, groups: g, minP: 1 / all.n };
  }
  /* Principal components of rows (observations) by columns (measures). Each column is centered and divided by its
     sample SD, so the components are those of the correlation matrix (cyclic Jacobi rotations). Returns the variance
     of each component and its share, the unit vectors, the scores, and the loadings as correlations between each
     measure and each component. The sign of a component is arbitrary; it is set so that its largest loading is positive. */
  function pca(rows) {
    const n = rows.length, p = n ? rows[0].length : 0; if (n < 3 || p < 2) return null;
    const mean = Array.from({ length: p }, (_, j) => rows.reduce((a, r) => a + r[j], 0) / n), sd = mean.map((m, j) => Math.sqrt(rows.reduce((a, r) => a + (r[j] - m) ** 2, 0) / (n - 1)));
    if (sd.some(s => !(s > 0))) return null;
    const Z = rows.map(r => r.map((v, j) => (v - mean[j]) / sd[j])), A = Array.from({ length: p }, (_, i) => Array.from({ length: p }, (_, j) => Z.reduce((a, z) => a + z[i] * z[j], 0) / (n - 1))), V = Array.from({ length: p }, (_, i) => Array.from({ length: p }, (_, j) => +(i === j)));
    for (let sweep = 0; sweep < 100; sweep++) { let off = 0; for (let i = 0; i < p; i++) for (let j = i + 1; j < p; j++) off += A[i][j] ** 2; if (off < 1e-22) break;
      for (let i = 0; i < p; i++) for (let j = i + 1; j < p; j++) { if (Math.abs(A[i][j]) < 1e-300) continue; const th = (A[j][j] - A[i][i]) / (2 * A[i][j]), t = Math.sign(th || 1) / (Math.abs(th) + Math.sqrt(th * th + 1)), c = 1 / Math.sqrt(t * t + 1), s = t * c;
        for (let k = 0; k < p; k++) { const a = A[k][i], b = A[k][j]; A[k][i] = c * a - s * b; A[k][j] = s * a + c * b; } for (let k = 0; k < p; k++) { const a = A[i][k], b = A[j][k]; A[i][k] = c * a - s * b; A[j][k] = s * a + c * b; }
        for (let k = 0; k < p; k++) { const a = V[k][i], b = V[k][j]; V[k][i] = c * a - s * b; V[k][j] = s * a + c * b; } } }
    const ord = Array.from({ length: p }, (_, i) => i).sort((a, b) => A[b][b] - A[a][a]), values = ord.map(i => Math.max(0, A[i][i])), total = values.reduce((a, b) => a + b, 0) || 1;
    const vectors = ord.map(i => { const v = V.map(r => r[i]), big = v.reduce((a, x) => (Math.abs(x) > Math.abs(a) ? x : a), 0); return big < 0 ? v.map(x => -x) : v; });
    return { n, p, mean, sd, values, explained: values.map(v => v / total), vectors, scores: Z.map(z => vectors.map(v => v.reduce((a, x, j) => a + x * z[j], 0))), loadings: vectors.map((v, c) => v.map(x => x * Math.sqrt(values[c]))) };
  }
  /* Two-sided critical value of Student's t: the t at which the two tails together hold alpha. Found by bisection on the F tail, since t squared with df degrees of freedom is F(1, df). */
  function tCrit(alpha, df) { if (!(df > 0)) return NaN; let lo = 0, hi = 1e3; for (let i = 0; i < 200; i++) { const m = (lo + hi) / 2; if (fSf(m * m, 1, df) > alpha) lo = m; else hi = m; } return (lo + hi) / 2; }
  /* Size of the difference between two groups, b minus a. The difference of means has a Welch interval (unequal variances, Satterthwaite
     degrees of freedom). Hedges' g is the difference over the pooled SD with the small-sample correction J, and its interval uses the
     large-sample standard error of g, so with few values it is approximate. Cliff's delta is the share of pairs in which b exceeds a minus
     the share in which a exceeds b. */
  function effect(a, b, level) {
    a = a.filter(Number.isFinite); b = b.filter(Number.isFinite); const n1 = a.length, n2 = b.length; if (n1 < 2 || n2 < 2) return null;
    const mean = v => v.reduce((s, x) => s + x, 0) / v.length, vr = (v, m) => v.reduce((s, x) => s + (x - m) ** 2, 0) / (v.length - 1), m1 = mean(a), m2 = mean(b), v1 = vr(a, m1), v2 = vr(b, m2), diff = m2 - m1, alpha = 1 - (level || 0.95);
    const se = Math.sqrt(v1 / n1 + v2 / n2), df = se > 0 ? (v1 / n1 + v2 / n2) ** 2 / ((v1 / n1) ** 2 / (n1 - 1) + (v2 / n2) ** 2 / (n2 - 1)) : n1 + n2 - 2, tc = tCrit(alpha, df);
    const sp = Math.sqrt(((n1 - 1) * v1 + (n2 - 1) * v2) / (n1 + n2 - 2)), J = 1 - 3 / (4 * (n1 + n2) - 9), g = sp > 0 ? J * diff / sp : NaN, seG = Math.sqrt((n1 + n2) / (n1 * n2) + g * g / (2 * (n1 + n2))), zc = tCrit(alpha, 1e7);
    let more = 0, less = 0; for (const x of a) for (const y of b) { if (y > x) more++; else if (y < x) less++; }
    return { n1, n2, diff, lo: diff - tc * se, hi: diff + tc * se, df, g, gLo: g - zc * seG, gHi: g + zc * seG, cliff: (more - less) / (n1 * n2) };
  }
  /* Holm adjustment of a list of p values; entries that are not numbers stay as they are. */
  /* Conditions compared within blocks, for experiments in which every condition was run side by side: rows[b][j] is the value of condition j in block b.
     A two-way analysis of variance without interaction removes the differences between blocks; each pair of conditions is compared by a paired t test
     on the within-block differences, with a 95% interval, and the pairwise p values are Holm adjusted (Lord et al. 2020 for the design). */
  function blocked(names, rows) {
    const b = rows.length, k = names.length; if (b < 2 || k < 2 || rows.some(r => r.length !== k || r.some(v => !Number.isFinite(v)))) return null;
    let g = 0; for (const r of rows) for (const v of r) g += v; g /= b * k; const cm = names.map((_, j) => rows.reduce((s, r) => s + r[j], 0) / b), bm = rows.map(r => r.reduce((s, v) => s + v, 0) / k);
    let ssc = 0, ssb = 0, sst = 0; for (const m of cm) ssc += b * (m - g) ** 2; for (const m of bm) ssb += k * (m - g) ** 2; for (const r of rows) for (const v of r) sst += (v - g) ** 2;
    const sse = Math.max(0, sst - ssc - ssb), d1 = k - 1, d2 = (k - 1) * (b - 1), F = sse > 0 ? (ssc / d1) / (sse / d2) : ssc > 0 ? Infinity : 0, pairs = [];
    for (let i = 0; i < k; i++) for (let j = i + 1; j < k; j++) { const d = rows.map(r => r[j] - r[i]), m = d.reduce((s, v) => s + v, 0) / b, sd = Math.sqrt(d.reduce((s, v) => s + (v - m) ** 2, 0) / (b - 1)), se = sd / Math.sqrt(b), t = se > 0 ? m / se : m === 0 ? 0 : Infinity * Math.sign(m), h = tCrit(0.05, b - 1) * se;
      pairs.push({ a: names[i], b: names[j], diff: m, lo: m - h, hi: m + h, t, df: b - 1, raw: se > 0 ? fSf(t * t, 1, b - 1) : m === 0 ? 1 : 0 }); }
    const adj = holm(pairs.map(p => p.raw)); pairs.forEach((p, i) => { p.p = adj[i]; });
    return { k, b, F, d1, d2, p: Number.isFinite(F) ? fSf(F, d1, d2) : 0, pairs };
  }
  /* Agreement of two measurements of the same units (Bland and Altman 1986): differences a - b, their mean (the bias) with its 95% interval,
     and the limits of agreement, the bias plus and minus 1.96 standard deviations of the differences. Pairs with a missing value are left out. */
  function blandAltman(a, b) { const d = []; for (let i = 0; i < Math.min(a.length, b.length); i++) if (Number.isFinite(a[i]) && Number.isFinite(b[i])) d.push(a[i] - b[i]); const n = d.length; if (!n) return null;
    const bias = d.reduce((s, v) => s + v, 0) / n, sd = n >= 2 ? Math.sqrt(d.reduce((s, v) => s + (v - bias) ** 2, 0) / (n - 1)) : NaN, h = n >= 2 ? tCrit(0.05, n - 1) * sd / Math.sqrt(n) : NaN, ok = n >= 3;
    return { n, bias, sd, lo: ok ? bias - 1.96 * sd : NaN, hi: ok ? bias + 1.96 * sd : NaN, ciLo: bias - h, ciHi: bias + h, maxAbs: Math.max(...d.map(Math.abs)) }; }
  function holm(ps) { const idx = ps.map((p, i) => i).filter(i => Number.isFinite(ps[i])).sort((x, y) => ps[x] - ps[y]), out = ps.slice(); let run = 0; idx.forEach((i, r) => { run = Math.max(run, Math.min(1, (idx.length - r) * ps[i])); out[i] = run; }); return out; }
  return { oneWay, kruskal, permutation, ptukey, fSf, chi2Sf, pca, tCrit, effect, holm, blocked, blandAltman };
})();
if (typeof module !== 'undefined') module.exports = Stats;

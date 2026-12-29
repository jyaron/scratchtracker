#!/usr/bin/env python3
"""Interface test for ScratchTracker. Drives the single-file build in a real browser.

Needs: pip install playwright pillow numpy, and a browser (Chrome by default, or
`python3 -m playwright install firefox webkit`).  Run from the repository root:

    node build.js && python3 tests/ui_test.py            # Chrome or Chromium
    BROWSER=firefox python3 tests/ui_test.py
    BROWSER=webkit  python3 tests/ui_test.py

Set PAGE_URL to test a served copy, for example PAGE_URL=http://localhost:8000/index.html after
`python3 -m http.server` in the repository root.

It writes two small synthetic movies of a closing wound, then checks loading, a Track press made
while the movies are still being read, conditions, calibration in seconds, the summary, the
comparison plot, chart style, exports, and saving and reopening a session.
"""
import asyncio, os, sys, tempfile, zipfile, gzip, json, pathlib
import numpy as np
from PIL import Image
from playwright.async_api import async_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
PAGE = ROOT / 'scratchtracker.html'

def make_movie(folder, name, speed, seed, n=24, W=480, H=360, wave=0):
    """Two textured sheets that advance into a flat gap and meet; a few fixed specks lie in the gap."""
    rng = np.random.default_rng(seed); yy, xx = np.mgrid[0:H, 0:W]
    def sheet(shift):
        img = np.zeros((H + 200, W), np.float32)
        for _ in range(1500):
            cx, cy, s, a = rng.uniform(0, W), rng.uniform(0, H + 200), rng.uniform(2, 4), rng.uniform(40, 140)
            x0, x1, y0, y1 = int(max(0, cx - 12)), int(min(W, cx + 12)), int(max(0, cy - 12)), int(min(H + 200, cy + 12))
            if x1 > x0 and y1 > y0:
                gy, gx = np.mgrid[y0:y1, x0:x1]; img[y0:y1, x0:x1] += a * np.exp(-((gx - cx) ** 2 + (gy - cy) ** 2) / (2 * s * s))
        return img
    top, bot = sheet(0), sheet(1); specks = [(rng.uniform(20, W - 20), rng.uniform(H / 2 - 50, H / 2 + 50)) for _ in range(40)]
    files = []
    for t in range(n):
        d = speed * t; wv = wave * np.cos(2 * np.pi * xx / W); edge_top, edge_bot = H / 2 - 70 + d + wv, H / 2 + 70 - d - wv; open_ = float((edge_bot - edge_top).max())
        f = np.full((H, W), 28, np.float32)
        ti = np.clip(np.round(yy - d + 100).astype(int), 0, H + 199); bi = np.clip(np.round(yy + d + 100).astype(int), 0, H + 199)
        f += np.where(yy < edge_top, top[ti, xx], 0) + np.where(yy > edge_bot, bot[bi, xx], 0)
        if open_ > 6:
            for sx, sy in specks:
                k = int(sx); 
                if edge_top[0, k] + 4 < sy < edge_bot[0, k] - 4: f += 90 * np.exp(-((xx - sx) ** 2 + (yy - sy) ** 2) / 5.0)
        f += rng.normal(0, 2, f.shape); p = os.path.join(folder, f'{name}_{t + 1:02d}.png'); Image.fromarray(np.clip(f, 0, 255).astype(np.uint8)).save(p); files.append(p)
    return files

async def main():
    kind = os.environ.get('BROWSER', 'chromium'); tmp = os.environ.get("ST_UI_TMP") or tempfile.mkdtemp(prefix="st_ui_"); checks = []
    def ok(cond, what):
        checks.append((bool(cond), what)); print(('ok   ' if cond else 'FAIL ') + what)
    a, b = make_movie(tmp, 'ctrl', 3.4, 1), make_movie(tmp, 'egf', 4.2, 2, wave=16)
    async with async_playwright() as p:
        if kind == 'chromium':
            exe = os.environ.get('CHROME') or next((c for c in ('/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser') if os.path.exists(c)), None)
            br = await p.chromium.launch(executable_path=exe, args=['--no-sandbox']) if exe else await p.chromium.launch()
        else: br = await getattr(p, kind).launch()
        ctx = await br.new_context(accept_downloads=True, viewport={'width': 1440, 'height': 900}); await ctx.route('https://scratchtracker.org/example/**', lambda r: r.fulfill(path=str(PAGE.parent / 'example' / r.request.url.rsplit('/', 1)[1]), content_type='image/tiff', headers={'access-control-allow-origin': '*'})); pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        async def save(sel):
            async with pg.expect_download(timeout=180000) as d: await pg.click(sel)
            dl = await d.value; path = os.path.join(tmp, dl.suggested_filename); await dl.save_as(path); return path
        await pg.goto(os.environ.get('PAGE_URL') or PAGE.as_uri()); ok(await pg.title() == 'ScratchTracker', 'page opens')
        fonts = await pg.evaluate("[...new Set([...document.querySelectorAll('body *')].map(e=>getComputedStyle(e).fontFamily))].join('|')"); ok(fonts == 'Arial, sans-serif', 'every element is set in Arial')
        # load two image sequences and press Track before they have finished loading
        await pg.set_input_files('#file', a + b); await pg.click('#run')
        await pg.wait_for_function("!busy && S.movies.length===2 && S.movies.every(m=>m.status==='done')", timeout=300000)
        ok(True, 'a Track press during loading is queued and both movies are tracked')
        info = await pg.evaluate("S.movies.map(m=>({name:m.name,group:m.group,tracks:m.M.tracks.length,closed:m.M.closed,tClose:m.M.tClose,why:m.M.closeWhy,src:Array.from(m.res.driftSrc)}))")
        ok(all(m['tracks'] > 50 for m in info), 'tracks found: ' + ', '.join(str(m['tracks']) for m in info))
        ok(all(m['tClose'] >= 0 and abs(m['closed'] - 100) < 1e-6 for m in info), 'both wounds are counted as closed at 100%: frames ' + ', '.join(str(m['tClose']) for m in info))
        ok(all(2 not in m['src'] for m in info) and any(0 in m['src'][1:] for m in info) and 'no usable substrate reference' in (await pg.inner_text('#tiles')).lower(), 'steps without substrate points are left uncorrected by default and the summary flags it')
        ok('Time to closure' in await pg.inner_text('#tiles'), 'summary reports time to closure')
        # measures of the wound edge, coverage and mean closure; outline corrected by hand; description, exchange tables and settings from a record
        tl = await pg.inner_text('#tiles'); ok(all(k in tl for k in ('Local front speed', 'Edge roughness', 'First wound region covered', 'Mean closure over the movie', 'Time to half closure')), 'summary lists the edge, coverage and mean-closure measures')
        ok(await pg.evaluate("['frontLoc','rough','cover','auc','mobil','diverg'].every(k=>[...$('cmpMetric').options].some(o=>o.value===k)) && S.movies.every(m=>isFinite(m.M.frontLoc)&&isFinite(m.M.auc)&&m.M.cover===100)"), 'new measures can be chosen for comparison and have values')
        await pg.evaluate("S.movies[0].exp='A'; S.movies[1].exp='B'; renderCompare()"); ok('A paired comparison needs at least two experiments' in await pg.evaluate("$('cmpStats').textContent"), 'paired comparison explains what it needs')
        await pg.evaluate("S.movies.forEach(m=>{m.exp=''}); renderCompare(); document.querySelectorAll('#mlist details').forEach(d=>d.open=true)")
        cur0 = await pg.evaluate("S.cur"); await pg.locator('#otools [data-tool=exclude]').click(); await pg.wait_for_function("!busy && S.regMode==='exclude'"); await pg.locator('#view').scroll_into_view_if_needed(); bb = await pg.locator('#view').bounding_box()
        await pg.mouse.move(bb['x'] + bb['width'] * 0.1, bb['y'] + bb['height'] * 0.1); await pg.mouse.down(); await pg.mouse.move(bb['x'] + bb['width'] * 0.4, bb['y'] + bb['height'] * 0.3, steps=4); await pg.mouse.up()
        rg = await pg.evaluate("JSON.stringify(cur().regions)"); ok(json.loads(rg or 'null') and abs(json.loads(rg)['exclude'][0][2] - 0.4) < 0.02 and await pg.evaluate("cur().regStale===true && S.regMode===null") and 'track again to apply' in await pg.inner_text('#mlist'), 'a box dragged on the movie becomes an excluded region and asks for tracking again: ' + str(rg))
        await pg.evaluate("cur().regions=null; cur().regStale=false; renderList(); draw()")
        # wand: a click selects an area of like texture; the movie is then analyzed with the automatic outline and with the corrected one
        vals0 = await pg.evaluate("S.movies.map(m=>+m.M.closed.toFixed(4))")
        await pg.evaluate("stop(); S.t=0; S.wandTol=0.5; draw()"); ok(await pg.locator('#otools .tool svg').count() == 6 and await pg.locator('#otools .tool[aria-label]').count() == 6, 'the outline tools are icon buttons with names above the movie'); await pg.locator('#otools [data-tool=wminus]').click(); await pg.wait_for_function("S.regMode==='wminus'"); await pg.locator('#view').scroll_into_view_if_needed(); bb = await pg.locator('#view').bounding_box(); await pg.mouse.click(bb['x'] + bb['width'] * 0.5, bb['y'] + bb['height'] * 0.5); await pg.wait_for_function("!busy && cur().regions && cur().regions.wands.length===1", timeout=20000)
        wd = await pg.evaluate("(()=>{const w=cur().regions.wands[0];return [w.sign,w.t,w.tol,Array.from(w._mask).reduce((a,b)=>a+b,0)]})()"); ok(wd[0] == -1 and wd[1] == 0 and wd[2] == 0.5 and wd[3] >= 1, f'wand − records the clicked point, frame and reach ({wd[3]} cells)')
        # a wand − click that removes nothing is not recorded, the outline of the frame in view previews a correction, and a large selection is flagged
        st1 = await pg.inner_text('#status'); pvp = await pg.evaluate("(()=>{const m=cur(),R=m.res,n=R.mw*R.mh,w=m.regions.wands[0];let inz=0;for(let i=0;i<n;i++)if(w._mask[i]&&R.masks[i])inz++;return [pvGapPath(0) instanceof Path2D, inz, /preview in the frame in view/.test($('otHint').textContent)]})()")
        out = await pg.evaluate("(()=>{const R=cur().res,mw=R.mw,mh=R.mh;for(let y=12;y<mh-12;y++)for(let x=12;x<mw-12;x++){let free=true;for(let dy=-10;dy<=10&&free;dy++)for(let dx=-10;dx<=10;dx++)if(R.masks[(y+dy)*mw+x+dx]){free=false;break}if(free)return [(x+.5)/mw,(y+.5)/mh]}return null})()")
        if not await pg.evaluate("S.regMode==='wminus'"): await pg.locator('#otools [data-tool=wminus]').click(); await pg.wait_for_function("S.regMode==='wminus'")
        await pg.mouse.click(bb['x'] + bb['width'] * out[0], bb['y'] + bb['height'] * out[1]); await pg.wait_for_function("!busy && /^Wand −/.test($('status').textContent) && $('status').textContent!==" + json.dumps(st1), timeout=30000); st2 = await pg.inner_text('#status')
        await pg.evaluate("S.regMode=null; renderList(); draw()"); hint = await pg.evaluate("/preview in the frame in view/.test($('otHint').textContent)")
        ok(pvp[0] and pvp[1] >= 1 and hint and ('out of the cell-free zone' in st1) and 'nothing to remove' in st2 and await pg.evaluate("cur().regions.wands.length") == 1, f'wand − previews the corrected outline in the frame in view, reports what it takes out, and a click outside the zone adds no correction ({st1[:60]})')
        await pg.evaluate("S.regMode=null; renderList(); draw()")
        await pg.evaluate("S.wandTol=0"); await pg.locator('#otools [data-tool=wplus]').click(); await pg.wait_for_function("S.regMode==='wplus'"); bb = await pg.locator('#view').bounding_box(); await pg.mouse.click(bb['x'] + bb['width'] * 0.5, bb['y'] + bb['height'] * 0.5); await pg.wait_for_function("!busy && cur().regions.wands.length===2", timeout=20000)
        wp = await pg.evaluate("(()=>{const w=cur().regions.wands[1];return [w.sign,w.tol,Array.from(w._mask).reduce((a,b)=>a+b,0)/w._mask.length]})()"); ok(wp[0] == 1 and wp[1] == 0.9 and 0.1 < wp[2] < 0.7, f'wand + selects the bare substrate around the click, past the specks in it ({wp[2]:.2f} of the field)')
        await pg.evaluate("S.regMode=null; S.t=6; draw()"); await pg.wait_for_function("!busy && cur().regions.wands[1]._pv && cur().regions.wands[1]._pv.has(6)", timeout=20000)
        pv = await pg.evaluate("(()=>{const w=cur().regions.wands[1],a=w._pv.get(0),b=w._pv.get(6),n=x=>Array.from(x.mask).reduce((p,q)=>p+q,0);return [n(a),b.stop?0:n(b),$('otApply')!=null,$('otHint').textContent]})()"); ok(pv[0] > 0 and pv[1] != pv[0] and pv[2] and 'Apply' in pv[3], f'before Apply, wand + is previewed again for the frame in view ({pv[0]} cells on frame 1, {pv[1]} on frame 7)')
        await pg.evaluate("stop(); S.t=0; cur().regions.wands.pop(); cur().regions._order.pop(); renderList(); draw()")
        wi = await pg.evaluate("S.cur"); await pg.evaluate("window._o=S.movies[1-S.cur].res; window._a=cur().alt?cur().alt.auto:cur().res"); await pg.click('#otApply'); await pg.wait_for_function("!busy && S.movies.length===2 && S.movies.every(m=>m.status==='done') && !!cur().alt", timeout=300000)
        ok(await pg.evaluate("S.movies[1-S.cur].res===window._o && cur().alt.auto===window._a && !cur().regStale && $('otApply')==null") and 'this movie' in await pg.inner_text('#status'), 'Apply tracks only the movie in view and keeps its automatic analysis')
        al = await pg.evaluate("(()=>{const m=S.movies[" + str(wi) + "],o=S.movies[1-" + str(wi) + "];return [!!m.alt,!!o.alt,m.res===m.alt.man,m.alt.auto.gapFrac[0]>0,!!m.alt.man.params.regions,m.alt.auto.params.regions==null,!$('cmpOutlineRow').hidden]})()"); ok(all(al[i] for i in (0, 2, 3, 4, 5, 6)) and not al[1], 'a movie with a correction is analyzed with both outlines, and only that movie')
        await pg.click('#tab-compare'); st2 = await pg.evaluate("$('cmpStats').innerText"); ok('Corrected outline against the automatic outline' in st2 and await pg.locator('#cmpAgree tr').count() > 3 and await pg.locator('#cmpBland svg circle').count() == 1, 'the agreement of the two outlines is drawn and tabulated')
        byh = await pg.evaluate("S.movies.map(m=>m.res.gapFrac[0])"); await pg.select_option('#cmpOutline', 'auto'); await pg.wait_for_function("!S.useManual"); aut = await pg.evaluate("S.movies.map(m=>m.res.gapFrac[0])"); ok(aut[wi] != byh[wi] and aut[1 - wi] == byh[1 - wi] and abs(await pg.evaluate("S.movies[" + str(wi) + "].M.closed") - vals0[wi]) < 1e-3, 'the outline switch puts the automatic analysis back in use')
        await pg.select_option('#cmpOutline', 'man'); await pg.click('#tab-movie'); await pg.evaluate("S.movies.forEach(m=>{m.regions=null;m.regStale=false}); renderList()"); await pg.click('#run'); await pg.wait_for_function("!busy && S.movies.every(m=>m.status==='done' && !m.alt)", timeout=300000)
        await pg.click('#tab-export'); await pg.fill('#desc_cell_model', 'HaCaT, passage 40'); rec = json.load(open(await save('[data-exp=record]')))
        ok(rec['experiment']['cell_model'] == 'HaCaT, passage 40' and rec['settings']['spacing'] == '18' and 'frontLoc' in rec['movies'][0]['values'] and rec['movies'][0]['half_closure_reached'] is True, 'analysis record carries the experiment description, the settings and the new values')
        bz = zipfile.ZipFile(await save('[data-exp=biotracks]')); ok(sorted(bz.namelist()) == ['dp.json', 'links.csv', 'objects.csv', 'tracks.csv'] and bz.read('objects.csv').startswith(b'cmso_object_id,cmso_frame_id,cmso_x_coord,cmso_y_coord'), 'tracks are written as objects, links and tracks tables with a descriptor')
        ok(open(await save('[data-exp=edge]')).read().startswith('edge,position_along_wound_'), 'local front speeds are written as a table')
        await pg.evaluate("$('spacing').value=30; $('desc_cell_model').value=''; S.desc={}"); await pg.set_input_files('#setFile', os.path.join(tmp, 'migration_analysis_record.json')); await pg.wait_for_function("$('spacing').value==='18' && S.desc.cell_model==='HaCaT, passage 40'", timeout=10000); ok(True, 'settings and description are applied from a saved record')
        await pg.evaluate("S.desc={}; $('desc_cell_model').value=''"); await pg.click('#tab-movie')
        con = await pg.evaluate("""(()=>{ const mean=()=>{const d=ctx.getImageData(0,0,S.W,S.H).data;let s=0;for(let i=0;i<d.length;i+=40)s+=d[i];return s/(d.length/40)}, tr=$('oTracks').checked, gp=$('oGap').checked; $('oTracks').checked=false; $('oGap').checked=false; const out={};
          for(const k of ['raw','auto','strong']){ $('oImg').value=k; draw(); out[k]=mean(); } const l=contrastLut(null,[new Uint8Array(3000).map((_,i)=>20+(i%40))]); out.mono=[...l].every((v,i)=>i===0||(v&255)>=(l[i-1]&255)); out.lo=l[10]&255; out.hi=l[70]&255;
          $('oImg').value='auto'; $('oTracks').checked=tr; $('oGap').checked=gp; draw(); return out; })()""")
        ok(con['auto'] >= con['raw'] - 1 and con['strong'] >= con['auto'] and con['mono'] and con['lo'] == 0 and con['hi'] == 255, 'the image menu stretches a dim image for display, and the brighter setting is at least as bright')
        fl = await pg.evaluate("""(()=>{ const W=320,H=240,f=new Uint8Array(W*H); for(let y=0;y<H;y++)for(let x=0;x<W;x++)f[y*W+x]=Math.round((60+((x+y)%7<3?25:0))*(0.5+x/W)); const was=$('oFlat').checked, col=(g,x0)=>{let s=0;for(let y=0;y<H;y++)for(let x=x0;x<x0+40;x++)s+=g[y*W+x];return s/(H*40)};
          $('oFlat').checked=true; const e=evenLight(f,W,H), on=methodsText(); $('oFlat').checked=false; const same=evenLight(f,W,H)===f, off=methodsText(); $('oFlat').checked=was; draw();
          return {before:col(f,270)/col(f,10), after:col(e,270)/col(e,10), same, on:on.includes('low-pass copy of itself'), off:off.includes('low-pass copy of itself'), note:on.includes('did not enter the tracking')}; })()""")
        ok(fl['before'] > 2 and abs(fl['after'] - 1) < 0.2 and fl['same'] and fl['on'] and not fl['off'] and fl['note'], 'even illumination reduces a left-to-right gradient for display (edge columns, the hardest place), can be switched off, and is stated in the methods paragraph: %.2f to %.2f' % (fl['before'], fl['after']))
        lk = await pg.evaluate("""(async()=>{ const other=S.movies.findIndex((m,i)=>i!==S.cur); await view1(other); const a=[busy, $('expWait').textContent, [...document.querySelectorAll('[data-exp]')].filter(b=>!b.closest('[data-signal]')&&!b.disabled).length]; await view1(S.cur===0?1:0); return a.concat([$('expWait').textContent]); })()""")
        ok(lk[0] is False and lk[1] == '' and lk[2] > 5 and lk[3] == '', 'exports stay unlocked after another movie is opened in the viewer')
        st3 = await pg.evaluate("""(async()=>{ const rows=[0,1]; $('pStack').checked=false; const a=await buildPanels(rows,['a','b'],()=>{}); $('pStack').checked=true; const b=await buildPanels(rows,['a','b'],()=>{}); $('pStack').checked=false; return [a.width,a.height,b.width,b.height]; })()""")
        ok(st3[3] > 2.8 * st3[1] and st3[2] > st3[0], 'multi-panel stills can give each condition three rows: zone, tracks and speed map (%d x %d against %d x %d)' % (st3[2], st3[3], st3[0], st3[1]))
        sm0 = await pg.evaluate("""(()=>{ const cv=document.createElement('canvas'); cv.width=S.W; cv.height=S.H; const c=cv.getContext('2d'), R=S.res, M=S.M, n=()=>{const d=c.getImageData(0,0,S.W,S.H).data;let k=0;for(let i=3;i<d.length;i+=4)if(d[i])k++;return k}, run=t=>{c.clearRect(0,0,S.W,S.H); speedMap(c,R,M,t,0,0,5,null); return n()};
          const a=run(0), b=run(5), keep=R.jump; R.jump=new Uint8Array(R.T); R.jump[5]=1; const j=run(5); R.jump=keep; return [a,b,j, panelPlan([S.cur]).idx[0][0]]; })()""")
        ok(sm0[0] == 0 and sm0[1] > 100 and sm0[2] == 0 and sm0[3] == 0, 'the speed map is empty at the first image and at a stage-jump step, and the first panel column is the first image')
        # speed colors on the overlay and the principal components
        spd = await pg.evaluate("""(()=>{ $('oTracks').checked=true; $('oColor').value='speed'; $('oHeat').checked=true; S.t=Math.min(S.n-1,6); draw(); const shown=!$('oScaleL').hidden&&!$('oMaxL').hidden, d=ctx.getImageData(0,0,S.W,S.H).data; let col=0; for(let i=0;i<d.length;i+=4) if(Math.abs(d[i]-d[i+2])>40) col++; const top=spdTop([S.M],[units()]); $('oMax').value=top*2; draw(); const top2=spdTop([S.M],[units()]); $('oMax').value=''; $('oHeat').checked=false; $('oColor').value='dir'; draw(); return {shown,col,top,top2,hidden:$('oScaleL').hidden}; })()""")
        ok(spd['shown'] and spd['col'] > 500 and abs(spd['top2'] - 2 * spd['top']) < 1e-9 and spd['hidden'], 'speed colors and the speed map draw on the overlay, the top of the scale can be set, and the controls hide when unused')
        pc = await pg.evaluate("""(()=>{ const P=Stats.pca([[1,2,5],[2,4,1],[3,6.5,4],[4,8,2],[5,9.5,6]]); return {two: pcaOf(doneMovies())===null, sum: P.explained.reduce((a,b)=>a+b,0), first: P.explained[0], ref: REFS.some(r=>r.k==='pca')}; })()""")
        ok(pc['two'] and abs(pc['sum'] - 1) < 1e-9 and pc['first'] > 0.6 and pc['ref'], 'principal components are computed in the page, and are not shown for two movies')
        # conditions
        await pg.fill('#condNew', 'control'); await pg.click('#condAdd'); await pg.fill('#condNew', 'EGF'); await pg.press('#condNew', 'Enter')
        await pg.select_option('#grp0', 'control'); await pg.check('#mlist li:nth-child(2) .mhead input'); await pg.select_option('#bulkSel', 'EGF')
        ok(await pg.evaluate("S.movies.map(m=>m.group).join()") == 'control,EGF', 'conditions assigned by menu and by checked selection')
        async def to_top(g):
            while (await pg.evaluate("groupOrder()[0]")) != g: await pg.click("#condList button[aria-label='Move up: %s']" % g)
        await to_top('EGF'); o1 = await pg.evaluate("groupOrder().filter(g=>S.movies.some(m=>m.group===g)).join()"); c1 = await pg.evaluate("groupColor('EGF')")
        await to_top('control'); o2 = await pg.evaluate("groupOrder().filter(g=>S.movies.some(m=>m.group===g)).join()")
        ok(o1 == 'EGF,control' and c1 == 'var(--g1)' and o2 == 'control,EGF', 'the arrows reorder the conditions and colors follow the order')
        await pg.evaluate("(() => { const e = document.querySelector(\"#condList input.csw[aria-label='Color of EGF']\"); e.value = '#008855'; e.dispatchEvent(new Event('change')); })()"); cc = await pg.evaluate("[groupColor('EGF'), groupColor('control'), document.getElementById('colReset').hidden]")
        await pg.click('#colReset'); cr = await pg.evaluate("[groupColor('EGF'), document.getElementById('colReset').hidden]")
        ok(cc[0] == '#008855' and cc[1].startswith('var(') and cc[2] is False and cr[0].startswith('var(') and cr[1] is True, 'a condition color can be chosen and reset')
        # calibration in seconds
        await pg.select_option('#dtUnit', 's'); await pg.fill('#dtmin', '30'); await pg.dispatch_event('#dtmin', 'change'); await pg.fill('#umpx', '1.3'); await pg.dispatch_event('#umpx', 'change')
        ok(abs(await pg.evaluate("units(S.movies[0]).dt") - 0.5) < 1e-9, 'a 30 s interval is held as 0.5 min')
        # comparison, band and chart style
        await pg.click('#tab-compare'); await pg.select_option('#cmpCurves', 'sd'); await pg.uncheck('#pane-compare [data-style=grid]'); await pg.check('#pane-compare [data-style=axis]')
        svg = open(await save("#cmpCharts .chart:has(h3:text-is('Wound closure')) .cx button[data-k=SVG]")).read()
        ok('class="grid"' not in svg and 'class="axis"' in svg and 'font-family="Arial"' in svg, 'exported figure follows the chart style and uses Arial')
        await pg.click('#tab-export'); ssvg = open(await save('[data-exp=sumSVG]')).read(); await pg.click('#tab-compare')
        ok(all('>%s</text>' % ch in ssvg for ch in 'ABCD') and ssvg.count('<image') >= 3 and 'linearGradient' in ssvg and 'font-family="Arial"' in ssvg, 'summary figure has four lettered panels: stills, closure, distance ranges and maps with one color bar')
        await pg.click('#tab-figure'); await pg.wait_for_selector('#figPrev svg', timeout=60000); await pg.wait_for_function("!figBusy")
        nrow = await pg.locator('#figList .figrow').count(); nhit = await pg.locator('#figPrev .fighit').count(); first = await pg.evaluate("S.fig.order.filter(n => S.fig.on[n])")
        await pg.click("#figList .figrow:has-text('Wound closure') button.ord >> nth=0"); await pg.wait_for_function("!figBusy"); second = await pg.evaluate("S.fig.order.filter(n => S.fig.on[n])")
        await pg.select_option('#figLabel', 'a.'); await pg.fill('#figFont', '14'); await pg.dispatch_event('#figFont', 'change'); await pg.check("#figList .figrow:has-text('Track headings') input"); await pg.wait_for_function("!figBusy"); await pg.wait_for_timeout(300); await pg.wait_for_function("!figBusy")
        fsvg = open(await save('#figSVG')).read(); nhit2 = await pg.locator('#figPrev .fighit').count()
        ok(nrow >= 8 and nhit == 4 and first[0] == 'Stills per condition' and second[0] == 'Wound closure' and nhit2 == 5 and all('>%s.</text>' % ch in fsvg for ch in 'abcde') and 'font-size="14"' in fsvg and 'font-family="Arial"' in fsvg, f'figure view previews the figure, reorders panels, and applies label style and text size ({nrow} choices; order {second[:2]})')
        w0 = await pg.evaluate("(async () => { const f = await buildFigure(); return f.rects.map(r => [r.name, Math.round(r.y), Math.round(r.w)]); })()")
        await pg.evaluate("S.fig.brk['Wound closure'] = false; S.fig.brk[S.fig.order.filter(n => S.fig.on[n])[1]] = true; S.fig.wt['Wound-directed velocity by distance and time'] = 3"); w1 = await pg.evaluate("(async () => { const f = await buildFigure(); return f.rects.map(r => [r.name, Math.round(r.y), Math.round(r.w)]); })()")
        mapw = lambda w: [r[2] for r in w if r[0] == 'Wound-directed velocity by distance and time'][0]
        ok(w1[1][1] > w1[0][1] and mapw(w1) != mapw(w0), f'a forced row break starts a new row and a width weight changes a panel width ({mapw(w0)} to {mapw(w1)} units)')
        # columns: a panel placed below the previous one shares its column; a set of charts can be given a number across
        keep = await pg.evaluate("JSON.stringify([S.fig.brk, S.fig.stk, S.fig.cols])"); on = await pg.evaluate("S.fig.order.filter(n => S.fig.on[n])")
        await pg.evaluate("(()=>{ const on = S.fig.order.filter(n => S.fig.on[n]); S.fig.brk = {}; S.fig.stk = {}; S.fig.stk[on[2]] = true; })()"); w2 = await pg.evaluate("(async () => { const f = await buildFigure(); return f.rects.map(r => [r.name, Math.round(r.x), Math.round(r.y), Math.round(r.w)]); })()")
        ra, rb = [r for r in w2 if r[0] == on[1]][0], [r for r in w2 if r[0] == on[2]][0]; ok(ra[1] == rb[1] and rb[2] > ra[2] and ra[3] == rb[3], f'a panel placed below the previous one stands in its column, at the same left edge and width: {ra} and {rb}')
        await pg.wait_for_function("!figBusy"); await pg.evaluate("renderFigure()"); await pg.wait_for_function("!figBusy"); ok(await pg.locator('#figList .figex select').count() >= 2 * len(on) - 1 and 'below the previous' in await pg.inner_text('#figList'), 'each chosen panel offers its place and width')
        await pg.evaluate("(([b, s, c]) => { S.fig.brk = b; S.fig.stk = s; S.fig.cols = c; })(" + keep + "); renderFigure()"); await pg.wait_for_function("!figBusy")
        await pg.click("#figList .figrow >> nth=0"); nex = await pg.locator('#figList .figex').count(); ok(nex == 5, 'each checked panel offers a row break and a width')
        await pg.click('#figReset'); await pg.wait_for_function("!figBusy"); await pg.click('#tab-compare')
        heads = await pg.locator('#cmpCharts .chead h3').all_inner_texts(); titles = await pg.locator('#cmpCharts .chart h3').all_inner_texts()
        ok(any('distance' in h for h in heads) and 'Wound-directed velocity by distance' in titles and any(t.startswith('Single tracks') for t in titles) and sum(t.startswith('Track headings') for t in titles) == 3 and sum(t.startswith('Wound-directed velocity, ') for t in titles) == 3, 'comparison shows single tracks, distance profiles, and headings per condition and overlaid')
        ok(sum(t.startswith('Wound-directed velocity: ') for t in titles) == 2 and sum(t.startswith('Speed: ') for t in titles) == 2 and sum(t.startswith('Velocity field: ') for t in titles) == 2 and 'Mean squared displacement' in titles and 'Order parameter over time' in titles, 'comparison carries maps by distance and time, velocity fields and motion statistics per condition')
        ok(await pg.locator("#cmpCharts .chart:has(h3:text-matches('^Single tracks')) svg path[fill-opacity='0.16']").count() >= 2, 'single-track plot draws a violin per movie')
        ok(await pg.locator('#cmpNav button').count() >= 5, 'comparison view has a jump list of its groups')
        nset = await pg.locator('#cmpCharts .asm').count(); row = pg.locator("#cmpCharts .asm:has(span:text-matches('distance range'))")
        asvg = open(await save("#cmpCharts .asm:has(span:text-matches('distance range')) button[data-k=SVG]")).read(); apng = await save("#cmpCharts .asm:has(span:text-matches('distance and time')) >> nth=0 >> button[data-k=PNG]")
        ok(nset >= 8 and asvg.count('from the edge</text>') == 3 and asvg.count('>Velocity toward the wound (') == 1 and 'font-family="Arial"' in asvg and Image.open(apng).size[0] > 1200, f'related charts are saved as one assembled figure on a single vertical axis ({nset} sets; three labeled panels, one axis title)')
        ax = await pg.evaluate("[...document.querySelectorAll('#cmpCharts .chart')].filter(c=>c.querySelector('h3').textContent.startsWith('Wound-directed velocity, ')).map(c=>[...c.querySelectorAll('svg text')].map(t=>t.textContent).filter(t=>/^-?[0-9.]+$/.test(t)).join(' '))")
        ok(len(ax) == 3 and ax[0] == ax[1] == ax[2] and len(ax[0]) > 6, 'the three distance-range charts have identical axes (' + ax[0] + ')')
        ph = await pg.evaluate("S.movies.map(m=>({c:m.M.tContact,z:m.M.tClose,ax:m.M.stripAxis,p:!!m.M.phase,s3:m.M.phase?m.M.phase.speed[2].filter(isFinite).length:0}))")
        ok(ph[1]['ax'] == 'x' and 0 < ph[1]['c'] < ph[1]['z'] and 0 <= ph[0]['z'] - ph[0]['c'] <= 3 and ph[1]['z'] - ph[1]['c'] >= 4 and all(p['p'] and p['s3'] > 0 for p in ph), 'first contact comes before closure where the edges meet unevenly (frames %d and %d) and within three frames of it where they meet along their whole length; phase 3 has band averages' % (ph[1]['c'], ph[1]['z']))
        heads = await pg.locator('#cmpCharts .chead h3').all_inner_texts(); nl = await pg.locator("#cmpCharts .chart:has(h3:text-is('Wound closure')) svg line.phase").count()
        await pg.uncheck('#pane-compare [data-style=phases]'); heads2 = await pg.locator('#cmpCharts .chead h3').all_inner_texts(); nl2 = await pg.locator('#cmpCharts svg line.phase').count()
        ok('By healing phase' in heads and nl >= 2 and 'By healing phase' not in heads2 and nl2 == 0, 'the healing phases switch adds and removes the markers and the by-phase charts')
        await pg.check('#pane-compare [data-style=phases]')
        vb0 = await pg.locator("#cmpCharts .chart:has(h3:text-is('Wound closure')) svg").get_attribute('viewBox')
        await pg.select_option('#pane-compare [data-style=shape]', 'square'); await pg.fill('#pane-compare [data-style=font]', '15'); await pg.dispatch_event('#pane-compare [data-style=font]', 'change'); await pg.uncheck('#pane-compare [data-style=title]')
        vb1 = await pg.locator("#cmpCharts .chart:has(h3:text-is('Wound closure')) svg").get_attribute('viewBox'); w1, h1 = [float(v) for v in vb1.split()[2:]]
        svg2 = open(await save("#cmpCharts .chart:has(h3:text-is('Wound closure')) .cx button[data-k=SVG]")).read()
        fs = await pg.evaluate("getComputedStyle(document.querySelector('#cmpCharts .chart svg text')).fontSize")
        ok(vb0 != vb1 and h1 > 0.85 * w1 and 'font-size="15"' in svg2 and 'font-weight="700"' not in svg2 and fs == '15px', 'text size, square shape and the title switch reach the charts and the exported figure (' + vb1 + ')')
        await pg.select_option('#pane-compare [data-style=shape]', 'wide'); await pg.fill('#pane-compare [data-style=font]', '11.5'); await pg.dispatch_event('#pane-compare [data-style=font]', 'change'); await pg.check('#pane-compare [data-style=title]')
        await pg.click('#tab-movie'); ok(await pg.locator("#charts .chart:has(h3:text-is('Mean velocity field')) svg path").count() > 20 and 'Response depth' in await pg.inner_text('#tiles'), 'movie view shows the velocity field and response depth')
        mean = await pg.evaluate("condCurves([{group:'control',c:{x:[0,1,2,3],y:[1,1,1,1]}},{group:'control',c:{x:[0,1],y:[3,3]}},{group:'control',c:{x:[0,1],y:[5,5]}}], m=>m.c, 'sd', []).series[0].y.map(v=>isFinite(v)?v:null)")
        ok(mean == [3, 3, None, None], 'a condition mean is drawn only where more than half of its movies have a value')
        plan = await pg.evaluate("(()=>{const r=[0,1],p=panelPlan(r);return {last:p.idx.map(x=>x[x.length-1]),close:r.map(i=>S.movies[i].M.tClose),T:r.map(i=>S.movies[i].res.T)}})()")
        ok(max(plan['last']) <= max(plan['close']) < min(plan['T']) - 1, f"panel columns stop when the last wound closes (frame {max(plan['close'])} of {min(plan['T'])})")
        rb = await pg.evaluate("(()=>{const g=S.movies[1].group;S.movies[1].group='control';const n=repBasis('control').name;S.movies[1].group=g;return n})()"); ok(rb == 'time to half closure', 'with every wound closed, the representative movie is chosen on ' + rb)
        sizes = await pg.evaluate("(async()=>{figSync();const f=await buildFigure(),Z=figZ(),at=o=>{Object.assign(Z,{preset:'custom',unit:'in',w:0,h:0,ar:'free',dpi:300},o);const z=figSized(f),m=/viewBox=\"0 0 ([\\d.]+) ([\\d.]+)\" width=\"([^\"]+)\" height=\"([^\"]+)\"/.exec(z.svg);return [m[3],m[4],Math.round(z.k*z.W),Math.round(z.k*z.H),+(m[1]/m[2]).toFixed(3)]};const a=at({preset:'col2',unit:'mm',w:176}),b=at({w:7,h:5}),c=at({unit:'px',w:1800,ar:'16:9'}),d=at({unit:'in',w:6,ar:'1:1',dpi:600});Z.preset='auto';return {a,b,c,d,nat:f.W/f.H}})()")
        ok(sizes['a'][0] == '176mm' and sizes['a'][2] == round(176 / 25.4 * 300) and abs(sizes['a'][4] - sizes['nat']) < 0.01 and sizes['b'][:4] == ['7in', '5in', 2100, 1500] and sizes['c'][:4] == ['1800', '1013', 1800, 1013] or sizes['c'][:4] == ['1800', '1012', 1800, 1012], f"figure size in mm, inches and pixels gives the stated canvas ({sizes['a'][:4]}, {sizes['b'][:4]}, {sizes['c'][:4]})")
        ok(sizes['d'][:5] == ['6in', '6in', 3600, 3600, 1.0], 'a fixed aspect ratio sets the height from the width, at the chosen resolution')
        rule = await pg.evaluate("(()=>{const ms=[{group:'control',c:{x:[0,1,2,3],y:[1,1,1,1]}},{group:'control',c:{x:[0,1,2,3],y:[3,3,3,3]}},{group:'control',c:{x:[0,1],y:[5,5]}}],f=()=>condCurves(ms,m=>m.c,'sd',[]).series[0].y.map(v=>isFinite(v)?v:null),r=$('cmpRule');r.value='all';const a=f();r.value='half';const h=f();r.value='all';return [a,h]})()")
        ok(rule == [[3, 3, None, None], [3, 3, 2, 2]], 'a condition mean stops where a movie ends, or continues on more than half of them when that rule is chosen')
        ok(await pg.evaluate("(()=>{const c=[...document.querySelectorAll('#cmpCharts .chart')].find(c=>c._title==='Wound closure');return !!c&&!!c._mk&&c._mk.length>0&&figSVG(c).includes('first contact')})()"), 'unlabeled time markers are explained in a key, on the page and in the exported figure')
        ok(await pg.evaluate("(()=>{const c=[...document.querySelectorAll('#charts .chart')].find(c=>c._title==='Mean velocity field');return c.querySelectorAll('.fkey path').length===HUES+1&&/mean over the movie/.test(c.querySelector('.fkey').textContent)})()"), 'velocity field carries a key for heading color, arrow length and averaging')
        heat = await pg.evaluate("(()=>{const px=()=>{const d=document.createElement('div');heatChart(d,{data:new Float32Array([0,1,2,3]),rows:2,cols:2,xMax:1,xLabel:'t',yStep:1,yLabel:'d',unit:'u',diverging:true,print:true,aria:'x'});return [d._bar.zero,d._bar.lo,d._bar.stops[0][1]]};const a=px(),e=document.querySelector('[data-heat=pal]');e.value='redblue';e.dispatchEvent(new Event('change'));const b=px();document.querySelector('[data-heat=swap]').click();const c=px(),v=document.querySelector('#pane-compare [data-heat=pal]').value;e.value='default';e.dispatchEvent(new Event('change'));return {a,b,c,v}})()")
        ok(heat['a'][0] is None and heat['a'][1] == '0' and heat['b'][2] == 'rgb(178,24,43)' and heat['c'][2] == 'rgb(33,102,172)' and heat['v'] == 'custom', 'map colors follow the chosen palette and the swap, and a map without negative values gets a color bar from zero')
        br2 = await pg.evaluate("(()=>{const x=Array.from({length:40},(_,i)=>i),y=x.map(i=>i===10?NaN:i>=20&&i<=24?NaN:i),b=bridge({x,y}).y;return [b[10],isFinite(b[22]),bridge({x:[0,1,2],y:[1,NaN,3]}).y[1]===null||isNaN(bridge({x:[0,1,2],y:[1,NaN,3]}).y[1])]})()")
        ok(br2 == [10, False, True], 'one missing time point in a long curve is bridged; longer gaps and short profiles are left open')
        # effect sizes, every measure with adjustment, and design checks, on four stand-in movies made from the two tracked ones
        st = await pg.evaluate("""(()=>{ const keep=S.movies.slice(), orig=Metrics.movieValue, f=[1,1.08,1.9,2.05]; S.movies=[0,0,1,1].map((s,i)=>Object.assign({},keep[s],{name:'m'+i,exp:'',M:Object.assign({},keep[s].M,{_f:f[i]})})); Metrics.movieValue=(M,k,U)=>orig(M,k,U)*(M._f||1); $('cmpTest').value='anova'; renderCompare();
          const out={head:[...document.querySelectorAll('#cmpStats table')][0].rows[0].innerText, row:[...document.querySelectorAll('#cmpStats table')][0].rows[1].innerText, all:$('cmpAll')?$('cmpAll').rows.length:0, allHead:$('cmpAll')?$('cmpAll').rows[0].innerText:'', design:$('cmpDesign')?$('cmpDesign').innerText:'', start:keep.map(startPct)};
          S.movies.forEach(m=>{m.exp='plate 1'}); renderCompare(); out.one=$('cmpDesign').innerText; $('cmpTest').value='kw'; renderCompare(); out.kw=[...document.querySelectorAll('#cmpStats table')][0].rows[0].innerText;
          $('cmpTest').value='anova'; S.bars=null; renderCompare(); const n=$('cmpAll').rows.length-1, pick=x=>[...document.querySelectorAll('#barCtl button')].find(b=>b.textContent===x).click(); pick('all');
          out.bars=[n, document.querySelectorAll('#cmpBars .chart').length, document.querySelectorAll('#cmpBars .chart svg rect').length, ASM.some(s=>s.name==='Measures by condition'&&s.cards.length===n), document.querySelectorAll('#cmpAll input[data-bar]:checked').length, document.querySelector('#cmpBars .chart svg').textContent.includes('n = 2')];
          const cb=document.querySelector('#cmpAll input[data-bar]'); cb.checked=false; cb.dispatchEvent(new Event('change')); out.one2=document.querySelectorAll('#cmpBars .chart').length; pick('none'); out.none=[document.querySelectorAll('#cmpBars .chart').length, ASM.some(s=>s.name==='Measures by condition'), $('cmpBars').hidden];
          Metrics.movieValue=orig; S.movies=keep; $('cmpTest').value='anova'; S.bars=null; renderCompare(); return out; })()""")
        sb = st['bars']; ok(sb[0] >= 4 and sb[1] == sb[0] and sb[2] >= 2 * sb[0] and sb[3] and sb[4] == sb[0] and sb[5], f'every measure can be drawn as bars with whiskers, and the charts form a figure panel ({sb[0]} measures)')
        ok(st['one2'] == sb[0] - 1 and st['none'] == [0, False, True], 'a tick in the table removes one bar chart, and with none chosen the charts and their figure panel are gone')
        ok('95% interval' in st['head'] and 'Hedges g' in st['head'] and ' to ' in st['row'] and 'Cliff' in st['kw'], 'pairwise comparisons report the interval of the difference and a standardized effect size')
        ok(st['all'] >= 4 and 'Adjusted p' in st['allHead'] and 'η²' in st['allHead'], 'every measure is tested with a Holm adjustment across measures and an effect size')
        ok('No experiment is named' in st['design'] and 'Every movie comes from one experiment (plate 1)' in st['one'] and 'Starting wound' in st['design'] and all(0 < v < 100 for v in st['start']), 'design checks cover the experiment structure and the starting wound area')
        pr = await pg.evaluate("(()=>{const f=n=>({name:n,files:[{name:n}]}),a=[f('expA_c1-nuc.tif'),f('expA_c3-erk.tif'),f('other.tif'),f('expB_ch00.tif'),f('expB_ch01.tif')],made=pairChannels(a);return [a.map(m=>m.name),made.map(m=>[m.labelCh,m.nucCh,m.sigCh,m.sigType,m.nC])]})()")
        ok(pr == [['expA_c1-nuc + expA_c3-erk', 'other.tif', 'expB_ch00 + expB_ch01'], [[0, 0, -1, 'intensity', 2], [0, -1, -1, 'intensity', 2]]], 'single-channel stacks of one recording are combined by their channel tokens, with roles from their names and no signal channel')
        off = await pg.evaluate("[SIGNAL, !!document.querySelector('#oColor option[value=sig]'), !!document.querySelector('#cmpMetric option[value=sigPeak]'), getComputedStyle(document.querySelector('[data-exp=traces]').closest('.xrow')).display, getComputedStyle($('sigThr').closest('.row')).display, document.body.innerText.toLowerCase().includes('signal channel')]")
        ok(off == [False, False, False, 'none', 'none', False], 'signal readouts are switched off: no signal color, measures, export, threshold or channel choice')
        p3 = await ctx.new_page(); await p3.goto(os.environ.get('PAGE_URL') or PAGE.as_uri()); await p3.click('#exBtn'); await p3.wait_for_function("!busy && S.movies.length===8 && S.movies.every(m=>m.meta && m.meta.n===51) && !$('exBtn').disabled", timeout=400000)
        ex = await p3.evaluate("S.movies.map(m=>{const c=calOf(m);return [m.name,m.group,m.exp,+c.um.toFixed(3),c.dt].join('|')})"); exc = await p3.evaluate("[groupOrder().join('|'), document.querySelectorAll('#condList li, #conds .cond').length]"); await p3.close()
        ok(exc[0] == 'Untreated|TGFb', 'the example leaves only its two conditions in the list: ' + exc[0])
        ok(ex == ['Example: untreated %d|Untreated|Example plate|1.828|30' % i for i in (1, 2, 3, 4)] + ['Example: TGFb %d|TGFb|Example plate|1.828|30' % i for i in (1, 2, 3, 4)], 'the eight example movies load with their conditions, experiment, pixel size and interval')
        p2 = await ctx.new_page(); await p2.goto((os.environ.get('PAGE_URL') or PAGE.as_uri()) + '?signal=1')
        on = await p2.evaluate("(()=>{const f=n=>({name:n,files:[{name:n}]}),a=[f('expA_c1-nuc.tif'),f('expA_c3-erk.tif')],made=pairChannels(a);return [SIGNAL, !!document.querySelector('#oColor option[value=sig]'), !!document.querySelector('#cmpMetric option[value=sigPeak]'), made.map(m=>[m.labelCh,m.nucCh,m.sigCh,m.sigType])]})()"); await p2.close()
        ok(on == [True, True, True, [[0, 0, 1, 'ratio_cn']]], 'with ?signal=1 the signal readouts and channel roles are back')
        # exports
        await pg.click('#tab-export')
        z = zipfile.ZipFile(await save('[data-exp=prism]')); names = z.namelist(); ok(z.testzip() is None and any('by_distance' in n for n in names) and any(n.startswith('prism_tracks_') for n in names) and any('heading' in n for n in names) and 'healing_phase_times.csv' in names and any(n.startswith('prism_xy_phase3_') for n in names), f'Prism ZIP holds distance profiles, headings, single-track and healing-phase tables ({len(names)} files)')
        meth = open(await save('[data-exp=methods]'), encoding='utf-8').read(); ok('ScratchTracker version' in meth and 'Sources of the methods used' in meth and 'counted as closed' in meth, 'methods paragraph names the tool, the closure rule and its sources')
        gif = await save('[data-exp=gif]'); im = Image.open(gif); ok(im.n_frames == 24, 'GIF has all 24 frames')
        mov = await save('[data-exp=webm]'); ok(os.path.getsize(mov) > 20000, 'overlay movie saved as ' + os.path.splitext(mov)[1])
        await pg.check('#pTracks'); png = await save('[data-exp=panelC]'); ok(Image.open(png).size[0] > 1000, 'condition-by-time panel figure saved')
        # session: save, reload the page, reopen, compare, then join the images again
        before = await pg.evaluate("S.movies.map(m=>[m.name,m.group,m.M.tracks.length,+m.M.closed.toFixed(6),+Metrics.med(m.M.tracks.map(t=>t.speed)).toFixed(6)])")
        ses = await save('[data-exp=session]'); raw = open(ses, 'rb').read(); doc = json.loads(gzip.decompress(raw) if raw[:2] == b'\x1f\x8b' else raw); ok(doc['format'] == 'scratchtracker-session' and len(doc['movies']) == 2, f'session file written ({len(raw) // 1024} kB)')
        await pg.reload(); await pg.set_input_files('#sesFile', ses); await pg.wait_for_function("!busy && S.movies.length===2 && S.movies.every(m=>m.M)", timeout=120000)
        after = await pg.evaluate("S.movies.map(m=>[m.name,m.group,m.M.tracks.length,+m.M.closed.toFixed(6),+Metrics.med(m.M.tracks.map(t=>t.speed)).toFixed(6)])")
        ok(before == after and await pg.evaluate("$('dtUnit').value+$('dtmin').value+$('cmpCurves').value") == 's30sd', 'reopened session restores movies, conditions, measures and settings')
        ok(await pg.evaluate("S.movies.every(m=>m.noImages)") and await pg.locator('#charts .chart').count() > 3, 'restored movies show their charts without images')
        await pg.set_input_files('#file', a + b); await pg.wait_for_function("!busy && S.movies.every(m=>!m.noImages) && S.frames.length>0", timeout=120000)
        ok(await pg.evaluate("S.movies.length===2 && S.movies.every(m=>m.status==='done')"), 'original images join the saved results by name')
        # rotation
        await pg.click('#mlist li:nth-child(1) .mname'); await pg.wait_for_function("!busy && S.cur===0 && S.n>0"); await pg.evaluate("document.querySelectorAll('#mlist details').forEach(d=>d.open=true)")
        await pg.select_option('#rot0', '90'); await pg.wait_for_function("!busy && S.n>0 && S.W===360", timeout=60000); ok(await pg.evaluate("S.W+'x'+S.H") == '360x480', 'a quarter turn swaps the frame size')
        # manual outline: traced by hand on chosen frames, compared with the automatic outline on those frames
        await pg.click('#tab-movie'); await pg.click('#run'); await pg.wait_for_function("!busy && S.movies.every(m=>m.status==='done')", timeout=300000); await pg.evaluate("view1(0)"); await pg.wait_for_function("!busy && S.cur===0 && S.n>0"); await pg.evaluate("stop(); S.t=0; draw()"); await pg.locator('#otools [data-otmode=manual]').click(); await pg.wait_for_function("S.otMode==='manual' && S.regMode==='trace'")
        await pg.locator('#view').scroll_into_view_if_needed(); bb = await pg.locator('#view').bounding_box(); P = lambda fx, fy: (bb['x'] + bb['width'] * fx, bb['y'] + bb['height'] * fy)
        hid = await pg.evaluate("manHide() && $('manHide').checked"); plan = await pg.evaluate("manPlan(cur())")
        for fx, fy in [(0.3, 0.0), (0.7, 0.0), (0.7, 1.0), (0.3, 1.0)]: await pg.mouse.click(*P(fx, fy)); await pg.wait_for_timeout(60)
        await pg.keyboard.press('Enter'); await pg.wait_for_function("cur().manual && cur().manual.frames[0] && cur().manual.frames[0].length===1")
        a0 = await pg.evaluate("(()=>{const a=manAnalysis(cur());return [a.areaM[0], a.dice?a.dice[0]:null, a.F.length]})()"); ok(hid and len(plan) == 6 and plan[0] == 0 and abs(a0[0] - 40) < 2.5 and a0[2] == 1, f'a shape clicked point by point on a frame becomes its manual outline ({a0[0]:.1f}% of the field, overlap {a0[1]})')
        await pg.locator('#otools [data-tool=next]').click(); await pg.wait_for_function(f"S.t==={plan[1]}"); bb = await pg.locator('#view').bounding_box()
        # handles: each click lays one, a drag moves one, undo and redo act on the last step, and a click on the first handle closes the shape
        for fx, fy in [(0.35, 0.02), (0.65, 0.02), (0.65, 0.98), (0.45, 0.98)]: await pg.mouse.click(*P(fx, fy)); await pg.wait_for_timeout(60)
        n4 = await pg.evaluate("S.manDraw.pts.length"); await pg.mouse.move(*P(0.45, 0.98)); await pg.mouse.down(); await pg.mouse.move(*P(0.40, 0.98), steps=4); await pg.mouse.move(*P(0.35, 0.98), steps=4); await pg.mouse.up()
        moved = await pg.evaluate("S.manDraw.pts.length===4 && Math.abs(S.manDraw.pts[3][0]-0.35)<0.01"); await pg.locator('#otools [data-tool=undo]').click(); back = await pg.evaluate("Math.abs(S.manDraw.pts[3][0]-0.45)<0.01")
        await pg.locator('#otools [data-tool=undo]').click(); three = await pg.evaluate("S.manDraw.pts.length"); await pg.locator('#otools [data-tool=redo]').click(); await pg.locator('#otools [data-tool=redo]').click(); again = await pg.evaluate("S.manDraw.pts.length===4 && Math.abs(S.manDraw.pts[3][0]-0.35)<0.01 && document.querySelector('#otools [data-tool=redo]').disabled")
        await pg.mouse.click(*P(0.35, 0.02)); await pg.wait_for_function(f"cur().manual.frames[{plan[1]}] && cur().manual.frames[{plan[1]}].length===1 && !S.manDraw")
        ok(n4 == 4 and moved and back and three == 3 and again, 'each click lays a handle, a drag moves it, and undo and redo act on the last handle')
        await pg.mouse.move(*P(0.65, 0.02)); await pg.mouse.down(); await pg.mouse.move(*P(0.75, 0.05), steps=4); await pg.mouse.up(); adj = await pg.evaluate(f"(()=>{{const p=cur().manual.frames[{plan[1]}][0];return p.length===4 && Math.abs(p[1][0]-0.75)<0.01}})()")
        await pg.mouse.click(*P(0.35, 0.5)); ins = await pg.evaluate(f"cur().manual.frames[{plan[1]}][0].length===5 && !S.manDraw"); await pg.keyboard.press('Control+z'); await pg.keyboard.press('Control+z')
        rest = await pg.evaluate(f"(()=>{{const p=cur().manual.frames[{plan[1]}][0];return p.length===4 && Math.abs(p[1][0]-0.65)<0.01}})()"); icon = await pg.evaluate("document.querySelector('#otools [data-tool=closed]').textContent.trim()")
        ok(adj and ins and rest and icon == '100%', 'a closed shape keeps its handles: one can be dragged, a click on an edge adds one, Ctrl+Z takes both back, and the closed-frame button reads 100%')
        await pg.evaluate(f"S.t={plan[-1]}; draw()"); await pg.locator('#otools [data-tool=closed]').click(); await pg.wait_for_function(f"cur().manual.frames[{plan[-1]}] && cur().manual.frames[{plan[-1]}].length===0")
        ma = await pg.evaluate("(()=>{const a=manAnalysis(cur());return {F:a.F,area:a.areaM,dice:a.dice,clo:manValue(a.M,'closed',a.U),cloA:manValue(a.A,'closed',a.U),rate:manValue(a.M,'closure',a.U),prog:$('manProg').textContent}})()")
        ok(ma['F'] == [0, plan[1], plan[-1]] and abs(ma['area'][1] - 28.8) < 3 and ma['area'][2] == 0 and abs(ma['clo'] - 100) < 1e-6 and ma['rate'] > 0 and all(0 <= d <= 1 for d in ma['dice']) and '3 of 6' in ma['prog'], f"a second traced frame and a frame marked as closed complete a manual closure curve (areas {[round(x, 1) for x in ma['area']]}, overlap {[round(x, 2) for x in ma['dice']]})")
        await pg.click('#tab-compare'); await pg.wait_for_function("document.querySelectorAll('#cmpManBland svg circle').length===3"); st3 = await pg.evaluate("$('cmpStats').innerText"); ok('Manual outline against the automatic outline' in st3 and await pg.locator('#cmpManMovies tr').count() == 2 and await pg.locator('#cmpManBland svg circle').count() == 3 and await pg.locator('#cmpManAgree tr').count() >= 2, 'the manual and the automatic outline are compared on the traced frames')
        await pg.click('#tab-export'); mc = open(await save('[data-exp=manual]')).read().strip().split('\n'); rec2 = json.load(open(await save('[data-exp=record]'))); mo = [x for x in rec2['movies'] if x.get('manual_outline')]
        ok(len(mc) == 4 and mc[0].startswith('movie,condition,frame') and len(mo) == 1 and mo[0]['manual_outline']['frames_traced'] == [1, plan[1] + 1, plan[-1] + 1] and len(mo[0]['manual_outline']['polygons']['1'][0]) == 4 and 'outlined manually in 1 of 2 movies' in await pg.evaluate("methodsText()"), 'the manual outline is exported per frame and written into the record and the methods')
        await pg.click('#tab-movie'); await pg.locator('#otools [data-otmode=fix]').click(); await pg.evaluate("S.movies.forEach(m=>{m.manual=null;m._man=null}); renderList(); renderCompare()")
        await pg.click('#tourBtn'); t1 = await pg.inner_text('#tour'); await pg.click('#tourNext'); t2 = await pg.inner_text('#tour'); await pg.evaluate("tourShow(8)"); await pg.wait_for_timeout(400)
        t9 = await pg.evaluate("(()=>{const r=$('tourRing').getBoundingClientRect(),o=$('otools').getBoundingClientRect();return [!$('tourRing').hidden&&Math.abs(r.left-o.left)<12&&Math.abs(r.top-o.top)<12, $('tour').innerText]})()"); await pg.evaluate("tourShow(9)"); t10 = await pg.evaluate("S.otMode==='manual' && !!document.querySelector('#otools [data-tool=trace]')"); await pg.evaluate("tourShow(12)"); t12 = await pg.evaluate("!$('pane-compare').hidden && S.otMode==='fix'") and t10; await pg.keyboard.press('Escape')
        ok('step 1 of 17' in t1 and 'step 2 of 17' in t2 and t9[0] and 'WHY' in t9[1].upper() and t12 and await pg.locator('#tour').count() == 0, 'the tutorial steps through the page with a call-out on the part each step concerns')
        ok(not errs, 'no page errors' + (': ' + '; '.join(errs[:3]) if errs else '')); await br.close()
    bad = [w for c, w in checks if not c]; print(f'\n{len(checks) - len(bad)} of {len(checks)} checks passed in {kind}'); sys.exit(1 if bad else 0)

asyncio.run(main())

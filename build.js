#!/usr/bin/env node
/* Builds scratchtracker.html: one self-contained file that runs when opened from disk (file://),
   where browsers refuse to load a separate worker script. Run after changing any source file: node build.js */
'use strict';
const fs = require('fs'), path = require('path'), rd = f => fs.readFileSync(path.join(__dirname, f), 'utf8'), esc = s => s.replace(/<\/script/gi, '<\\/script');
let html = rd('index.html');
for (const f of ['stats.js', 'metrics.js']) { const tag = '<script src="' + f + '"></script>'; if (!html.includes(tag)) throw new Error('missing ' + tag); html = html.replace(tag, () => '<script>\n' + esc(rd(f)) + '\n</script>'); }
const worker = [rd('pako.min.js'), rd('utif.js'), rd('tracker.js')].join('\n;\n');
html = html.replace('<script>\n\'use strict\';\nconst $ =', () => '<script type="text/plain" id="workerSrc">\n' + esc(worker) + '\n</script>\n<script>\n\'use strict\';\nconst $ =');
if (!html.includes('id="workerSrc"')) throw new Error('could not place the worker source');
fs.writeFileSync(path.join(__dirname, 'scratchtracker.html'), html);
console.log('wrote scratchtracker.html, ' + Math.round(html.length / 1024) + ' kB');

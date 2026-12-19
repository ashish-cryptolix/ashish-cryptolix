// Local preview: shows README.md in light and dark at GitHub's README width.
//   node profile/preview.mjs                 -> writes profile/preview.html and serves it on http://localhost:4173
//   node profile/preview.mjs --inline <out>  -> writes one self-contained HTML file (SVGs embedded)
import { readFile, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { existsSync, createReadStream } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const readme = await readFile(path.join(root, 'README.md'), 'utf8');
const inlineIdx = process.argv.indexOf('--inline');
const inlineOut = inlineIdx > -1 ? process.argv[inlineIdx + 1] : null;

async function src(file) {
  if (!inlineOut) return file.replace('profile/', '');
  return 'data:image/svg+xml;base64,' + (await readFile(path.join(root, file))).toString('base64');
}
async function themed(mode) {
  const re = /<picture><source media="[^"]*" srcset="([^"]+)"><img src="([^"]+)"([^>]*)><\/picture>/g;
  const parts = []; let last = 0, m;
  while ((m = re.exec(readme))) {
    parts.push(readme.slice(last, m.index), `<img src="${await src(mode === 'dark' ? m[1] : m[2])}"${m[3]}>`);
    last = re.lastIndex;
  }
  return parts.join('') + readme.slice(last);
}
const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>Profile README preview</title><meta name="claude:search" content="Preview of a GitHub profile README made of animated SVG cards drawn from squares like the contribution graph. Shows every card in light and dark mode at GitHub README width: header, git log about, stack, stats, languages, streak, projects, links and footer.">
<style>
body{margin:0;padding-top:env(safe-area-inset-top,0px);padding-bottom:env(safe-area-inset-bottom,0px);background:#59616b;font:14px/1.5 system-ui,sans-serif;color:#fff}
h1{font-size:15px;font-weight:600;margin:0;padding:16px 24px 0}
.wrap{display:flex;flex-wrap:wrap;gap:24px;padding:16px 24px 32px;justify-content:center}
.panel{flex:1 1 420px;max-width:896px;box-sizing:border-box;padding:32px;border:1px solid;border-radius:8px}
.panel>b{display:block;font-size:12px;letter-spacing:.06em;text-transform:uppercase;margin-bottom:16px;opacity:.6}
.light{background:#fff;color:#1f2328;border-color:#d1d9e0}.dark{background:#0d1117;color:#e6edf3;border-color:#3d444d}
.panel p{margin:0 0 6px;text-align:center}.panel img{max-width:100%;height:auto;vertical-align:top}.panel a{text-decoration:none}
</style></head><body><h1>README preview: light and dark (each box is GitHub's ~896px README width)</h1>
<div class="wrap"><div class="panel light"><b>Light</b>${await themed('light')}</div><div class="panel dark"><b>Dark</b>${await themed('dark')}</div></div></body></html>`;

if (inlineOut) {
  await writeFile(inlineOut, html);
  console.log(`Wrote ${inlineOut} (${(html.length / 1024).toFixed(0)} KB)`);
} else {
  const out = path.join(here, 'preview.html');
  await writeFile(out, html);
  const port = 4173, types = { '.html': 'text/html', '.svg': 'image/svg+xml' };
  createServer((req, res) => {
    const p = path.join(here, req.url === '/' ? 'preview.html' : decodeURIComponent(req.url.split('?')[0]));
    if (!p.startsWith(here) || !existsSync(p)) { res.writeHead(404).end('Not found'); return; }
    res.writeHead(200, { 'Content-Type': types[path.extname(p)] || 'application/octet-stream' });
    createReadStream(p).pipe(res);
  }).listen(port, () => console.log(`Preview: http://localhost:${port}`));
}

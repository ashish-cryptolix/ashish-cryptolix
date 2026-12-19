// Draws every profile card (light + dark) into profile/cards/ and writes README.md.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import * as si from 'simple-icons';
import subsetFont from 'subset-font';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const cfg = JSON.parse(await readFile(path.join(here, 'config.json'), 'utf8'));

/* ---------- small helpers ---------- */
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const rng = (seed) => { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const seedOf = (s) => [...s].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0, 2166136261);
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const mix = (a, b, t) => '#' + rgb(a).map((v, i) => Math.round(v + (rgb(b)[i] - v) * t).toString(16).padStart(2, '0')).join('');
const fmt = (n) => n.toLocaleString('en-US');
const compact = (n) => (n >= 1e4 ? Math.round(n / 1e3) + 'k' : n >= 1e3 ? (n / 1e3).toFixed(1).replace(/\.0$/, '') + 'k' : String(n));
const dfmt = (d) => new Date(d + 'T00:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
const clip = (s, n) => (s.length > n ? s.slice(0, n - 3) + '...' : s);
const wrap = (s, max) => { const out = []; let l = ''; for (const w of s.split(/\s+/)) { if (l && (l + ' ' + w).length > max) { out.push(l); l = w; } else l = l ? l + ' ' + w : w; } if (l) out.push(l); return out; };
const dl = (d) => (d == null ? '' : ` style="animation-delay:${d.toFixed(2)}s"`);

/* ---------- 5x7 pixel font (rows are 5-bit numbers) ---------- */
const PX = {
  A: [14, 17, 17, 31, 17, 17, 17], B: [30, 17, 17, 30, 17, 17, 30], C: [14, 17, 16, 16, 16, 17, 14], D: [30, 17, 17, 17, 17, 17, 30],
  E: [31, 16, 16, 30, 16, 16, 31], F: [31, 16, 16, 30, 16, 16, 16], G: [14, 17, 16, 23, 17, 17, 15], H: [17, 17, 17, 31, 17, 17, 17],
  I: [14, 4, 4, 4, 4, 4, 14], J: [7, 2, 2, 2, 2, 18, 12], K: [17, 18, 20, 24, 20, 18, 17], L: [16, 16, 16, 16, 16, 16, 31],
  M: [17, 27, 21, 21, 17, 17, 17], N: [17, 25, 21, 19, 17, 17, 17], O: [14, 17, 17, 17, 17, 17, 14], P: [30, 17, 17, 30, 16, 16, 16],
  Q: [14, 17, 17, 17, 21, 18, 13], R: [30, 17, 17, 30, 20, 18, 17], S: [15, 16, 16, 14, 1, 1, 30], T: [31, 4, 4, 4, 4, 4, 4],
  U: [17, 17, 17, 17, 17, 17, 14], V: [17, 17, 17, 17, 17, 10, 4], W: [17, 17, 17, 21, 21, 27, 17], X: [17, 17, 10, 4, 10, 17, 17],
  Y: [17, 17, 10, 4, 4, 4, 4], Z: [31, 1, 2, 4, 8, 16, 31],
};

/* ---------- fonts (JetBrains Mono, cut down per card) ---------- */
const fontDir = path.join(root, 'node_modules/@fontsource/jetbrains-mono/files');
const fontSrc = {
  400: await readFile(path.join(fontDir, 'jetbrains-mono-latin-400-normal.woff2')),
  700: await readFile(path.join(fontDir, 'jetbrains-mono-latin-700-normal.woff2')),
};
const fontCache = new Map();
async function subset(w, chars) {
  const k = w + chars;
  if (!fontCache.has(k)) fontCache.set(k, await subsetFont(fontSrc[w], chars, { targetFormat: 'woff2' }));
  return fontCache.get(k);
}

/* ---------- icons ---------- */
const SI = new Map();
for (const v of Object.values(si)) if (v && v.slug) { SI.set(v.slug, v); SI.set(v.title.toLowerCase(), v); }
const LINE = {
  code: '<path d="M8 7l-5 5 5 5M16 7l5 5-5 5M14 4l-4 16"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/>',
  linkedin: '<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M8 10v7M8 7v.01M12 17v-7M12 13a3 3 0 0 1 6 0v4"/>',
  instagram: '<rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><path d="M17.5 6.5v.01"/>',
};
function iconFor(key) {
  const k = key.toLowerCase();
  const hit = SI.get(k) || SI.get(k.replace(/\s+/g, '')) || SI.get(k.replace(/\./g, 'dot'));
  return hit ? { d: hit.path } : { line: LINE[k] || LINE.code };
}
const icon = (i, x, y, s, col) => i.d
  ? `<path transform="translate(${x} ${y}) scale(${s / 24})" d="${i.d}" fill="${col}"/>`
  : `<g transform="translate(${x} ${y}) scale(${s / 24})" fill="none" stroke="${col}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${i.line}</g>`;

/* ---------- data (real if fetched, otherwise labelled sample data) ---------- */
function sampleData() {
  const r = rng(11);
  const end = new Date(); end.setUTCHours(0, 0, 0, 0);
  const start = new Date(end); start.setUTCDate(start.getUTCDate() - 364); start.setUTCDate(start.getUTCDate() - start.getUTCDay());
  const weeks = []; let total = 0, i = 0;
  for (const d = new Date(start); d <= end; d.setUTCDate(d.getUTCDate() + 1), i++) {
    const dow = d.getUTCDay();
    if (dow === 0 || !weeks.length) weeks.push([]);
    let n = r() < (dow % 6 === 0 ? 0.6 : 0.3) ? 0 : 1 + Math.floor(r() * r() * 10);
    if (i >= 120 && i < 150) n = Math.max(n, 1 + Math.floor(r() * 4));
    total += n;
    weeks.at(-1).push({ date: d.toISOString().slice(0, 10), count: n });
  }
  return {
    login: 'sample',
    totals: { commits: 1240, prs: 86, issues: 24, stars: 312, repos: 18, followers: 57 },
    calendar: { total, weeks },
    languages: [['TypeScript', 48], ['JavaScript', 27], ['HTML', 12], ['CSS', 8], ['Python', 3], ['Shell', 2]].map(([name, size]) => ({ name, size: size * 1000 })),
  };
}
const dataPath = path.join(here, 'data', 'github.json');
const SAMPLE = !existsSync(dataPath);
const data = SAMPLE ? sampleData() : JSON.parse(await readFile(dataPath, 'utf8'));
const days = data.calendar.weeks.flat();

function streaks() {
  let best = { len: 0, s: 0, e: -1 }, cur = 0, cs = 0;
  days.forEach((d, i) => { if (d.count > 0) { if (!cur) cs = i; cur++; if (cur > best.len) best = { len: cur, s: cs, e: i }; } else cur = 0; });
  let e = days.length - 1; if (e >= 0 && days[e].count === 0) e--;
  let s = e; while (s >= 0 && days[s].count > 0) s--; s++;
  return { best, cur: { len: e >= s ? e - s + 1 : 0, s, e } };
}

/* ---------- photo -> 40x40 grid ---------- */
function avatar() {
  const N = 40;
  return Array.from({ length: N * N }, (_, i) => {
    const x = i % N, y = (i / N) | 0;
    const head = ((x - 20) / 8.5) ** 2 + ((y - 15) / 10.5) ** 2;
    const shoulders = ((x - 20) / 18) ** 2 + ((y - 41) / 13) ** 2;
    if (head <= 1) return Math.min(1, Math.max(0, 0.78 - 0.45 * Math.min(1, Math.hypot(x - 17.5, y - 12) / 11)));
    if (Math.abs(x - 20) < 3.5 && y >= 24 && y <= 30) return 0.4;
    if (shoulders <= 1) return 0.55 - 0.2 * Math.min(1, Math.hypot(x - 20, y - 41) / 18);
    return null;
  });
}
let usedPlaceholder = false;
async function photoCells() {
  const N = 40, p = path.resolve(root, cfg.photo || 'profile/photo.jpg');
  if (!existsSync(p)) { usedPlaceholder = true; return avatar(); }
  const { data: buf } = await sharp(p).rotate().flatten({ background: '#ffffff' })
    .resize(N, N, { fit: 'cover', position: sharp.strategy.attention }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const px = Array.from({ length: N * N }, (_, i) => [buf[i * 3], buf[i * 3 + 1], buf[i * 3 + 2]]);
  const edge = [];
  for (let i = 0; i < N; i++) edge.push(px[i], px[(N - 1) * N + i], px[i * N], px[i * N + N - 1]);
  const med = (k) => edge.map((q) => q[k]).sort((a, b) => a - b)[edge.length >> 1];
  const bg = [med(0), med(1), med(2)];
  const dist = (q) => Math.hypot(q[0] - bg[0], q[1] - bg[1], q[2] - bg[2]) / 441.7;
  const lum = (q) => (0.2126 * q[0] + 0.7152 * q[1] + 0.0722 * q[2]) / 255;
  const fg = px.filter((q) => dist(q) >= 0.12).map(lum).sort((a, b) => a - b);
  const lo = fg[Math.floor(fg.length * 0.05)] ?? 0, hi = fg[Math.floor(fg.length * 0.95)] ?? 1;
  return px.map((q) => (dist(q) < 0.12 ? null : Math.min(1, Math.max(0, (lum(q) - lo) / Math.max(0.05, hi - lo)))));
}

/* ---------- the Card: one SVG with its own font, CSS and loop ---------- */
class Card {
  constructor(id, w, h, T, th, alt) {
    Object.assign(this, { id, w, h, T, th, alt, gl: 3 });
    this.o = [];
    this.u = { 400: new Set(' '), 700: new Set(' ') };
  }
  add(...s) { this.o.push(...s); return this; }
  // a square. fill: ramp level (0-4) or a colour. d: animation delay in seconds (null = static)
  sq(x, y, s, fill, d, r = 2, an = 'p') {
    const lvl = typeof fill === 'number';
    const cl = [lvl ? 'c' + fill : '', d != null ? an : ''].filter(Boolean).join(' ');
    return `<rect${cl ? ` class="${cl}"` : ''} x="${x}" y="${y}" width="${s}" height="${s}" rx="${r}"${lvl ? '' : ` fill="${fill}"`}${dl(d)}/>`;
  }
  tx(x, y, str, { s = 16, w = 400, f = this.th.text, a = 'start', d = null } = {}) {
    for (const ch of str) this.u[w].add(ch);
    return `<text x="${x}" y="${y}" font-size="${s}" font-weight="${w}" fill="${f}"${a !== 'start' ? ` text-anchor="${a}"` : ''}${d != null ? ' class="f"' : ''}${dl(d)}>${esc(str)}</text>`;
  }
  css() {
    const { T, th } = this, p = (s) => +((s / T) * 100).toFixed(3), c = p(T - 1.3), e = p(T - 0.6), g = this.gl;
    return `text{font-family:'JB',ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}${th.ramp.map((v, i) => `.c${i}{fill:${v}}`).join('')}.g{opacity:0}
.p,.f,.d,.fl,.g{animation:${T}s cubic-bezier(.2,.8,.3,1) infinite backwards;transform-box:fill-box;transform-origin:center}
.p{animation-name:pop}.f{animation-name:fade}.d{animation-name:drop}.fl{animation-name:flip}.g{animation-name:glint}
@keyframes pop{0%{opacity:0;transform:scale(.2)}${p(0.4)}%{opacity:1;transform:scale(1.15)}${p(0.65)}%,${c}%{opacity:1;transform:scale(1)}${e}%,100%{opacity:0;transform:scale(.2)}}
@keyframes fade{0%{opacity:0;transform:translateY(8px)}${p(0.5)}%,${c}%{opacity:1;transform:none}${e}%,100%{opacity:0;transform:translateY(-4px)}}
@keyframes drop{0%{opacity:0;transform:translateY(-80px)}${p(0.45)}%{opacity:1;transform:translateY(3px)}${p(0.6)}%,${c}%{opacity:1;transform:none}${e}%,100%{opacity:0;transform:scale(.4)}}
@keyframes flip{0%{opacity:0;transform:scaleX(0)}${p(0.55)}%,${c}%{opacity:1;transform:scaleX(1)}${e}%,100%{opacity:0;transform:scaleX(0)}}
@keyframes glint{0%,${p(g)}%{opacity:0}${p(g + 0.25)}%{opacity:.7}${p(g + 0.9)}%,100%{opacity:0}}
@media (prefers-reduced-motion:reduce){.p,.f,.d,.fl,.g{animation:none!important}}`;
  }
  async finalize() {
    let faces = '';
    for (const w of [400, 700]) {
      if (this.u[w].size < 2) continue;
      const f = await subset(w, [...this.u[w]].join(''));
      faces += `@font-face{font-family:'JB';font-weight:${w};src:url(data:font/woff2;base64,${f.toString('base64')}) format('woff2')}`;
    }
    const { th } = this;
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${this.w}" height="${this.h}" viewBox="0 0 ${this.w} ${this.h}" role="img" aria-label="${esc(this.alt)}"><title>${esc(this.alt)}</title><style>${faces}${this.css()}</style><rect x=".5" y=".5" width="${this.w - 1}" height="${this.h - 1}" rx="14" fill="${th.card}" stroke="${th.border}"/>${this.o.join('')}</svg>`;
  }
}

function title(c, t, sub) {
  c.add(c.sq(40, 31, 14, c.th.accent, 0.05, 3), c.tx(64, 44, t, { s: 22, w: 700, d: 0.1 }));
  if (sub) c.add(c.tx(64 + t.length * 13.2 + 14, 44, sub, { s: 15, f: c.th.muted, d: 0.2 }));
}
function sampleTag(c) {
  if (!SAMPLE) return;
  c.add(`<rect x="${c.w - 144}" y="26" width="104" height="24" rx="4" fill="none" stroke="${c.th.border}"/>`, c.tx(c.w - 92, 43, 'Sample data', { s: 13, f: c.th.muted, a: 'middle' }));
}
const ramp7 = (th) => Array.from({ length: 7 }, (_, i) => { const t = (i / 6) * 3, k = Math.min(2, Math.floor(t)); return mix(th.ramp[1 + k], th.ramp[2 + k], t - k); });

/* ---------- 1. header ---------- */
async function header(th) {
  const c = new Card('header', 1280, 420, 13, th, `${cfg.name}: ${cfg.role}. ${cfg.location}.`);
  c.gl = 2.9;
  const shades = ramp7(th), N = 40, P = 8, ox = 50, oy = 50;
  (await photoCells()).forEach((cell, i) => {
    const gx = i % N, gy = (i / N) | 0, x = ox + gx * P, y = oy + gy * P;
    if (cell == null) return c.add(c.sq(x, y, 7, 0, null, 1.6));
    const ink = th.mode === 'dark' ? cell : 1 - cell;
    c.add(c.sq(x, y, 7, shades[Math.round(ink * 6)], 0.1 + (Math.hypot(gx - 19.5, gy - 19.5) / 27.6) * 2.2, 1.6));
  });

  const gx0 = 430, gy0 = 84, GP = 16, COLS = 50;
  const name = cfg.shortName.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 8) || 'DEV';
  const start = Math.floor((COLS - (name.length * 6 - 1)) / 2), lit = new Set();
  [...name].forEach((ch, i) => PX[ch].forEach((row, y) => { for (let x = 0; x < 5; x++) if ((row >> (4 - x)) & 1) lit.add(`${start + i * 6 + x},${y}`); }));
  const r = rng(seedOf(name + 'grid'));
  for (let col = 0; col < COLS; col++) for (let row = 0; row < 7; row++) {
    const v = r(), lvl = v < 0.62 ? 0 : v < 0.93 ? 1 : 2;
    c.add(c.sq(gx0 + col * GP, gy0 + row * GP, 13, lvl, col * 0.012 + row * 0.01, 2.5));
  }
  const on = th.mode === 'dark' ? th.ramp[4] : th.ramp[3], glints = [];
  for (let col = 0; col < COLS; col++) for (let row = 0; row < 7; row++) {
    if (!lit.has(`${col},${row}`)) continue;
    const d = 1.6 + col * 0.05, x = gx0 + col * GP, y = gy0 + row * GP;
    c.add(c.sq(x, y, 13, on, d, 2.5));
    glints.push(`<rect class="g" x="${x}" y="${y}" width="13" height="13" rx="2.5" fill="#fff"${dl(d)}/>`);
  }
  c.add(...glints);

  c.add(c.tx(430, 56, `${cfg.name} / @${cfg.username}`, { s: 17, f: th.muted, d: 0.3 }));
  wrap(cfg.role, 50).slice(0, 2).forEach((l, i) => c.add(c.tx(430, 262 + i * 34, l, { s: 24, w: 700, d: 3.4 + i * 0.2 })));
  c.add(c.sq(430, 328, 14, th.accent, 3.9, 3), c.tx(454, 341, cfg.location, { s: 20, f: th.muted, d: 4 }));
  return c;
}

/* ---------- 2. about (git log --graph) ---------- */
function about(th) {
  const items = cfg.about, rowH = 58, y0 = 124, h = y0 + (items.length - 1) * rowH + 66;
  const c = new Card('about', 1280, h, 12, th, 'About me as a git log: ' + items.map((i) => i.message).join('; '));
  [3, 2, 1].forEach((lv, i) => c.add(c.sq(40 + i * 20, 32, 12, lv, 0.05 + i * 0.08, 3)));
  c.add(c.tx(130, 44, '$ git log --graph --oneline --decorate', { s: 17, f: th.muted, d: 0.2 }));
  const mx = 64;
  items.forEach((it, i) => {
    const y = y0 + i * rowH, t = 0.5 + i * 0.75;
    const hash = createHash('sha1').update(it.message).digest('hex').slice(0, 7);
    if (i < items.length - 1) {
      const from = y + 3, to = y + rowH - 19, n = Math.max(1, Math.floor((to - from) / 9));
      for (let k = 0; k < n; k++) c.add(c.sq(mx + 5, from + k * 9, 4, th.ramp[2], t + 0.3 + (k / n) * 0.45, 1));
    }
    c.add(c.sq(mx, y - 15, 14, th.accent, t, 3), c.tx(100, y, hash, { s: 20, w: 700, f: th.accent, d: t + 0.1 }));
    let tx = 196;
    if (i === 0) {
      c.add(`<g class="f"${dl(t + 0.15)}><rect x="196" y="${y - 20}" width="156" height="28" rx="5" fill="${th.ramp[1]}"/>${c.tx(274, y, '(HEAD -> main)', { s: 16, w: 700, a: 'middle' })}</g>`);
      tx = 368;
    }
    c.add(c.tx(tx, y, clip(it.message, Math.floor((1240 - it.date.length * 9.6 - 24 - tx) / 12)), { s: 20, d: t + 0.2 }), c.tx(1240, y, it.date, { s: 16, f: th.muted, a: 'end', d: t + 0.25 }));
  });
  return c;
}

/* ---------- 3. stack ---------- */
function stack(th) {
  const items = cfg.stack.slice(0, 16), cols = 8, T = 136, G = 16, rows = Math.ceil(items.length / cols);
  const c = new Card('stack', 1280, 84 + rows * T + (rows - 1) * G + 40, 12, th, 'Tech stack: ' + items.join(', '));
  title(c, 'Stack', `${items.length} tools`);
  items.forEach((n, i) => {
    const x = 40 + (i % cols) * (T + G), y = 84 + Math.floor(i / cols) * (T + G);
    c.add(`<g class="fl"${dl(0.3 + i * 0.16)}><rect x="${x}" y="${y}" width="${T}" height="${T}" rx="10" fill="${th.ramp[0]}" stroke="${th.border}"/>${icon(iconFor(n), x + T / 2 - 22, y + 26, 44, th.text)}${c.tx(x + T / 2, y + 112, n, { s: n.length > 11 ? 15 : 16, w: 700, a: 'middle' })}</g>`);
  });
  return c;
}

/* ---------- 4. stats ---------- */
function stats(th) {
  const c = new Card('stats', 630, 420, 11, th, 'Stats: ' + Object.entries(data.totals).filter(([k]) => k !== 'followers').map(([k, v]) => `${v} ${k}`).join(', '));
  title(c, 'Stats', 'log scale'); sampleTag(c);
  const t = data.totals, items = [['Commits', t.commits], ['PRs', t.prs], ['Issues', t.issues], ['Stars', t.stars], ['Repos', t.repos]];
  const mx = Math.max(...items.map((i) => i[1]), 1), B = 336, MAXR = 9;
  c.add(`<rect x="40" y="${B + 3}" width="550" height="2" fill="${th.border}"/>`);
  items.forEach(([lab, v], i) => {
    const cx = 95 + i * 110, t0 = 0.2 + i * 0.3;
    const rows = v > 0 ? Math.max(1, Math.round((Math.log10(v + 1) / Math.log10(mx + 1)) * MAXR)) : 0;
    for (let r = 0; r < rows; r++) {
      const lv = 1 + Math.min(3, Math.floor((r / MAXR) * 4)), y = B - (r + 1) * 25, d = t0 + r * 0.11;
      c.add(c.sq(cx - 24, y, 22, lv, d, 3, 'd'), c.sq(cx + 2, y, 22, lv, d + 0.03, 3, 'd'));
    }
    c.add(c.tx(cx, B - rows * 25 - 10, compact(v), { s: 22, w: 700, f: th.accent, a: 'middle', d: t0 + rows * 0.11 + 0.25 }), c.tx(cx, B + 30, lab, { s: 16, f: th.muted, a: 'middle', d: t0 }));
  });
  c.add(c.tx(40, 402, 'commits, PRs, issues: last 12 months. stars, repos: all time.', { s: 13, f: th.muted, d: 0.4 }));
  return c;
}

/* ---------- 5. languages ---------- */
function languages(th) {
  const total = data.languages.reduce((s, l) => s + l.size, 0) || 1;
  const top = data.languages.slice(0, 4), rest = data.languages.slice(4).reduce((s, l) => s + l.size, 0);
  const parts = top.map((l) => ({ name: l.name, size: l.size }));
  if (rest > 0) parts.push({ name: 'Other', size: rest, other: true });
  const raw = parts.map((p) => (p.size / total) * 100), sq = raw.map(Math.floor);
  let left = 100 - sq.reduce((a, b) => a + b, 0);
  raw.map((v, i) => [v - Math.floor(v), i]).sort((a, b) => b[0] - a[0]).slice(0, left).forEach(([, i]) => sq[i]++);
  const seq = sq.flatMap((n, i) => Array(n).fill(i));
  const colour = (i) => (parts[i].other ? th.border : th.ramp[4 - i]);
  const c = new Card('languages', 630, 420, 13, th, 'Languages: ' + parts.map((p, i) => `${p.name} ${raw[i].toFixed(1)}%`).join(', '));
  title(c, 'Languages', 'by code size'); sampleTag(c);
  seq.forEach((pi, k) => c.add(c.sq(40 + (k % 10) * 26, 96 + Math.floor(k / 10) * 26, 22, colour(pi), 0.3 + k * 0.025, 3)));
  parts.forEach((p, i) => {
    const y = 124 + i * 44, d = 0.5 + i * 0.4;
    c.add(c.sq(332, y - 15, 18, colour(i), d, 3), c.tx(360, y, clip(p.name, 13), { s: 18, w: 700, d }), c.tx(590, y, raw[i].toFixed(1) + '%', { s: 17, f: th.muted, a: 'end', d }));
  });
  return c;
}

/* ---------- 6. streak ---------- */
function streak(th) {
  const weeks = data.calendar.weeks, { best, cur } = streaks();
  const c = new Card('streak', 1280, 352, 14, th, `Contributions: ${fmt(data.calendar.total)} in the last year, current streak ${cur.len} days, longest streak ${best.len} days.`);
  title(c, 'Contributions', 'last 12 months'); sampleTag(c);
  const nz = days.map((d) => d.count).filter(Boolean).sort((a, b) => a - b);
  const q1 = nz[Math.floor(nz.length / 3)] ?? 1, q2 = nz[Math.floor((nz.length * 2) / 3)] ?? 1;
  const lv = (n) => (n === 0 ? 0 : n <= q1 ? 1 : n <= q2 ? 2 : 3);
  const gx = 40, gy = 130, P = 15, pos = new Map();
  let prevM = -1, lastL = -9;
  weeks.forEach((wk, wi) => {
    const m = new Date(wk[0].date + 'T00:00:00Z').getUTCMonth();
    if (m !== prevM) {
      if (wi - lastL >= 3) { c.add(c.tx(gx + wi * P, gy - 10, new Date(wk[0].date + 'T00:00:00Z').toLocaleString('en-US', { month: 'short', timeZone: 'UTC' }), { s: 14, f: th.muted, d: wi * 0.025 })); lastL = wi; }
      prevM = m;
    }
    wk.forEach((day) => {
      const dow = new Date(day.date + 'T00:00:00Z').getUTCDay(), x = gx + wi * P, y = gy + dow * P;
      pos.set(day.date, [x, y]);
      c.add(c.sq(x, y, 12, lv(day.count), wi * 0.025 + dow * 0.02, 2.5));
    });
  });
  const per = Math.min(0.1, 3.6 / Math.max(1, best.len));
  for (let i = best.s; i <= best.e; i++) { const [x, y] = pos.get(days[i].date); c.add(c.sq(x, y, 12, th.ramp[4], 2.4 + (i - best.s) * per, 2.5)); }
  const ly = gy + 7 * P + 24;
  c.add(c.tx(gx, ly + 11, 'Less', { s: 14, f: th.muted, d: 0.5 }));
  [0, 1, 2, 3].forEach((l, i) => c.add(c.sq(gx + 46 + i * 18, ly, 12, l, 0.5 + i * 0.05, 2.5)));
  c.add(c.tx(gx + 46 + 4 * 18 + 6, ly + 11, 'More', { s: 14, f: th.muted, d: 0.6 }), c.sq(gx + 200, ly, 12, th.ramp[4], 0.7, 2.5), c.tx(gx + 220, ly + 11, 'Longest streak', { s: 14, f: th.muted, d: 0.7 }));
  c.add(`<rect x="878" y="84" width="1" height="244" fill="${th.border}"/>`);
  const unit = (n) => `${fmt(n)} ${n === 1 ? 'day' : 'days'}`;
  const range = (a, b) => `${dfmt(days[a].date)} - ${dfmt(days[b].date)}`;
  [['Total contributions', fmt(data.calendar.total), range(0, days.length - 1)],
   ['Current streak', unit(cur.len), cur.len ? range(cur.s, cur.e) : 'No active streak'],
   ['Longest streak', unit(best.len), best.len ? range(best.s, best.e) : 'No streak yet']].forEach(([l, v, r], k) => {
    const y = 96 + k * 90, d = 0.8 + k * 0.3;
    c.add(c.tx(910, y, l, { s: 16, f: th.muted, d }), c.tx(910, y + 38, v, { s: 36, w: 700, f: th.accent, d: d + 0.1 }), c.tx(910, y + 60, r, { s: 14, f: th.muted, d: d + 0.2 }));
  });
  return c;
}

/* ---------- 7. projects ---------- */
function projectsTitle(th) {
  const c = new Card('projects-title', 1280, 120, 10, th, 'Projects');
  c.add(c.tx(40, 52, '$ ls ~/projects', { s: 17, f: th.muted, d: 0.1 }), c.tx(40, 94, 'Projects', { s: 34, w: 700, d: 0.3 }));
  const r = rng(5);
  for (let col = 0; col < 36; col++) for (let row = 0; row < 5; row++) {
    const v = r();
    c.add(c.sq(1240 - 573 + col * 16, 24 + row * 16, 13, v < 0.45 ? 0 : 1 + Math.floor(r() * 3), col * 0.04 + row * 0.02, 2.5));
  }
  return c;
}
function project(th, i) {
  const p = cfg.projects[i], c = new Card(`project-${i + 1}`, 630, 250, 11, th, `${p.name}: ${p.description} (${p.language})`);
  const d0 = i * 0.2, r = rng(seedOf(p.name));
  c.add(c.sq(40, 40, 16, th.accent, d0, 3), c.tx(66, 56, clip(p.name, 22), { s: 25, w: 700, d: d0 + 0.1 }));
  for (let col = 0; col < 8; col++) for (let row = 0; row < 3; row++) { const v = r(); c.add(c.sq(503 + col * 11, 38 + row * 11, 8, v < 0.35 ? 0 : 1 + Math.floor(r() * 3), d0 + col * 0.04 + row * 0.03, 2)); }
  wrap(p.description, 50).slice(0, 3).forEach((l, k) => c.add(c.tx(40, 98 + k * 26, l, { s: 18, f: th.muted, d: d0 + 0.3 + k * 0.1 })));
  let x = 40;
  p.tags.slice(0, 3).forEach((t, k) => {
    const w = t.length * 9 + 24;
    c.add(`<g class="f"${dl(d0 + 0.7 + k * 0.1)}><rect x="${x}" y="172" width="${w}" height="28" rx="5" fill="${th.ramp[0]}" stroke="${th.border}"/>${c.tx(x + w / 2, 192, t, { s: 15, a: 'middle' })}</g>`);
    x += w + 10;
  });
  c.add(c.sq(40, 212, 12, th.accent, d0 + 0.9, 2), c.tx(60, 223, p.language, { s: 16, w: 700, d: d0 + 0.95 }));
  return c;
}

/* ---------- 8. links ---------- */
function link(th, i) {
  const L = cfg.links[i], c = new Card(`link-${i + 1}`, 240, 72, 10, th, `${L.label}: ${L.handle}`), d = i * 0.15;
  c.add(`<g class="p"${dl(d)}><rect x="12" y="14" width="44" height="44" rx="6" fill="${th.ramp[0]}" stroke="${th.border}"/>${icon(iconFor(L.icon || L.label), 22, 24, 24, th.accent)}</g>`);
  c.add(c.tx(68, 35, L.label, { s: 17, w: 700, d: d + 0.15 }), c.tx(68, 54, clip(L.handle, 18), { s: 12, f: th.muted, d: d + 0.25 }));
  [1, 2, 3].forEach((l, k) => c.add(c.sq(208 + k * 11, 32, 8, l, d + 0.3 + k * 0.1, 2)));
  return c;
}

/* ---------- 9. footer ---------- */
function footer(th) {
  const c = new Card('footer', 1280, 160, 10, th, 'git push origin main: Everything up-to-date');
  c.add(c.tx(40, 56, '$ git push origin main', { s: 24, d: 0.1 }));
  const n = 60;
  for (let k = 0; k < n; k++) {
    c.add(c.sq(40 + k * 20, 82, 14, 0, null, 3), c.sq(40 + k * 20, 82, 14, 1 + Math.min(3, Math.floor((k / n) * 4)), 0.6 + k * 0.04, 3));
  }
  c.add(c.tx(40, 140, 'Everything up-to-date', { s: 24, w: 700, f: th.accent, d: 3.4 }));
  return c;
}

/* ---------- build everything ---------- */
async function check(id, svg) {
  const bare = svg.replace(/base64,[A-Za-z0-9+/=]+/g, '');
  if (/<script|\son\w+=|<image|<foreignObject|@import|url\((?!data:)|href=/.test(bare)) throw new Error(`${id}: contains something GitHub would block`);
  if (/NaN|undefined|\[object/.test(bare)) throw new Error(`${id}: bad value in output`);
  await sharp(Buffer.from(svg)).metadata(); // fails on invalid SVG
}

const cardsDir = path.join(here, 'cards');
await mkdir(cardsDir, { recursive: true });
let total = 0, count = 0;
for (const mode of ['light', 'dark']) {
  const base = cfg.colors[mode], th = { ...base, mode, accent: mode === 'dark' ? base.ramp[4] : base.ramp[3] };
  const cards = [await header(th), about(th), stack(th), stats(th), languages(th), streak(th), projectsTitle(th),
    ...cfg.projects.slice(0, 4).map((_, i) => project(th, i)), ...cfg.links.slice(0, 4).map((_, i) => link(th, i)), footer(th)];
  for (const c of cards) {
    const svg = await c.finalize();
    await check(`${c.id}-${mode}`, svg);
    await writeFile(path.join(cardsDir, `${c.id}-${mode}.svg`), svg);
    total += svg.length;
    count++;
  }
}

/* ---------- README.md ---------- */
const pic = (id, alt, w, href) => {
  const img = `<picture><source media="(prefers-color-scheme: dark)" srcset="profile/cards/${id}-dark.svg"><img src="profile/cards/${id}-light.svg" alt="${esc(alt)}" width="${w}"></picture>`;
  return href ? `<a href="${esc(href)}">${img}</a>` : img;
};
const L = (id, alt) => pic(id, alt, '100%');
const readme = `<p align="center">
${L('header', `${cfg.name}, ${cfg.role}, ${cfg.location}`)}
${L('about', 'About me, written as a git log')}
${L('stack', 'Tech stack: ' + cfg.stack.join(', '))}
</p>
<p align="center">
${pic('stats', 'GitHub stats: commits, pull requests, issues, stars and repositories', '49%')}
${pic('languages', 'Most used languages', '49%')}
</p>
<p align="center">
${L('streak', 'Contribution graph and streaks')}
${L('projects-title', 'Projects')}
</p>
<p align="center">
${cfg.projects.slice(0, 4).map((p, i) => pic(`project-${i + 1}`, `${p.name}: ${p.description}`, '49%', p.url)).join('\n')}
</p>
<p align="center">
${cfg.links.slice(0, 4).map((l, i) => pic(`link-${i + 1}`, `${l.label}: ${l.handle}`, '23%', l.url)).join('\n')}
</p>
<p align="center">
${L('footer', 'git push origin main: Everything up-to-date')}
</p>
`;
await writeFile(path.join(root, 'README.md'), readme);
console.log(`Rendered ${count} SVG cards (light + dark, ${(total / 1024).toFixed(0)} KB). ${SAMPLE ? 'Using SAMPLE data.' : 'Using fetched data.'}${usedPlaceholder ? ' No photo found at ' + (cfg.photo || 'profile/photo.jpg') + ': used a placeholder avatar.' : ''}`);

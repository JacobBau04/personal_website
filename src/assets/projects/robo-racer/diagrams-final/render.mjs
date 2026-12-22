// Renders every .mmd in this folder to a theme-aware .svg next to it.
// Usage (from this folder):  node render.mjs
// Needs @mermaid-js/mermaid-cli (npx downloads it: set MMDC="npx -y @mermaid-js/mermaid-cli") and a local Chrome or Edge.
// Mermaid draws with placeholder colors (mermaid-config.json); this script swaps them for the
// site's CSS variables, so the inline SVG follows the light/dark theme.
//
// Group titles: each group in the .mmd has an empty Mermaid title (" ") and a text-only node "<GroupId>T" of class
// groupTitle, linked invisibly to the group's top node, so the layout keeps room for it. Here that node is redrawn as a
// larger bold title, centered at the top of its group (centerGroupTitles below). Arrows keep Mermaid's routing.
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join, resolve } from 'node:path';
import { tmpdir } from 'node:os';

const here = dirname(fileURLToPath(import.meta.url));
const browser = [
    process.env.CHROME_PATH,
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome'
].find((p) => p && existsSync(p));
const font = pathToFileURL(resolve(here, '../../../../../node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2')).href;
const css = join(tmpdir(), 'mmd-font.css');
writeFileSync(css, `@font-face { font-family: 'Inter Variable'; font-weight: 100 900; src: url('${font}') format('woff2'); }`);
const pptr = join(tmpdir(), 'mmd-puppeteer.json');
writeFileSync(pptr, JSON.stringify({ executablePath: browser, headless: 'shell' }));

const swaps = {
    '#a1a1a1': 'var(--bg-muted)', // node fill
    '#b2b2b2': 'var(--border-main)', // borders and lines
    '#c3c3c3': 'var(--text-main)', // text
    '#d4d4d4': 'var(--diagram-group)' // subgraph fill: light blue / dark blue, defined in src/styles/global.css
};

const TITLE_FONT = 22.5; // group titles: 1.5 x the diagrams' 15px text
const TITLE_TOP = 30; // distance from the group's top edge to the title's center [px]
const f2 = (v) => +v.toFixed(2);

// Group titles: each title node is redrawn as a larger bold title, centered at the top of its group.
function centerGroupTitles(svg, file) {
    const svgId = svg.match(/<svg id="([^"]+)"/)[1];
    const clusters = new Map();
    for (const m of svg.matchAll(/<g class="cluster" id="([^"]+)"[^>]*><rect style="[^"]*" x="(-?[\d.]+)" y="(-?[\d.]+)" width="([\d.]+)" height="([\d.]+)"/g)) {
        clusters.set(m[1], { x: +m[2], y: +m[3], w: +m[4], h: +m[5] });
    }
    return svg.replace(/<g class="node default groupTitle" id="([^"]+)"[^>]*transform="translate\((-?[\d.]+), (-?[\d.]+)\)">.*?<p>(.*?)<\/p>.*?<\/foreignObject><\/g><\/g>/g, (whole, id, lx, ly, text) => {
        const group = id.match(/-flowchart-(.+)T-\d+$/)[1];
        const c = clusters.get(`${svgId}-${group}`);
        if (!c) throw new Error(`${file}: no group ${group} for title ${id}`);
        return `<g class="node default groupTitle" id="${id}" transform="translate(${f2(c.x + c.w / 2)}, ${f2(c.y + TITLE_TOP)})"><text text-anchor="middle" dominant-baseline="central" style="font-size:${TITLE_FONT}px;font-weight:bold;fill:var(--text-main)">${text}</text></g>`;
    });
}

for (const file of readdirSync(here).filter((f) => f.endsWith('.mmd'))) {
    const out = join(here, file.replace(/\.mmd$/, '.svg'));
    const mmdc = process.env.MMDC ?? 'mmdc';
    execFileSync(mmdc, ['-i', join(here, file), '-o', out, '-c', join(here, 'mermaid-config.json'), '-C', css, '-p', pptr, '-b', 'transparent', '-I', file.replace(/.mmd$/, '')], { stdio: 'inherit', shell: process.platform === 'win32' });
    let svg = readFileSync(out, 'utf8');
    svg = centerGroupTitles(svg, file);
    for (const [from, to] of Object.entries(swaps)) svg = svg.replaceAll(new RegExp(from, 'gi'), to);
    svg = svg.replace(/<style>@font-face[^<]*<\/style>/, '');
    writeFileSync(out, svg);
    const left = [...new Set(svg.match(/#[0-9a-f]{6}\b|#[0-9a-f]{3}\b|rgb\([^)]*\)|hsl\([^)]*\)/gi) ?? [])];
    console.log(`${file} -> ${out.split(/[\/]/).pop()}${left.length ? '  (other colors left: ' + left.join(' ') + ')' : ''}`);
}

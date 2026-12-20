// The "Equal people, unequal land" showcase, built with Plotlay's own engine without a browser. Four quarters of equal
// population (core/equalsplit.js, what the app's Analyse card "Four quarters of equal population" and the connector's
// equal_quarters run) at two scales:
//   Australia  every SA2 of the mainland and Tasmania from the built-in ABS boundaries, with the ABS estimated resident
//              population at 30 June 2025 from the built-in public data (au-abs-erp), split into four quarters of equal
//              people by two lines at right angles; the capital cities as a compass from G, the centre of the land
//   Adelaide   every SA1 of Greater Adelaide from the built-in boundaries, with its 2021 Census usual residents (the ABS
//              Mesh Block Counts added up to each SA1), split the same way
// and a check of the national split on the ABS 1 km population grid 2025 (no example layer: the numbers only).
//   example   templates/equal-people-unequal-land/: the project (both layers, both quarters layers, the capitals table,
//             the compass chart and the map pictures in Analysis) and its tables
//   numbers   <build>/numbers.json: every figure the page, the video and the post use, from the runs
//   stills    <build>/stills/: the page's map pictures and the compass chart (16:9 and 1:1)
//   frames    <build>/frames-<WxH>/: the video's pictures as the map picture draws them, plan.json
// Pictures are core/mapchart.js map pictures and core/chart.js charts made PNGs by resvg
// (supabase/functions/mcp/chartpng.ts), as the connector draws them.
//   node scripts/datalayers/equal-people-unequal-land.mjs <build dir> [--steps example,numbers,stills,frames]
// The build dir holds raw/mesh_blocks.csv (the ABS 2021 Census Mesh Block Counts with a point inside each block, as in
// the australia-in-points repository) and raw/grid/apgr25_1_0_0.tif (the ABS Australian population grid 2025).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import pc from 'polygon-clipping';
import * as B from '../../src/core/boundaries.js';
import * as PD from '../../src/core/publicdata.js';
import * as J from '../../src/core/datajoin.js';
import * as D from '../../src/core/datalayers.js';
import * as S from '../../src/core/datastyle.js';
import * as DM from '../../src/core/datamaps.js';
import * as MC from '../../src/core/mapchart.js';
import * as CH from '../../src/core/charts.js';
import * as CD from '../../src/core/chartdata.js';
import * as C from '../../src/core/chart.js';
import * as TB from '../../src/core/tables.js';
import * as T from '../../src/core/geotiff.js';
import * as EQ from '../../src/core/equalsplit.js';
import * as VW from '../../src/core/views.js';
import * as VB from '../../src/core/basemapsvg.js';
import { gcBearing, gcKm } from '../../src/core/greatcircle.js';
import { newProject, frameOf } from '../../src/core/agent.js';
import { useLocal, svgToPng, RESVG_WASM, CHART_FONTS } from '../../supabase/functions/mcp/chartpng.ts';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const BUILD = path.resolve(process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : 'tests/out/equal-people-unequal-land');
const STEPS = arg('--steps', 'example,numbers,stills,frames').split(',');
const SLUG = 'equal-people-unequal-land';
const CACHE = path.join(BUILD, 'data/.cache');
fs.mkdirSync(CACHE, { recursive: true });

// ── reads, each kept on disk by its address and range ──
const cachedFetch = async (url, init = {}) => {
    const range = init.headers?.Range || '';
    const f = path.join(CACHE, crypto.createHash('sha1').update(`${url}|${range}`).digest('hex'));
    if (fs.existsSync(f)) return new Response(fs.readFileSync(f), { status: range ? 206 : 200, headers: { 'content-range': fs.existsSync(f + '.cr') ? fs.readFileSync(f + '.cr', 'utf8') : '' } });
    let r;
    for (let k = 0; ; k++) { try { r = await fetch(url, { ...init, signal: AbortSignal.timeout(60000) }); break; } catch (e) { if (k >= 3) throw e; await new Promise((ok) => setTimeout(ok, 1000 * (k + 1))); } }
    if (!r.ok) throw new Error(`${url}: ${r.status}`);
    const b = Buffer.from(await r.arrayBuffer());
    fs.writeFileSync(f, b); fs.writeFileSync(f + '.cr', r.headers.get('content-range') || '');
    return new Response(b, { status: r.status, headers: { 'content-range': r.headers.get('content-range') || '' } });
};
const io = {
    async range(url, s, e) { const r = await cachedFetch(url, { headers: { Range: `bytes=${s}-${e - 1}` } }); return new Uint8Array(await r.arrayBuffer()); },
    async text(url) { return (await cachedFetch(url)).text(); },
    async json(url) { return (await cachedFetch(url)).json(); },
    async index(id) { return JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/boundaries/v1', `${id}.json`), 'utf8')); },
};
const E = { datalayers: D, datastyle: S, datajoin: J, datamaps: DM, frameOf };

// ── 1. the project ──
const manifest = await io.json(B.BOUNDARY_BASE + 'manifest.json');
const pdm = await io.json(PD.MANIFEST_URL);
const p = newProject({ name: 'Equal people, unequal land', lat: -27, lng: 134 });
const tables = {};

// Australia: the SA2s with their people at 30 June 2025
const planAU = await B.planBoundaries({ manifest, country: 'AU', level: 'sa2', extent: { all: true }, io });
const gotAU = await B.loadBoundaries(planAU, { io });
const madeAU = B.addBoundaries(p, { set: planAU.set, features: gotAU.features, manifest, name: 'Australia by SA2' });
const au = D.findDataLayer(p, madeAU.layer_id);
// (the mainland and Tasmania with their islands: the external territories and Lord Howe Island out to sea are left out)
{
    const f = frameOf(p), far = new Set();
    for (const a of D.shapesOf(p, au)) { const g = D.shapeGeomM(a, f); const ll = g.ring?.length ? f.fromM(D.ringCentroid(g.ring)) : null; if (ll && (ll[1] < 112.5 || ll[1] > 154.5 || ll[0] < -44.5)) far.add(a.id); }
    p.annotations = p.annotations.filter((a) => !far.has(a.id));
}
const erp = PD.findPublic(pdm, 'au-abs-erp'), erpLv = PD.levelFor(erp, { set: 'au-asgs3-sa2' });
const erpTable = PD.publicTable(pdm, erp, erpLv, await io.text(PD.fileOf(erp, erpLv).url), { fields: ['population', 'density'] });
const ERP_BLOB = 'bl_equalpeopleerpsa2';
PD.linkPublic(p, { manifest: pdm, dataset: erp, layer: au.id, table: erpTable, blob: ERP_BLOB, fields: ['population', 'density'] });
tables[au.datasets[0].id] = erpTable;

// Adelaide: the SA1s of Greater Adelaide with their 2021 Census usual residents
const planAD = await B.planBoundaries({ manifest, country: 'AU', level: 'sa1', extent: { within: { level: 'gccsa', name: 'Greater Adelaide' } }, io });
const gotAD = await B.loadBoundaries(planAD, { io });
const madeAD = B.addBoundaries(p, { set: planAD.set, features: gotAD.features, manifest, name: 'Greater Adelaide by SA1' });
const ad = D.findDataLayer(p, madeAD.layer_id);
// each mesh block's people to the SA1 its point stands in
function inRing(x, y, r) { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [xi, yi] = r[i], [xj, yj] = r[j]; if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c; } return c; }
const sa1People = (() => {
    const f = frameOf(p), polys = [];
    for (const a of D.shapesOf(p, ad)) {
        const g = D.shapeGeomM(a, f); if (!g.ring?.length) continue;
        const xs = g.ring.map((q) => q[0]), ys = g.ring.map((q) => q[1]);
        polys.push({ key: a.data.key, ring: g.ring, holes: g.holes || [], box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] });
    }
    const out = new Map(polys.map((q) => [q.key, 0]));
    const lines = fs.readFileSync(path.join(BUILD, 'raw/mesh_blocks.csv'), 'utf8').split('\n');
    const head = lines[0].split(','), I = (n) => head.indexOf(n);
    let placed = 0, left = 0, blocks = 0;
    for (const l of lines.slice(1)) {
        if (!l) continue;
        const r = l.match(/("[^"]*"|[^,]*)(,|$)/g).map((x) => x.replace(/,$/, '').replace(/^"|"$/g, ''));
        if (r[I('state')] !== 'SA') continue;
        const people = +r[I('persons')]; if (!(people > 0)) continue;
        const [x, y] = f.toM([+r[I('lat')], +r[I('lng')]]);
        const hit = polys.find((q) => x >= q.box[0] && x <= q.box[2] && y >= q.box[1] && y <= q.box[3] && inRing(x, y, q.ring) && !q.holes.some((h) => inRing(x, y, h)));
        if (hit) { out.set(hit.key, out.get(hit.key) + people); placed += people; blocks++; } else left += people;
    }
    return { by: out, placed, blocks };
})();
const sa1Table = { name: 'People in each SA1, 2021 Census', columns: [{ name: 'code', type: 'text', label: 'SA1 code' }, { name: 'people', type: 'number', label: 'People (2021 Census usual residents)' }], rows: [...sa1People.by].map(([k, v]) => [k, v]) };
const SA1_BLOB = 'bl_equalpeoplesa1census';
const sa1Link = J.linkDataset(p, { layer: ad.id, table: sa1Table, blob: SA1_BLOB, name: sa1Table.name, key: 'code', form: 'wide', values: ['people'] });
tables[sa1Link.dataset.id] = sa1Table;

// the capitals: people in each Greater Capital City at 30 June 2025 (the built-in ERP at GCCSA), placed at each city's centre
const CITY = { 'Greater Sydney': ['Sydney', -33.8688, 151.2093], 'Greater Melbourne': ['Melbourne', -37.8136, 144.9631], 'Greater Brisbane': ['Brisbane', -27.4698, 153.0251], 'Greater Perth': ['Perth', -31.9523, 115.8613], 'Greater Adelaide': ['Adelaide', -34.9285, 138.6007], 'Australian Capital Territory': ['Canberra', -35.2809, 149.13], 'Greater Hobart': ['Hobart', -42.8821, 147.3272], 'Greater Darwin': ['Darwin', -12.4634, 130.8456] };
const gLv = PD.levelFor(erp, { set: 'au-asgs3-gccsa' });
const gTable = PD.publicTable(pdm, erp, gLv, await io.text(PD.fileOf(erp, gLv).url), { fields: ['population'] });
const capRows = gTable.rows.filter((r) => CITY[r[1]]).map((r) => [CITY[r[1]][0], r[gTable.columns.findIndex((c) => c.name === 'population')], CITY[r[1]][1], CITY[r[1]][2]]).sort((a, b) => b[1] - a[1]);
if (capRows.length !== 8) throw new Error(`capitals: ${capRows.length}`);
const capTable = { v: 1, name: 'People in each capital city, 30 June 2025', columns: [{ name: 'City', type: 'text' }, { name: 'People', type: 'number' }, { name: 'Latitude', type: 'number' }, { name: 'Longitude', type: 'number' }], rows: capRows };

// the capitals as points of their own layer, named on the map (made before the quarters, so the quarters' names keep
// clear of theirs: core/equalsplit.js labelPlaces)
function pointsLayer(name, prefix, rows) {
    const dl = D.createDataLayer(p, { name, prefix, digits: 1 }), f = frameOf(p);
    D.addDataShapes(p, { layer: dl.id, order: 'as-is', shapes: rows.map(([key, lat, lng, props = {}]) => ({ point: f.toM([lat, lng]), key, props: { kind: 'Place', ...props } })) });
    // (a place on the coast named out to sea: labelSide, as the map and map pictures read it)
    const sides = Object.fromEntries(rows.filter((r) => r[4]).map((r) => [r[0], r[4]]));
    for (const a of p.annotations) if (a.data?.layer === dl.id && sides[a.data.key]) a.data.labelSide = sides[a.data.key];
    S.setDataStyle(p, { layer: dl.id, by: 'field:kind', palette: 'custom', custom: { type: 'cat', colours: ['#ffffff', '#ffffff'] }, labels: 'key', pointSize: 5 }, tables);
    return dl;
}
const caps = pointsLayer('Capital cities', 'C', capRows.map(([city, people, lat, lng]) => [city, lat, lng, { people }, city === 'Perth' || city === 'Brisbane' ? 'left' : null]));
const towns = pointsLayer('East coast cities', 'T', [['Newcastle', -32.9283, 151.7817], ['Wollongong', -34.4278, 150.8931]]);
// (places well inside their quarters, so no name sits on a line; the city centre is left off: Q stands 3 km from it)
const ADL_PLACES = [['Glenelg', -34.9799, 138.5163, {}, 'left'], ['Port Adelaide', -34.8477, 138.5016, {}, 'left'], ['Salisbury', -34.7583, 138.6417, {}, 'left'], ['Modbury', -34.8333, 138.6833], ['Lobethal', -34.9036, 138.8742], ['Mount Barker', -35.0667, 138.8597], ['McLaren Vale', -35.2190, 138.5440], ['Noarlunga', -35.1397, 138.4950, {}, 'left']];
const places = pointsLayer('Adelaide places', 'A', ADL_PLACES);

// ── 2. the quarters ──
const resAU = EQ.quartersOf(p, { layer: au.id, value: 'population' }, tables, pc);
const qAU = EQ.addQuartersLayer(p, resAU, { name: 'Australia: four quarters of equal people' });
const resAD = EQ.quartersOf(p, { layer: ad.id, value: 'people' }, tables, pc);
const qAD = EQ.addQuartersLayer(p, resAD, { name: 'Greater Adelaide: four quarters of equal people' });
console.log('Australia:', resAU.words);
console.log('Adelaide:', resAD.words);
console.log(`mesh blocks: ${sa1People.blocks} placed, ${sa1People.placed} people in ${sa1People.by.size} SA1s`);

// ── 3. the check on the ABS 1 km population grid 2025 (GDA94 Australian Albers, EPSG:3577) ──
// every populated cell's centre a point with its people, the same land (the SA2s' union) and the same engine
// (equalQuarters, which quartersOf calls) on the same equal-area plane
function albersInverse([x, y]) {
    const a = 6378137, f = 1 / 298.257222101, e2 = 2 * f - f * f, e = Math.sqrt(e2), rad = Math.PI / 180;
    const p1 = -18 * rad, p2 = -36 * rad, p0 = 0, l0 = 132 * rad;
    const m = (p) => Math.cos(p) / Math.sqrt(1 - e2 * Math.sin(p) ** 2);
    const q = (p) => { const s = Math.sin(p); return (1 - e2) * (s / (1 - e2 * s * s) - (1 / (2 * e)) * Math.log((1 - e * s) / (1 + e * s))); };
    const m1 = m(p1), m2 = m(p2), q0 = q(p0), q1 = q(p1), q2 = q(p2);
    const n = (m1 * m1 - m2 * m2) / (q2 - q1), Cc = m1 * m1 + n * q1, r0 = (a * Math.sqrt(Cc - n * q0)) / n;
    // (south of the equator n is negative: x, y and rho0 change sign in the angle, Snyder 1987, p. 101)
    const rho = Math.hypot(x, r0 - y), th = n < 0 ? Math.atan2(-x, -(r0 - y)) : Math.atan2(x, r0 - y), qq = (Cc - (rho * n / a) ** 2) / n;
    let phi = Math.asin(qq / 2);
    for (let i = 0; i < 12; i++) { const s = Math.sin(phi), d = ((1 - e2 * s * s) ** 2 / (2 * Math.cos(phi))) * (qq / (1 - e2) - s / (1 - e2 * s * s) + (1 / (2 * e)) * Math.log((1 - e * s) / (1 + e * s))); phi += d; if (Math.abs(d) < 1e-12) break; }
    return [phi / rad, (l0 + th / n) / rad];
}
async function gridCheck() {
    const r = await T.readGeoTiff(new Uint8Array(fs.readFileSync(path.join(BUILD, 'raw/grid/apgr25_1_0_0.tif'))));
    const [x0, dx, , y0, , dy] = r.gt;
    const pts = [];
    let total = 0, cells = 0;
    for (let j = 0; j < r.height; j++) for (let i = 0; i < r.width; i++) {
        const v = r.data[j * r.width + i];
        if (!(v > 0)) continue;
        const [lat, lng] = albersInverse([x0 + (i + 0.5) * dx, y0 + (j + 0.5) * dy]);
        total += v; cells++;
        if (lng < 112.5 || lng > 154.5 || lat < -44.5) continue;
        pts.push([lat, lng, v]);
    }
    // the same plane as the SA2 run: centred on the middle of the places, the land the SA2s' union
    let la0 = Infinity, la1 = -Infinity, ln0 = Infinity, ln1 = -Infinity;
    for (const [lat, lng] of pts) { la0 = Math.min(la0, lat); la1 = Math.max(la1, lat); ln0 = Math.min(ln0, lng); ln1 = Math.max(ln1, lng); }
    const P = EQ.equalArea((la0 + la1) / 2, (ln0 + ln1) / 2);
    const f = frameOf(p);
    const rings = D.shapesOf(p, au).filter((a) => a.type === 'polygon').map((a) => { const g = D.shapeGeomM(a, f); return [g.ring, ...(g.holes || [])].map((rg) => rg.map((m) => P.fwd(f.fromM(m)))); });
    const outline = EQ.unionAll(pc, rings);
    const res = EQ.equalQuarters({ points: pts.map(([lat, lng, w]) => [...P.fwd([lat, lng]), w]), outline, pc, toLL: P.inv });
    return { cells, cells_used: pts.length, people: Math.round(total), people_used: Math.round(pts.reduce((s, q) => s + q[2], 0)), quarters: res.quarters.map((q) => ({ key: q.key, side: q.side, share_pct: q.weight_pct, area_km2: q.area_km2, area_pct: q.area_pct })), ratio: res.ratio, dev_pct: res.dev_pct, angle: res.theta, distances: res.distances, Q: res.Q.length ? P.inv(res.Q).map((v) => +v.toFixed(4)) : null };
}

// ── the figures ──
const side = (res, s) => res.quarters.find((q) => q.side === s);
const byArea = (res) => [...res.quarters].sort((a, b) => a.area_km2 - b.area_km2);
function capitalsFrom(res) {
    const G = res.G_ll;
    return capRows.map(([city, people, lat, lng]) => ({ city, people, bearing: +gcBearing([G.lat, G.lng], [lat, lng]).toFixed(1), km: Math.round(gcKm([G.lat, G.lng], [lat, lng])), quarter: null }));
}
// the quarter a place stands in, by the sides of the two lines from Q in the plane
function quarterAt(res, lat, lng) {
    const xy = res.toPlane(frameOf(p).toM([lat, lng]));
    for (const q of res.quarters) for (const poly of q.polys) { const r = poly[0]; if (inRing(xy[0], xy[1], r)) return q.key; }
    return null;
}
// the people by their bearing from G: each SA2 at the middle of its largest part, its ERP counted once
function fromG(res) {
    const G = res.G_ll, ds = au.datasets[0], vals = J.shapeValues(p, au, ds, tables[ds.id], { column: 'population', agg: 'last' });
    const f = frameOf(p), big = new Map();
    for (const a of D.shapesOf(p, au)) { const r = a.coords[0], ar = Math.abs(D.ringArea(r.map(f.toM))); if (!big.has(a.data.key) || big.get(a.data.key).ar < ar) big.set(a.data.key, { ar, r }); }
    const by = { 'north-east': 0, 'south-east': 0, 'south-west': 0, 'north-west': 0 }; let all = 0;
    for (const [key, { r }] of big) {
        const v = +vals.get(key) || 0; if (!v) continue;
        const c = r.reduce((s, [la, ln]) => [s[0] + la / r.length, s[1] + ln / r.length], [0, 0]), b = gcBearing([G.lat, G.lng], c);
        by[b < 90 ? 'north-east' : b < 180 ? 'south-east' : b < 270 ? 'south-west' : 'north-west'] += v; all += v;
    }
    return Object.fromEntries(Object.entries(by).map(([k, v]) => [k, +(100 * v / all).toFixed(1)]));
}
function placesOf(res, names) { return Object.fromEntries(names.map(([n, lat, lng]) => [n, quarterAt(res, lat, lng)])); }
async function numbers() {
    const sum = (res) => EQ.summaryOf(res);
    const caps = capitalsFrom(resAU).map((c) => ({ ...c, quarter: quarterAt(resAU, capRows.find((r) => r[0] === c.city)[2], capRows.find((r) => r[0] === c.city)[3]) }));
    const grid = await gridCheck();
    const a = byArea(resAU), d = byArea(resAD);
    return {
        australia: { ...sum(resAU), smallest: { key: a[0].key, side: a[0].side, area_pct: a[0].area_pct, area_km2: a[0].area_km2 }, largest: { key: a[3].key, side: a[3].side, area_pct: a[3].area_pct, area_km2: a[3].area_km2 }, areas: new Set(D.shapesOf(p, au).map((a) => a.data.key)).size, parts: D.shapesOf(p, au).length, people_source: 'ABS estimated resident population, 30 June 2025 (built-in public data, SA2)', capitals: caps, people_from_G_pct: fromG(resAU) },
        adelaide: { ...sum(resAD), smallest: { key: d[0].key, side: d[0].side, area_pct: d[0].area_pct, area_km2: d[0].area_km2 }, largest: { key: d[3].key, side: d[3].side, area_pct: d[3].area_pct, area_km2: d[3].area_km2 }, areas: new Set(D.shapesOf(p, ad).map((a) => a.data.key)).size, parts: D.shapesOf(p, ad).length, sa1s_with_people: sa1Table.rows.filter((r) => r[1] > 0).length, mesh_blocks: sa1People.blocks, people_source: 'ABS 2021 Census Mesh Block Counts (usual residents), added up to SA1', places: placesOf(resAD, ADL_PLACES) },
        grid_check: { source: 'ABS Australian population grid 2025 (1 km cells, ERP at 30 June 2025)', ...grid },
        hexagons_50km: 'see australia-as-hexes: the same split on its 3,760 hexagons gives the east quarter 0.59% of the land and the west 63.36% (ratio 107.55); hexagons overhang the coast, so their land is 8.27 million km2 against 7.69 million for the SA2s',
    };
}
let N = null;
if (STEPS.includes('numbers')) {
    N = await numbers();
    fs.writeFileSync(path.join(BUILD, 'numbers.json'), JSON.stringify(N, null, 1));
    console.log(JSON.stringify({ au: N.australia.quarters, ratio: N.australia.ratio, grid: N.grid_check.quarters, gridRatio: N.grid_check.ratio, adl: N.adelaide.quarters, adlRatio: N.adelaide.ratio, places: N.adelaide.places, caps: N.australia.capitals }, null, 0));
}

// ── resvg and the fonts, as the connector has them ──
async function drawing() {
    const wasm = new Uint8Array(await (await fetch(RESVG_WASM.url)).arrayBuffer());
    if (Buffer.from(await crypto.subtle.digest('SHA-256', wasm)).toString('hex') !== RESVG_WASM.sha256) throw new Error('resvg did not match its checksum');
    await useLocal(wasm, CHART_FONTS.map((f) => new Uint8Array(fs.readFileSync(path.join(ROOT, 'assets/fonts', `${f}.ttf`)))));
}
async function png(svg, px, file) { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, await svgToPng(svg, px)); }
const qa = () => D.findDataLayer(p, qAU.id), qd = () => D.findDataLayer(p, qAD.id);
const AREAS = { au: [[-44, 113], [-10.5, 154]], adl: [[-35.40, 138.40], [-34.45, 139.05]], east: [[-35.6, 149.0], [-31.6, 153.5]], adlsw: [[-35.30, 138.40], [-34.86, 138.72]] };
// the video's views leave the top of the frame for the captions: the area reaches a little further north there
const TOPROOM = { au: [[-44, 113], [-5.5, 154]], adl: [[-35.40, 138.40], [-34.33, 139.05]], east: [[-35.6, 149.0], [-31.0, 153.5]], adlsw: [[-35.30, 138.40], [-34.72, 138.72]] };
function viewFor(name, w, h, { room = false } = {}) { return MC.fitView((room ? TOPROOM : AREAS)[name], w, h, { margin: name === 'au' ? 0.06 : 0.04 }); }
// the base map for a view: Plotlay's Quiet map from its vector tiles, as the connector draws it (kept per view)
const vstyle = VB.vectorStyleOf('quiet'), styleDoc = VB.vectorStyleFor(p, vstyle, { quiet: true, labels: false });
const tileStore = VB.tileCache(800, { maxBytes: 400e6 });
async function baseFor(view, W, H) {
    const grid = VB.vectorTileGrid(view, W, H, { maxTiles: 64 });
    const { tiles, missing } = await VB.loadVectorTiles(grid, async (t) => {
        const r = await cachedFetch(VB.vectorTileUrl(t), { headers: { 'User-Agent': 'Plotlay showcase build' } }).catch(() => null);
        if (!r || r.status === 204 || r.status === 404) return null;
        return new Uint8Array(await r.arrayBuffer());
    }, { cache: tileStore, budgetMs: 300000 });
    if (missing) console.warn(`${missing} of ${grid.length} tiles missing`);
    return { vector: VB.vectorBaseSVG(vstyle, view, W, H, tiles, { idPrefix: 'vb', styleDoc }), plotlay: true };
}
// a map picture of a layer: no key, the names of the quarters and of G, P, Q and the cities on the map; hide: quarter
// names left off this picture (a callout names them instead)
const LOGICAL = { '16:9': [960, 540], '1:1': [640, 640] };
async function mapPicture({ size, layer, view, title = '', subtitle = '', legend = false, also = [], callouts = [], hide = [], credits = true }) {
    const [W, H] = LOGICAL[size];
    const dl = D.findDataLayer(p, layer);
    const saved = [];
    for (const a of p.annotations) if (a.data?.layer === dl.id && hide.includes(a.data.key) && a.type === 'polygon') { saved.push([a, a.data.labelAt]); a.data.labelAt = 'none'; }
    try {
        const chart = { type: 'map', size, source: `layer:${dl.id}`, title, subtitle, map: { legend, labels: true, scale: true, north: false, view, also, callouts, calloutSize: 'large', ...(credits ? {} : { dataCredits: false }) } };
        const box = MC.mapBox(chart, MC.mapInput(p, dl, E, tables, { also }), W, H);
        const base = await baseFor(view, box.w, box.h);
        return MC.mapChartSVG(chart, MC.mapInput(p, dl, E, tables, { also }), { fontCss: '', width: W, height: H, base, baseCredit: VB.VECTOR_CREDIT, ...(credits ? {} : { noCredits: true }) }).svg;
    } finally { for (const [a, v] of saved) a.data.labelAt = v; }
}

// ── example ──
if (STEPS.includes('example')) {
    const dir = path.join(ROOT, 'templates', SLUG); fs.mkdirSync(dir, { recursive: true });
    const now = new Date().toISOString();
    p.view = { center: [-27.5, 134], zoom: 4, bounds: AREAS.au };
    p.basemap = 'quiet';
    // (the base map without its own place names: the capitals and places are named by the example's own layers)
    p.settings = { ...(p.settings || {}), showItemLabels: false, snapping: false, units: 'metric', ownBasemap: 'quiet', baseLabels: false };
    // the areas themselves off at the start (the quarters over them say the story); saved views for the three places
    const lid = (dl) => dl.layerId, hideAreas = [lid(au), lid(ad)];
    for (const L of p.layers) if (hideAreas.includes(L.id)) L.visible = false;
    for (const [name, center, zoom, hidden] of [
        ['Australia: four quarters', [-27.5, 134], 4, [...hideAreas, lid(towns), lid(qd()), lid(places)]],
        ['The east quarter, round Sydney', [-33.6, 150.6], 7, [...hideAreas, lid(qd()), lid(places)]],
        ['Greater Adelaide: four quarters', [-34.92, 138.68], 9.5, [...hideAreas, lid(qa()), lid(caps), lid(towns)]],
    ]) VW.addView(p, { name, mode: 'plan', plan: { center, zoom, basemap: 'quiet' }, hidden });
    // the SA2s and SA1s coloured by people per km², under the quarters
    S.setDataStyle(p, { layer: au.id, by: `data:${au.datasets[0].id}:density`, palette: 'greys', method: 'quantile', classes: 5, opacity: 0.5 }, tables);
    S.setDataStyle(p, { layer: ad.id, by: 'people', palette: 'greys', perArea: true, method: 'quantile', classes: 5, opacity: 0.5 }, tables);
    CH.addChart(p, { type: 'map', size: '16:9', source: `layer:${qAU.id}`, name: 'Australia in four quarters of equal people', title: 'Four quarters of equal people', subtitle: 'Australia split by two lines at right angles, each quarter about 25% of the people', map: { legend: true, scale: true, north: false, also: [caps.id], view: viewFor('au', 960, 540) } });
    CH.addChart(p, { type: 'map', size: '16:9', source: `layer:${qAD.id}`, name: 'Greater Adelaide in four quarters of equal people', title: 'Greater Adelaide in four quarters of equal people', subtitle: 'Each SA1’s people from the 2021 Census, split by two lines at right angles', map: { legend: true, scale: true, north: false, view: viewFor('adl', 960, 540) } });
    const tb = TB.addTable(p, { table: capTable, blob: 'bl_equalpeoplecapitals', name: capTable.name, credit: 'ABS Regional population, 30 June 2025 (CC BY 4.0)' }).table;
    CH.addChart(p, compassSpec(`table:${tb.id}`));
    tables[tb.id] = capTable;
    p.created = p.updated = now;
    fs.writeFileSync(path.join(dir, `${SLUG}-erp-sa2.json`), J.packTable(erpTable));
    fs.writeFileSync(path.join(dir, `${SLUG}-sa1-people.json`), J.packTable(sa1Table));
    fs.writeFileSync(path.join(dir, `${SLUG}-capitals.json`), J.packTable(capTable));
    fs.writeFileSync(path.join(dir, 'project.json'), JSON.stringify({ format: 'map-overlay-project', version: 1, exported: now, project: p, blobs: { [ERP_BLOB]: `${SLUG}-erp-sa2.json`, [SA1_BLOB]: `${SLUG}-sa1-people.json`, bl_equalpeoplecapitals: `${SLUG}-capitals.json` } }));
    console.log(`example: ${(fs.statSync(path.join(dir, 'project.json')).size / 1e6).toFixed(1)} MB project`);
}
function compassSpec(source) {
    const G = resAU.G_ll;
    return { type: 'compass', size: '16:9', theme: 'film', x: 'City', y: ['People'], source, name: 'The capitals from the centre of the land',
        compass: { lat: 'Latitude', lng: 'Longitude', origin: { lat: G.lat, lng: G.lng, label: 'G, the centre of Australia’s land' }, line: { bearing: resAU.bearing_G_Q, label: `G→Q ${resAU.bearing_G_Q}°` }, scale: 'sqrt' },
        title: 'Most Australians live south-east of the centre', subtitle: 'Each capital’s people along its bearing from G, the centre of the land. The dashed line points to Q, where the four quarters meet',
        credit: 'Source: ABS Estimated Resident Population by Greater Capital City, 30 June 2025 (CC BY 4.0). Made in Plotlay.' };
}
// ── the public repository's data: the areas' people, the weighted places the split reads, the quarters ──
if (STEPS.includes('repo')) {
    const dir = path.join(BUILD, 'repo-data'); fs.mkdirSync(dir, { recursive: true });
    const f = frameOf(p), q = (v) => (/[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
    const csv = (file, head, rows) => fs.writeFileSync(path.join(dir, file), [head.join(','), ...rows.map((r) => r.map((v) => (v == null ? '' : q(v))).join(','))].join('\n') + '\n');
    const byKey = (dl) => { const m = new Map(); for (const a of D.shapesOf(p, dl)) if (!m.has(a.data.key)) m.set(a.data.key, a.data.props || {}); return m; };
    // the areas' people
    const ds = au.datasets[0], vAU = J.shapeValues(p, au, ds, erpTable, { column: 'population', agg: 'last' });
    csv('people_sa2.csv', ['sa2_code', 'sa2_name', 'state', 'population_2025'], [...byKey(au)].map(([k, pr]) => [k, pr.name, pr.state, vAU.get(k) ?? '']));
    csv('people_sa1_greater_adelaide.csv', ['sa1_code', 'sa2_code', 'people_2021'], [...byKey(ad)].map(([k, pr]) => [k, pr.sa2_code ?? '', sa1People.by.get(k) ?? 0]));
    // the places the split weighs: the middle of each part of an area with the area's people shared by the parts' sizes,
    // as core/equalsplit.js quartersOf reads them
    const places = (dl, wOf) => {
        const m = new Map();
        for (const a of D.shapesOf(p, dl)) { if (a.type === 'polyline') continue; const g = D.shapeGeomM(a, f); (m.get(a.data.key) || m.set(a.data.key, []).get(a.data.key)).push({ c: D.ringCentroid(g.ring), area: Math.abs(D.ringArea(g.ring)) }); }
        const out = [];
        for (const [k, parts] of m) { const w = +wOf(k); if (!(w > 0)) continue; const A = parts.reduce((s, x) => s + x.area, 0); parts.forEach((x, i) => { const [la, ln] = f.fromM(x.c); out.push([k, i + 1, la.toFixed(6), ln.toFixed(6), +((w * x.area) / A).toFixed(4)]); }); }
        return out;
    };
    csv('places_australia.csv', ['sa2_code', 'part', 'latitude', 'longitude', 'people'], places(au, (k) => vAU.get(k)));
    csv('places_greater_adelaide.csv', ['sa1_code', 'part', 'latitude', 'longitude', 'people'], places(ad, (k) => sa1People.by.get(k)));
    csv('capitals.csv', ['city', 'people_2025', 'latitude', 'longitude'], capRows);
    // the quarters, the lines and G, P, Q as GeoJSON (longitude, latitude), from the plane the split ran in
    const geo = (res) => {
        const ll = (xy) => { const [la, ln] = res.toLL(xy); return [+ln.toFixed(6), +la.toFixed(6)]; };
        const feats = res.quarters.map((x) => ({ type: 'Feature', properties: { quarter: x.key, side: x.side, people: Math.round(x.weight), share_pct: x.weight_pct, area_km2: x.area_km2, area_pct: x.area_pct }, geometry: { type: 'MultiPolygon', coordinates: x.polys.map((poly) => poly.map((r) => r.map(ll))) } }));
        for (const l of res.lines) feats.push({ type: 'Feature', properties: { line: l.key, bearing: l.bearing }, geometry: { type: 'LineString', coordinates: l.line.map(ll) } });
        for (const [k, xy] of [['G', res.G], ['P', res.P], ['Q', res.Q]]) feats.push({ type: 'Feature', properties: { point: k }, geometry: { type: 'Point', coordinates: ll(xy) } });
        return { type: 'FeatureCollection', features: feats };
    };
    fs.writeFileSync(path.join(dir, 'quarters_australia.geojson'), JSON.stringify(geo(resAU)));
    fs.writeFileSync(path.join(dir, 'quarters_greater_adelaide.geojson'), JSON.stringify(geo(resAD)));
    console.log('repo data', dir);
}
if (STEPS.includes('stills') || STEPS.includes('frames') || STEPS.includes('try')) await drawing();
// ── the page's pictures and the video's frames ──
// views and pictures by name: base (the land with the places, no quarters), the quarters, the east close up, Adelaide
const Q2c = (wide) => ({ key: 'Q2', text: 'Q2', dx: wide ? 70 : 40, dy: wide ? -50 : -40 });
function pictureOf(name, size, view) {
    const wide = size === '16:9';
    switch (name) {
        case 'au-base': return mapPicture({ size, layer: caps.id, view });
        case 'au': return mapPicture({ size, layer: qAU.id, view, also: [caps.id], hide: ['Q2'], callouts: [Q2c(wide)] });
        // (the zoom to Adelaide: the capitals over Greater Adelaide's SA1s by people, so the city's small areas come up
        // as the map closes in and every frame has the coast and something drawn on it)
        // (the SA1s' codes left off, as the quarters' hidden names are: the capitals keep theirs)
        case 'au-zoom': {
            const saved = p.annotations.filter((a) => a.data?.layer === ad.id).map((a) => [a, a.data.labelAt]);
            for (const [a] of saved) a.data.labelAt = 'none';
            return mapPicture({ size, layer: caps.id, view, also: [ad.id] }).finally(() => { for (const [a, v] of saved) { if (v === undefined) delete a.data.labelAt; else a.data.labelAt = v; } });
        }
        case 'au-plain': return mapPicture({ size, layer: qAU.id, view, also: [caps.id], hide: ['Q2'] });
        case 'east': return mapPicture({ size, layer: qAU.id, view, also: [caps.id, towns.id] });
        case 'adl-base': return mapPicture({ size, layer: places.id, view });
        case 'adl': case 'adlsw': return mapPicture({ size, layer: qAD.id, view, also: [places.id] });
        default: throw new Error(name);
    }
}
const VIEWNAME = { 'au-base': 'au', 'au-zoom': 'au', au: 'au', 'au-plain': 'au', east: 'east', 'adl-base': 'adl', adl: 'adl', adlsw: 'adlsw' };
if (STEPS.includes('stills')) {
    const dir = path.join(BUILD, 'stills');
    for (const [size, tag, px] of [['16:9', '16x9', 1920], ['1:1', '1x1', 1080]]) {
        const [W, H] = LOGICAL[size];
        for (const name of ['au', 'east', 'adl']) await png(await pictureOf(name, size, viewFor(VIEWNAME[name], W, H)), px, path.join(dir, `${name}_${tag}.png`));
        // (the square drawn small and scaled up, for a phone: its list under the compass in two columns)
        const cs = compassSpec('table:x');
        // (the square without its title and subtitle, which the page's caption says, so the compass gets the height and
        // its list sits under it in two columns)
        await png(C.chartSVG({ ...cs, size, ...(size === '1:1' ? { title: '', subtitle: '' } : {}) }, capTable, size === '16:9' ? { width: 960, height: 540 } : { width: 580, height: 580 }).svg, px, path.join(dir, `compass_${tag}.png`));
    }
    console.log('stills', dir);
}
// between two views: the zoom eased, the centre moving evenly on screen (world pixels at zoom 0)
function between(a, b, k) {
    const e = k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2;
    const z = a.zoom + (b.zoom - a.zoom) * e;
    const pa = MC.worldPx(a.center, 0), pb = MC.worldPx(b.center, 0);
    const s0 = 2 ** -a.zoom, s1 = 2 ** -b.zoom, s2 = 2 ** -z;
    const u = Math.abs(s1 - s0) > 1e-9 ? (s2 - s0) / (s1 - s0) : e;
    return { center: MC.fromWorldPx([pa[0] + (pb[0] - pa[0]) * u, pa[1] + (pb[1] - pa[1]) * u], 0), zoom: z };
}
if (STEPS.includes('frames')) {
    const FPS = 30;
    for (const [size, tag, px] of [['1:1', '1080x1080', 1080], ['16:9', '1920x1080', 1920]]) {
        const [W, H] = LOGICAL[size], dir = path.join(BUILD, `frames-${tag}`);
        fs.mkdirSync(dir, { recursive: true });
        const V = Object.fromEntries(['au', 'east', 'adl', 'adlsw'].map((v) => [v, viewFor(v, W, H, { room: true })]));
        const holds = ['au-base', 'au', 'au-plain', 'east', 'adl-base', 'adl', 'adlsw'];
        if (!process.env.COMPASS_ONLY) for (const name of holds) await png(await pictureOf(name, size, V[VIEWNAME[name]]), px, path.join(dir, `hold-${name}.png`));
        // the compass for the video: no title of its own (the caption says it), the dashed line to Q
        const cs = { ...compassSpec('table:x'), size, title: '', subtitle: '' };
        // (drawn small and scaled up, so its spokes, numbers and list read on a phone: 580 square, all eight listed, the list under it)
        await png(C.chartSVG(cs, capTable, size === '16:9' ? { width: 768, height: 432 } : { width: 580, height: 580 }).svg, px, path.join(dir, 'hold-compass.png'));
        if (process.env.COMPASS_ONLY) continue;   // (just the compass again)
        // moves: in to the east and back out (the quarters as on the national picture, Q2 named once close), and from
        // the continent down to Adelaide over the capitals and Greater Adelaide's SA1s (the coast in every frame: over the
        // national quarters the zoom passed through a second or two of nothing but the west quarter's fill)
        const moves = [['au-east', 'au', 'east', 'au-plain', 2.0], ['east-au', 'east', 'au', 'au-plain', 2.0], ['au-adl', 'au', 'adl', 'au-zoom', 3.0], ['adl-adlsw', 'adl', 'adlsw', 'adl', 1.8], ['adlsw-adl', 'adlsw', 'adl', 'adl', 1.8]];
        const plan = { fps: FPS, size, holds: [...holds, 'compass'].map((h) => `hold-${h}.png`), moves: {} };
        for (const [name, a, b, pic, secs] of moves) {
            const n = Math.round(secs * FPS), md = path.join(dir, `move-${name}`); fs.mkdirSync(md, { recursive: true });
            for (let i = 0; i < n; i++) {
                const f = path.join(md, `f${String(i).padStart(5, '0')}.png`);
                if (!fs.existsSync(f)) await png(await pictureOf(pic === 'au-plain' && b === 'east' && i > n * 0.6 ? 'east' : pic === 'au-plain' && a === 'east' && i < n * 0.4 ? 'east' : pic, size, between(V[a], V[b], i / (n - 1))), px, f);
            }
            plan.moves[name] = { frames: n, from: a, to: b };
            console.log(tag, name, n, 'frames');
        }
        fs.writeFileSync(path.join(dir, 'plan.json'), JSON.stringify(plan, null, 1));
    }
}
console.log('done');

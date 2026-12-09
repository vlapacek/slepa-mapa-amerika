// Kontrola dat a tvarů: node tools/check_data.mjs
// Ověří konzistenci položek, platnost geometrií a že popisek každé položky leží v toleranci od jejího tvaru
// (tj. kliknutí na místo popisku se počítá jako správná odpověď).
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const ctx = {};
ctx.window = ctx;
vm.createContext(ctx);
for (const f of ["d3.min.js", "data.js", "shapes.js", "geo.js", "facts.js"]) vm.runInContext(fs.readFileSync(path.join(root, f), "utf8"), ctx, { filename: f });
const { d3, TESTS, SHAPES, CATEGORIES, GEO, FACTS } = ctx;

const errors = [];
const err = (m) => errors.push(m);
const R = 6371;
const norm = (s) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

const shapeOf = (it) => SHAPES[it.id] || { kind: "point", tol: it.tol || 100, geom: { type: "Point", coordinates: [it.lon, it.lat] } };
function distanceTo(it, p) {
  const s = shapeOf(it);
  if (s.kind === "area" && d3.geoContains(s.geom, p)) return 0;
  const lines = s.kind === "point" ? [[s.geom.coordinates]] : s.kind === "area" ? s.geom.coordinates.flat() : s.geom.coordinates;
  let best = Infinity;
  for (const l of lines) {
    for (let i = 0; i < l.length; i++) {
      best = Math.min(best, d3.geoDistance(p, l[i]) * R);
      if (i) {
        const n = Math.ceil(d3.geoDistance(l[i - 1], l[i]) * R / 15);
        const ip = d3.geoInterpolate(l[i - 1], l[i]);
        for (let k = 1; k < n; k++) best = Math.min(best, d3.geoDistance(p, ip(k / n)) * R);
      }
    }
  }
  return best;
}

const REQUIRED = ["v1", "v2", "na", "sa", "eu", "af", "as", "oc", "an", "svet"];
for (const k of REQUIRED) if (!TESTS[k]) err(`chybí test ${k}`);

const factTests = { ...TESTS, all: { items: [...TESTS.v1.items, ...TESTS.v2.items] } };
const factIds = new Set();
for (const [testId, test] of Object.entries(factTests)) {
  const expected = [...new Set(test.items.map((it) => it.id))].sort();
  expected.forEach((id) => factIds.add(id));
  const file = path.join(root, "facts", "tests", `${testId}.md`);
  if (!fs.existsSync(file)) { err(`${testId}: chybí Markdown seznam zajímavostí`); continue; }
  const lines = fs.readFileSync(file, "utf8").split(/\r?\n/).filter((line) => line.startsWith("- `"));
  const actual = lines.map((line) => line.match(/^- `([^`]+)`/)?.[1]).filter(Boolean).sort();
  if (actual.length !== expected.length || actual.some((id, i) => id !== expected[i])) err(`${testId}: Markdown seznam neodpovídá položkám testu`);
  for (const line of lines) if (!/\[Wikipedie\]\(https:\/\/(?:cs|en)\.wikipedia\.org\/wiki\/.+\)$/.test(line)) err(`${testId}: chybná citace v Markdown seznamu`);
}
for (const id of factIds) if (!FACTS[id]?.text || !/^https:\/\/(?:cs|en)\.wikipedia\.org\/wiki\//.test(FACTS[id]?.url || "")) err(`${id}: chybí zajímavost nebo citace`);
for (const id of Object.keys(FACTS)) if (!factIds.has(id)) err(`${id}: zajímavost nemá odpovídající položku`);

const waterNames = new Set([...GEO.rivers.features, ...GEO.lakes.features].map((f) => f.properties.n));
for (const name of ["Danube", "Lake Ladoga", "Nile", "Lake Victoria", "Yangtze", "Lake Baikal", "Murray", "Lake Eyre North"]) {
  if (!waterNames.has(name)) err(`podkladová mapa: chybí vodstvo ${name}`);
}

const seen = new Map();
for (const [k, t] of Object.entries(TESTS)) {
  if (t.group === "Kontinenty" && k !== "svet" && (t.items.length < 20 || t.items.length > 45)) err(`${k}: ${t.items.length} položek`);
  const names = new Set(), ids = new Set();
  for (const it of t.items) {
    if (!CATEGORIES[it.cat]) err(`${k}/${it.id}: neznámá kategorie ${it.cat}`);
    if (!(Math.abs(it.lon) <= 180 && Math.abs(it.lat) <= 90)) err(`${k}/${it.id}: neplatné souřadnice`);
    if (ids.has(it.id)) err(`${k}: duplicitní id ${it.id}`);
    ids.add(it.id);
    if (names.has(norm(it.name))) err(`${k}: duplicitní název ${it.name}`);
    names.add(norm(it.name));
    const prev = seen.get(it.id);
    if (prev && (prev.name !== it.name || prev.cat !== it.cat)) err(`${it.id}: nekonzistentní název/kategorie`);
    if (!prev) seen.set(it.id, it);
    const d = distanceTo(it, [it.lon, it.lat]);
    if (d > shapeOf(it).tol) err(`${k}/${it.id}: popisek ${Math.round(d)} km od tvaru (tol ${shapeOf(it).tol})`);
  }
}
const svet = new Set(TESTS.svet?.items.map((i) => i.id));
for (const k of ["na", "sa", "eu", "af", "as", "oc", "an"]) for (const it of TESTS[k]?.items || []) if (!svet.has(it.id)) err(`svet: chybí ${it.id}`);

for (const [id, s] of Object.entries(SHAPES)) {
  if (!seen.has(id)) err(`tvar ${id} nemá položku`);
  if (!(s.tol > 0)) err(`${id}: chybí tolerance`);
  if (s.kind === "line") {
    if (s.geom.type !== "MultiLineString") err(`${id}: čára není MultiLineString`);
    else if (s.geom.coordinates.some((l) => l.length < 2)) err(`${id}: příliš krátká čára`);
  } else if (s.kind === "area") {
    if (s.geom.type !== "MultiPolygon") err(`${id}: plocha není MultiPolygon`);
    else {
      for (const ring of s.geom.coordinates.flat()) {
        const a = ring[0], b = ring[ring.length - 1];
        if (ring.length < 4 || a[0] !== b[0] || a[1] !== b[1]) err(`${id}: neuzavřený prstenec`);
      }
      // obrácená orientace by z plochy udělala „celý svět kromě útvaru“
      if (d3.geoArea(s.geom) >= 2 * Math.PI) err(`${id}: obrácená orientace polygonu`);
    }
  } else err(`${id}: neznámý druh ${s.kind}`);
}

if (errors.length) {
  console.error(errors.join("\n"));
  console.error(`\n${errors.length} chyb`);
  process.exit(1);
}
console.log(`OK: ${Object.keys(TESTS).length} testů, ${seen.size} položek, ${Object.keys(SHAPES).length} tvarů`);

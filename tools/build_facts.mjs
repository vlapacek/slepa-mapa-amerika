// Build one Markdown object list per test and the browser lookup from facts/catalog.md.
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
fs.mkdirSync(path.join(root, "facts", "tests"), { recursive: true });
const context = {};
context.window = context;
vm.createContext(context);
vm.runInContext(fs.readFileSync(path.join(root, "data.js"), "utf8"), context);

const catalog = new Map();
for (const line of fs.readFileSync(path.join(root, "facts", "catalog.md"), "utf8").split(/\r?\n/)) {
  const match = line.match(/^- `([^`]+)` \| \*\*([^*]+)\*\* \| (.+) \| \[Wikipedie\]\((https:\/\/(?:cs|en)\.wikipedia\.org\/wiki\/.+)\)$/);
  if (!match) continue;
  const [, id, name, text, url] = match;
  if (catalog.has(id)) throw new Error(`Duplicate fact id: ${id}`);
  catalog.set(id, { name, text, url });
}

const tests = { ...context.TESTS, all: { label: "Vše dohromady", items: [...context.TESTS.v1.items, ...context.TESTS.v2.items] } };
for (const [testId, test] of Object.entries(tests)) {
  const seen = new Set();
  const lines = [`# Zajímavosti — ${test.label}`, "", "Fakt u každé odpovědi odkazuje na příslušný článek Wikipedie.", ""];
  for (const item of test.items) {
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    const fact = catalog.get(item.id);
    if (!fact) throw new Error(`${testId}: missing fact for ${item.id}`);
    if (fact.name !== item.name) throw new Error(`${testId}/${item.id}: catalog name mismatch`);
    lines.push(`- \`${item.id}\` **${item.name}** — ${fact.text} [Wikipedie](${fact.url})`);
  }
  const content = `${lines.join("\n")}\n`;
  fs.writeFileSync(path.join(root, "facts", "tests", `${testId}.md`), content, "utf8");
}

const ids = new Set(Object.values(context.TESTS).flatMap((test) => test.items.map((item) => item.id)));
for (const id of catalog.keys()) if (!ids.has(id)) throw new Error(`Unused fact: ${id}`);
if (catalog.size !== ids.size) throw new Error(`Catalog has ${catalog.size} facts for ${ids.size} quiz objects`);

const js = `window.FACTS=${JSON.stringify(Object.fromEntries(catalog))};\n`;
fs.writeFileSync(path.join(root, "facts.js"), js, "utf8");
console.log(`Built ${Object.keys(tests).length} test lists with ${catalog.size} object facts`);

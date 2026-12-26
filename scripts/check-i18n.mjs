#!/usr/bin/env node
// Verifies every locale catalog: same namespaces as English, no unknown keys,
// and identical {placeholders}/<tags> per message. Missing keys are allowed
// (they fall back to English) but are reported as a count.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const root = new URL("../src/i18n/locales/", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
const flat = (o, p = "") =>
  Object.entries(o).flatMap(([k, v]) =>
    typeof v === "object" ? flat(v, `${p}${k}.`) : [[`${p}${k}`, v]],
  );
const tokens = (s) => [...s.matchAll(/\{\w+\}|<\/?\w+>/g)].map((m) => m[0]).sort().join("|");
const load = (loc) =>
  Object.fromEntries(
    readdirSync(join(root, loc)).filter((f) => f.endsWith(".json")).map((f) => [
      f.replace(/\.json$/, ""),
      Object.fromEntries(flat(JSON.parse(readFileSync(join(root, loc, f), "utf8")))),
    ]),
  );
const en = load("en");
let errors = 0;
for (const loc of readdirSync(root).filter((d) => d !== "en")) {
  const cat = load(loc);
  let missing = 0;
  for (const [ns, msgs] of Object.entries(cat)) {
    if (!en[ns]) { console.error(`${loc}/${ns}.json has no English counterpart`); errors++; continue; }
    for (const [k, v] of Object.entries(msgs)) {
      if (!(k in en[ns])) { console.error(`${loc}/${ns}: unknown key ${k}`); errors++; }
      else if (tokens(v) !== tokens(en[ns][k])) { console.error(`${loc}/${ns}: placeholder mismatch in ${k}`); errors++; }
    }
  }
  for (const [ns, msgs] of Object.entries(en))
    for (const k of Object.keys(msgs)) if (!cat[ns]?.[k]) missing++;
  console.log(`${loc}: ${missing} untranslated key(s) fall back to English`);
}
process.exit(errors ? 1 : 0);

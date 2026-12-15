// Czy diagram architektury (docs/architecture.html) jest aktualny – uruchamia go tools/test.sh, więc nieaktualny diagram
// blokuje wdrożenie. Fakty brane z kodu muszą mieć w diagramie element z data-k="…", a każde data-k musi mieć pokrycie
// w kodzie (nic nieaktualnego). Diagram pokazuje podstawy (hosting, baza, komunikacja, kopie), nie moduły aplikacji:
//   wf:plik          każdy workflow (.github/workflows/*.yml), job:plik/job – każdy jego job
//   cdn:nazwa@wersja każda biblioteka z importmap w index.html (wersja się zmieniła = diagram też)
//   table:schemat.tabela  każda tabela z supabase/migrations
//   secret:NAZWA / var:NAZWA  sekrety i zmienne, których używają workflowy (bez GITHUB_TOKEN)
// Użycie: node tools/arch-check.mjs   (kod wyjścia 0 = aktualny)
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
const root = new URL('..', import.meta.url).pathname;
const read = (p) => readFileSync(join(root, p), 'utf8');

const facts = new Map();   // klucz → skąd wiemy (do komunikatu)
const add = (k, from) => facts.set(k, from);
for (const f of readdirSync(join(root, '.github/workflows')).filter((f) => /\.ya?ml$/.test(f))) {
  const y = read(`.github/workflows/${f}`);
  add(`wf:${f}`, 'workflow');
  const jobs = y.slice(y.search(/^jobs:/m));
  for (const [, j] of jobs.matchAll(/^ {2}([A-Za-z0-9_-]+):\s*$/gm)) add(`job:${f}/${j}`, `job w ${f}`);
  for (const [, s] of y.matchAll(/secrets\.([A-Z0-9_]+)/g)) if (s !== 'GITHUB_TOKEN') add(`secret:${s}`, `sekret w ${f}`);
  for (const [, v] of y.matchAll(/vars\.([A-Z0-9_]+)/g)) add(`var:${v}`, `zmienna w ${f}`);
}
const map = read('index.html').match(/<script type="importmap">([\s\S]*?)<\/script>/)?.[1] ?? '';
for (const [, lib] of map.matchAll(/\/npm\/((?:@[^/@"]+\/)?[^/@"]+@[^/"+]+)/g)) add(`cdn:${lib}`, 'importmap w index.html');
for (const f of readdirSync(join(root, 'supabase/migrations'))) {
  for (const [, t] of read(`supabase/migrations/${f}`).matchAll(/create table (?:if not exists )?([a-z_]+\.[a-z_]+)/gi)) add(`table:${t}`, `migracja ${f}`);
}

const html = read('docs/architecture.html');
const shown = new Set([...html.matchAll(/data-k="([^"]+)"/g)].map((m) => m[1]));
const missing = [...facts].filter(([k]) => !shown.has(k));
const stale = [...shown].filter((k) => !facts.has(k));
for (const [k, from] of missing) console.log(`✘ diagram architektury: brak „${k}” (${from}) – dopisz w docs/architecture.html`);
for (const k of stale) console.log(`✘ diagram architektury: „${k}” już nie istnieje w kodzie – usuń lub popraw w docs/architecture.html`);
if (missing.length || stale.length) process.exit(1);
console.log(`✔ diagram architektury aktualny (${facts.size} elementów)`);

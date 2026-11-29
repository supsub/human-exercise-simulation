// Zbiera teksty do tłumaczenia (polski = klucz): treści ćwiczeń, katalogu, mięśni oraz wywołania t('…') w kodzie.
// Użycie: node tools/i18n-keys.mjs [--missing en]  → lista kluczy (albo tylko brakujących w słowniku danego języka)
import { readFileSync, readdirSync } from 'node:fs';
import { contentStrings } from '../src/i18n/content.js';

const keys = new Set(contentStrings());
// t('…') / t("…") / t(`…`) w kodzie (bez ${…} w kluczu)
const files = ['index.html', ...['src', 'src/plan', 'src/exercises'].flatMap((d) => readdirSync(d).filter((f) => f.endsWith('.js') && !f.startsWith('i18n')).map((f) => `${d}/${f}`))];
for (const f of files) {
  const src = readFileSync(f, 'utf8');
  for (const m of src.matchAll(/\b[tT]\(\s*(['"`])((?:\\.|(?!\1).)*?)\1/gs)) keys.add(m[2].replace(/\\(['"`\\])/g, '$1'));
  if (f === 'index.html') for (const m of src.matchAll(/data-i18n(?:-[a-z]+)?="([^"]*)"/g)) keys.add(m[1]);
}
const i = process.argv.indexOf('--missing');
let out = [...keys].filter(Boolean);
if (i > 0) {
  const lang = process.argv[i + 1];
  const dict = { ...(await import(`../src/i18n/${lang}.js`)).default };
  out = out.filter((k) => !(k in dict));
}
console.log(JSON.stringify(out, null, 1));
console.error(`${out.length} kluczy`);

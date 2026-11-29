// Wersje językowe. Tekst polski jest kluczem: t('Zacznij trening') → w angielskiej wersji 'Start workout'.
// Język: wybrany w ⚙ (zapamiętany w przeglądarce), inaczej z ustawień przeglądarki (polski dla „pl”, angielski dla reszty).
// Zmiana języka przeładowuje stronę (dane są zapisane, nic nie ginie).
// Brakujące tłumaczenie: pokazujemy polski tekst i zapisujemy klucz w `missing` (testy pilnują, żeby było puste).
import en from './i18n/en.js';

export const LANGS = { pl: 'Polski', en: 'English' };
const DICTS = { en };
const KEY = 'hes.lang';
function detect() {
  if (typeof window === 'undefined') return 'pl';   // narzędzia w Node (lista kluczy) – zawsze polskie teksty
  try { const s = localStorage.getItem(KEY); if (s && s in LANGS) return s; } catch { /* brak dostępu */ }
  const n = (typeof navigator !== 'undefined' && (navigator.languages?.[0] || navigator.language)) || 'pl';
  return /^pl\b/i.test(n) ? 'pl' : 'en';
}
export const LANG = detect();
export const LOCALE = LANG === 'pl' ? 'pl-PL' : 'en-GB';
const dict = DICTS[LANG] ?? null;
const done = new Set(dict ? Object.values(dict) : []);   // teksty już przetłumaczone (np. wskazówka z katalogu trafia też do ćwiczenia)
export const missing = new Set();
if (typeof window !== 'undefined') window.__i18nMissing = missing;

// t('Przeniesiony na {d}', { d }) – parametry w klamrach
export function t(s, p) {
  let r = s;
  if (dict && s) { const x = dict[s]; if (x != null) r = x; else if (!done.has(s)) missing.add(s); }
  return p ? r.replace(/\{(\w+)\}/g, (m, k) => (k in p ? String(p[k]) : m)) : r;
}
// tłumaczenie pola obiektu w miejscu (treści ćwiczeń, mięśni)
export function tr(o, ...keys) {
  if (!dict || !o) return;
  for (const k of keys) {
    if (typeof o[k] === 'string') o[k] = t(o[k]);
    else if (Array.isArray(o[k])) o[k] = o[k].map((x) => (typeof x === 'string' ? t(x) : x));
  }
}
export function setLang(l) {
  try { localStorage.setItem(KEY, l); } catch { /* brak dostępu */ }
  location.reload();
}
// liczba mnoga: plural(3, ['seria', 'serie', 'serii'], ['set', 'sets']) → „serie” / „sets”
export function plural(n, pl, en) {
  if (LANG !== 'pl') return n === 1 ? en[0] : en[1];
  const a = Math.abs(n), d = a % 10, h = a % 100;
  return a === 1 ? pl[0] : d >= 2 && d <= 4 && (h < 12 || h > 14) ? pl[1] : pl[2];
}
// daty: nazwy dni tygodnia (od poniedziałku) i miesięcy; po polsku miesiąc w dopełniaczu („28 listopada”)
const DATES = {
  pl: { wd: ['poniedziałek', 'wtorek', 'środa', 'czwartek', 'piątek', 'sobota', 'niedziela'],
    m: ['styczeń', 'luty', 'marzec', 'kwiecień', 'maj', 'czerwiec', 'lipiec', 'sierpień', 'wrzesień', 'październik', 'listopad', 'grudzień'],
    mg: ['stycznia', 'lutego', 'marca', 'kwietnia', 'maja', 'czerwca', 'lipca', 'sierpnia', 'września', 'października', 'listopada', 'grudnia'],
    ms: ['sty', 'lut', 'mar', 'kwi', 'maj', 'cze', 'lip', 'sie', 'wrz', 'paź', 'lis', 'gru'] },
  en: { wd: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'],
    m: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
    ms: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] },
};
const DT = DATES[LANG] ?? DATES.pl;
export const WEEKDAYS = DT.wd, MONTHS = DT.m, MONTHS_GEN = DT.mg ?? DT.m, MONTHS_SHORT = DT.ms;
export const weekdayOf = (d) => WEEKDAYS[(d.getDay() + 6) % 7];
export const dayMonth = (d) => `${d.getDate()} ${MONTHS_GEN[d.getMonth()]}`;
// statyczny HTML (index.html): data-i18n="tekst" (zawartość), data-i18n-title / -placeholder / -aria / -html
export function translateDom(root = document) {
  if (!dict) return;
  document.documentElement.lang = LANG;
  for (const el of root.querySelectorAll('[data-i18n]')) el.textContent = t(el.dataset.i18n);
  for (const el of root.querySelectorAll('[data-i18n-html]')) el.innerHTML = t(el.dataset.i18nHtml);
  for (const el of root.querySelectorAll('[data-i18n-title]')) el.title = t(el.dataset.i18nTitle);
  for (const el of root.querySelectorAll('[data-i18n-placeholder]')) el.placeholder = t(el.dataset.i18nPlaceholder);
  for (const el of root.querySelectorAll('[data-i18n-aria]')) el.setAttribute('aria-label', t(el.dataset.i18nAria));
}

// statyczny HTML tłumaczymy od razu przy wczytaniu (ten moduł ładuje się przed modułami, które podpinają obsługę zdarzeń)
if (typeof document !== 'undefined') translateDom();

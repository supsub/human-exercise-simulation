import { t } from './i18n.js';
// Utrata grafiki 3D (WebGL): telefon przy braku pamięci potrafi odebrać stronie kontekst GPU –
// wtedy zamiast modelu jest białe pole ze „smutną buźką”, a strona sama się nie podnosi.
// Po utracie odświeżamy stronę (dane są w pamięci przeglądarki / na koncie, nic nie ginie),
// a gdy karta jest w tle – dopiero po powrocie do niej. Zabezpieczenie przed pętlą: najwyżej raz na 30 s,
// potem prośba o ręczne odświeżenie.
const KEY = 'hes.glReloadAt';
let pending = false;

function recover() {
  if (document.hidden) { document.addEventListener('visibilitychange', recover, { once: true }); return; }
  const last = +sessionStorage.getItem(KEY) || 0;
  if (Date.now() - last > 30000) { sessionStorage.setItem(KEY, String(Date.now())); location.reload(); return; }
  if (document.getElementById('gl-lost')) return;
  const box = document.createElement('div');
  box.id = 'gl-lost';
  box.className = 'gl-lost';
  box.innerHTML = `<p>${t('Przeglądarka wyłączyła grafikę 3D (zwykle z braku pamięci w telefonie).')}</p><button class="primary">${t('Odśwież stronę')}</button>`;
  box.querySelector('button').onclick = () => location.reload();
  document.body.appendChild(box);
}

export function guardContext(canvas) {
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    if (pending) return;
    pending = true;
    setTimeout(recover, 300);
  });
}

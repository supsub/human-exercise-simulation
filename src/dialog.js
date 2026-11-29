import { t } from './i18n.js';
// Okna dialogowe w stylu aplikacji (zamiast systemowych prompt / confirm z napisem „strona … says”).
// askText – pole tekstowe (np. nazwa treningu), askConfirm – pytanie tak / nie (np. usuwanie).
// Zwracają Promise: tekst albo null (anuluj) / true albo false. Enter zatwierdza, Esc i stuknięcie obok anulują.
// askChoice – trzy wyjścia: 'ok' (główny przycisk), 'alt' (drugi wariant), null (anuluj).
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function open({ title, text = '', input = null, ok = 'OK', cancel = t('Anuluj'), danger = false, alt = null }) {
  return new Promise((resolve) => {
    const prev = document.activeElement;
    const root = document.createElement('div');
    root.className = 'dlg-back';
    root.innerHTML = `<div class="dlg" role="dialog" aria-modal="true" aria-labelledby="dlg-title">
      <div class="dlg-title" id="dlg-title">${esc(title)}</div>
      ${text ? `<div class="dlg-text">${esc(text)}</div>` : ''}
      ${input ? `<input class="dlg-input" type="text" maxlength="60" value="${esc(input.value ?? '')}" placeholder="${esc(input.placeholder ?? '')}" enterkeyhint="done">` : ''}
      <div class="dlg-btns${alt ? ' three' : ''}"><button class="dlg-cancel">${esc(cancel)}</button>${alt ? `<button class="dlg-alt">${esc(alt)}</button>` : ''}<button class="dlg-ok primary${danger ? ' danger' : ''}">${esc(ok)}</button></div>
    </div>`;
    document.body.appendChild(root);
    const field = root.querySelector('.dlg-input'), okBtn = root.querySelector('.dlg-ok');
    const sync = () => { if (field) okBtn.disabled = !field.value.trim(); };
    const close = (value) => {
      removeEventListener('keydown', key, true);
      root.classList.add('out');
      setTimeout(() => root.remove(), 140);
      prev?.focus?.({ preventScroll: true });
      resolve(value);
    };
    const accept = () => { if (field && !field.value.trim()) return; close(field ? field.value.trim() : true); };
    const dismiss = () => close(field ? null : false);
    const key = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); dismiss(); }
      else if (e.key === 'Enter' && (field || document.activeElement === okBtn || !root.contains(document.activeElement))) { e.preventDefault(); e.stopPropagation(); accept(); }
    };
    addEventListener('keydown', key, true);
    field?.addEventListener('input', sync);
    sync();
    okBtn.onclick = accept;
    root.querySelector('.dlg-cancel').onclick = dismiss;
    root.querySelector('.dlg-alt')?.addEventListener('click', () => close('alt'));
    root.addEventListener('pointerdown', (e) => { if (e.target === root) dismiss(); });
    requestAnimationFrame(() => { root.classList.add('in'); if (field) { field.focus(); field.select(); } else okBtn.focus({ preventScroll: true }); });
  });
}

export const askText = (title, value = '', { ok = t('Zapisz'), placeholder = '', text = '' } = {}) =>
  open({ title, text, input: { value, placeholder }, ok });
export const askConfirm = (title, text = '', { ok = t('Usuń'), cancel = t('Anuluj'), danger = true } = {}) => open({ title, text, ok, cancel, danger });
export const askChoice = (title, text, { ok, alt, cancel = t('Anuluj') }) =>
  open({ title, text, ok, alt, cancel }).then((v) => (v === true ? 'ok' : v === 'alt' ? 'alt' : null));

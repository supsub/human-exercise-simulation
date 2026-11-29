// Zmiana kolejności przeciąganiem (jak przystanki w Mapach Google): przytrzymaj uchwyt ⋮⋮ i przesuń.
// Przeciągany wiersz jedzie za palcem/myszą, pozostałe płynnie rozsuwają się, robiąc miejsce;
// po puszczeniu onMove(from, to). Przy krawędzi przewijanej listy lista sama się przewija.
// Uchwyt (a nie cały wiersz), bo na telefonie wiersz służy też do przewijania i otwierania ćwiczenia.
export function sortable(list, { item, handle, onMove }) {
  for (const h of list.querySelectorAll(handle)) {
    h.addEventListener('click', (e) => e.stopPropagation());   // stuknięcie uchwytu nie otwiera ćwiczenia
    h.addEventListener('pointerdown', (e) => start(e, h));
  }
  function start(e, h) {
    if (e.button > 0) return;
    const row = h.closest(item), rows = [...list.querySelectorAll(item)], from = rows.indexOf(row);
    if (from < 0 || rows.length < 2) return;
    e.preventDefault();
    try { h.setPointerCapture(e.pointerId); } catch { /* zdarzenia syntetyczne (testy) */ }
    const rects = rows.map((r) => r.getBoundingClientRect());
    const gap = rects.length > 1 ? Math.max(0, rects[1].top - rects[0].bottom) : 0;
    const step = rects[from].height + gap;
    const mids = rects.map((r) => r.top + r.height / 2);
    const scroller = list.closest('.plan-scroll') ?? document.scrollingElement;
    const scroll0 = scroller.scrollTop, y0 = e.clientY;
    let y = e.clientY, to = from, raf = 0;
    row.classList.add('dragging');
    list.classList.add('sorting');
    rows.forEach((r) => { if (r !== row) r.style.transition = 'transform .18s ease'; });
    navigator.vibrate?.(8);

    const layout = () => {
      const dy = y - y0 + (scroller.scrollTop - scroll0);
      row.style.transform = `translateY(${dy}px)`;
      const c = mids[from] + dy;
      to = from;
      for (let i = 0; i < rows.length; i++) {
        if (i < from && c < mids[i]) { to = i; break; }
        if (i > from && c > mids[i]) to = i;
      }
      rows.forEach((r, i) => {
        if (r === row) return;
        const shift = i >= to && i < from ? step : i <= to && i > from ? -step : 0;
        r.style.transform = shift ? `translateY(${shift}px)` : '';
      });
    };
    // przewijanie przy krawędzi listy, dopóki palec tam jest
    const edge = () => {
      const b = scroller === document.scrollingElement ? { top: 0, bottom: innerHeight } : scroller.getBoundingClientRect();
      const v = y < b.top + 48 ? -8 : y > b.bottom - 48 ? 8 : 0;
      if (v) { scroller.scrollTop += v; layout(); }
      raf = requestAnimationFrame(edge);
    };
    raf = requestAnimationFrame(edge);
    const move = (ev) => { y = ev.clientY; layout(); };
    const end = () => {
      cancelAnimationFrame(raf);
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', end);
      removeEventListener('pointercancel', end);
      rows.forEach((r) => { r.style.transform = ''; r.style.transition = ''; });
      row.classList.remove('dragging');
      list.classList.remove('sorting');
      if (to !== from) onMove(from, to);
    };
    addEventListener('pointermove', move);
    addEventListener('pointerup', end);
    addEventListener('pointercancel', end);
  }
}

// Lo que se acomoda en la pantalla después de cada dibujo, sin que cada módulo se ocupe. Nunca toca lo que se imprime.
// - El signo y el número van juntos: "$ 1.000" no se parte en dos renglones.
// - Cada celda sabe el título de su columna: en el celular las tablas se ven como tarjetas (styles.css).
const FUERA = '#printArea, .doc, .receipt-box, .monto, option, textarea, script, style';
const MONTO = /((?:[−-] ?)?(?:US)?\$ -?\d[\d.]*(?:,\d+)?)/;

function montos(raiz) {
  const camino = document.createTreeWalker(raiz, NodeFilter.SHOW_TEXT);
  const textos = [];
  for (let t = raiz.nodeType === Node.TEXT_NODE ? raiz : camino.nextNode(); t; t = t === raiz ? null : camino.nextNode()) {
    // solo lo que tiene un monto de verdad: cambiar un texto por otro igual volvería a avisar sin fin
    if (MONTO.test(t.data) && t.parentElement && !t.parentElement.closest(FUERA)) textos.push(t);
  }
  // primero se mide todo y después se cambia: intercalado, cada cambio obligaría a medir de nuevo
  const enFila = textos.map((t) => /flex|grid/.test(getComputedStyle(t.parentElement).display));
  textos.forEach((t, i) => {
    const partes = t.data.split(MONTO).filter(Boolean).map((p) => {
      if (!MONTO.test(p)) return document.createTextNode(p);
      const s = document.createElement('span');
      s.className = 'monto';
      s.textContent = p;
      return s;
    });
    if (enFila[i] && partes.length > 1) { const todo = document.createElement('span'); todo.append(...partes); t.replaceWith(todo); } else t.replaceWith(...partes);
  });
}

function titulos(tabla) {
  if (tabla.closest(FUERA) || !tabla.tHead) return;
  const nombres = [...tabla.tHead.rows[0].cells].map((th) => (th.firstChild?.textContent || '').trim());
  [...tabla.tBodies].flatMap((b) => [...b.rows]).forEach((fila) => {
    if (fila.cells.length !== nombres.length) return;
    [...fila.cells].forEach((td, i) => {
      if (nombres[i]) td.dataset.titulo = nombres[i];
      const texto = td.textContent.trim();
      td.toggleAttribute('data-nada', (!texto || texto === '—') && !td.querySelector('button, input, select'));
    });
  });
}

export function vigilarPantalla() {
  new MutationObserver((cambios) => {
    const nuevos = new Set(cambios.flatMap((c) => [...c.addedNodes]).filter((n) => n.isConnected && (n.nodeType === Node.ELEMENT_NODE || n.nodeType === Node.TEXT_NODE)));
    const tablas = new Set();
    nuevos.forEach((n) => {
      const el = n.nodeType === Node.ELEMENT_NODE ? n : n.parentElement;
      el.querySelectorAll('table').forEach((t) => tablas.add(t));
      if (el.closest('table')) tablas.add(el.closest('table'));
    });
    tablas.forEach(titulos);
    nuevos.forEach(montos);
  }).observe(document.body, { childList: true, subtree: true });
}

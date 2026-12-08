// Il foglio dove si scrive, e i punti in cui si inseriscono tabelle e immagini.

import { segnaModifica } from "./modifiche.js";

export let foglio = null;
let dimensioneInAttesa = null;

export function avviaEditor() {
  foglio = document.getElementById("foglio");
  document.execCommand("styleWithCSS", false, true);

  document.getElementById("btn-interruzione").addEventListener("mousedown", (evento) => {
    evento.preventDefault();
  });
  document.getElementById("btn-interruzione").addEventListener("click", inserisciInterruzione);

  document.getElementById("scrivania").addEventListener("mousedown", (evento) => {
    if (evento.target.id === "scrivania" || evento.target.id === "zoom-contenitore") foglio.focus();
  });

  foglio.addEventListener("dblclick", (evento) => {
    if (evento.target.closest(".blocco-tabella, .blocco-intervallo-foglio, .blocco-immagine, .blocco-forma, .calcolo-testo, .interruzione, button, input, select, textarea")) return;
    const punto = document.caretPositionFromPoint?.(evento.clientX, evento.clientY);
    let range;
    if (punto) {
      range = document.createRange();
      range.setStart(punto.offsetNode, punto.offset);
    } else {
      range = document.caretRangeFromPoint?.(evento.clientX, evento.clientY);
    }
    if (!range || !foglio.contains(range.startContainer)) return;
    if (intervalloNelVuoto(range)) {
      let blocco = bloccoTestoPiuVicino(evento.clientX, evento.clientY);
      if (!blocco) {
        blocco = document.createElement("p");
        foglio.append(blocco);
      } else if (blocco.tagName !== "P" || haTestoVisibile(blocco)) {
        const rettangolo = blocco.getBoundingClientRect();
        const vuoto = document.createElement("p");
        if (evento.clientY < rettangolo.top) blocco.before(vuoto);
        else blocco.after(vuoto);
        blocco = vuoto;
      }
      range = rangeNelPuntoVuoto(blocco, evento.clientX, evento.clientY);
    }
    const selezione = window.getSelection();
    if (!selezione) return;
    evento.preventDefault();
    range.collapse(true);
    foglio.focus();
    selezione.removeAllRanges();
    selezione.addRange(range);
  });

  foglio.addEventListener("keydown", chiudiCampoConInvio);
  foglio.addEventListener("click", (evento) => {
    const bottone = evento.target.closest("[data-azione='elimina-interruzione']");
    if (!bottone) return;
    bottone.closest(".interruzione")?.remove();
    segnaModifica();
  });
}

export function ricordaDimensione(punti) {
  dimensioneInAttesa = punti;
}

export function convertiFontTemporanei(radice = foglio, interlinea = null) {
  if (!dimensioneInAttesa || !radice) return;
  const selezione = window.getSelection();
  const confini = selezione?.rangeCount && radice.contains(selezione.anchorNode) && radice.contains(selezione.focusNode)
    ? {
        ancora: selezione.anchorNode,
        offsetAncora: selezione.anchorOffset,
        fuoco: selezione.focusNode,
        offsetFuoco: selezione.focusOffset,
      }
    : null;
  const sostituzioni = new Map();
  radice.querySelectorAll('font[size="7"]').forEach((font) => {
    const span = document.createElement("span");
    span.style.fontSize = `${dimensioneInAttesa}pt`;
    if (interlinea) span.style.lineHeight = interlinea;
    while (font.firstChild) span.append(font.firstChild);
    font.replaceWith(span);
    sostituzioni.set(font, span);
  });
  if (!confini || !sostituzioni.size) return;
  selezione.setBaseAndExtent(
    sostituzioni.get(confini.ancora) || confini.ancora,
    confini.offsetAncora,
    sostituzioni.get(confini.fuoco) || confini.fuoco,
    confini.offsetFuoco,
  );
}

export function salvaCursore() {
  const selezione = window.getSelection();
  if (!selezione || !selezione.rangeCount || !foglio.contains(selezione.anchorNode)) return null;
  return selezione.getRangeAt(0).cloneRange();
}

export function ripristinaCursore(range) {
  foglio.focus({ preventScroll: true });
  if (!range) return;
  const selezione = window.getSelection();
  selezione.removeAllRanges();
  selezione.addRange(range);
}

export function inserisciBlocco(nodo) {
  foglio.focus();
  const selezione = window.getSelection();
  const dentro = selezione && selezione.rangeCount && foglio.contains(selezione.anchorNode);

  if (!dentro) {
    foglio.append(nodo);
    const vuoto = paragrafoVuoto();
    nodo.after(vuoto);
    poniCursore(vuoto);
    return;
  }

  const range = selezione.getRangeAt(0);
  if (!range.collapsed) range.deleteContents();

  const speciale = elementoDi(selezione.anchorNode)?.closest(".blocco-tabella, .blocco-intervallo-foglio, .blocco-immagine, .blocco-forma, .interruzione");
  if (speciale && foglio.contains(speciale)) {
    const vuoto = paragrafoVuoto();
    speciale.after(nodo);
    nodo.after(vuoto);
    poniCursore(vuoto);
    return;
  }

  const blocco = bloccoDiretto(selezione.anchorNode);
  if (!blocco) {
    foglio.append(nodo);
    const vuoto = paragrafoVuoto();
    nodo.after(vuoto);
    poniCursore(vuoto);
    return;
  }

  if (blocco.tagName === "UL" || blocco.tagName === "OL") {
    const vuoto = paragrafoVuoto();
    blocco.after(nodo);
    nodo.after(vuoto);
    poniCursore(vuoto);
    return;
  }

  const dopo = dividiBlocco(blocco);
  blocco.after(nodo);
  if (dopo) nodo.after(dopo);
  else if (!nodo.nextElementSibling) nodo.after(paragrafoVuoto());
  poniCursore(nodo.nextElementSibling || nodo);
}

function inserisciInterruzione() {
  const blocco = document.createElement("div");
  blocco.className = "interruzione";
  blocco.contentEditable = "false";
  const testo = document.createElement("span");
  testo.textContent = "Interruzione di pagina";
  const elimina = document.createElement("button");
  elimina.type = "button";
  elimina.className = "solo-editor";
  elimina.dataset.azione = "elimina-interruzione";
  elimina.textContent = "Elimina";
  blocco.append(testo, elimina);
  inserisciBlocco(blocco);
  segnaModifica();
}

function chiudiCampoConInvio(evento) {
  if (evento.key === "Enter" && evento.target.matches("input, textarea")) evento.target.blur();
}

function intervalloNelVuoto(range) {
  const nodo = range.startContainer;
  if (nodo === foglio) return true;
  if (nodo.nodeType === Node.TEXT_NODE && !nodo.textContent.trim()) {
    const blocco = nodo.parentElement?.closest("p, h1, h2, h3, h4, h5, h6");
    return nodo.parentElement === foglio || Boolean(blocco && !haTestoVisibile(blocco));
  }
  return nodo.nodeType === Node.ELEMENT_NODE
    && nodo.matches("p, h1, h2, h3, h4, h5, h6")
    && !haTestoVisibile(nodo);
}

function haTestoVisibile(elemento) {
  return Boolean(elemento.textContent.replace(/\u200b/g, "").trim());
}

function bloccoTestoPiuVicino(x, y) {
  const blocchi = [...foglio.querySelectorAll("p, h1, h2, h3, h4, h5, h6")]
    .filter((blocco) => blocco.dataset.generato !== "indice" && !blocco.closest(".blocco-tabella, .blocco-intervallo-foglio, .blocco-immagine, .blocco-forma, .interruzione"));
  if (!blocchi.length) return null;

  return blocchi.reduce((piuVicino, blocco) => {
    const rettangolo = blocco.getBoundingClientRect();
    const distanzaX = Math.max(rettangolo.left - x, 0, x - rettangolo.right);
    const distanzaY = Math.max(rettangolo.top - y, 0, y - rettangolo.bottom);
    const distanza = distanzaX ** 2 + distanzaY ** 2;
    return distanza < piuVicino.distanza ? { blocco, distanza } : piuVicino;
  }, { blocco: blocchi[0], distanza: Infinity }).blocco;
}

function rangeNelPuntoVuoto(blocco, x, y) {
  const rettangolo = blocco.getBoundingClientRect();
  const stile = getComputedStyle(blocco);
  const altezzaRiga = parseFloat(stile.lineHeight) || parseFloat(stile.fontSize) * 1.2;
  const righe = Math.max(0, Math.floor((y - rettangolo.top) / altezzaRiga));
  const larghezzaSpazio = misuraSpazio(blocco);
  const distanzaOrizzontale = Math.max(0, Math.min(x - rettangolo.left, rettangolo.width));
  const spazi = Math.floor(distanzaOrizzontale / larghezzaSpazio);

  blocco.replaceChildren();
  for (let i = 0; i < righe; i += 1) blocco.append(document.createElement("br"));
  const testo = spazi ? document.createTextNode("\u00a0".repeat(spazi)) : null;
  if (testo) blocco.append(testo);
  else if (!righe) blocco.append(document.createElement("br"));

  const range = document.createRange();
  if (testo) range.setStart(testo, testo.length);
  else range.setStart(blocco, righe);
  range.collapse(true);
  return range;
}

function misuraSpazio(elemento) {
  const canvas = document.createElement("canvas");
  const contesto = canvas.getContext("2d");
  if (!contesto) return 4;
  contesto.font = getComputedStyle(elemento).font;
  return contesto.measureText("\u00a0").width || 4;
}

function dividiBlocco(blocco) {
  const selezione = window.getSelection();
  if (!selezione.rangeCount) return null;
  const origine = selezione.getRangeAt(0);
  if (!blocco.contains(origine.startContainer)) return null;

  const range = document.createRange();
  range.setStart(origine.startContainer, origine.startOffset);
  range.setEnd(blocco, blocco.childNodes.length);
  const coda = range.extractContents();
  const dopo = blocco.cloneNode(false);
  dopo.append(coda);
  if (!dopo.textContent && !dopo.querySelector("br, img")) return null;
  if (!blocco.textContent && !blocco.querySelector("br, img")) blocco.append(document.createElement("br"));
  return dopo;
}

function paragrafoVuoto() {
  const p = document.createElement("p");
  p.append(document.createElement("br"));
  return p;
}

function poniCursore(elemento) {
  const selezione = window.getSelection();
  const range = document.createRange();
  range.selectNodeContents(elemento);
  range.collapse(true);
  selezione.removeAllRanges();
  selezione.addRange(range);
  elemento.scrollIntoView({ block: "nearest" });
}

function elementoDi(nodo) {
  return nodo.nodeType === 1 ? nodo : nodo.parentElement;
}

function bloccoDiretto(nodo) {
  let elemento = elementoDi(nodo);
  if (!elemento || elemento === foglio) return null;
  while (elemento.parentElement && elemento.parentElement !== foglio) elemento = elemento.parentElement;
  return elemento.parentElement === foglio ? elemento : null;
}

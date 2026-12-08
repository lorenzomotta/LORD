// Grassetto, corsivo, titoli, allineamento e le altre formattazioni del testo.

import { convertiFontTemporanei, foglio, ricordaDimensione, salvaCursore, ripristinaCursore } from "./editor.js";
import { aggiornaPagineFoglio } from "./pagine-foglio.js";
import { segnaModifica } from "./modifiche.js";
import { applicaInterlinea } from "./interlinea.js";
import { applicaStileParagrafo } from "./stili-documento.js";
import { celleTabellaSelezionate, cellaTabellaInModifica, impostaStileCella } from "./tabelle.js";
import { allineaDidascaliaSeCursore, ricordaAllineaScelto } from "./immagini.js";

const COMANDI = ["bold", "italic", "underline", "strikeThrough", "justifyLeft", "justifyCenter", "justifyRight", "justifyFull"];
const FASCE = "#intestazione-foglio, #pie-foglio";

export function avviaFormato() {
  document.querySelectorAll("[data-formato]").forEach((bottone) => {
    bottone.addEventListener("mousedown", (evento) => evento.preventDefault());
    bottone.addEventListener("click", () => {
      if (applicaFormatoTabella(bottone.dataset.formato)) {
        segnaModifica();
        aggiornaPulsanti();
        return;
      }
      if (allineaDidascaliaSeCursore(bottone.dataset.formato)) {
        segnaModifica();
        aggiornaPulsanti();
        return;
      }
      eseguiFormato(bottone.dataset.formato);
      segnaModifica();
      aggiornaPulsanti();
    });
  });

  preparaScelta("font", (valore) => {
    const tdInEditazione = cellaTabellaInModifica();
    if (!tdInEditazione) {
      const celle = celleTabellaSelezionate();
      if (celle.length) {
        celle.forEach((td) => impostaStileCella(td, "font", valore));
        return;
      }
    }
    if (impostaStileNelCursoreVuoto({ fontFamily: valore })) return;
    document.execCommand("fontName", false, valore);
  });
  preparaScelta("dimensione", (valore) => applicaDimensione(valore));
  preparaScelta("dimensione-preimpostata", (valore) => {
    if (!valore) return;
    const campo = document.getElementById("dimensione");
    campo.value = valore;
    campo.dataset.valoreValido = valore;
    document.getElementById("dimensione-preimpostata").value = "";
    applicaDimensione(valore);
  });
  preparaScelta("stile-paragrafo", applicaStileParagrafo);
  preparaScelta("interlinea", applicaInterlinea);
  preparaScelta("interlinea-preimpostata", (valore) => {
    if (!valore) return;
    const campo = document.getElementById("interlinea");
    campo.value = valore;
    campo.dataset.valoreValido = valore;
    document.getElementById("interlinea-preimpostata").value = "";
    applicaInterlinea(valore);
  });

  foglio.addEventListener("input", () => {
    if (document.activeElement?.matches("input, textarea")) return;
    document.querySelectorAll(".formato-cursore-vuoto, .formato-riga-vuota").forEach((segnaposto) => {
      const testo = (segnaposto.textContent || "").replace(/\u200b/g, "");
      if (!testo) return;

      segnaposto.classList.remove("formato-cursore-vuoto", "formato-riga-vuota");
      segnaposto.textContent = testo;

      const selezione = window.getSelection();
      if (!selezione) return;
      const nodoTesto = segnaposto.firstChild;
      if (!nodoTesto) return;
      const nuovoRange = document.createRange();
      nuovoRange.setStart(nodoTesto, nodoTesto.textContent.length);
      nuovoRange.collapse(true);
      selezione.removeAllRanges();
      selezione.addRange(nuovoRange);
    });
    convertiFontTemporanei();
  });
  document.addEventListener("selectionchange", aggiornaPulsanti);
  foglio.addEventListener("keydown", gestisciInvioRiga, true);
}

function preparaScelta(id, applica) {
  const controllo = document.getElementById(id);
  const numerico = controllo.type === "number";
  const involucro = numerico ? controllo.closest(".controllo-numerico") : controllo;
  let memoria = null;
  let sceltaInvariata = false;

  if (numerico) {
    const aggiornaMemoria = (evento) => {
      const elemento = evento.target.nodeType === Node.ELEMENT_NODE
        ? evento.target
        : evento.target.parentElement;
      if (elemento?.closest?.(`#foglio, ${FASCE}`)) memoria = salvaZona();
    };
    document.addEventListener("mouseup", aggiornaMemoria, true);
    document.addEventListener("keyup", aggiornaMemoria, true);
    involucro.addEventListener("focusin", () => {
      if (!memoria) memoria = salvaZona();
    });
    preparaFrecceNumeriche(controllo, involucro);
  }

  involucro.addEventListener("mousedown", () => {
    if (!numerico || !memoria) memoria = salvaZona();
    sceltaInvariata = true;
  });
  controllo.addEventListener("change", () => {
    sceltaInvariata = false;
    if (numerico) {
      const valore = controllo.valueAsNumber;
      if (!Number.isFinite(valore) || valore < Number(controllo.min)) {
        controllo.reportValidity();
        return;
      }
      controllo.dataset.valoreValido = controllo.value;
    }
    ripristinaZona(memoria, numerico);
    applica(controllo.value);
    if (numerico) memoria = salvaZona() || memoria;
    segnaModifica();
  });
  // Se la tendina è già su INDICE e lo riselezioni, il browser non avvisa: lo applichiamo lo stesso.
  if (id === "stile-paragrafo") {
    controllo.addEventListener("blur", () => {
      if (!sceltaInvariata) return;
      sceltaInvariata = false;
      if (controllo.value !== "INDICE" && controllo.value !== "INDICE2") return;
      ripristinaZona(memoria, false);
      applica(controllo.value);
      segnaModifica();
    });
  }
}

function preparaFrecceNumeriche(controllo, involucro) {
  involucro.querySelectorAll("[data-variazione]").forEach((bottone) => {
    bottone.addEventListener("mousedown", (evento) => evento.preventDefault());
    bottone.addEventListener("click", () => {
      const minimo = Number(controllo.min);
      const attuale = controllo.valueAsNumber;
      const base = Number.isFinite(attuale) ? attuale : minimo;
      const passo = Number(controllo.step);
      const valore = Math.max(minimo, Math.round((base + passo * Number(bottone.dataset.variazione)) * 1000000) / 1000000);
      if (valore === base) return;
      controllo.value = String(valore);
      controllo.dispatchEvent(new Event("change", { bubbles: true }));
    });
  });
}

function salvaZona() {
  const selezione = window.getSelection();
  if (!selezione?.rangeCount) return null;
  const fascia = zonaDalNodo(selezione.anchorNode);
  if (fascia) return { fascia, range: selezione.getRangeAt(0).cloneRange() };
  const range = salvaCursore();
  return range ? { fascia: null, range } : null;
}

function ripristinaZona(memoria, mantieniFocus = false) {
  if (!memoria) return;
  if (memoria.fascia) {
    if (!mantieniFocus) memoria.fascia.focus();
    const selezione = window.getSelection();
    selezione.removeAllRanges();
    selezione.addRange(memoria.range);
    return;
  }
  if (!mantieniFocus) {
    ripristinaCursore(memoria.range);
    return;
  }
  const selezione = window.getSelection();
  selezione.removeAllRanges();
  selezione.addRange(memoria.range);
}

function zonaDalNodo(nodo) {
  const elemento = nodo && (nodo.nodeType === 1 ? nodo : nodo.parentElement);
  return elemento?.closest?.(FASCE) || null;
}

function zonaScrittura() {
  return zonaDalNodo(window.getSelection()?.anchorNode) || foglio;
}

const ENFASI = {
  bold: { prop: "fontWeight", on: "700", off: "400", acceso: (stile) => Number(stile.fontWeight) >= 600, tag: ["B", "STRONG"] },
  italic: { prop: "fontStyle", on: "italic", off: "normal", acceso: (stile) => stile.fontStyle === "italic", tag: ["I", "EM"] },
};

// Grassetto e corsivo si scrivono sul testo, così vincono sullo stile del paragrafo.
// Il clic non deve riportare la vista all'inizio del foglio.
export function eseguiFormato(comando) {
  const scrivania = document.getElementById("scrivania");
  const alto = scrivania?.scrollTop ?? 0;
  const sinistra = scrivania?.scrollLeft ?? 0;
  const memoria = salvaCursore();
  const zona = zonaScrittura();
  zona.focus({ preventScroll: true });
  if (memoria) {
    const selezione = window.getSelection();
    selezione.removeAllRanges();
    try {
      selezione.addRange(memoria);
    } catch {
      /* il punto non è più nel foglio */
    }
  }
  if (!applicaEnfasi(comando)) {
    ricordaAllineaScelto(comando);
    document.execCommand(comando, false, null);
  }
  const rimetti = () => {
    if (!scrivania) return;
    scrivania.scrollTop = alto;
    scrivania.scrollLeft = sinistra;
  };
  rimetti();
  requestAnimationFrame(rimetti);
}

function applicaEnfasi(comando) {
  const def = ENFASI[comando];
  if (!def) return false;
  const selezione = window.getSelection();
  if (!selezione?.rangeCount) return false;
  const range = selezione.getRangeAt(0);
  const ancora = range.startContainer.nodeType === 1 ? range.startContainer : range.startContainer.parentElement;
  if (!ancora?.closest("#foglio, #intestazione-foglio, #pie-foglio")) return false;
  if (ancora.closest("td, input, textarea, select, .blocco-immagine, .blocco-forma, [data-generato='indice']")) return false;
  const valore = def.acceso(getComputedStyle(ancora)) ? def.off : def.on;

  if (range.collapsed) {
    const blocco = ancora.closest("p, h1, h2, h3, h4, h5, h6, li, div");
    if (!blocco || blocco.id === "foglio") return false;
    forzaEnfasi(blocco, def, valore);
    return true;
  }

  const span = document.createElement("span");
  span.style[def.prop] = valore;
  const pezzo = range.extractContents();
  forzaEnfasi(pezzo, def, valore);
  span.append(pezzo);
  range.insertNode(span);
  const nuovo = document.createRange();
  nuovo.selectNodeContents(span);
  selezione.removeAllRanges();
  selezione.addRange(nuovo);
  return true;
}

function forzaEnfasi(nodo, def, valore) {
  const visita = (el) => {
    if (el.nodeType !== 1) return;
    if (el.matches?.(".blocco-immagine, .blocco-tabella, .blocco-forma, img")) return;
    if (def.tag.includes(el.tagName) || el.style?.[def.prop]) el.style[def.prop] = valore;
    [...el.childNodes].forEach(visita);
  };
  if (nodo.nodeType === 11) [...nodo.childNodes].forEach(visita);
  else {
    visita(nodo);
    nodo.style[def.prop] = valore;
  }
}

function applicaDimensione(punti) {
  const tdInEditazione = cellaTabellaInModifica();
  if (!tdInEditazione) {
    const celle = celleTabellaSelezionate();
    if (celle.length) {
      celle.forEach((td) => {
        impostaStileCella(td, "interlinea", "");
        impostaStileCella(td, "dimensione", punti);
      });
      return;
    }
  }
  ricordaDimensione(punti);
  const interlinea = document.getElementById("interlinea")?.value;
  const stileVuoto = { fontSize: `${punti}pt` };
  if (interlinea) stileVuoto.lineHeight = interlinea;
  if (impostaStileNelCursoreVuoto(stileVuoto)) return;
  const fascia = zonaDalNodo(window.getSelection()?.anchorNode);
  document.execCommand("styleWithCSS", false, false);
  document.execCommand("fontSize", false, "7");
  document.execCommand("styleWithCSS", false, true);
  convertiFontTemporanei(fascia || foglio, interlinea);
}

function aggiornaPulsanti() {
  const attivo = document.activeElement;
  const dentro = foglio && attivo && (attivo === foglio || foglio.contains(attivo) || attivo.closest?.(FASCE));
  for (const comando of COMANDI) {
    const bottone = document.querySelector(`[data-formato="${comando}"]`);
    if (!bottone) continue;
    bottone.classList.toggle("premuto", Boolean(dentro && document.queryCommandState(comando)));
  }
  if (dentro) mostraCarattere();
}

// Carattere e dimensione della parola dove sta il cursore.
function mostraCarattere() {
  const nodo = window.getSelection()?.anchorNode;
  const elemento = nodo?.nodeType === 1 ? nodo : nodo?.parentElement;
  if (!elemento) return;
  const stile = getComputedStyle(elemento);

  const font = stile.fontFamily.split(",")[0].replace(/['"]/g, "").trim().toLowerCase();
  const sceltaFont = document.getElementById("font");
  const trovato = [...sceltaFont.options].find((voce) => voce.value.toLowerCase() === font);
  if (trovato) sceltaFont.value = trovato.value;

  const punti = Math.round(parseFloat(stile.fontSize) * 0.75 * 2) / 2;
  if (punti > 0) mostraDimensione(String(punti));
}

// Aggiorna la dimensione visualizzata in base al punto in cui si trova il cursore.
function mostraDimensione(valore) {
  const campo = document.getElementById("dimensione");
  campo.value = valore;
  campo.dataset.valoreValido = valore;
}

function applicaFormatoTabella(comando) {
  if (cellaTabellaInModifica()) return false;
  const celle = celleTabellaSelezionate();
  if (!celle.length) return false;

  const stile = {
    bold: "grassetto",
    italic: "corsivo",
    underline: "sottolineato",
    strikeThrough: "barrato",
  }[comando];
  if (stile) {
    const acceso = !celle.every((td) => td.dataset[stile] === "1");
    celle.forEach((td) => impostaStileCella(td, stile, acceso ? "1" : ""));
    return true;
  }

  const allinea = {
    justifyLeft: "sinistra",
    justifyCenter: "centro",
    justifyRight: "destra",
  }[comando];
  if (allinea) {
    celle.forEach((td) => impostaStileCella(td, "allinea", allinea));
    return true;
  }
  if (comando === "justifyFull") {
    celle.forEach((td) => impostaStileCella(td, "allinea", "giustifica"));
    return true;
  }
  return false;
}

function impostaStileNelCursoreVuoto(stile) {
  const selezione = window.getSelection();
  if (!selezione?.rangeCount) return false;
  const range = selezione.getRangeAt(0);
  if (!range.collapsed) return false;

  const nodo = range.startContainer.nodeType === Node.ELEMENT_NODE
    ? range.startContainer
    : range.startContainer.parentElement;
  if (!nodo) return false;
  const zona = nodo.closest("#foglio, #intestazione-foglio, #pie-foglio");
  if (!zona || nodo.closest("td, input, textarea, select, .blocco-immagine, .blocco-forma")) return false;

  const blocco = nodo.closest("p, h1, h2, h3, h4, li, div") || zona;
  if ((blocco.textContent || "").replace(/\u200b/g, "").trim()) return false;

  let segnaposto = nodo.closest(".formato-cursore-vuoto");
  if (!segnaposto) {
    segnaposto = document.createElement("span");
    segnaposto.className = "formato-cursore-vuoto";
    segnaposto.textContent = "\u200b";
    range.insertNode(segnaposto);
  }

  Object.entries(stile).forEach(([proprieta, valore]) => {
    segnaposto.style[proprieta] = valore;
  });

  const nuovoTesto = segnaposto.firstChild || segnaposto.appendChild(document.createTextNode("\u200b"));
  const nuovoRange = document.createRange();
  nuovoRange.setStart(nuovoTesto, nuovoTesto.textContent.length);
  nuovoRange.collapse(true);
  selezione.removeAllRanges();
  selezione.addRange(nuovoRange);
  return true;
}

function gestisciInvioRiga(evento) {
  if (evento.key !== "Enter" || evento.altKey || evento.ctrlKey || evento.metaKey) return;
  const selezione = window.getSelection();
  if (!selezione?.rangeCount) return;
  const range = selezione.getRangeAt(0);

  const origine = range.startContainer.nodeType === Node.ELEMENT_NODE
    ? range.startContainer
    : range.startContainer.parentElement;
  if (!origine || origine.closest("td, input, textarea, select, .blocco-immagine, .blocco-forma")) return;

  const zona = origine.closest("#foglio, #intestazione-foglio, #pie-foglio");
  if (!zona) return;

  evento.preventDefault();
  const elementoStile = origine.closest("span, b, strong, i, em, u, s, a, font, p, div, h1, h2, h3, h4, li") || zona;
  const stile = getComputedStyle(elementoStile);

  const br = document.createElement("br");
  const segnaposto = document.createElement("span");
  segnaposto.className = "formato-riga-vuota";
  segnaposto.textContent = "\u200b";
  segnaposto.style.fontFamily = stile.fontFamily;
  segnaposto.style.fontSize = stile.fontSize;
  segnaposto.style.fontWeight = stile.fontWeight;
  segnaposto.style.fontStyle = stile.fontStyle;
  segnaposto.style.textDecoration = stile.textDecoration;
  segnaposto.style.color = stile.color;
  if (stile.lineHeight !== "normal") segnaposto.style.lineHeight = stile.lineHeight;

  range.deleteContents();
  range.insertNode(br);
  br.after(segnaposto);

  const nuovoRange = document.createRange();
  nuovoRange.setStart(segnaposto.firstChild, 0);
  nuovoRange.collapse(true);
  selezione.removeAllRanges();
  selezione.addRange(nuovoRange);
  segnaModifica();
  aggiornaPagineFoglio();
}

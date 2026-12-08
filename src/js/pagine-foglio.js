// Mostra, mentre si scrive, dove finisce una pagina e inizia la successiva.

import { opzioniPagina } from "./documento.js";
import { foglio, salvaCursore } from "./editor.js";
import { sistemaFasce } from "./fasce-foglio.js";
import { segnaModifica } from "./modifiche.js";
import { bloccoDiretto, cursoreAllaFine, cursoreAllInizio } from "./proteggi-blocchi.js";
import { zoomPagina } from "./zoom-pagina.js";

let ultimaFirma = "";
let timer = 0;
let haSpezzato = false;

const BLOCCHI_TESTO = new Set(["P", "DIV", "LI", "H1", "H2", "H3", "H4", "H5", "H6", "BLOCKQUOTE"]);

export function avviaPagineFoglio() {
  const osserva = new ResizeObserver(() => programma());
  osserva.observe(foglio);
  foglio.addEventListener("input", (evento) => {
    if (evento.target.closest("input, textarea")) return;
    programma();
  });
  foglio.addEventListener("load", () => programma(), true);
  foglio.addEventListener("keydown", saltaStacco);
  document.addEventListener("relazione-modificata", programma);
  document.addEventListener("formato-pagina", programma);
  aggiornaPagineFoglio();
}

function programma() {
  clearTimeout(timer);
  timer = setTimeout(aggiornaPagineFoglio, 60);
}

export function aggiornaPagineFoglio() {
  const { altezza, sopra, sotto, utile } = misuraPagina();
  const stacco = staccoPx();
  const desiderati = calcolaSpezzature(utile);
  const opzioni = opzioniPagina();
  const firma = `${altezza}|${sopra}|${sotto}|${opzioni.margineSinistra}|${opzioni.margineDestra}|${opzioni.distanzaIntestazione}|${opzioni.numeri}|${opzioni.posizione}|${firmaContenuto()}`;
  const giaPronte = firma === ultimaFirma && stessiTagli(desiderati) && document.querySelector(".carta-pagina");
  if (giaPronte) return;

  if (!stessiTagli(desiderati)) {
    tieniCursore(() => {
      foglio.querySelectorAll(":scope > .taglio-pagina").forEach((nodo) => nodo.remove());
      for (const nodo of desiderati) {
        const taglio = creaTaglio();
        if (nodo) nodo.before(taglio);
        else foglio.append(taglio);
      }
    });
  }

  sistemaTagli(altezza, sopra, sotto, stacco);
  ultimaFirma = firma;
  if (!haSpezzato) return;
  mostraCursore();
  segnaModifica();
}

function tieniCursore(azione) {
  const range = salvaCursore();
  azione();
  if (!range) return;
  const attivo = document.activeElement;
  if (attivo && attivo !== foglio && !foglio.contains(attivo)) return;
  const selezione = window.getSelection();
  if (!selezione) return;
  try {
    selezione.removeAllRanges();
    selezione.addRange(range);
  } catch {
    /* Il cursore era su un pezzo appena spostato. */
  }
}

function creaTaglio() {
  const taglio = document.createElement("div");
  taglio.className = "taglio-pagina solo-editor";
  taglio.contentEditable = "false";
  taglio.setAttribute("aria-hidden", "true");
  taglio.innerHTML = '<div class="taglio-vuoto"></div><div class="taglio-stacco"><span></span></div><div class="taglio-margine"></div>';
  return taglio;
}

function calcolaSpezzature(utile) {
  const blocchi = blocchiContenuto();
  const spezzaPrima = [];
  let fine = 0;
  let margineAperto = 0;
  let giri = 0;
  haSpezzato = false;

  try {
    for (let i = 0; i < blocchi.length; i += 1) {
      const blocco = blocchi[i];
      if (!blocco?.isConnected) continue;
      const mt = margine(blocco, "marginTop");
      const mb = margine(blocco, "marginBottom");
      const h = blocco.offsetHeight;
      const bordoPrecedente = fine - margineAperto;
      const fineSeResta = bordoPrecedente + Math.max(margineAperto, mt) + h + mb;
      const debordaQui = fine > 0 && fineSeResta > utile + 0.5;
      const debordaPagina = fine === 0 && h + mt + mb > utile + 0.5;

      if ((debordaQui || debordaPagina) && giri < 50) {
        const maxH = debordaQui
          ? utile - bordoPrecedente - Math.max(margineAperto, mt) - mb
          : utile - mt - mb;
        const nuovo = spezzaSeDeborda(blocco, maxH);
        if (nuovo && blocco.offsetHeight < h - 0.5) {
          blocchi.splice(i + 1, 0, nuovo);
          haSpezzato = true;
          giri += 1;
          i -= 1;
          continue;
        }
      }

      if (debordaQui) {
        spezzaPrima.push(blocco);
        if (giri < 50 && h + mt + mb > utile + 0.5 && spezzabile(blocco)) {
          fine = 0;
          margineAperto = 0;
          giri += 1;
          i -= 1;
          continue;
        }
        fine = mt + h + mb;
      } else {
        fine = fineSeResta;
      }
      margineAperto = mb;

      if (blocco.classList.contains("interruzione")) {
        spezzaPrima.push(blocchi[i + 1] || null);
        fine = 0;
        margineAperto = 0;
      }
    }
  } finally {
    togliMarcaCursore();
  }

  return spezzaPrima.filter((nodo, indice) => indice === 0 || nodo !== spezzaPrima[indice - 1]);
}

// Se il paragrafo ha più a capo e non entra nello spazio rimasto,
// le righe che ci stanno restano. Il resto inizia sulla pagina dopo.
function spezzaSeDeborda(blocco, maxAltezza) {
  if (!(maxAltezza > 12) || !spezzabile(blocco)) return null;
  const brs = aCapoDelBlocco(blocco);
  if (brs.length < 1) return null;
  let scelto = null;
  let basso = 0;
  let alto = brs.length - 1;
  while (basso <= alto) {
    const mezzo = (basso + alto) >> 1;
    const altezza = altezzaPrimaDi(blocco, brs[mezzo]);
    if (altezza <= maxAltezza + 0.5) {
      if (altezza > 0) scelto = brs[mezzo];
      basso = mezzo + 1;
    } else {
      alto = mezzo - 1;
    }
  }
  if (!scelto) return null;
  return spezzaAlBr(blocco, scelto);
}

function spezzabile(blocco) {
  if (!BLOCCHI_TESTO.has(blocco.tagName)) return false;
  if (blocco.dataset.generato === "indice") return false;
  if (blocco.getAttribute("contenteditable") === "false") return false;
  return !blocco.matches(".blocco-immagine, .blocco-tabella, .blocco-forma, .blocco-intervallo-foglio, .interruzione, .barra-indice, .taglio-pagina, .titolo-indice, .voce-indice, .misura-spezza");
}

function aCapoDelBlocco(blocco) {
  return [...blocco.querySelectorAll("br")].filter((br) => {
    if (br.closest(".blocco-immagine, .blocco-tabella, .blocco-forma, .blocco-intervallo-foglio, td, th, .didascalia")) return false;
    let nodo = br.parentElement;
    while (nodo && nodo !== blocco) {
      if (BLOCCHI_TESTO.has(nodo.tagName)) return false;
      nodo = nodo.parentElement;
    }
    return nodo === blocco;
  });
}

function altezzaPrimaDi(blocco, br) {
  const indice = aCapoDelBlocco(blocco).indexOf(br);
  if (indice < 0) return blocco.offsetHeight;
  const clone = blocco.cloneNode(true);
  clone.classList.add("misura-spezza");
  clone.removeAttribute("id");
  clone.querySelectorAll("[data-cursore-spezza]").forEach((nodo) => nodo.remove());
  clone.style.position = "absolute";
  clone.style.visibility = "hidden";
  clone.style.pointerEvents = "none";
  clone.style.boxSizing = "border-box";
  clone.style.width = `${blocco.offsetWidth}px`;
  clone.style.height = "auto";
  clone.style.maxHeight = "none";
  clone.style.minHeight = "0";
  const brClone = aCapoDelBlocco(clone)[indice];
  if (!brClone) return blocco.offsetHeight;
  const segno = brClone.previousSibling;
  if (segno?.nodeType === 1 && segno.classList?.contains("segno-a-capo")) segno.remove();
  const range = document.createRange();
  range.setStartBefore(brClone);
  range.setEnd(clone, clone.childNodes.length);
  range.deleteContents();
  foglio.append(clone);
  const altezza = clone.offsetHeight;
  clone.remove();
  return altezza;
}

function spezzaAlBr(blocco, br) {
  marcaCursore(blocco);
  const segno = br.previousSibling;
  if (segno?.nodeType === 1 && segno.classList?.contains("segno-a-capo")) segno.remove();
  const range = document.createRange();
  range.setStartAfter(br);
  range.setEnd(blocco, blocco.childNodes.length);
  const estratto = range.extractContents();
  br.remove();
  const nuovo = blocco.cloneNode(false);
  nuovo.removeAttribute("id");
  if (estratto.childNodes.length) nuovo.append(estratto);
  else nuovo.append(document.createElement("br"));
  if (!blocco.childNodes.length) blocco.append(document.createElement("br"));
  blocco.after(nuovo);
  return nuovo;
}

function marcaCursore(blocco) {
  if (foglio.querySelector("[data-cursore-spezza]")) return;
  const selezione = window.getSelection();
  if (!selezione?.rangeCount || !selezione.isCollapsed) return;
  if (!blocco.contains(selezione.anchorNode)) return;
  const attivo = document.activeElement;
  if (attivo?.closest?.("input, textarea, select")) return;
  const segno = document.createElement("span");
  segno.dataset.cursoreSpezza = "1";
  segno.textContent = "\u200b";
  selezione.getRangeAt(0).insertNode(segno);
}

function togliMarcaCursore() {
  const segno = foglio?.querySelector("[data-cursore-spezza]");
  if (!segno?.parentNode) return;
  const parent = segno.parentNode;
  const index = [...parent.childNodes].indexOf(segno);
  segno.remove();
  const selezione = window.getSelection();
  if (!selezione) return;
  const range = document.createRange();
  range.setStart(parent, Math.min(index, parent.childNodes.length));
  range.collapse(true);
  selezione.removeAllRanges();
  selezione.addRange(range);
}

function mostraCursore() {
  const selezione = window.getSelection();
  if (!selezione?.rangeCount || !foglio.contains(selezione.anchorNode)) return;
  const scrivania = document.getElementById("scrivania");
  if (!scrivania) return;
  const rect = selezione.getRangeAt(0).getClientRects()[0];
  if (!rect) return;
  const vista = scrivania.getBoundingClientRect();
  const scala = zoomPagina() || 1;
  if (rect.top < vista.top + 8) scrivania.scrollTop -= (vista.top + 24 - rect.top) / scala;
  else if (rect.bottom > vista.bottom - 8) scrivania.scrollTop += (rect.bottom - vista.bottom + 24) / scala;
}

function sistemaTagli(altezza, sopra, sotto, stacco) {
  const tagli = [...foglio.querySelectorAll(":scope > .taglio-pagina")];
  const carte = [];
  let cardTop = 0;

  tagli.forEach((taglio, indice) => {
    const margineBasso = taglio.querySelector(".taglio-margine");
    margineBasso.style.height = `${sopra}px`;
    taglio.style.height = "0px";

    const prima = vicino(taglio, "previousElementSibling");
    const dopo = vicino(taglio, "nextElementSibling");
    const mt = dopo ? margine(dopo, "marginTop") : 0;
    const fondoPrima = prima ? prima.offsetTop + prima.offsetHeight + margine(prima, "marginBottom") : taglio.offsetTop;
    const cardBottom = Math.max(cardTop + altezza, fondoPrima + sotto);
    const target = cardBottom + stacco + sopra + mt;

    if (dopo) {
      let h = Math.max(stacco + sopra, target - dopo.offsetTop);
      taglio.style.height = `${h}px`;
      const errore = target - dopo.offsetTop;
      if (Math.abs(errore) > 1) {
        h = Math.max(stacco + sopra, h + errore);
        taglio.style.height = `${h}px`;
      }
    } else {
      const h = Math.max(stacco + sopra, cardBottom + stacco + sopra - taglio.offsetTop);
      taglio.style.height = `${h}px`;
    }

    taglio.querySelector(".taglio-stacco span").textContent = `Pagina ${indice + 2}`;
    carte.push({ top: cardTop, height: cardBottom - cardTop });
    cardTop = cardBottom + stacco;
  });

  const ultimo = [...blocchiContenuto()].at(-1);
  const fondo = ultimo ? ultimo.offsetTop + ultimo.offsetHeight + margine(ultimo, "marginBottom") + sotto : cardTop + altezza;
  const altezzaUltima = Math.max(altezza, fondo - cardTop);
  carte.push({ top: cardTop, height: altezzaUltima });
  foglio.style.minHeight = `${cardTop + altezzaUltima}px`;
  disegnaCarte(carte);
  sistemaFasce(sopra, sotto);
}

function disegnaCarte(carte) {
  const contenitore = document.getElementById("carte-pagina");
  contenitore.replaceChildren();
  const opzioni = opzioniPagina();
  carte.forEach((carta, indice) => {
    const el = document.createElement("div");
    el.className = "carta-pagina";
    el.style.top = `${carta.top}px`;
    el.style.height = `${carta.height}px`;
    if (opzioni.numeri) {
      const numero = document.createElement("div");
      numero.className = `numero-carta allinea-${opzioni.posizione}`;
      numero.textContent = `Pagina ${indice + 1} di ${carte.length}`;
      el.append(numero);
    }
    contenitore.append(el);
  });
}

function saltaStacco(evento) {
  if (evento.key !== "Backspace" && evento.key !== "Delete") return;
  if (evento.target.closest("input, textarea, button, .didascalia")) return;
  const selezione = window.getSelection();
  if (!selezione || !selezione.isCollapsed) return;
  const blocco = bloccoDiretto(selezione.anchorNode);
  if (!blocco) return;

  if (evento.key === "Backspace" && cursoreAllInizio(blocco)) {
    sistemaVicino(evento, blocco, "previousElementSibling");
  }
  if (evento.key === "Delete" && cursoreAllaFine(blocco)) {
    sistemaVicino(evento, blocco, "nextElementSibling");
  }
}

function sistemaVicino(evento, blocco, verso) {
  let vicinoBlocco = blocco[verso];
  let tolto = false;
  while (vicinoBlocco && vicinoBlocco.classList.contains("taglio-pagina")) {
    const altro = vicinoBlocco[verso];
    vicinoBlocco.remove();
    vicinoBlocco = altro;
    tolto = true;
  }
  if (!tolto) return;
  const speciale =
    vicinoBlocco &&
    (vicinoBlocco.classList.contains("blocco-tabella") ||
      vicinoBlocco.classList.contains("blocco-immagine") ||
      vicinoBlocco.classList.contains("blocco-forma") ||
      vicinoBlocco.classList.contains("interruzione"));
  if (speciale) {
    evento.preventDefault();
    vicinoBlocco.classList.add("evidenziato");
    setTimeout(() => vicinoBlocco.classList.remove("evidenziato"), 700);
  }
  programma();
}

function blocchiContenuto() {
  return [...foglio.children].filter((el) => !el.classList.contains("taglio-pagina") && !el.classList.contains("misura-spezza"));
}

function stessiTagli(desiderati) {
  const tagli = [...foglio.querySelectorAll(":scope > .taglio-pagina")];
  if (tagli.length !== desiderati.length) return false;
  return tagli.every((taglio, indice) => taglio.nextElementSibling === desiderati[indice]);
}

function firmaContenuto() {
  return blocchiContenuto()
    .map((blocco) => blocco.offsetHeight)
    .join(",");
}

function vicino(nodo, verso) {
  let attuale = nodo[verso];
  while (attuale && attuale.classList.contains("taglio-pagina")) attuale = attuale[verso];
  return attuale;
}

function margine(el, lato) {
  return parseFloat(getComputedStyle(el)[lato]) || 0;
}

function staccoPx() {
  return parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--stacco-pagina")) || 40;
}

function misuraPagina() {
  const sonda = document.createElement("div");
  sonda.style.cssText = "position:absolute;left:-9999px;top:0;width:0;padding:0;border:0;";
  document.body.append(sonda);
  const pagina = opzioniPagina();
  sonda.style.height = `${pagina.altezza}mm`;
  const altezza = sonda.getBoundingClientRect().height;
  sonda.style.height = `${pagina.margineSopra}mm`;
  const sopra = sonda.getBoundingClientRect().height;
  sonda.style.height = `${pagina.margineSotto}mm`;
  const sotto = sonda.getBoundingClientRect().height;
  sonda.remove();
  return { altezza, sopra, sotto, utile: Math.max(40, altezza - sopra - sotto) };
}

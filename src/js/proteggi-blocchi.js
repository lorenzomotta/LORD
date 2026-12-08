// Tabelle, immagini e forme non si cancellano per sbaglio con Canc o Backspace:
// prima di toglierle il programma chiede conferma.

import { foglio } from "./editor.js";
import { conferma } from "./finestre.js";
import { segnaModifica } from "./modifiche.js";
import { eliminaTabella, rimuoviTabella, ricalcolaTutte } from "./tabelle.js";

const PROTETTI = ".blocco-tabella, .blocco-intervallo-foglio, .blocco-immagine, .blocco-forma";

export function avviaProteggiBlocchi() {
  // In fase di cattura, così questo controllo arriva prima degli altri tasti del foglio.
  foglio.addEventListener("keydown", tastoCancella, true);
  foglio.addEventListener("beforeinput", selezioneConBlocchi, true);
}

export function bloccoDiretto(nodo) {
  let elemento = nodo && nodo.nodeType === 1 ? nodo : nodo?.parentElement;
  if (!elemento || elemento === foglio) return null;
  while (elemento.parentElement && elemento.parentElement !== foglio) elemento = elemento.parentElement;
  return elemento.parentElement === foglio ? elemento : null;
}

// Vero se tra l'inizio della riga e il cursore non c'è niente di visibile.
export function cursoreAllInizio(blocco) {
  const selezione = window.getSelection();
  if (!selezione?.rangeCount) return false;
  const tratto = document.createRange();
  tratto.setStart(blocco, 0);
  tratto.setEnd(selezione.anchorNode, selezione.anchorOffset);
  return trattoVuoto(tratto);
}

// Vero se tra il cursore e la fine della riga non c'è niente di visibile.
export function cursoreAllaFine(blocco) {
  const selezione = window.getSelection();
  if (!selezione?.rangeCount) return false;
  const tratto = document.createRange();
  tratto.setStart(selezione.anchorNode, selezione.anchorOffset);
  tratto.setEnd(blocco, blocco.childNodes.length);
  return trattoVuoto(tratto);
}

function trattoVuoto(tratto) {
  if (tratto.toString().replace(/\u200b/g, "") !== "") return false;
  const pezzo = tratto.cloneContents();
  return !pezzo.querySelector("img, .riferimento, input, table");
}

// Salta i segni di fine pagina, che servono solo a mostrare dove cambia pagina.
function vicinoVero(blocco, verso) {
  let vicino = blocco[verso];
  while (vicino?.classList.contains("taglio-pagina")) vicino = vicino[verso];
  return vicino;
}

// Il paragrafo dove sta il cursore, anche se è dentro un riquadro più grande.
function bloccoDelCursore(nodo) {
  const elemento = nodo?.nodeType === 1 ? nodo : nodo?.parentElement;
  if (!elemento || !foglio.contains(elemento) || elemento === foglio) return null;
  if (elemento.closest(PROTETTI)) return bloccoDiretto(nodo);
  const testo = elemento.closest("li, p, h1, h2, h3, h4, h5, h6, blockquote");
  if (testo && foglio.contains(testo) && !testo.closest(PROTETTI)) return testo;
  return bloccoDiretto(nodo);
}

// Vero se nella riga non c'è scritto niente: si vede solo il segno di paragrafo.
function rigaSenzaTesto(blocco) {
  if (!blocco || blocco.matches(PROTETTI) || blocco.classList.contains("interruzione") || blocco.classList.contains("taglio-pagina")) return false;
  if (!/^(P|DIV|LI|H[1-6]|BLOCKQUOTE)$/.test(blocco.tagName)) return false;
  if (blocco.querySelector(PROTETTI)) return false;
  const copia = blocco.cloneNode(true);
  copia.querySelectorAll(".solo-editor, .segno-a-capo, .segno-spazio, .tabulazione, br").forEach((nodo) => nodo.remove());
  return !(copia.textContent || "").replace(/[\u200b\u00a0\ufeff]/g, "").trim();
}

// Toglie la riga vuota e lascia il cursore su una riga di testo, senza toccare la foto.
function togliRigaVuota(blocco) {
  const precedente = vicinoVero(blocco, "previousElementSibling");
  const successivo = vicinoVero(blocco, "nextElementSibling");
  blocco.remove();
  const meta = successivo && !successivo.matches(PROTETTI) && !successivo.classList.contains("interruzione")
    ? successivo
    : precedente && !precedente.matches(PROTETTI) && !precedente.classList.contains("interruzione")
      ? precedente
      : null;
  const destinazione = meta || paragrafoDopo(precedente, successivo);
  const allInizio = !meta || meta === successivo;
  const selezione = window.getSelection();
  const range = document.createRange();
  range.selectNodeContents(destinazione);
  range.collapse(allInizio);
  selezione.removeAllRanges();
  selezione.addRange(range);
  segnaModifica();
}

// Toglie l'a capo in fondo alla riga, quello che si vede come segno di struttura.
function togliACapoFinale(blocco) {
  let fine = blocco.lastChild;
  while (fine?.nodeType === 1 && fine.classList?.contains("segno-spazio")) fine = fine.previousSibling;
  if (!(fine?.nodeType === 1 && fine.tagName === "BR")) return;
  if (fine.previousSibling?.classList?.contains("segno-a-capo")) fine.previousSibling.remove();
  fine.remove();
  const selezione = window.getSelection();
  const range = document.createRange();
  range.selectNodeContents(blocco);
  range.collapse(false);
  selezione.removeAllRanges();
  selezione.addRange(range);
  segnaModifica();
}

function paragrafoDopo(precedente, successivo) {
  const vuoto = document.createElement("p");
  vuoto.append(document.createElement("br"));
  if (successivo) successivo.before(vuoto);
  else if (precedente) precedente.after(vuoto);
  else foglio.append(vuoto);
  return vuoto;
}

function tastoCancella(evento) {
  if (evento.key !== "Backspace" && evento.key !== "Delete") return;
  if (evento.target.closest("input, textarea, button, .didascalia")) return;
  const selezione = window.getSelection();
  if (!selezione?.rangeCount || !selezione.isCollapsed) return;
  const blocco = bloccoDelCursore(selezione.anchorNode);
  if (!blocco) return;

  // Il ¶, lo spazio e la tabulazione sono segni disegnati: non sono la foto.
  const anchor = selezione.anchorNode;
  const anchorElement = anchor.nodeType === Node.ELEMENT_NODE ? anchor : anchor.parentElement;
  if (anchorElement?.closest(".segno-a-capo, .segno-spazio, .tabulazione")) return;

  // Una riga vuota (solo il ¶) si cancella da sola. La foto, la tabella o la forma accanto restano.
  if (rigaSenzaTesto(blocco)) {
    const indietro = evento.key === "Backspace" && cursoreAllInizio(blocco);
    const avanti = evento.key === "Delete" && cursoreAllaFine(blocco);
    if (!indietro && !avanti) return;
    const vicino = vicinoVero(blocco, indietro ? "previousElementSibling" : "nextElementSibling");
    if (!vicino?.matches(PROTETTI) && !vicino?.classList.contains("interruzione")) return;
    evento.preventDefault();
    evento.stopImmediatePropagation();
    togliRigaVuota(blocco);
    return;
  }

  let vicino = null;
  if (evento.key === "Delete" && cursoreAllaFine(blocco)) vicino = vicinoVero(blocco, "nextElementSibling");
  if (evento.key === "Backspace" && cursoreAllInizio(blocco)) vicino = vicinoVero(blocco, "previousElementSibling");
  if (!vicino) return;

  if (vicino.classList.contains("interruzione")) {
    evento.preventDefault();
    evento.stopImmediatePropagation();
    lampeggia(vicino);
    return;
  }
  if (!vicino.matches(PROTETTI)) return;
  // Il ¶ è solo il fine riga. La foto, anche se è nella pagina dopo, non si tocca.
  evento.preventDefault();
  evento.stopImmediatePropagation();
  if (evento.key === "Delete") togliACapoFinale(blocco);
}

async function chiediEdElimina(blocco) {
  if (blocco.classList.contains("blocco-tabella")) {
    await eliminaTabella(blocco);
    return;
  }
  if (blocco.classList.contains("blocco-intervallo-foglio")) {
    if (await conferma("Togliere dalla relazione questa tabella collegata al foglio?")) {
      blocco.remove();
      segnaModifica();
    }
    return;
  }
  const domanda = blocco.classList.contains("blocco-forma") ? "Eliminare la forma?" : "Eliminare l'immagine?";
  if (await conferma(domanda)) {
    blocco.remove();
    segnaModifica();
  }
}

// Una selezione che prende dentro tabelle o immagini: Canc, una lettera o Taglia le cancellerebbero.
function selezioneConBlocchi(evento) {
  const tipo = evento.inputType || "";
  if (!tipo.startsWith("delete") && !tipo.startsWith("insert")) return;
  const coinvolti = blocchiNellaSelezione();
  if (!coinvolti.length) return;
  evento.preventDefault();
  const testo = tipo === "insertText" ? evento.data : null;
  confermaSelezione(window.getSelection().getRangeAt(0).cloneRange(), coinvolti, testo);
}

// Tabelle e immagini che la selezione attuale cancellerebbe.
export function blocchiNellaSelezione() {
  const selezione = window.getSelection();
  if (!selezione?.rangeCount || selezione.isCollapsed) return [];
  const range = selezione.getRangeAt(0);
  return [...foglio.querySelectorAll(PROTETTI)].filter(
    (blocco) => range.intersectsNode(blocco) && !(blocco.contains(range.startContainer) && blocco.contains(range.endContainer)),
  );
}

// Chiede conferma, poi cancella la selezione con dentro tabelle e immagini. Vero se l'utente ha detto sì.
export async function confermaSelezione(range, coinvolti, testo = null) {
  const tabelle = coinvolti.filter((blocco) => blocco.classList.contains("blocco-tabella"));
  const intervalli = coinvolti.filter((blocco) => blocco.classList.contains("blocco-intervallo-foglio"));
  const forme = coinvolti.filter((blocco) => blocco.classList.contains("blocco-forma"));
  const immagini = coinvolti.length - tabelle.length - intervalli.length - forme.length;
  const parti = [];
  if (tabelle.length) parti.push(tabelle.length === 1 ? `la tabella ${tabelle[0].dataset.id}` : `${tabelle.length} tabelle`);
  if (intervalli.length) parti.push(intervalli.length === 1 ? "una tabella collegata al foglio" : `${intervalli.length} tabelle collegate al foglio`);
  if (immagini) parti.push(immagini === 1 ? "un'immagine" : `${immagini} immagini`);
  if (forme.length) parti.push(forme.length === 1 ? "una forma" : `${forme.length} forme`);
  const si = await conferma(`La selezione contiene ${parti.join(" e ")}. Eliminare anche ${coinvolti.length === 1 ? "quella" : "quelle"}?`);
  if (!si) return false;

  coinvolti.forEach((blocco) => {
    if (blocco.classList.contains("blocco-tabella")) rimuoviTabella(blocco);
    else blocco.remove();
  });
  foglio.focus();
  const selezione = window.getSelection();
  selezione.removeAllRanges();
  selezione.addRange(range);
  if (!range.collapsed) document.execCommand("delete");
  if (testo) document.execCommand("insertText", false, testo);
  if (tabelle.length) ricalcolaTutte();
  segnaModifica();
  return true;
}

function lampeggia(nodo) {
  nodo.classList.add("evidenziato");
  setTimeout(() => nodo.classList.remove("evidenziato"), 700);
}

// Converte un numero selezionato in lettere italiane, mantenendo virgola e decimali.

import { foglio } from "./editor.js";
import { segnaModifica, messaggio } from "./modifiche.js";

const UNITI = ["", "uno", "due", "tre", "quattro", "cinque", "sei", "sette", "otto", "nove", "dieci", "undici", "dodici", "tredici", "quattordici", "quindici", "sedici", "diciassette", "diciotto", "diciannove"];
const DECINE = ["", "", "venti", "trenta", "quaranta", "cinquanta", "sessanta", "settanta", "ottanta", "novanta"];

let numeroSorgente = null;
let rangeNumeroSorgente = null;
let cursoreDestinazione = null;
let progressivo = 0;

export function avviaNumeriLettere() {
  const pulsante = document.getElementById("btn-numero-lettere");
  if (!pulsante) return;
  pulsante.addEventListener("mousedown", (evento) => evento.preventDefault());
  pulsante.addEventListener("click", sostituisciNumeroSelezionato);
  document.addEventListener("selectionchange", memorizzaSelezione);
  document.addEventListener("tabelle-ricalcolate", aggiornaRisultatiLettere);
  document.addEventListener("relazione-modificata", () => requestAnimationFrame(aggiornaRisultatiLettere));
  foglio.addEventListener("input", aggiornaRisultatiLettere);

  let attesaAggiornamento = 0;
  new MutationObserver(() => {
    if (attesaAggiornamento) cancelAnimationFrame(attesaAggiornamento);
    attesaAggiornamento = requestAnimationFrame(aggiornaRisultatiLettere);
  }).observe(foglio, {
    childList: true,
    subtree: true,
    characterData: true,
  });
}

function memorizzaSelezione() {
  const selezione = window.getSelection();
  if (!selezione?.rangeCount) return;
  const range = selezione.getRangeAt(0);
  const nodo = range.commonAncestorContainer.nodeType === Node.ELEMENT_NODE
    ? range.commonAncestorContainer
    : range.commonAncestorContainer.parentElement;
  const zona = nodo?.closest("#foglio, #intestazione-foglio, #pie-foglio");
  if (!zona || nodo.closest("td, input, textarea, select, .blocco-immagine, .blocco-forma")) return;

  if (!range.collapsed) {
    const testo = range.toString().trim();
    if (leggiNumeroItaliano(testo)) {
      numeroSorgente = testo;
      rangeNumeroSorgente = range.cloneRange();
    }
  } else {
    cursoreDestinazione = range.cloneRange();
  }
}

function sostituisciNumeroSelezionato() {
  memorizzaSelezione();

  const testo = numeroSorgente;
  if (!testo) {
    messaggio("Seleziona prima un numero nel testo.");
    return;
  }

  const numero = leggiNumeroItaliano(testo);
  if (!numero) {
    messaggio("Selezione non valida: usa un numero come 123.456,65.");
    return;
  }

  const selezione = window.getSelection();
  let destinazione = cursoreDestinazione?.cloneRange() || null;

  if (!destinazione && selezione?.rangeCount) {
    const attuale = selezione.getRangeAt(0);
    destinazione = attuale.cloneRange();
    destinazione.collapse(attuale.collapsed);
  }

  if (!destinazione) {
    messaggio("Metti il cursore nel punto in cui aggiungere la scritta.");
    return;
  }

  const nodo = destinazione.startContainer.nodeType === Node.ELEMENT_NODE
    ? destinazione.startContainer
    : destinazione.startContainer.parentElement;
  if (!nodo?.closest("#foglio, #intestazione-foglio, #pie-foglio")
    || nodo.closest("td, input, textarea, select, .blocco-immagine, .blocco-forma")) {
    messaggio("Metti il cursore nel testo dove vuoi aggiungere la scritta.");
    return;
  }

  const id = `numero-lettere-${++progressivo}`;
  const rangeSorgente = rangeNumeroSorgente?.cloneRange()
    || (selezione?.rangeCount ? selezione.getRangeAt(0).cloneRange() : null);

  if (!rangeSorgente || rangeSorgente.collapsed) {
    messaggio("Seleziona prima un numero nel testo.");
    return;
  }

  let destinazioneFinale = destinazione?.cloneRange() || null;
  if (destinazioneFinale && rangeSorgente.intersectsNode(
    destinazioneFinale.startContainer.nodeType === Node.ELEMENT_NODE
      ? destinazioneFinale.startContainer
      : destinazioneFinale.startContainer.parentElement,
  )) {
    destinazioneFinale = null;
  }

  const nodoInizio = rangeSorgente.startContainer.nodeType === Node.ELEMENT_NODE
    ? rangeSorgente.startContainer
    : rangeSorgente.startContainer.parentElement;
  const nodoFine = rangeSorgente.endContainer.nodeType === Node.ELEMENT_NODE
    ? rangeSorgente.endContainer
    : rangeSorgente.endContainer.parentElement;
  const riferimentoSorgente = nodoInizio?.closest(".riferimento") || nodoFine?.closest(".riferimento");

  let sorgente;
  if (riferimentoSorgente) {
    sorgente = riferimentoSorgente;
    sorgente.classList.add("numero-lettere-sorgente");
    sorgente.dataset.numeroLettereId = id;
  } else {
    sorgente = document.createElement("span");
    sorgente.className = "numero-lettere-sorgente";
    sorgente.dataset.numeroLettereId = id;
    sorgente.contentEditable = "true";
    sorgente.append(rangeSorgente.extractContents());
    rangeSorgente.insertNode(sorgente);
  }

  if (!destinazioneFinale) {
    destinazioneFinale = document.createRange();
    destinazioneFinale.setStartAfter(sorgente);
    destinazioneFinale.collapse(true);
  }

  const frase = numeroLettere(numero.intero, numero.decimali);
  const risultato = document.createElement("span");
  risultato.className = "numero-lettere-risultato";
  risultato.dataset.numeroLettereId = id;
  risultato.contentEditable = "true";
  risultato.textContent = frase;
  destinazioneFinale.insertNode(risultato);

  destinazioneFinale.setStartAfter(risultato);
  destinazioneFinale.collapse(true);
  selezione.removeAllRanges();
  selezione.addRange(destinazioneFinale);
  segnaModifica();
  messaggio("Numero scritto in lettere collegato al numero originale.");
}

function leggiNumeroItaliano(testo) {
  let pulito = testo.replace(/\u00a0/g, " ").trim();
  pulito = pulito.replace(/^€\s*/, "").replace(/\s*€$/, "").replace(/\s/g, "");

  let negativo = false;
  if (/^[+-]/.test(pulito)) {
    negativo = pulito[0] === "-";
    pulito = pulito.slice(1);
  }

  if (!/^\d+(?:[.,]\d+)*$/.test(pulito)) return null;

  let parteIntera;
  let decimali = "";
  if (pulito.includes(",")) {
    const parti = pulito.split(",");
    if (parti.length !== 2) return null;
    parteIntera = parti[0].replace(/\./g, "");
    decimali = parti[1];
  } else {
    const punti = pulito.match(/\./g)?.length || 0;
    if (punti === 1 && /^\d+\.\d{1,2}$/.test(pulito)) {
      const parti = pulito.split(".");
      parteIntera = parti[0];
      decimali = parti[1];
    } else {
      parteIntera = pulito.replace(/\./g, "");
    }
  }

  if (!/^\d+$/.test(parteIntera) || (decimali && !/^\d+$/.test(decimali))) return null;
  return { intero: negativo ? -BigInt(parteIntera) : BigInt(parteIntera), decimali };
}

function numeroLettere(intero, decimali) {
  const negativo = intero < 0n;
  let frase = negativo ? `meno ${sottoSbilione(-intero)}` : sottoSbilione(intero);

  if (decimali) {
    const cifra = BigInt(decimali.replace(/^0+/, "") || "0");
    frase += ` virgola ${sottoSbilione(cifra)}`;
  }
  return frase;
}

function sottoSbilione(numero) {
  if (numero === 0n) return "zero";

  if (numero >= 1000000000000000000n) {
    const gruppo = numero / 1000000000000000000n;
    const resto = numero % 1000000000000000000n;
    const prefisso = gruppo === 1n ? "un trilione" : `${sottoSbilione(gruppo)} trilioni`;
    return resto ? `${prefisso} ${sottoSbilione(resto)}` : prefisso;
  }
  if (numero >= 1000000000000n) {
    const gruppo = numero / 1000000000000n;
    const resto = numero % 1000000000000n;
    const prefisso = gruppo === 1n ? "un bilione" : `${sottoSbilione(gruppo)} bilioni`;
    return resto ? `${prefisso} ${sottoSbilione(resto)}` : prefisso;
  }
  if (numero >= 1000000000n) {
    const gruppo = numero / 1000000000n;
    const resto = numero % 1000000000n;
    const prefisso = gruppo === 1n ? "un miliardo" : `${sottoSbilione(gruppo)} miliardi`;
    return resto ? `${prefisso} ${sottoSbilione(resto)}` : prefisso;
  }
  if (numero >= 1000000n) {
    const gruppo = numero / 1000000n;
    const resto = numero % 1000000n;
    const prefisso = gruppo === 1n ? "un milione" : `${sottoSbilione(gruppo)} milioni`;
    return resto ? `${prefisso} ${sottoSbilione(resto)}` : prefisso;
  }
  if (numero >= 1000n) {
    const gruppo = numero / 1000n;
    const resto = numero % 1000n;
    const prefisso = gruppo === 1n ? "mille" : `${sottoMille(gruppo)}mila`;
    return resto ? `${prefisso}${sottoMille(resto)}` : prefisso;
  }
  return sottoMille(numero);
}

function sottoMille(numero) {
  let n = numero;
  if (n < 20n) return UNITI[Number(n)];

  let risultato = "";
  if (n >= 100n) {
    const centinaia = Number(n / 100n);
    if (centinaia === 1) risultato = "cento";
    else risultato = `${UNITI[centinaia]}cento`;
    n %= 100n;
  }

  if (n === 0n) return risultato;

  const decina = Number(n / 10n);
  const unita = Number(n % 10n);
  if (n < 20n) {
    return risultato + UNITI[Number(n)];
  }

  let parola = DECINE[decina];
  if (unita === 1 || unita === 8) {
    parola = parola.slice(0, -1);
  }
  if (unita) parola += UNITI[unita];
  return risultato + parola;
}

export function aggiornaRisultatiLettere() {
  document.querySelectorAll(".numero-lettere-risultato[data-numero-lettere-id]").forEach((risultato) => {
    const id = risultato.dataset.numeroLettereId;
    const sorgente = document.querySelector(`.numero-lettere-sorgente[data-numero-lettere-id="${CSS.escape(id)}"]`);
    if (!sorgente) return;

    const numero = leggiNumeroItaliano(sorgente.textContent || "");
    if (!numero) return;
    const frase = numeroLettere(numero.intero, numero.decimali);
    if (risultato.textContent !== frase) risultato.textContent = frase;
  });
}

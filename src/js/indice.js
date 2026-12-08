// Pagina indice: i paragrafi INDICE e INDICE 2 finiscono in cima, uno sotto l'altro.
// a), b) e Art. 2, anche se scritti nello stesso paragrafo, vanno a capo.
// Sulla pagina indice si regolano altezza, grassetto, corsivo e l'inizio delle righe.

import { foglio } from "./editor.js";
import { segnaModifica } from "./modifiche.js";

const FORMATO_BASE = { altezza: 14, grassetto: true, corsivo: false, inizio: 0 };
const RIENTRO_SOTTO = 12;

let firmaAttuale = "";
let formato = { ...FORMATO_BASE };

export function avviaIndice() {
  document.addEventListener("indice-aggiorna", aggiornaIndice);
  document.addEventListener("relazione-aperta", () => {
    formato = leggiFormatoDalFoglio() || { ...FORMATO_BASE };
    firmaAttuale = "\0";
    aggiornaIndice();
  });
  foglio.addEventListener("input", (evento) => {
    if (evento.target.closest(".barra-indice")) return;
    aggiornaIndice();
  });
}

function aggiornaIndice() {
  const voci = vociSorgente();
  const firma = voci.map((voce) => `${voce.livello}\t${voce.testo}`).join("\n");
  const letto = leggiFormatoDalFoglio();
  if (letto) formato = letto;
  if (firma === firmaAttuale && indiceGiaPronto(voci.length > 0)) return;

  const memoria = ricordaVista();
  rimuoviGenerato();
  if (voci.length) costruisci(voci);
  firmaAttuale = firma;
  tieniVista(memoria);
  requestAnimationFrame(() => tieniVista(memoria));
  setTimeout(() => tieniVista(memoria), 90);
}

// I paragrafi scritti da te, nell'ordine delle pagine. Ogni punto diventa una riga.
function vociSorgente() {
  const marcati = [...foglio.querySelectorAll("[data-indice='1'], [data-indice='2']")].filter(
    (nodo) => nodo.dataset.generato !== "indice" && !nodo.closest("[data-generato='indice']"),
  );
  const foglie = marcati.filter((nodo) => !marcati.some((altro) => altro !== nodo && nodo.contains(altro)));
  const voci = [];
  for (const blocco of foglie) {
    const livello = blocco.dataset.indice;
    const righe = righeDelBlocco(blocco);
    if (!righe.length) continue;
    if (righe.length === 1) {
      voci.push({ livello, testo: righe[0] });
      continue;
    }
    righe.forEach((riga) => voci.push({ livello: livelloRiga(riga, livello), testo: riga }));
  }
  return voci;
}

function righeDelBlocco(blocco) {
  let testo = "";
  const visita = (nodo) => {
    if (nodo.nodeType === Node.TEXT_NODE) {
      testo += nodo.textContent;
      return;
    }
    if (nodo.nodeType !== Node.ELEMENT_NODE) return;
    if (nodo.classList.contains("solo-editor")) return;
    if (nodo.tagName === "BR") {
      testo += "\n";
      return;
    }
    nodo.childNodes.forEach(visita);
    if (nodo !== blocco && /^(P|DIV|LI|H[1-6])$/.test(nodo.tagName) && testo && !testo.endsWith("\n")) testo += "\n";
  };
  blocco.childNodes.forEach(visita);
  return spezzaPunti(testo.replace(/\u00a0/g, " "));
}

// Un punto nuovo (Art. 2, 2), a), b)) inizia una riga. Lo spazio dentro "Art. 1)" resta dov'è.
function spezzaPunti(testo) {
  let risultato = "";
  for (let i = 0; i < testo.length; i += 1) {
    if (i > 0 && /\s/.test(testo[i])) {
      let j = i;
      while (j < testo.length && /\s/.test(testo[j])) j += 1;
      const resto = testo.slice(j);
      const dopoArticolo = /art(?:icolo)?\s*\.?\s*$/i.test(testo.slice(0, i));
      const ePunto = /^(?:art(?:icolo)?\s*\.?\s*\d+\s*\)|[a-z]\)|\d+\s*\))/i.test(resto);
      const numeroDellArticolo = dopoArticolo && /^\d+\s*\)/.test(resto);
      if (ePunto && !numeroDellArticolo) {
        risultato += "\n";
        i = j - 1;
        continue;
      }
    }
    risultato += testo[i];
  }
  return risultato
    .split("\n")
    .map((riga) => riga.replace(/[ \t]+/g, " ").trim())
    .filter(Boolean);
}

function livelloRiga(riga, livelloBlocco) {
  if (/^art(?:icolo)?\b/i.test(riga)) return "1";
  if (/^[a-z]\)/i.test(riga)) return "2";
  if (/^\d+\s*\)/.test(riga)) return "1";
  return livelloBlocco === "1" ? "2" : livelloBlocco;
}

function indiceGiaPronto(serve) {
  const titolo = Boolean(foglio.querySelector(":scope > .titolo-indice"));
  const stacco = Boolean(foglio.querySelector(":scope > .interruzione[data-generato='indice']"));
  const barra = Boolean(foglio.querySelector(":scope > .barra-indice"));
  return serve ? titolo && stacco && barra : !titolo && !stacco && !barra;
}

function rimuoviGenerato() {
  foglio.querySelectorAll(":scope > [data-generato='indice']").forEach((nodo) => nodo.remove());
}

function costruisci(voci) {
  const primo = [...foglio.children].find((blocco) => blocco.dataset.generato !== "indice") || null;
  const nodi = [barraIndice(), riga("titolo-indice", "INDICE", "")];
  voci.forEach((voce) => nodi.push(riga("voce-indice", voce.testo, voce.livello)));
  nodi.push(stacco());
  nodi.forEach((nodo) => foglio.insertBefore(nodo, primo));
}

function riga(classe, testo, livello) {
  const paragrafo = document.createElement("p");
  paragrafo.className = classe;
  paragrafo.dataset.generato = "indice";
  paragrafo.contentEditable = "false";
  if (livello) paragrafo.dataset.indice = livello;
  else paragrafo.title = "Le righe arrivano dai paragrafi INDICE. I comandi qui sopra cambiano solo questa pagina.";
  paragrafo.textContent = testo;
  if (classe === "voce-indice") applicaFormatoVoce(paragrafo, livello);
  else applicaFormatoTitolo(paragrafo);
  return paragrafo;
}

function stacco() {
  const blocco = document.createElement("div");
  blocco.className = "interruzione";
  blocco.dataset.generato = "indice";
  blocco.contentEditable = "false";
  const testo = document.createElement("span");
  testo.textContent = "Fine indice";
  blocco.append(testo);
  return blocco;
}

function barraIndice() {
  const barra = document.createElement("div");
  barra.className = "barra-indice solo-editor";
  barra.dataset.generato = "indice";
  barra.contentEditable = "false";
  barra.innerHTML = `
    <span class="barra-indice-nome">Pagina indice</span>
    <label>Altezza <input type="number" data-campo="altezza" min="8" max="72" step="1"> pt</label>
    <label class="barra-indice-spunta"><input type="checkbox" data-campo="grassetto"> Grassetto</label>
    <label class="barra-indice-spunta"><input type="checkbox" data-campo="corsivo"> Corsivo</label>
    <label>Inizio <input type="number" data-campo="inizio" min="0" max="120" step="1"> mm</label>
  `;
  scriviCampi(barra);
  barra.addEventListener("mousedown", (evento) => evento.stopPropagation());
  barra.addEventListener("keydown", (evento) => evento.stopPropagation());
  barra.addEventListener("input", (evento) => {
    if (evento.target.type === "checkbox") aggiornaDaBarra();
  });
  barra.addEventListener("change", aggiornaDaBarra);
  return barra;
}

function scriviCampi(barra) {
  barra.querySelector("[data-campo=altezza]").value = String(formato.altezza);
  const grassetto = barra.querySelector("[data-campo=grassetto]");
  const corsivo = barra.querySelector("[data-campo=corsivo]");
  grassetto.checked = formato.grassetto;
  grassetto.toggleAttribute("checked", formato.grassetto);
  corsivo.checked = formato.corsivo;
  corsivo.toggleAttribute("checked", formato.corsivo);
  barra.querySelector("[data-campo=inizio]").value = String(formato.inizio);
  barra.dataset.altezza = String(formato.altezza);
  barra.dataset.grassetto = formato.grassetto ? "1" : "0";
  barra.dataset.corsivo = formato.corsivo ? "1" : "0";
  barra.dataset.inizio = String(formato.inizio);
}

function aggiornaDaBarra() {
  const letto = leggiFormatoDalFoglio();
  if (!letto) return;
  formato = letto;
  const barra = foglio.querySelector(":scope > .barra-indice");
  if (barra) scriviCampi(barra);
  foglio.querySelectorAll(":scope > .voce-indice").forEach((voce) => applicaFormatoVoce(voce, voce.dataset.indice));
  const titolo = foglio.querySelector(":scope > .titolo-indice");
  if (titolo) applicaFormatoTitolo(titolo);
  segnaModifica();
}

function leggiFormatoDalFoglio() {
  const barra = foglio.querySelector(":scope > .barra-indice");
  if (!barra) return null;
  const altezza = barra.querySelector("[data-campo=altezza]");
  const inizio = barra.querySelector("[data-campo=inizio]");
  const grassetto = barra.querySelector("[data-campo=grassetto]");
  const corsivo = barra.querySelector("[data-campo=corsivo]");
  return {
    altezza: numero(altezza ? altezza.value : barra.dataset.altezza, 8, 72, FORMATO_BASE.altezza),
    grassetto: grassetto ? grassetto.checked : barra.dataset.grassetto !== "0",
    corsivo: corsivo ? corsivo.checked : barra.dataset.corsivo === "1",
    inizio: numero(inizio ? inizio.value : barra.dataset.inizio, 0, 120, FORMATO_BASE.inizio),
  };
}

function applicaFormatoVoce(paragrafo, livello) {
  paragrafo.style.fontSize = `${formato.altezza}pt`;
  paragrafo.style.fontWeight = formato.grassetto ? "700" : "400";
  paragrafo.style.fontStyle = formato.corsivo ? "italic" : "normal";
  const millimetri = formato.inizio + (livello === "2" ? RIENTRO_SOTTO : 0);
  paragrafo.style.marginLeft = millimetri ? `${millimetri}mm` : "";
}

function applicaFormatoTitolo(paragrafo) {
  paragrafo.style.fontSize = `${Math.min(72, formato.altezza + 4)}pt`;
  paragrafo.style.fontWeight = formato.grassetto ? "700" : "400";
  paragrafo.style.fontStyle = formato.corsivo ? "italic" : "normal";
}

function numero(valore, min, max, riserva) {
  const n = Number(String(valore ?? "").replace(",", "."));
  if (!Number.isFinite(n)) return riserva;
  return Math.min(max, Math.max(min, n));
}

function ricordaVista() {
  const nodo = window.getSelection()?.anchorNode;
  if (!nodo || !foglio.contains(nodo)) return null;
  const elemento = nodo.nodeType === 1 ? nodo : nodo.parentElement;
  const blocco = elemento?.closest("p, h1, h2, h3, li, div");
  if (!blocco || blocco === foglio || blocco.dataset.generato === "indice") return null;
  return { blocco, top: blocco.getBoundingClientRect().top, scrivania: document.getElementById("scrivania") };
}

function tieniVista(memoria) {
  if (!memoria?.blocco?.isConnected || !memoria.scrivania) return;
  const ora = memoria.blocco.getBoundingClientRect().top;
  memoria.scrivania.scrollTop += ora - memoria.top;
}

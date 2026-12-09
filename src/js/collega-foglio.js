// Collega una cella o un intervallo del foglio di calcolo dentro la relazione.
// Le tabelle scritte nella relazione restano come sono.

import { ALTEZZA_BASE } from "./formato-celle.js";
import { foglio, inserisciBlocco, ripristinaCursore, salvaCursore } from "./editor.js";
import { leggiTestoPercorso } from "./file-disco.js";
import { messaggio, segnaModifica } from "./modifiche.js";
import { percorsoFileAperto } from "./documento.js";
import {
  cartellaDi,
  leggiLibro,
  libroNoto,
  libroApertoInMemoria,
  matrice,
  nomeDaPercorso,
  percorsoRelativo,
  sembraAssoluto,
  unisciPercorso,
} from "./libro-calcolo.js";

let cursoreCollega = null;

export function avviaCollegaFoglio() {
  const apriFoglio = document.getElementById("btn-foglio-calcolo");
  apriFoglio.addEventListener("mousedown", () => {
    cursoreCollega = salvaCursore();
  });
  apriFoglio.addEventListener("click", () => apriStrato(true));
  document.getElementById("btn-aggiorna-foglio").addEventListener("click", () => aggiornaCollegamentiFoglio(true));
  const bottone = document.getElementById("btn-dal-foglio");
  bottone.addEventListener("mousedown", () => {
    cursoreCollega = salvaCursore();
  });
  bottone.addEventListener("click", () => apriStrato(true));
  document.getElementById("chiudi-foglio").addEventListener("click", chiudiStrato);
  document.getElementById("finestra-foglio").addEventListener("load", () => {
    const finestra = document.getElementById("finestra-foglio");
    if (!finestra.dataset.pronta) return;
    finestra.contentWindow?.postMessage({ tipo: "modalita", collega: finestra.dataset.collega === "1" }, "*");
  });
  document.addEventListener("relazione-aperta", () => {
    assicuraPulsantiIntervallo();
    aggiornaCollegamentiFoglio(false);
  });
  window.addEventListener("message", messaggioDalFoglio);
  foglio.addEventListener("click", (evento) => {
    const modifica = evento.target.closest("[data-modifica-intervallo]");
    if (modifica && foglio.contains(modifica)) {
      const figura = modifica.closest(".blocco-intervallo-foglio");
      if (figura) apriSuIntervallo(figura);
      return;
    }
    const togli = evento.target.closest("[data-togli-intervallo]");
    if (!togli || !foglio.contains(togli)) return;
    togli.closest(".blocco-intervallo-foglio")?.remove();
    segnaModifica();
    messaggio("Tabella collegata tolta dalla relazione.");
  });
  assicuraPulsantiIntervallo();
}

function apriStrato(collega) {
  const strato = document.getElementById("strato-foglio");
  const finestra = document.getElementById("finestra-foglio");
  strato.hidden = false;
  finestra.dataset.collega = collega ? "1" : "0";
  if (!finestra.dataset.pronta) {
    finestra.dataset.pronta = "1";
    finestra.src = `./foglio-calcolo.html${collega ? "?collega=1" : ""}`;
    return;
  }
  finestra.contentWindow?.postMessage({ tipo: "modalita", collega }, "*");
}

let intervalloInAttesa = null;

function percorsoAssolutoDelNodo(nodo) {
  const salvato = nodo.dataset.percorso || "";
  if (salvato && sembraAssoluto(salvato)) return salvato;
  const relazione = percorsoFileAperto();
  const file = nodo.dataset.file || "";
  if (relazione && (salvato || file)) return unisciPercorso(cartellaDi(relazione), salvato || file);
  return salvato;
}

function apriSuIntervallo(nodo) {
  intervalloInAttesa = {
    nomeFile: nodo.dataset.file || "",
    percorso: percorsoAssolutoDelNodo(nodo),
    sessione: nodo.dataset.sessione || "",
    foglio: nodo.dataset.foglio || "",
    da: nodo.dataset.da || "",
    a: nodo.dataset.a || nodo.dataset.da || "",
  };
  apriStrato(true);
  inviaIntervalloInAttesa();
}

function inviaIntervalloInAttesa() {
  if (!intervalloInAttesa) return;
  const finestra = document.getElementById("finestra-foglio");
  if (finestra.dataset.caricato !== "1" || !finestra.contentWindow) return;
  finestra.contentWindow.postMessage({ tipo: "vai-intervallo", ...intervalloInAttesa }, "*");
  intervalloInAttesa = null;
}

function pulsantiIntervallo() {
  const azioni = document.createElement("span");
  azioni.className = "azioni-intervallo";
  const modifica = document.createElement("button");
  modifica.type = "button";
  modifica.className = "solo-editor";
  modifica.dataset.modificaIntervallo = "1";
  modifica.textContent = "Modifica";
  modifica.title = "Apre il foglio di calcolo su queste celle";
  const togli = document.createElement("button");
  togli.type = "button";
  togli.className = "solo-editor";
  togli.dataset.togliIntervallo = "1";
  togli.textContent = "Togli";
  azioni.append(modifica, togli);
  return azioni;
}

function assicuraPulsantiIntervallo() {
  foglio.querySelectorAll(".blocco-intervallo-foglio").forEach((figura) => {
    let didascalia = figura.querySelector("figcaption");
    if (!didascalia) {
      didascalia = document.createElement("figcaption");
      didascalia.className = "solo-editor";
      didascalia.textContent = figura.title || "";
      figura.prepend(didascalia);
    }
    didascalia.querySelectorAll("button").forEach((bottone) => {
      if (!bottone.closest(".azioni-intervallo")) bottone.remove();
    });
    if (!didascalia.querySelector(".azioni-intervallo")) didascalia.append(pulsantiIntervallo());
  });
}

function chiudiStrato() {
  const finestra = document.getElementById("finestra-foglio");
  finestra.contentWindow?.postMessage({ tipo: "memorizza" }, "*");
  document.getElementById("strato-foglio").hidden = true;
  aggiornaCollegamentiFoglio(false);
}

function messaggioDalFoglio(evento) {
  const finestra = document.getElementById("finestra-foglio");
  if (evento.source !== finestra.contentWindow) return;
  if (evento.data?.tipo === "foglio-pronto") {
    finestra.dataset.caricato = "1";
    inviaIntervalloInAttesa();
    return;
  }
  if (evento.data?.tipo === "chiudi-foglio") {
    chiudiStrato();
    return;
  }
  if (evento.data?.tipo === "foglio-salvato") {
    agganciaFileSalvato(evento.data);
    aggiornaCollegamentiFoglio(false);
    return;
  }
  if (evento.data?.tipo === "selezione-foglio") inserisciSelezione(evento.data);
}

function inserisciSelezione(dati) {
  const righe = Array.isArray(dati.righe) ? dati.righe : [];
  if (!dati.foglio || !dati.da || !righe.length) {
    messaggio("Non ho ricevuto celle dal foglio.");
    return;
  }
  const dove = percorsoDelCollegamento(dati.nomeFile, dati.percorso);
  const avevaCursore = Boolean(cursoreUtile());
  const unaCella = dati.da === dati.a && righe.length === 1 && righe[0].length === 1;
  if (unaCella) mettiCella(dove, dati, String(righe[0][0] ?? ""));
  else mettiIntervallo(dove, dati, righe);
  segnaModifica();
  if (!avevaCursore) messaggio("L'ho messo in fondo. Per scegliere il punto, clicca nel testo e premi di nuovo Dal foglio.");
  else messaggio(unaCella ? "Cella del foglio inserita nel testo." : "Intervallo del foglio inserito nella relazione.");
}

function percorsoDelCollegamento(nomeFile, percorsoFoglio) {
  const nome = nomeFile || nomeDaPercorso(percorsoFoglio) || "Foglio.lrx";
  const relazione = percorsoFileAperto();
  const file = relazione && percorsoFoglio ? percorsoRelativo(relazione, percorsoFoglio) : nome;
  return { file, percorso: percorsoFoglio || "" };
}

function segnaOrigine(nodo, dove, dati) {
  nodo.dataset.file = dove.file;
  if (dove.percorso) nodo.dataset.percorso = dove.percorso;
  else delete nodo.dataset.percorso;
  if (dati?.sessione) nodo.dataset.sessione = dati.sessione;
  const indirizzo = nodo.dataset.cella || (nodo.dataset.da === nodo.dataset.a ? nodo.dataset.da : `${nodo.dataset.da}:${nodo.dataset.a}`);
  nodo.title = `${dove.file} · ${nodo.dataset.foglio}!${indirizzo}`;
  const didascalia = nodo.querySelector("figcaption");
  if (!didascalia) return;
  const azioni = didascalia.querySelector(".azioni-intervallo");
  didascalia.textContent = nodo.title;
  if (azioni) didascalia.append(azioni);
  else if (nodo.classList.contains("blocco-intervallo-foglio")) didascalia.append(pulsantiIntervallo());
}

// I collegamenti fatti prima del salvataggio usano ancora il nome provvisorio. Qui li spostiamo sul file appena salvato.
function agganciaFileSalvato(dati, silenzioso) {
  const nomePrima = String(dati.nomePrima || "").toLowerCase();
  const percorsoPrima = String(dati.percorsoPrima || "").toLowerCase();
  const sessione = dati.sessione || "";
  const dove = percorsoDelCollegamento(dati.nomeFile, dati.percorso);
  let agganciati = 0;
  foglio.querySelectorAll(".riferimento-foglio, .blocco-intervallo-foglio").forEach((nodo) => {
    const file = (nodo.dataset.file || "").toLowerCase();
    const percorsoNodo = (nodo.dataset.percorso || "").toLowerCase();
    const stessaSessione = sessione && nodo.dataset.sessione === sessione;
    const stessoPercorso = percorsoPrima && percorsoNodo === percorsoPrima;
    const stessoNome = nomePrima && file === nomePrima && (!percorsoNodo || percorsoNodo === percorsoPrima);
    const provvisorio = dati.agganciaProvvisori !== false && !nodo.dataset.percorso && file === "foglio.lrx";
    if (!stessaSessione && !stessoPercorso && !stessoNome && !provvisorio) return;
    segnaOrigine(nodo, dove, dati);
    agganciati += 1;
  });
  if (agganciati) segnaModifica();
  if (agganciati && !silenzioso) {
    messaggio(agganciati === 1 ? `Collegamento aggiornato: ora legge ${dove.file}.` : `${agganciati} collegamenti ora leggono ${dove.file}.`);
  }
}

function mettiCella(dove, dati, testo) {
  const span = document.createElement("span");
  span.className = "riferimento riferimento-foglio";
  span.contentEditable = "false";
  span.dataset.file = dove.file;
  if (dove.percorso) span.dataset.percorso = dove.percorso;
  span.dataset.foglio = dati.foglio;
  span.dataset.cella = dati.da;
  segnaOrigine(span, dove, dati);
  span.textContent = testo;

  const cursore = cursoreUtile();
  if (!cursore) {
    const paragrafo = document.createElement("p");
    paragrafo.append(span);
    foglio.append(paragrafo);
    return;
  }
  ripristinaCursore(cursore);
  const selezione = window.getSelection();
  const range = selezione.getRangeAt(0);
  if (!range.collapsed) range.deleteContents();
  range.insertNode(span);
  const spazio = document.createTextNode(" ");
  span.after(spazio);
  const dopo = document.createRange();
  dopo.setStart(spazio, spazio.textContent.length);
  dopo.collapse(true);
  selezione.removeAllRanges();
  selezione.addRange(dopo);
  cursoreCollega = dopo.cloneRange();
}

function mettiIntervallo(dove, dati, righe) {
  const figura = document.createElement("figure");
  figura.className = "blocco-intervallo-foglio";
  figura.contentEditable = "false";
  figura.dataset.file = dove.file;
  if (dove.percorso) figura.dataset.percorso = dove.percorso;
  figura.dataset.foglio = dati.foglio;
  figura.dataset.da = dati.da;
  figura.dataset.a = dati.a;
  segnaOrigine(figura, dove, dati);

  const didascalia = document.createElement("figcaption");
  didascalia.className = "solo-editor";
  didascalia.textContent = figura.title;
  didascalia.append(pulsantiIntervallo());
  figura.append(didascalia);
  figura.append(tabellaDaRighe(righe, dati));

  if (cursoreUtile()) ripristinaCursore(cursoreCollega);
  inserisciBlocco(figura);
  cursoreCollega = salvaCursore();
}

function cursoreUtile() {
  if (!cursoreCollega) return null;
  if (!document.contains(cursoreCollega.startContainer)) return null;
  if (!foglio.contains(cursoreCollega.startContainer)) return null;
  return cursoreCollega;
}

function percentuali(larghezze) {
  const utili = larghezze.filter((n) => Number.isFinite(n) && n > 0);
  if (!utili.length) return [];
  const somma = utili.reduce((totale, n) => totale + n, 0) || 1;
  const quote = utili.map((n) => Math.round((n / somma) * 1000) / 10);
  const resto = Math.round((100 - quote.reduce((totale, n) => totale + n, 0)) * 10) / 10;
  quote[quote.length - 1] = Math.round((quote[quote.length - 1] + resto) * 10) / 10;
  return quote;
}

function coloreHex(valore) {
  return typeof valore === "string" && /^#[0-9a-fA-F]{6}$/.test(valore) ? valore : "";
}

function applicaAspettoCella(td, info) {
  const stile = info?.stile && typeof info.stile === "object" ? info.stile : null;
  if (info?.numero && stile?.formato !== "testo" && !stile?.allinea) td.classList.add("cella-numero");
  if (!stile) return;
  if (stile.grassetto === true) {
    td.dataset.grassetto = "1";
    td.style.fontWeight = "700";
  }
  if (stile.corsivo === true) {
    td.dataset.corsivo = "1";
    td.style.fontStyle = "italic";
  }
  if (stile.sottolineato === true) {
    td.dataset.sottolineato = "1";
    td.style.textDecoration = "underline";
  }
  if (stile.acapo === true) td.style.whiteSpace = "pre-wrap";
  if (stile.allinea === "sinistra" || stile.allinea === "centro" || stile.allinea === "destra") {
    td.dataset.allinea = stile.allinea;
    td.classList.add(`allinea-${stile.allinea}`);
  }
  const colore = coloreHex(stile.colore);
  if (colore) {
    td.dataset.colore = colore;
    td.style.color = colore;
  }
  const sfondo = coloreHex(stile.sfondo);
  if (sfondo) {
    td.dataset.sfondo = sfondo;
    td.style.backgroundColor = sfondo;
  }
  const dimensione = Number(stile.dimensione);
  if (Number.isFinite(dimensione) && dimensione >= 8 && dimensione <= 36) {
    td.dataset.dimensione = String(Math.round(dimensione * 0.75));
    td.style.fontSize = `${dimensione}px`;
  }
  const bordo = stile.bordo;
  if (!bordo || typeof bordo !== "object") return;
  if (bordo.su === true) td.style.borderTop = "2px solid #1c1915";
  if (bordo.giu === true) td.style.borderBottom = "2px solid #1c1915";
  if (bordo.sx === true) td.style.borderLeft = "2px solid #1c1915";
  if (bordo.dx === true) td.style.borderRight = "2px solid #1c1915";
}

function tabellaDaRighe(righe, extra = {}) {
  const aspetto = Array.isArray(extra.aspetto) ? extra.aspetto : null;
  const larghezze = Array.isArray(extra.larghezze) ? extra.larghezze.map(Number) : [];
  const altezze = Array.isArray(extra.altezze) ? extra.altezze.map(Number) : [];
  const tabella = document.createElement("table");
  const quote = percentuali(larghezze);
  if (quote.length) {
    const gruppo = document.createElement("colgroup");
    quote.forEach((quota) => {
      const col = document.createElement("col");
      col.style.width = `${quota}%`;
      gruppo.append(col);
    });
    tabella.append(gruppo);
  }
  const corpo = document.createElement("tbody");
  righe.forEach((riga, indiceRiga) => {
    const tr = document.createElement("tr");
    const altezza = altezze[indiceRiga];
    if (Number.isFinite(altezza) && altezza > 0 && altezza !== ALTEZZA_BASE) tr.style.height = `${Math.round(altezza)}px`;
    const celle = Array.isArray(riga) ? riga : [riga];
    celle.forEach((valore, indiceColonna) => {
      const info = aspetto?.[indiceRiga]?.[indiceColonna];
      if (info?.salta) return;
      const td = document.createElement("td");
      const testo = String(valore ?? "");
      td.textContent = testo;
      if (testo.startsWith("#")) td.classList.add("cella-errore");
      const w = Number(info?.w);
      const h = Number(info?.h);
      if (Number.isInteger(w) && w > 1) td.colSpan = w;
      if (Number.isInteger(h) && h > 1) td.rowSpan = h;
      if (w > 1 || h > 1) td.classList.add("unita");
      applicaAspettoCella(td, info);
      tr.append(td);
    });
    corpo.append(tr);
  });
  tabella.append(corpo);
  return tabella;
}

export async function aggiornaCollegamentiFoglio(avvisa) {
  const nodi = [...foglio.querySelectorAll(".riferimento-foglio, .blocco-intervallo-foglio")];
  if (!nodi.length) {
    if (avvisa) messaggio("Non ci sono collegamenti a un foglio di calcolo.");
    return;
  }
  const vivo = await libroDalFoglioAperto();
  if (vivo?.libro) {
    agganciaFileSalvato({
      nomePrima: "",
      percorsoPrima: "",
      nomeFile: vivo.nomeFile,
      percorso: vivo.percorso,
      sessione: vivo.sessione,
      agganciaProvvisori: true,
    }, true);
  }
  const libri = new Map();
  let mancanti = 0;
  let cambiati = 0;
  for (const nodo of nodi) {
    const chiave = `${nodo.dataset.sessione || ""}|${nodo.dataset.percorso || ""}|${nodo.dataset.file || ""}`;
    if (!libri.has(chiave)) libri.set(chiave, await caricaLibro(nodo, vivo));
    const trovato = libri.get(chiave);
    if (!trovato) {
      mancanti += 1;
      nodo.classList.add("collegamento-vecchio");
      nodo.title = `${nodo.dataset.file || "Foglio"} non trovato. I valori già scritti restano.`;
      continue;
    }
    nodo.classList.remove("collegamento-vecchio");
    if (applicaValori(nodo, trovato)) cambiati += 1;
  }
  if (cambiati) segnaModifica();
  if (!avvisa && !cambiati && !mancanti) return;
  if (mancanti && !cambiati) messaggio(`${mancanti} collegamenti non trovano il foglio. I valori già scritti restano.`);
  else if (mancanti) messaggio(`Aggiornati ${cambiati} collegamenti. ${mancanti} non trovano il foglio.`);
  else if (cambiati) messaggio("Collegamenti del foglio aggiornati.");
  else messaggio("I numeri in relazione sono già quelli del foglio.");
}

function libroDalFoglioAperto() {
  const finestra = document.getElementById("finestra-foglio");
  if (!finestra?.contentWindow || !finestra.dataset.pronta) return Promise.resolve(null);
  const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  return new Promise((resolve) => {
    const fine = (valore) => {
      window.removeEventListener("message", ascolta);
      clearTimeout(timer);
      resolve(valore);
    };
    const ascolta = (evento) => {
      if (evento.source !== finestra.contentWindow) return;
      if (evento.data?.tipo !== "libro-attuale" || evento.data.id !== id) return;
      const libro = libroUsabile(evento.data.libro);
      fine(libro ? { ...evento.data, libro } : null);
    };
    const timer = setTimeout(() => fine(null), 1000);
    window.addEventListener("message", ascolta);
    finestra.contentWindow.postMessage({ tipo: "chiedi-libro", id }, "*");
  });
}

function libroUsabile(grezzo) {
  try {
    return leggiLibro(typeof grezzo === "string" ? grezzo : JSON.stringify(grezzo));
  } catch {
    return null;
  }
}

function stessoFoglio(nodo, voce) {
  if (!voce?.libro) return false;
  const file = nomeDaPercorso(nodo.dataset.file || "").toLowerCase();
  const nome = nomeDaPercorso(voce.nomeFile || "").toLowerCase();
  const percorsoNodo = String(nodo.dataset.percorso || "").toLowerCase();
  const percorsoVoce = String(voce.percorso || "").toLowerCase();
  if (voce.sessione && nodo.dataset.sessione && nodo.dataset.sessione === voce.sessione) return true;
  if (percorsoNodo && percorsoVoce && percorsoNodo === percorsoVoce) return true;
  if (nome && file === nome) return true;
  return !percorsoNodo && (file === "foglio.lrx" || file === "");
}

async function caricaLibro(nodo, vivo) {
  if (vivo?.libro && stessoFoglio(nodo, vivo)) return vivo.libro;
  const aperto = libroApertoInMemoria();
  if (aperto?.libro && stessoFoglio(nodo, aperto)) return aperto.libro;
  const file = nodo.dataset.file || "";
  const percorsoSalvato = nodo.dataset.percorso || "";
  const memoria = libroNoto(nomeDaPercorso(file) || file, percorsoSalvato);
  if (memoria?.libro) return memoria.libro;
  const relazione = percorsoFileAperto();
  const candidato = percorsoSalvato || (relazione && file ? unisciPercorso(cartellaDi(relazione), file) : "");
  if (candidato && (sembraAssoluto(candidato) || percorsoSalvato || relazione)) {
    const testo = await leggiTestoPercorso(candidato);
    if (testo) {
      try {
        return leggiLibro(testo);
      } catch {
        return null;
      }
    }
  }
  return null;
}

function applicaValori(nodo, libro) {
  const nome = nodo.dataset.foglio;
  if (nodo.classList.contains("riferimento-foglio")) {
    const pezzo = matrice(libro, nome, nodo.dataset.cella, nodo.dataset.cella);
    const testo = pezzo?.righe?.[0]?.[0] ?? "#RIF!";
    nodo.classList.toggle("riferimento-errore", testo.startsWith("#"));
    if (nodo.textContent === testo) return false;
    nodo.textContent = testo;
    return true;
  }
  const pezzo = matrice(libro, nome, nodo.dataset.da, nodo.dataset.a);
  if (!pezzo) {
    nodo.classList.add("collegamento-vecchio");
    return false;
  }
  const nuova = tabellaDaRighe(pezzo.righe, pezzo);
  const vecchia = nodo.querySelector("table");
  if (vecchia && vecchia.innerHTML === nuova.innerHTML) return false;
  vecchia?.replaceWith(nuova);
  return true;
}

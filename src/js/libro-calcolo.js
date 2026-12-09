// Il file del foglio di calcolo (.lrx): fogli, celle e formule.
// È separato dalla relazione. Più relazioni possono leggere lo stesso file.

import {
  ALTEZZA_MAX,
  ALTEZZA_MIN,
  LARGHEZZA_MAX,
  LARGHEZZA_MIN,
  mappaUnioni,
  misuraColonna,
  misuraRiga,
  numeroDi,
  pulisciFormato,
  pulisciMisure,
  pulisciUnioni,
  testoFormattato,
} from "./formato-celle.js";
import { analizzaIndirizzo, calcolaTutte, lettereDaColonna } from "./formule.js";

const NOME = /^[A-Za-z_][A-Za-z0-9_]*$/;
const CHIAVE_APERTO = "lord-foglio-aperto";
const CHIAVE_NOTI = "lord-fogli-noti";

export const RIGHE_INIZIO = 24;
export const COLONNE_INIZIO = 8;
export const RIGHE_MAX = 80;
export const COLONNE_MAX = 26;

export function creaLibro() {
  return {
    versione: 1,
    fogli: [foglioVuoto("Foglio1")],
  };
}

function foglioVuoto(nome) {
  return {
    nome,
    righe: RIGHE_INIZIO,
    colonne: COLONNE_INIZIO,
    celle: {},
    formati: {},
    larghezze: {},
    altezze: {},
    unioni: [],
  };
}

function aspettoFoglio(foglio, colonne, righe) {
  const formati = {};
  const origine = foglio?.formati && typeof foglio.formati === "object" ? foglio.formati : {};
  for (const [indirizzo, raw] of Object.entries(origine)) {
    const analisi = analizzaIndirizzo(indirizzo);
    if (!analisi) continue;
    const pulito = pulisciFormato(raw);
    if (pulito) formati[analisi.etichetta] = pulito;
  }
  return {
    formati,
    larghezze: pulisciMisure(foglio?.larghezze, LARGHEZZA_MIN, LARGHEZZA_MAX, colonne),
    altezze: pulisciMisure(foglio?.altezze, ALTEZZA_MIN, ALTEZZA_MAX, righe),
    unioni: pulisciUnioni(foglio?.unioni, colonne, righe),
  };
}

function limita(valore, minimo, massimo) {
  const numero = Number(valore);
  if (!Number.isFinite(numero)) return minimo;
  return Math.min(massimo, Math.max(minimo, Math.round(numero)));
}

function nomeLibero(usati, indice) {
  let numero = indice + 1;
  while (usati.has(`foglio${numero}`)) numero += 1;
  return `Foglio${numero}`;
}

export function leggiLibro(testo) {
  const dati = JSON.parse(testo);
  if (!dati || !Array.isArray(dati.fogli) || !dati.fogli.length) throw new Error("file");
  const usati = new Set();
  const fogli = dati.fogli.map((foglio, indice) => {
    let nome = String(foglio?.nome || "").trim();
    if (!NOME.test(nome) || usati.has(nome.toLowerCase())) nome = nomeLibero(usati, indice);
    usati.add(nome.toLowerCase());
    const celle = {};
    const origine = foglio?.celle && typeof foglio.celle === "object" ? foglio.celle : {};
    for (const [indirizzo, raw] of Object.entries(origine)) {
      const analisi = analizzaIndirizzo(indirizzo);
      if (!analisi) continue;
      const valore = String(raw ?? "");
      if (valore !== "") celle[analisi.etichetta] = valore;
    }
    const righe = limita(foglio?.righe, RIGHE_INIZIO, RIGHE_MAX);
    const colonne = limita(foglio?.colonne, COLONNE_INIZIO, COLONNE_MAX);
    return {
      nome,
      righe,
      colonne,
      celle,
      ...aspettoFoglio(foglio, colonne, righe),
    };
  });
  return { versione: 1, fogli };
}

export function testoLibro(libro) {
  return JSON.stringify({ versione: 1, fogli: libro.fogli }, null, 2);
}

export function nomeNuovoFoglio(libro) {
  const usati = new Set(libro.fogli.map((foglio) => foglio.nome.toLowerCase()));
  return nomeLibero(usati, libro.fogli.length);
}

export function rinominaFoglio(libro, da, a) {
  const nome = String(a || "").trim();
  if (!NOME.test(nome)) return "Usa solo lettere, numeri e _. Il nome deve iniziare con una lettera. Esempio: Costi.";
  if (libro.fogli.some((foglio) => foglio.nome !== da && foglio.nome.toLowerCase() === nome.toLowerCase())) {
    return "C'è già un foglio con questo nome.";
  }
  for (const foglio of libro.fogli) {
    if (foglio.nome === da) foglio.nome = nome;
    for (const [cella, raw] of Object.entries(foglio.celle)) {
      if (String(raw).startsWith("=")) foglio.celle[cella] = String(raw).replaceAll(`${da}.`, `${nome}.`);
    }
  }
  return "";
}

// Calcola tutte le celle. Le celle vuote contano come vuote, così =A1 non diventa un errore.
function risultatiLibro(libro) {
  const grezze = {};
  for (const foglio of libro.fogli) {
    for (let riga = 1; riga <= foglio.righe; riga += 1) {
      for (let colonna = 1; colonna <= foglio.colonne; colonna += 1) {
        const etichetta = lettereDaColonna(colonna) + riga;
        grezze[`${foglio.nome}.${etichetta}`] = foglio.celle[etichetta] ?? "";
      }
    }
  }
  return calcolaTutte(grezze);
}

// Testo già formattato (per la relazione) e numero puro (per allineare la cella).
export function visteLibro(libro) {
  const risultati = risultatiLibro(libro);
  const viste = {};
  for (const foglio of libro.fogli) {
    viste[foglio.nome] = {};
    for (let riga = 1; riga <= foglio.righe; riga += 1) {
      for (let colonna = 1; colonna <= foglio.colonne; colonna += 1) {
        const etichetta = lettereDaColonna(colonna) + riga;
        const risultato = risultati[`${foglio.nome}.${etichetta}`];
        viste[foglio.nome][etichetta] = {
          testo: testoFormattato(risultato, foglio.formati?.[etichetta]),
          numero: numeroDi(risultato),
        };
      }
    }
  }
  return viste;
}

export function calcolaLibro(libro) {
  const viste = visteLibro(libro);
  const testi = {};
  for (const [nome, celle] of Object.entries(viste)) {
    testi[nome] = {};
    for (const [etichetta, info] of Object.entries(celle)) testi[nome][etichetta] = info.testo;
  }
  return testi;
}

export function matrice(libro, nomeFoglio, da, a) {
  const foglio = libro.fogli.find((candidato) => candidato.nome === nomeFoglio);
  const inizio = analizzaIndirizzo(da);
  const fine = analizzaIndirizzo(a);
  if (!foglio || !inizio || !fine) return null;
  const viste = visteLibro(libro);
  const colonnaMin = Math.min(inizio.colonna, fine.colonna);
  const colonnaMax = Math.max(inizio.colonna, fine.colonna);
  const rigaMin = Math.min(inizio.riga, fine.riga);
  const rigaMax = Math.max(inizio.riga, fine.riga);
  const mappe = mappaUnioni(foglio.unioni);
  const larghezze = [];
  for (let colonna = colonnaMin; colonna <= colonnaMax; colonna += 1) larghezze.push(misuraColonna(foglio.larghezze, colonna));
  const altezze = [];
  for (let riga = rigaMin; riga <= rigaMax; riga += 1) altezze.push(misuraRiga(foglio.altezze, riga));
  const righe = [];
  const aspetto = [];
  for (let riga = rigaMin; riga <= rigaMax; riga += 1) {
    const rigaValori = [];
    const rigaAspetto = [];
    for (let colonna = colonnaMin; colonna <= colonnaMax; colonna += 1) {
      const etichetta = lettereDaColonna(colonna) + riga;
      const info = viste[nomeFoglio]?.[etichetta] || { testo: "", numero: null };
      const testo = info.testo ?? "";
      rigaValori.push(testo);
      const coperta = mappe.coperta.get(`${colonna},${riga}`);
      if (coperta && coperta.c >= colonnaMin && coperta.c <= colonnaMax && coperta.r >= rigaMin && coperta.r <= rigaMax) {
        rigaAspetto.push({ salta: true });
        continue;
      }
      const origine = mappe.origine.get(`${colonna},${riga}`);
      let w = 1;
      let h = 1;
      if (origine) {
        w = Math.min(origine.c + origine.w - 1, colonnaMax) - colonna + 1;
        h = Math.min(origine.r + origine.h - 1, rigaMax) - riga + 1;
      }
      const pezzo = { w, h, numero: info.numero != null && !String(testo).startsWith("#") };
      const stile = foglio.formati?.[etichetta];
      if (stile) pezzo.stile = stile;
      rigaAspetto.push(pezzo);
    }
    righe.push(rigaValori);
    aspetto.push(rigaAspetto);
  }
  return {
    da: lettereDaColonna(colonnaMin) + rigaMin,
    a: lettereDaColonna(colonnaMax) + rigaMax,
    righe,
    larghezze,
    altezze,
    aspetto,
  };
}

export function nomeDaPercorso(percorso) {
  const indice = Math.max(String(percorso).lastIndexOf("\\"), String(percorso).lastIndexOf("/"));
  return indice >= 0 ? percorso.slice(indice + 1) : String(percorso || "");
}

export function cartellaDi(percorso) {
  const testo = String(percorso || "");
  const indice = Math.max(testo.lastIndexOf("\\"), testo.lastIndexOf("/"));
  return indice >= 0 ? testo.slice(0, indice) : "";
}

export function sembraAssoluto(percorso) {
  const testo = String(percorso || "");
  return /^[a-zA-Z]:[\\/]/.test(testo) || testo.startsWith("\\\\") || testo.startsWith("/");
}

export function unisciPercorso(cartella, relativo) {
  if (!relativo) return "";
  if (sembraAssoluto(relativo)) return relativo;
  const pezzi = String(cartella || "").replace(/[\\/]+$/, "").split(/[\\/]/).filter(Boolean);
  for (const parte of String(relativo).split(/[\\/]/)) {
    if (parte === "..") pezzi.pop();
    else if (parte && parte !== ".") pezzi.push(parte);
  }
  const separatore = String(cartella).includes("\\") ? "\\" : "/";
  return pezzi.join(separatore);
}

// Dal file della relazione al file del foglio: se stanno nella stessa cartella resta solo il nome.
export function percorsoRelativo(dalFile, versoFile) {
  if (!versoFile) return "";
  const base = cartellaDi(dalFile);
  if (!base) return nomeDaPercorso(versoFile);
  const separatore = String(dalFile).includes("\\") ? "\\" : "/";
  const da = base.split(/[\\/]/).filter(Boolean);
  const a = String(versoFile).split(/[\\/]/).filter(Boolean);
  let comune = 0;
  while (comune < da.length && comune < a.length && da[comune].toLowerCase() === a[comune].toLowerCase()) comune += 1;
  if (comune === 0) return versoFile;
  const risali = da.slice(comune).map(() => "..");
  return [...risali, ...a.slice(comune)].join(separatore) || nomeDaPercorso(versoFile);
}

function leggiNoti() {
  try {
    const dati = JSON.parse(localStorage.getItem(CHIAVE_NOTI) || "{}");
    return dati && typeof dati === "object" ? dati : {};
  } catch {
    return {};
  }
}

// Tiene una copia in questo computer, così la relazione ritrova i numeri anche prima del salvataggio su disco.
export function ricordaLibro(voce) {
  const nomiVecchi = [...new Set([...(voce.nomiVecchi || []), voce.nomePrima].filter(Boolean).map(String))];
  const percorsiVecchi = [...new Set([...(voce.percorsiVecchi || []), voce.percorsoPrima].filter(Boolean).map(String))];
  const pacchetto = {
    nomeFile: voce.nomeFile || "",
    percorso: voce.percorso || "",
    sessione: voce.sessione || "",
    nomiVecchi,
    percorsiVecchi,
    libro: voce.libro,
  };
  try {
    localStorage.setItem(CHIAVE_APERTO, JSON.stringify(pacchetto));
    const noti = leggiNoti();
    if (pacchetto.nomeFile) noti[`nome:${pacchetto.nomeFile.toLowerCase()}`] = pacchetto;
    if (pacchetto.percorso) noti[`percorso:${pacchetto.percorso.toLowerCase()}`] = pacchetto;
    // Anche il nome usato prima di salvare deve puntare ai numeri di adesso.
    for (const nome of nomiVecchi) noti[`nome:${nome.toLowerCase()}`] = pacchetto;
    for (const vecchio of percorsiVecchi) noti[`percorso:${vecchio.toLowerCase()}`] = pacchetto;
    localStorage.setItem(CHIAVE_NOTI, JSON.stringify(noti));
  } catch {
    // Se la memoria del browser è piena, resta il file salvato su disco.
  }
}

export function libroApertoInMemoria() {
  try {
    const dati = JSON.parse(localStorage.getItem(CHIAVE_APERTO) || "null");
    if (!dati?.libro) return null;
    return { ...dati, libro: leggiLibro(JSON.stringify(dati.libro)) };
  } catch {
    return null;
  }
}

export function dimenticaLibroAperto() {
  localStorage.removeItem(CHIAVE_APERTO);
}

export function libroNoto(nomeFile, percorso) {
  const noti = leggiNoti();
  const perPercorso = percorso ? noti[`percorso:${String(percorso).toLowerCase()}`] : null;
  const perNome = nomeFile ? noti[`nome:${String(nomeFile).toLowerCase()}`] : null;
  const voce = perPercorso || perNome;
  if (!voce?.libro) return null;
  try {
    return { ...voce, libro: leggiLibro(JSON.stringify(voce.libro)) };
  } catch {
    return null;
  }
}

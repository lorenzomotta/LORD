// Aspetto delle celle del foglio di calcolo: colori, bordi, numeri, unioni, larghezze.
// Il valore della cella resta un testo (o una formula). Qui si decide solo come si vede.

import { arrotonda, parseNumero } from "./formule.js";

export const LARGHEZZA_BASE = 96;
export const ALTEZZA_BASE = 28;
export const LARGHEZZA_INTESTAZIONE = 42;
export const LARGHEZZA_MIN = 36;
export const LARGHEZZA_MAX = 480;
export const ALTEZZA_MIN = 18;
export const ALTEZZA_MAX = 160;
export const PASSO_COLONNA = 20;
export const PASSO_RIGA = 8;
export const DIMENSIONI_TESTO = [10, 11, 12, 13, 14, 16, 18, 20, 24];

const ALLINEA = new Set(["sinistra", "centro", "destra"]);
const TIPI = new Set(["numero", "euro", "percento", "testo"]);

export function limitaMisura(valore, minimo, massimo) {
  return Math.min(massimo, Math.max(minimo, Math.round(valore)));
}

export function misuraColonna(larghezze, colonna) {
  const numero = Number(larghezze?.[String(colonna)]);
  return Number.isFinite(numero) ? numero : LARGHEZZA_BASE;
}

export function misuraRiga(altezze, riga) {
  const numero = Number(altezze?.[String(riga)]);
  return Number.isFinite(numero) ? numero : ALTEZZA_BASE;
}

export function larghezzaTabella(colonne, larghezze) {
  let totale = LARGHEZZA_INTESTAZIONE;
  for (let colonna = 1; colonna <= colonne; colonna += 1) totale += misuraColonna(larghezze, colonna);
  return totale;
}

function coloreValido(valore) {
  return typeof valore === "string" && /^#[0-9a-fA-F]{6}$/.test(valore);
}

function pulisciBordo(bordo) {
  if (!bordo || typeof bordo !== "object") return null;
  const lati = {
    su: bordo.su === true,
    giu: bordo.giu === true,
    sx: bordo.sx === true,
    dx: bordo.dx === true,
  };
  if (!lati.su && !lati.giu && !lati.sx && !lati.dx) return null;
  return lati;
}

// Tiene solo le scelte vere, così il file non si riempie di campi vuoti.
export function pulisciFormato(raw) {
  if (!raw || typeof raw !== "object") return null;
  const stile = {};
  if (raw.grassetto === true) stile.grassetto = true;
  if (raw.corsivo === true) stile.corsivo = true;
  if (raw.sottolineato === true) stile.sottolineato = true;
  if (raw.acapo === true) stile.acapo = true;
  if (ALLINEA.has(raw.allinea)) stile.allinea = raw.allinea;
  if (coloreValido(raw.colore)) stile.colore = raw.colore.toLowerCase();
  if (coloreValido(raw.sfondo)) stile.sfondo = raw.sfondo.toLowerCase();
  const bordo = pulisciBordo(raw.bordo);
  if (bordo) stile.bordo = bordo;
  if (TIPI.has(raw.formato)) stile.formato = raw.formato;
  const decimali = Number(raw.decimali);
  if (Number.isInteger(decimali) && decimali >= 0 && decimali <= 6 && stile.formato && stile.formato !== "testo") {
    stile.decimali = decimali;
  }
  const dimensione = Number(raw.dimensione);
  if (DIMENSIONI_TESTO.includes(dimensione)) stile.dimensione = dimensione;
  return Object.keys(stile).length ? stile : null;
}

export function pulisciMisure(raw, minimo, massimo, limite) {
  const misure = {};
  if (!raw || typeof raw !== "object") return misure;
  for (const [chiave, valore] of Object.entries(raw)) {
    const indice = Number(chiave);
    const misura = Number(valore);
    if (!Number.isInteger(indice) || indice < 1 || indice > limite) continue;
    if (!Number.isFinite(misura)) continue;
    misure[String(indice)] = limitaMisura(misura, minimo, massimo);
  }
  return misure;
}

function siTocca(unione, zona) {
  const c2 = unione.c + unione.w - 1;
  const r2 = unione.r + unione.h - 1;
  return !(c2 < zona.c1 || unione.c > zona.c2 || r2 < zona.r1 || unione.r > zona.r2);
}

export function pulisciUnioni(raw, colonne, righe) {
  if (!Array.isArray(raw)) return [];
  const usate = new Set();
  const unioni = [];
  for (const voce of raw) {
    const c = Number(voce?.c);
    const r = Number(voce?.r);
    const w = Number(voce?.w);
    const h = Number(voce?.h);
    if (![c, r, w, h].every(Number.isInteger)) continue;
    if (c < 1 || r < 1 || w < 1 || h < 1 || (w === 1 && h === 1)) continue;
    if (c + w - 1 > colonne || r + h - 1 > righe) continue;
    const celle = [];
    let libera = true;
    for (let riga = r; riga < r + h; riga += 1) {
      for (let colonna = c; colonna < c + w; colonna += 1) {
        const chiave = `${colonna},${riga}`;
        if (usate.has(chiave)) libera = false;
        celle.push(chiave);
      }
    }
    if (!libera) continue;
    celle.forEach((chiave) => usate.add(chiave));
    unioni.push({ c, r, w, h });
  }
  return unioni;
}

export function togliUnioniCheToccano(unioni, zona) {
  return (unioni || []).filter((unione) => !siTocca(unione, zona));
}

// origine = cella visibile; coperta = celle nascoste perché unite a un'altra.
export function mappaUnioni(unioni) {
  const origine = new Map();
  const coperta = new Map();
  for (const unione of unioni || []) {
    origine.set(`${unione.c},${unione.r}`, unione);
    for (let riga = unione.r; riga < unione.r + unione.h; riga += 1) {
      for (let colonna = unione.c; colonna < unione.c + unione.w; colonna += 1) {
        if (colonna === unione.c && riga === unione.r) continue;
        coperta.set(`${colonna},${riga}`, unione);
      }
    }
  }
  return { origine, coperta };
}

export function bordoPer(tipo, colonna, riga, zona) {
  if (tipo === "tutti") return { su: true, giu: true, sx: true, dx: true };
  if (tipo === "sotto") return { su: false, giu: true, sx: false, dx: false };
  if (tipo === "cornice") {
    return {
      su: riga === zona.r1,
      giu: riga === zona.r2,
      sx: colonna === zona.c1,
      dx: colonna === zona.c2,
    };
  }
  return null;
}

export function conTipo(stile, tipo) {
  const prossimo = { ...stile };
  if (!tipo) {
    delete prossimo.formato;
    delete prossimo.decimali;
    return prossimo;
  }
  prossimo.formato = tipo;
  if (tipo === "testo") delete prossimo.decimali;
  else if (!Number.isInteger(prossimo.decimali)) prossimo.decimali = tipo === "percento" ? 0 : 2;
  return prossimo;
}

export function conDecimali(stile, delta) {
  const prossimo = { ...stile };
  if (prossimo.formato === "testo") return prossimo;
  if (!prossimo.formato) prossimo.formato = "numero";
  const mancava = !Number.isInteger(prossimo.decimali);
  const base = mancava ? (prossimo.formato === "percento" ? 0 : 2) : prossimo.decimali;
  prossimo.decimali = Math.min(6, Math.max(0, mancava ? base : base + delta));
  return prossimo;
}

export function testoDecimali(stile) {
  if (!stile?.formato || stile.formato === "testo" || !Number.isInteger(stile.decimali)) return "";
  if (stile.decimali === 1) return "1 decimale";
  return `${stile.decimali} decimali`;
}

export function numeroDi(risultato) {
  if (!risultato || risultato.errore) return null;
  if (typeof risultato.numero === "number") return risultato.numero;
  return parseNumero(risultato.testo);
}

function formattaNumero(numero, decimali) {
  const arrotondato = arrotonda(numero, decimali);
  const negativo = arrotondato < 0;
  const [intero, frazione] = Math.abs(arrotondato).toFixed(decimali).split(".");
  const gruppi = intero.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  const testo = decimali > 0 ? `${gruppi},${frazione}` : gruppi;
  return negativo ? `-${testo}` : testo;
}

function formattaGenerale(numero) {
  const valore = numero === 0 ? 0 : numero;
  return valore.toLocaleString("it-IT", { maximumFractionDigits: 4 });
}

// Come mostrare il risultato nella griglia. Il calcolo usa sempre il valore originale.
export function testoFormattato(risultato, formato) {
  if (!risultato) return "";
  if (risultato.errore) return risultato.errore;
  if (!formato?.formato) {
    if (risultato.daFormula && risultato.testo) return risultato.testo;
    if (risultato.daFormula && typeof risultato.numero === "number") return formattaGenerale(risultato.numero);
    return risultato.testo ?? "";
  }
  if (formato.formato === "testo") {
    if (risultato.daFormula && typeof risultato.numero === "number" && !risultato.testo) {
      return String(risultato.numero).replace(".", ",");
    }
    return risultato.testo ?? "";
  }
  const numero = numeroDi(risultato);
  if (numero == null) return risultato.testo ?? "";
  const decimali = Number.isInteger(formato.decimali) ? formato.decimali : formato.formato === "percento" ? 0 : 2;
  if (formato.formato === "percento") return `${formattaNumero(numero * 100, decimali)}%`;
  if (formato.formato === "euro") return `${formattaNumero(numero, decimali)} €`;
  return formattaNumero(numero, decimali);
}

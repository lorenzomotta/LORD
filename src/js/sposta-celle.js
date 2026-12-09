// Inserisce o toglie righe e colonne, e sposta un blocco di celle.
// Aggiorna anche formule, formati, larghezze e celle unite.

import { analizzaIndirizzo, colonnaDaLettere, lettereDaColonna } from "./formule.js";
import { COLONNE_MAX, RIGHE_MAX } from "./libro-calcolo.js";

export function spostaIndice(indice, op) {
  if (op.tipo === "inserisci") return indice >= op.da ? indice + op.quanti : indice;
  if (indice >= op.da + op.quanti) return indice - op.quanti;
  if (indice >= op.da) return null;
  return indice;
}

export function spostaZona(inizio, fine, op) {
  const lo = Math.min(inizio, fine);
  const hi = Math.max(inizio, fine);
  if (op.tipo === "inserisci") {
    if (op.da <= lo) return [lo + op.quanti, hi + op.quanti];
    if (op.da <= hi) return [lo, hi + op.quanti];
    return [lo, hi];
  }
  const tenuti = [];
  for (let indice = lo; indice <= hi; indice += 1) {
    const nuovo = spostaIndice(indice, op);
    if (nuovo != null) tenuti.push(nuovo);
  }
  if (!tenuti.length) return null;
  return [tenuti[0], tenuti[tenuti.length - 1]];
}

function prepara(foglio) {
  foglio.formati ||= {};
  foglio.larghezze ||= {};
  foglio.altezze ||= {};
  foglio.unioni ||= [];
}

function scriviCella(rif) {
  const etichetta = lettereDaColonna(rif.colonna) + rif.riga;
  return rif.foglio ? `${rif.foglio}.${etichetta}` : etichetta;
}

function chiudiStringa(testo, inizio) {
  let indice = inizio + 1;
  while (indice < testo.length) {
    if (testo[indice] === '"') {
      if (testo[indice + 1] === '"') {
        indice += 2;
        continue;
      }
      return indice + 1;
    }
    indice += 1;
  }
  return testo.length;
}

function leggiRif(testo, inizio) {
  const trovato = /^(?:([A-Za-z_][A-Za-z0-9_]*)\.)?([A-Za-z]+)(\d+)/.exec(testo.slice(inizio));
  if (!trovato) return null;
  const colonna = colonnaDaLettere(trovato[2]);
  const riga = Number(trovato[3]);
  if (!colonna || !riga) return null;
  return { len: trovato[0].length, foglio: trovato[1] || "", colonna, riga };
}

function leggiPezzo(testo, inizio) {
  if (!/[A-Za-z_]/.test(testo[inizio] || "")) return null;
  const prima = leggiRif(testo, inizio);
  if (!prima) return null;
  let indice = inizio + prima.len;
  const dopoSpazi = indice;
  while (testo[indice] === " ") indice += 1;
  if (testo[indice] !== ":") return { tipo: "cella", a: prima, len: prima.len };
  indice += 1;
  while (testo[indice] === " ") indice += 1;
  const seconda = leggiRif(testo, indice);
  if (!seconda) return { tipo: "cella", a: prima, len: prima.len };
  return { tipo: "zona", a: prima, b: seconda, len: indice + seconda.len - inizio, spazi: indice > dopoSpazi };
}

function riguarda(rif, nomeEditato, nomeFormula, eredita) {
  const foglio = rif.foglio || eredita || "";
  if (!foglio) return nomeFormula.toLowerCase() === nomeEditato.toLowerCase();
  return foglio.toLowerCase() === nomeEditato.toLowerCase();
}

function adattaFormula(formula, nomeEditato, nomeFormula, converti) {
  if (!String(formula).startsWith("=")) return formula;
  let indice = 1;
  let uscita = "=";
  while (indice < formula.length) {
    if (formula[indice] === '"') {
      const fine = chiudiStringa(formula, indice);
      uscita += formula.slice(indice, fine);
      indice = fine;
      continue;
    }
    const pezzo = leggiPezzo(formula, indice);
    if (!pezzo) {
      uscita += formula[indice];
      indice += 1;
      continue;
    }
    uscita += converti(pezzo, nomeEditato, nomeFormula);
    indice += pezzo.len;
  }
  return uscita;
}

function convertiTaglio(pezzo, nomeEditato, nomeFormula, op) {
  const eredita = pezzo.tipo === "zona" ? pezzo.a.foglio : "";
  const punto = (rif) => {
    if (!riguarda(rif, nomeEditato, nomeFormula, eredita)) return rif;
    const prossimo = { ...rif };
    if (op.asse === "riga") {
      const riga = spostaIndice(rif.riga, op);
      if (riga == null) return null;
      prossimo.riga = riga;
    } else {
      const colonna = spostaIndice(rif.colonna, op);
      if (colonna == null) return null;
      prossimo.colonna = colonna;
    }
    return prossimo;
  };
  if (pezzo.tipo === "cella") {
    const nuovo = punto(pezzo.a);
    return nuovo ? scriviCella(nuovo) : "#RIF!";
  }
  if (!riguarda(pezzo.a, nomeEditato, nomeFormula, "") && !riguarda(pezzo.b, nomeEditato, nomeFormula, eredita)) {
    return formulaOriginale(pezzo);
  }
  const asse = op.asse === "riga" ? "riga" : "colonna";
  const zona = spostaZona(pezzo.a[asse], pezzo.b[asse], op);
  if (!zona) return "#RIF!";
  const sinistra = { ...pezzo.a };
  const destra = { ...pezzo.b };
  const verso = pezzo.a[asse] <= pezzo.b[asse] ? zona : [zona[1], zona[0]];
  sinistra[asse] = verso[0];
  destra[asse] = verso[1];
  return `${scriviCella(sinistra)}:${scriviCella(destra)}`;
}

function formulaOriginale(pezzo) {
  if (pezzo.tipo === "cella") return scriviCella(pezzo.a);
  return `${scriviCella(pezzo.a)}:${scriviCella(pezzo.b)}`;
}

function dentro(colonna, riga, zona) {
  return colonna >= zona.c1 && colonna <= zona.c2 && riga >= zona.r1 && riga <= zona.r2;
}

function convertiSpostamento(pezzo, nomeEditato, nomeFormula, interno, zona, dc, dr) {
  const eredita = pezzo.tipo === "zona" ? pezzo.a.foglio : "";
  const muovi = (rif) => {
    if (!riguarda(rif, nomeEditato, nomeFormula, eredita)) return rif;
    const segue = interno || dentro(rif.colonna, rif.riga, zona);
    if (!segue) return rif;
    const colonna = rif.colonna + dc;
    const riga = rif.riga + dr;
    if (colonna < 1 || riga < 1 || colonna > COLONNE_MAX || riga > RIGHE_MAX) return null;
    return { ...rif, colonna, riga };
  };
  if (pezzo.tipo === "cella") {
    const nuovo = muovi(pezzo.a);
    return nuovo ? scriviCella(nuovo) : "#RIF!";
  }
  const aSegue = riguarda(pezzo.a, nomeEditato, nomeFormula, "") && (interno || dentro(pezzo.a.colonna, pezzo.a.riga, zona));
  const bSegue = riguarda(pezzo.b, nomeEditato, nomeFormula, eredita) && (interno || dentro(pezzo.b.colonna, pezzo.b.riga, zona));
  if (!interno && aSegue !== bSegue) return formulaOriginale(pezzo);
  if (!interno && !aSegue && !bSegue) return formulaOriginale(pezzo);
  const sinistra = muovi(pezzo.a);
  const destra = muovi(pezzo.b);
  if (!sinistra || !destra) return "#RIF!";
  return `${scriviCella(sinistra)}:${scriviCella(destra)}`;
}

function sistemaFormule(libro, nomeEditato, converti) {
  for (const foglio of libro.fogli) {
    for (const [etichetta, valore] of Object.entries(foglio.celle)) {
      if (typeof valore !== "string" || !valore.startsWith("=")) continue;
      const ind = analizzaIndirizzo(etichetta);
      const interno = foglio.nome === nomeEditato && ind ? converti.interno?.(ind.colonna, ind.riga) : false;
      const nuova = adattaFormula(valore, nomeEditato, foglio.nome, (pezzo, editato, formula) => converti.pezzo(pezzo, editato, formula, interno));
      if (nuova !== valore) foglio.celle[etichetta] = nuova;
    }
  }
}

function chiaveDopo(etichetta, op) {
  const ind = analizzaIndirizzo(etichetta);
  if (!ind) return null;
  const riga = op.asse === "riga" ? spostaIndice(ind.riga, op) : ind.riga;
  const colonna = op.asse === "colonna" ? spostaIndice(ind.colonna, op) : ind.colonna;
  if (riga == null || colonna == null) return null;
  if (riga < 1 || colonna < 1 || riga > RIGHE_MAX || colonna > COLONNE_MAX) return "oltre";
  return lettereDaColonna(colonna) + riga;
}

function sfora(foglio, op) {
  const chiavi = [...Object.keys(foglio.celle || {}), ...Object.keys(foglio.formati || {})];
  return chiavi.some((etichetta) => chiaveDopo(etichetta, op) === "oltre");
}

function rimappaOggetto(origine, op) {
  const nuovo = {};
  for (const [etichetta, valore] of Object.entries(origine || {})) {
    const chiave = chiaveDopo(etichetta, op);
    if (!chiave || chiave === "oltre") continue;
    nuovo[chiave] = valore;
  }
  return nuovo;
}

function rimappaMisure(misure, op, asse) {
  if (op.asse !== asse) return { ...(misure || {}) };
  const limite = asse === "riga" ? RIGHE_MAX : COLONNE_MAX;
  const nuovo = {};
  for (const [chiave, valore] of Object.entries(misure || {})) {
    const indice = spostaIndice(Number(chiave), op);
    if (indice == null || indice < 1 || indice > limite) continue;
    nuovo[String(indice)] = valore;
  }
  return nuovo;
}

function rimappaUnioni(unioni, op) {
  const nuove = [];
  for (const unione of unioni || []) {
    if (op.asse === "riga") {
      const zona = spostaZona(unione.r, unione.r + unione.h - 1, op);
      if (!zona) continue;
      const h = zona[1] - zona[0] + 1;
      if (h > 1 || unione.w > 1) nuove.push({ c: unione.c, r: zona[0], w: unione.w, h });
    } else {
      const zona = spostaZona(unione.c, unione.c + unione.w - 1, op);
      if (!zona) continue;
      const w = zona[1] - zona[0] + 1;
      if (w > 1 || unione.h > 1) nuove.push({ c: zona[0], r: unione.r, w, h: unione.h });
    }
  }
  return nuove.filter((unione) => unione.w > 1 || unione.h > 1);
}

export function fasciaHaContenuto(foglio, asse, da, quanti) {
  const fino = da + quanti - 1;
  const mappe = [foglio.celle || {}, foglio.formati || {}];
  return mappe.some((mappa) => Object.keys(mappa).some((etichetta) => {
    const ind = analizzaIndirizzo(etichetta);
    if (!ind) return false;
    const indice = asse === "riga" ? ind.riga : ind.colonna;
    return indice >= da && indice <= fino;
  }));
}

export function applicaTaglio(libro, indiceFoglio, op) {
  const foglio = libro.fogli[indiceFoglio];
  if (!foglio) return { ok: false, messaggio: "Non trovo il foglio." };
  prepara(foglio);
  const limite = op.asse === "riga" ? foglio.righe : foglio.colonne;
  const oltre = op.tipo === "inserisci" ? limite + 1 : limite;
  if (op.da < 1 || op.quanti < 1 || op.da > oltre) return { ok: false, messaggio: "Non posso cambiare qui." };
  if (op.tipo === "togli" && op.da + op.quanti - 1 > limite) op = { ...op, quanti: limite - op.da + 1 };
  if (sfora(foglio, op)) {
    const cosa = op.asse === "riga" ? "righe" : "colonne";
    return { ok: false, messaggio: `Non c'è spazio: il foglio ha già troppe ${cosa}.` };
  }
  sistemaFormule(libro, foglio.nome, {
    pezzo: (pezzo, editato, formula) => convertiTaglio(pezzo, editato, formula, op),
  });
  foglio.celle = rimappaOggetto(foglio.celle, op);
  foglio.formati = rimappaOggetto(foglio.formati, op);
  foglio.larghezze = rimappaMisure(foglio.larghezze, op, "colonna");
  foglio.altezze = rimappaMisure(foglio.altezze, op, "riga");
  foglio.unioni = rimappaUnioni(foglio.unioni, op);
  if (op.tipo === "inserisci") {
    if (op.asse === "riga") foglio.righe = Math.min(RIGHE_MAX, foglio.righe + op.quanti);
    else foglio.colonne = Math.min(COLONNE_MAX, foglio.colonne + op.quanti);
  } else if (op.asse === "riga") foglio.righe = Math.max(1, foglio.righe - op.quanti);
  else foglio.colonne = Math.max(1, foglio.colonne - op.quanti);
  const massimo = op.asse === "riga" ? foglio.righe : foglio.colonne;
  const cursore = Math.min(Math.max(1, op.da), massimo);
  return { ok: true, cursore };
}

function box(unione) {
  return { c1: unione.c, r1: unione.r, c2: unione.c + unione.w - 1, r2: unione.r + unione.h - 1 };
}

function contiene(esterno, interno) {
  return interno.c1 >= esterno.c1 && interno.c2 <= esterno.c2 && interno.r1 >= esterno.r1 && interno.r2 <= esterno.r2;
}

function tocca(a, b) {
  return !(a.c2 < b.c1 || a.c1 > b.c2 || a.r2 < b.r1 || a.r1 > b.r2);
}

function clonaStile(stile) {
  return stile ? JSON.parse(JSON.stringify(stile)) : null;
}

function spostaFormula(valore, nomeFoglio, dc, dr) {
  if (!dc && !dr || typeof valore !== "string" || !valore.startsWith("=")) return valore;
  return adattaFormula(valore, nomeFoglio, nomeFoglio, (pezzo, editato, formula) => convertiSpostamento(pezzo, editato, formula, true, { c1: 1, r1: 1, c2: 1, r2: 1 }, dc, dr));
}

function svuotaRettangolo(foglio, rettangolo) {
  for (let riga = rettangolo.r1; riga <= rettangolo.r2; riga += 1) {
    for (let colonna = rettangolo.c1; colonna <= rettangolo.c2; colonna += 1) {
      const etichetta = lettereDaColonna(colonna) + riga;
      delete foglio.celle[etichetta];
      delete foglio.formati[etichetta];
    }
  }
}

export function spostaSelezione(libro, indiceFoglio, zona, dc, dr, copia = false) {
  if (!dc && !dr) return { ok: true, zona };
  const foglio = libro.fogli[indiceFoglio];
  if (!foglio) return { ok: false, messaggio: "Non trovo il foglio." };
  prepara(foglio);
  const arrivo = { c1: zona.c1 + dc, r1: zona.r1 + dr, c2: zona.c2 + dc, r2: zona.r2 + dr };
  if (arrivo.c1 < 1 || arrivo.r1 < 1 || arrivo.c2 > COLONNE_MAX || arrivo.r2 > RIGHE_MAX) {
    return { ok: false, messaggio: copia ? "Non posso copiarle fuori dal foglio." : "Non posso spostarle fuori dal foglio." };
  }
  const tenute = [];
  const mosse = [];
  for (const unione of foglio.unioni) {
    const rettangolo = box(unione);
    const nelBlocco = contiene(zona, rettangolo);
    if (!copia && tocca(zona, rettangolo) && !nelBlocco) {
      return { ok: false, messaggio: "Una cella unita è solo in parte nella selezione. Premi Dividi, poi spostale." };
    }
    if (nelBlocco) {
      if (copia && tocca(arrivo, rettangolo) && !contiene(arrivo, rettangolo)) {
        return { ok: false, messaggio: "La copia finisce sopra una cella unita. Scegli un punto che non la taglia, oppure premi Dividi." };
      }
      mosse.push({ c: unione.c + dc, r: unione.r + dr, w: unione.w, h: unione.h });
      if (copia && !contiene(arrivo, rettangolo)) tenute.push(unione);
      continue;
    }
    const nellArrivo = contiene(arrivo, rettangolo);
    if (tocca(arrivo, rettangolo) && !nellArrivo) {
      return { ok: false, messaggio: "Nel punto di arrivo c'è una cella unita. Premi Dividi su quella, poi riprova." };
    }
    if (!nellArrivo) tenute.push(unione);
  }
  if (!copia) {
    sistemaFormule(libro, foglio.nome, {
      interno: (colonna, riga) => dentro(colonna, riga, zona),
      pezzo: (pezzo, editato, formula, interno) => convertiSpostamento(pezzo, editato, formula, interno, zona, dc, dr),
    });
  }
  const valori = [];
  const formati = [];
  for (let riga = zona.r1; riga <= zona.r2; riga += 1) {
    for (let colonna = zona.c1; colonna <= zona.c2; colonna += 1) {
      const etichetta = lettereDaColonna(colonna) + riga;
      if (Object.prototype.hasOwnProperty.call(foglio.celle, etichetta)) {
        const valore = copia ? spostaFormula(foglio.celle[etichetta], foglio.nome, dc, dr) : foglio.celle[etichetta];
        valori.push({ colonna, riga, valore });
      }
      if (foglio.formati[etichetta]) formati.push({ colonna, riga, stile: clonaStile(foglio.formati[etichetta]) });
    }
  }
  if (!copia) svuotaRettangolo(foglio, zona);
  svuotaRettangolo(foglio, arrivo);
  for (const pezzo of valori) {
    foglio.celle[lettereDaColonna(pezzo.colonna + dc) + (pezzo.riga + dr)] = pezzo.valore;
  }
  for (const pezzo of formati) {
    foglio.formati[lettereDaColonna(pezzo.colonna + dc) + (pezzo.riga + dr)] = pezzo.stile;
  }
  foglio.unioni = [...tenute, ...mosse].filter((unione) => unione.w > 1 || unione.h > 1);
  foglio.righe = Math.max(foglio.righe, arrivo.r2);
  foglio.colonne = Math.max(foglio.colonne, arrivo.c2);
  return { ok: true, zona: arrivo };
}

export function incollaBlocco(libro, indiceFoglio, colonna, riga, blocco) {
  const foglio = libro.fogli[indiceFoglio];
  if (!foglio || (!blocco?.celle?.length && !blocco?.unioni?.length)) return { ok: false, messaggio: "Non c'è niente da incollare." };
  prepara(foglio);
  const arrivo = {
    c1: colonna,
    r1: riga,
    c2: colonna + blocco.larghezza - 1,
    r2: riga + blocco.altezza - 1,
  };
  if (arrivo.c1 < 1 || arrivo.r1 < 1 || arrivo.c2 > COLONNE_MAX || arrivo.r2 > RIGHE_MAX) {
    return { ok: false, messaggio: "Non posso incollarle fuori dal foglio." };
  }
  const dc = colonna - blocco.origineC;
  const dr = riga - blocco.origineR;
  const tenute = [];
  for (const unione of foglio.unioni) {
    const rettangolo = box(unione);
    const nellArrivo = contiene(arrivo, rettangolo);
    if (tocca(arrivo, rettangolo) && !nellArrivo) {
      return { ok: false, messaggio: "Nel punto di arrivo c'è una cella unita. Premi Dividi su quella, poi riprova." };
    }
    if (!nellArrivo) tenute.push(unione);
  }
  svuotaRettangolo(foglio, arrivo);
  for (const pezzo of blocco.celle) {
    const etichetta = lettereDaColonna(colonna + pezzo.c) + (riga + pezzo.r);
    if (pezzo.valore == null || pezzo.valore === "") delete foglio.celle[etichetta];
    else foglio.celle[etichetta] = spostaFormula(pezzo.valore, foglio.nome, dc, dr);
    if (pezzo.stile) foglio.formati[etichetta] = clonaStile(pezzo.stile);
    else delete foglio.formati[etichetta];
  }
  const aggiunte = (blocco.unioni || []).map((unione) => ({
    c: colonna + unione.c,
    r: riga + unione.r,
    w: unione.w,
    h: unione.h,
  }));
  foglio.unioni = [...tenute, ...aggiunte].filter((unione) => unione.w > 1 || unione.h > 1);
  foglio.righe = Math.max(foglio.righe, arrivo.r2);
  foglio.colonne = Math.max(foglio.colonne, arrivo.c2);
  return { ok: true, zona: arrivo };
}

// Finestra del foglio di calcolo. Le relazioni lo aprono quando serve.

import {
  ALTEZZA_MAX,
  ALTEZZA_MIN,
  LARGHEZZA_INTESTAZIONE,
  LARGHEZZA_MAX,
  LARGHEZZA_MIN,
  PASSO_COLONNA,
  PASSO_RIGA,
  bordoPer,
  conDecimali,
  conTipo,
  larghezzaTabella,
  limitaMisura,
  mappaUnioni,
  misuraColonna,
  misuraRiga,
  pulisciFormato,
  testoDecimali,
  togliUnioniCheToccano,
} from "./formato-celle.js";
import { analizzaIndirizzo, lettereDaColonna } from "./formule.js";
import { applicaTaglio, fasciaHaContenuto, incollaBlocco, spostaSelezione } from "./sposta-celle.js";
import { apriTestoConPercorso, leggiTestoPercorso, salvaByteConPercorso, scriviTestoPercorso } from "./file-disco.js";
import {
  COLONNE_MAX,
  RIGHE_MAX,
  creaLibro,
  dimenticaLibroAperto,
  leggiLibro,
  libroApertoInMemoria,
  libroNoto,
  matrice,
  nomeDaPercorso,
  nomeNuovoFoglio,
  ricordaLibro,
  rinominaFoglio,
  testoLibro,
  visteLibro,
} from "./libro-calcolo.js";

let libro = creaLibro();
let indice = 0;
let nomeFile = "Foglio.lrx";
let percorso = "";
let sessione = nuovaSessione();
let nomiVecchi = [];
let percorsiVecchi = [];
let modificato = false;
let attiva = { c: 1, r: 1 };
let estesa = { c: 1, r: 1 };
let trascinando = false;
let spostamento = null;
let appunti = null;
let formulaSporca = false;
let ancoraFormula = null;
let puntamento = null;
let areaFormula = null;
let cursoreFormula = null;
let bloccoBarra = false;
let ridimensiona = null;
let collega = new URLSearchParams(window.location.search).get("collega") === "1";

const campo = () => document.getElementById("campo-formula");
const stato = (testo) => {
  document.getElementById("stato-foglio").textContent = testo;
};

function corrente() {
  return libro.fogli[indice];
}

function etichetta(c, r) {
  return lettereDaColonna(c) + r;
}

function limiti() {
  return {
    c1: Math.min(attiva.c, estesa.c),
    c2: Math.max(attiva.c, estesa.c),
    r1: Math.min(attiva.r, estesa.r),
    r2: Math.max(attiva.r, estesa.r),
  };
}

function nuovaSessione() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function dentroGriglia(c, r) {
  const foglio = corrente();
  return c >= 1 && r >= 1 && c <= foglio.colonne && r <= foglio.righe;
}

function avvia() {
  const memoria = libroApertoInMemoria();
  if (memoria?.libro) {
    libro = memoria.libro;
    nomeFile = memoria.nomeFile || nomeFile;
    percorso = memoria.percorso || "";
    sessione = memoria.sessione || sessione;
    nomiVecchi = Array.isArray(memoria.nomiVecchi) ? memoria.nomiVecchi : [];
    percorsiVecchi = Array.isArray(memoria.percorsiVecchi) ? memoria.percorsiVecchi : [];
  }
  impostaModalita(collega || window.parent !== window);
  collegaPulsanti();
  disegnaSchede();
  disegna();
  aggiornaFormula();
  aggiornaIntestazione();
  stato("Pronto. Questo foglio è un file a parte: le relazioni possono collegarne le celle.");
  campo().focus();
  if (percorso) avvisaSalvato("", "", { silenzioso: true });
  if (window.parent !== window) window.parent.postMessage({ tipo: "foglio-pronto" }, "*");
}

function impostaModalita(attivaCollega) {
  collega = Boolean(attivaCollega);
  document.getElementById("avviso-collega").hidden = !collega;
  document.getElementById("btn-inserisci-relazione").hidden = !collega;
}

function collegaPulsanti() {
  document.getElementById("btn-foglio-nuovo").addEventListener("click", nuovo);
  document.getElementById("btn-foglio-apri").addEventListener("click", apri);
  document.getElementById("btn-foglio-salva").addEventListener("click", salva);
  document.getElementById("btn-inserisci-relazione").addEventListener("click", inserisciNellaRelazione);
  document.getElementById("btn-chiudi-foglio").addEventListener("click", chiudi);
  document.getElementById("btn-scheda-nuova").addEventListener("click", aggiungiFoglio);
  document.getElementById("btn-piu-righe").addEventListener("click", () => allarga(5, 0));
  document.getElementById("btn-piu-colonne").addEventListener("click", () => allarga(0, 2));
  document.getElementById("btn-riga-sopra").addEventListener("click", () => cambiaStruttura("inserisci", "riga", "prima"));
  document.getElementById("btn-riga-sotto").addEventListener("click", () => cambiaStruttura("inserisci", "riga", "dopo"));
  document.getElementById("btn-togli-riga").addEventListener("click", () => cambiaStruttura("togli", "riga"));
  document.getElementById("btn-colonna-prima").addEventListener("click", () => cambiaStruttura("inserisci", "colonna", "prima"));
  document.getElementById("btn-colonna-dopo").addEventListener("click", () => cambiaStruttura("inserisci", "colonna", "dopo"));
  document.getElementById("btn-togli-colonna").addEventListener("click", () => cambiaStruttura("togli", "colonna"));
  document.getElementById("btn-copia-celle").addEventListener("click", copiaAppunti);
  document.getElementById("btn-incolla-celle").addEventListener("click", incollaAppunti);
  collegaFormato();

  campo().addEventListener("input", () => {
    formulaSporca = true;
    cursoreFormula = campo().selectionStart;
    aggiornaModoFormula();
    if (sulFoglioDellaFormula()) mostraDigitazione();
  });
  campo().addEventListener("keyup", memorizzaCursore);
  campo().addEventListener("click", memorizzaCursore);
  campo().addEventListener("blur", memorizzaCursore);
  campo().addEventListener("keydown", tastoFormula);
  document.addEventListener("keydown", (evento) => {
    if (evento.key === "Control" || evento.key === "Meta") document.body.classList.add("tasto-copia");
    if ((evento.ctrlKey || evento.metaKey) && evento.key.toLowerCase() === "s") {
      evento.preventDefault();
      salva();
      return;
    }
    if (evento.key === "Delete" && !evento.ctrlKey && !evento.metaKey && !evento.altKey && !formulaSporca) {
      evento.preventDefault();
      cancellaContenuto();
      return;
    }
    if (!(evento.ctrlKey || evento.metaKey) || evento.altKey) return;
    const tasto = evento.key.toLowerCase();
    if (tasto !== "c" && tasto !== "v") return;
    const nelCampo = evento.target === campo();
    if (nelCampo && formulaSporca) return;
    if (tasto === "c" && nelCampo && campo().selectionStart !== campo().selectionEnd) return;
    evento.preventDefault();
    if (tasto === "c") copiaAppunti();
    else incollaAppunti();
  });
  document.addEventListener("keyup", (evento) => {
    if (evento.key === "Control" || evento.key === "Meta") document.body.classList.remove("tasto-copia");
  });
  window.addEventListener("blur", () => document.body.classList.remove("tasto-copia"));
  document.addEventListener("mousemove", (evento) => {
    muoviRidimensiona(evento);
    muoviSpostamento(evento);
  });
  document.addEventListener("mouseup", (evento) => {
    trascinando = false;
    if (puntamento) puntamento.attivo = false;
    chiudiRidimensiona();
    chiudiSpostamento(evento);
  });
  window.addEventListener("message", (evento) => {
    if (evento.data?.tipo === "modalita") impostaModalita(evento.data.collega);
    if (evento.data?.tipo === "chiedi-libro") inviaLibroAttuale(evento.data.id);
    if (evento.data?.tipo === "memorizza") {
      commitSilenzioso();
      ricorda();
    }
    if (evento.data?.tipo === "vai-intervallo") vaiAlCollegamento(evento.data);
  });
}

function tastoFormula(evento) {
  if (evento.key === "Enter") {
    evento.preventDefault();
    if (ancoraFormula && ancoraFormula.indice !== indice) {
      const ancora = ancoraFormula;
      const riga = ancora.r + (evento.shiftKey ? -1 : 1);
      commitSilenzioso();
      indice = ancora.indice;
      attiva = { c: ancora.c, r: ancora.r };
      estesa = { ...attiva };
      disegnaSchede();
      scegliCella(ancora.c, Math.max(1, riga), false);
      return;
    }
    const sotto = evento.shiftKey ? attiva.r - 1 : attiva.r + 1;
    scegliCella(attiva.c, Math.max(1, sotto), false);
  } else if (evento.key === "Tab") {
    evento.preventDefault();
    if (ancoraFormula && ancoraFormula.indice !== indice) {
      const ancora = ancoraFormula;
      const colonna = ancora.c + (evento.shiftKey ? -1 : 1);
      commitSilenzioso();
      indice = ancora.indice;
      attiva = { c: ancora.c, r: ancora.r };
      estesa = { ...attiva };
      disegnaSchede();
      scegliCella(Math.max(1, colonna), ancora.r, false);
      return;
    }
    const foglio = corrente();
    if (evento.shiftKey) {
      if (attiva.c > 1) scegliCella(attiva.c - 1, attiva.r, false);
      else scegliCella(foglio.colonne, Math.max(1, attiva.r - 1), false);
    } else if (attiva.c < foglio.colonne) scegliCella(attiva.c + 1, attiva.r, false);
    else scegliCella(1, attiva.r + 1, false);
  } else if (evento.key === "Escape") {
    const ancora = ancoraFormula;
    formulaSporca = false;
    ancoraFormula = null;
    puntamento = null;
    areaFormula = null;
    aggiornaModoFormula();
    if (ancora) {
      indice = ancora.indice;
      attiva = { c: ancora.c, r: ancora.r };
      estesa = { ...attiva };
      disegnaSchede();
    }
    disegna();
    aggiornaFormula();
  }
}

function memorizzaCursore() {
  if (document.activeElement !== campo()) return;
  cursoreFormula = campo().selectionStart;
}

function modoFormula() {
  return formulaSporca && campo().value.trimStart().startsWith("=");
}

function aggiornaModoFormula() {
  document.body.classList.toggle("modo-formula", modoFormula());
}

function sulFoglioDellaFormula() {
  return !ancoraFormula || ancoraFormula.indice === indice;
}

function ricordaAncora() {
  if (!ancoraFormula) ancoraFormula = { indice, c: attiva.c, r: attiva.r };
}

function inStringa(testo, posizione) {
  let aperta = false;
  for (let i = 0; i < posizione; i += 1) {
    if (testo[i] !== '"') continue;
    if (testo[i + 1] === '"') {
      i += 1;
      continue;
    }
    aperta = !aperta;
  }
  return aperta;
}

function tokenCheTocca(testo, caret) {
  const motivo = /(?:[A-Za-z_][A-Za-z0-9_]*\.)?[A-Za-z]+\d+(?::(?:[A-Za-z_][A-Za-z0-9_]*\.)?[A-Za-z]+\d+)?/g;
  let trovato = motivo.exec(testo);
  while (trovato) {
    const da = trovato.index;
    const a = da + trovato[0].length;
    if (caret >= da && caret <= a && !inStringa(testo, da)) return { da, a };
    trovato = motivo.exec(testo);
  }
  return null;
}

function testoRiferimento(c1, r1, c2, r2) {
  const sinistra = Math.min(c1, c2);
  const destra = Math.max(c1, c2);
  const alto = Math.min(r1, r2);
  const basso = Math.max(r1, r2);
  const ancora = ancoraFormula || { indice };
  const nomeFormula = libro.fogli[ancora.indice]?.nome || "";
  const prefisso = nomeFormula && nomeFormula !== corrente().nome ? `${corrente().nome}.` : "";
  const prima = `${prefisso}${lettereDaColonna(sinistra)}${alto}`;
  if (sinistra === destra && alto === basso) return prima;
  return `${prima}:${lettereDaColonna(destra)}${basso}`;
}

function iniziaPuntamento(c, r, estendi) {
  ricordaAncora();
  const testo = campo().value;
  const campoAttivo = document.activeElement === campo();
  const inizio = campoAttivo ? campo().selectionStart : (cursoreFormula ?? testo.length);
  const fine = campoAttivo ? campo().selectionEnd : inizio;
  let da = inizio;
  let a = fine;
  if (da === a) {
    const token = tokenCheTocca(testo, inizio);
    if (token) {
      da = token.da;
      a = token.a;
    }
  }
  const c1 = estendi && areaFormula ? areaFormula.c1 : c;
  const r1 = estendi && areaFormula ? areaFormula.r1 : r;
  puntamento = { da, a, c1, r1, attivo: true };
  applicaPuntamento(c1, r1, c, r);
}

function applicaPuntamento(c1, r1, c2, r2) {
  const riferimento = testoRiferimento(c1, r1, c2, r2);
  const testo = campo().value;
  campo().value = testo.slice(0, puntamento.da) + riferimento + testo.slice(puntamento.a);
  puntamento.a = puntamento.da + riferimento.length;
  areaFormula = {
    foglio: indice,
    c1: Math.min(c1, c2),
    r1: Math.min(r1, r2),
    c2: Math.max(c1, c2),
    r2: Math.max(r1, r2),
  };
  formulaSporca = true;
  aggiornaModoFormula();
  campo().focus();
  campo().setSelectionRange(puntamento.a, puntamento.a);
  cursoreFormula = puntamento.a;
  evidenzia();
  if (sulFoglioDellaFormula()) mostraDigitazione();
  stato("Riferimento messo nella formula. Per un'altra cella scrivi + oppure ; e clicca di nuovo.");
}

function estendiPuntamento(c, r) {
  if (!puntamento?.attivo) return;
  applicaPuntamento(puntamento.c1, puntamento.r1, c, r);
}

function nuovo() {
  if (modificato && !window.confirm("Iniziare un foglio vuoto? Le modifiche non salvate di questo foglio restano solo se le hai già salvate.")) return;
  libro = creaLibro();
  indice = 0;
  nomeFile = "Foglio.lrx";
  percorso = "";
  sessione = nuovaSessione();
  nomiVecchi = [];
  percorsiVecchi = [];
  modificato = false;
  attiva = { c: 1, r: 1 };
  estesa = { c: 1, r: 1 };
  dimenticaLibroAperto();
  disegnaSchede();
  disegna();
  aggiornaIntestazione();
  aggiornaFormula();
  stato("Foglio nuovo.");
}

async function apri() {
  try {
    const aperto = await apriTestoConPercorso("Foglio di calcolo", ["lrx"]);
    if (!aperto) return;
    libro = leggiLibro(aperto.testo);
    indice = 0;
    nomeFile = aperto.nome || nomeDaPercorso(aperto.percorso) || "Foglio.lrx";
    percorso = aperto.percorso || "";
    sessione = nuovaSessione();
    nomiVecchi = [];
    percorsiVecchi = [];
    modificato = false;
    attiva = { c: 1, r: 1 };
    estesa = { c: 1, r: 1 };
    ricorda();
    disegnaSchede();
    disegna();
    aggiornaIntestazione();
    aggiornaFormula();
    stato("Foglio aperto.");
    if (percorso) avvisaSalvato("", "", { silenzioso: true });
  } catch (errore) {
    console.error(errore);
    stato("Questo file non è un foglio di Lord.");
  }
}

async function salva() {
  commitSilenzioso();
  const testo = testoLibro(libro);
  const nomePrima = nomeFile;
  const percorsoPrima = percorso;
  try {
    if (percorso) {
      const scritto = await scriviTestoPercorso(percorso, testo);
      if (scritto) {
        modificato = false;
        ricorda(nomePrima, percorsoPrima);
        aggiornaIntestazione();
        avvisaSalvato(nomePrima, percorsoPrima);
        return;
      }
    }
    const byte = new TextEncoder().encode(testo);
    const destinazione = await salvaByteConPercorso(nomeFile, "lrx", "Foglio di calcolo", byte, "application/json");
    if (destinazione === null) {
      stato("Salvataggio annullato.");
      return;
    }
    if (destinazione) {
      percorso = destinazione;
      nomeFile = nomeDaPercorso(destinazione) || nomeFile;
    }
    modificato = false;
    ricorda(nomePrima, percorsoPrima);
    aggiornaIntestazione();
    avvisaSalvato(nomePrima, percorsoPrima);
  } catch (errore) {
    console.error(errore);
    stato("Non sono riuscito a salvare il foglio.");
  }
}

function avvisaSalvato(nomePrima = nomeFile, percorsoPrima = percorso, opzioni = {}) {
  if (!opzioni.silenzioso) stato("Foglio salvato. I collegamenti nella relazione usano questo file.");
  if (window.parent === window) return;
  window.parent.postMessage(
    {
      tipo: "foglio-salvato",
      nomePrima,
      percorsoPrima,
      nomeFile,
      percorso,
      sessione,
      agganciaProvvisori: opzioni.provvisori !== false,
    },
    "*",
  );
}

function ricorda(nomePrima = "", percorsoPrima = "") {
  if (nomePrima && nomePrima !== nomeFile) nomiVecchi = [...new Set([...nomiVecchi, nomePrima])];
  if (percorsoPrima && percorsoPrima !== percorso) percorsiVecchi = [...new Set([...percorsiVecchi, percorsoPrima])];
  ricordaLibro({ nomeFile, percorso, sessione, libro, nomePrima, percorsoPrima, nomiVecchi, percorsiVecchi });
}

function inviaLibroAttuale(id) {
  commitSilenzioso();
  ricorda();
  if (window.parent === window) return;
  window.parent.postMessage({ tipo: "libro-attuale", id, nomeFile, percorso, sessione, libro }, "*");
}

function commitSilenzioso() {
  if (!formulaSporca) return false;
  const ancora = ancoraFormula || { indice, c: attiva.c, r: attiva.r };
  const foglio = libro.fogli[ancora.indice] || corrente();
  const indirizzo = etichetta(ancora.c, ancora.r);
  const valore = campo().value;
  const prima = foglio.celle[indirizzo] ?? "";
  formulaSporca = false;
  ancoraFormula = null;
  puntamento = null;
  areaFormula = null;
  aggiornaModoFormula();
  if (valore === prima) return false;
  if (valore.trim() === "") delete foglio.celle[indirizzo];
  else foglio.celle[indirizzo] = valore;
  modificato = true;
  ricorda();
  aggiornaIntestazione();
  return true;
}

function scegliCella(c, r, estendi) {
  const cambiato = commitSilenzioso();
  const foglio = corrente();
  let cresciuto = false;
  if (r > foglio.righe && foglio.righe < RIGHE_MAX) {
    foglio.righe = Math.min(RIGHE_MAX, Math.max(r, foglio.righe + 5));
    cresciuto = true;
  }
  if (c > foglio.colonne && foglio.colonne < COLONNE_MAX) {
    foglio.colonne = Math.min(COLONNE_MAX, Math.max(c, foglio.colonne + 2));
    cresciuto = true;
  }
  const destinazione = {
    c: Math.min(Math.max(1, c), foglio.colonne),
    r: Math.min(Math.max(1, r), foglio.righe),
  };
  if (estendi) estesa = destinazione;
  else {
    attiva = destinazione;
    estesa = { ...destinazione };
  }
  if (cresciuto) {
    modificato = true;
    ricorda();
  }
  if (cambiato || cresciuto) disegna();
  else evidenzia();
  aggiornaFormula();
  aggiornaEtichetta();
  if (document.activeElement !== campo()) campo().focus();
}

function allarga(righe, colonne) {
  commitSilenzioso();
  const foglio = corrente();
  foglio.righe = Math.min(RIGHE_MAX, foglio.righe + righe);
  foglio.colonne = Math.min(COLONNE_MAX, foglio.colonne + colonne);
  modificato = true;
  ricorda();
  disegna();
  stato(righe ? "Ho aggiunto delle righe." : "Ho aggiunto delle colonne.");
}

function aggiungiFoglio() {
  commitSilenzioso();
  const nome = nomeNuovoFoglio(libro);
  libro.fogli.push({
    nome,
    righe: corrente().righe,
    colonne: corrente().colonne,
    celle: {},
    formati: {},
    larghezze: {},
    altezze: {},
    unioni: [],
  });
  indice = libro.fogli.length - 1;
  attiva = { c: 1, r: 1 };
  estesa = { c: 1, r: 1 };
  modificato = true;
  ricorda();
  disegnaSchede();
  disegna();
  aggiornaFormula();
  stato(`Ho aggiunto ${nome}.`);
}

function disegnaSchede() {
  const contenitore = document.getElementById("schede-fogli");
  contenitore.replaceChildren();
  libro.fogli.forEach((foglio, posizione) => {
    const scheda = document.createElement("div");
    scheda.className = "scheda";
    if (posizione === indice) scheda.classList.add("scelta");
    const nome = document.createElement("button");
    nome.type = "button";
    nome.className = "nome-scheda";
    nome.textContent = foglio.nome;
    nome.title = "Clicca per aprire il foglio. Doppio clic per cambiare il nome.";
    nome.addEventListener("click", () => passaA(posizione));
    nome.addEventListener("dblclick", (evento) => {
      evento.preventDefault();
      rinomina(posizione);
    });
    scheda.append(nome);
    if (libro.fogli.length > 1) {
      const chiudi = document.createElement("button");
      chiudi.type = "button";
      chiudi.className = "chiudi-scheda";
      chiudi.textContent = "×";
      chiudi.title = `Togli ${foglio.nome}`;
      chiudi.addEventListener("click", () => togliFoglio(posizione));
      scheda.append(chiudi);
    }
    contenitore.append(scheda);
  });
}

function passaA(posizione) {
  if (posizione === indice) return;
  if (modoFormula()) {
    ricordaAncora();
    areaFormula = null;
    puntamento = null;
    indice = posizione;
    disegnaSchede();
    disegna();
    campo().focus();
    const pos = cursoreFormula ?? campo().value.length;
    campo().setSelectionRange(pos, pos);
    stato("Clicca la cella da mettere nella formula.");
    return;
  }
  commitSilenzioso();
  indice = posizione;
  attiva = { c: 1, r: 1 };
  estesa = { c: 1, r: 1 };
  disegnaSchede();
  disegna();
  aggiornaFormula();
}

function eQuestoLibro(dati) {
  const percorsoRichiesto = String(dati.percorso || "").toLowerCase();
  const percorsoAttuale = String(percorso || "").toLowerCase();
  if (percorsoRichiesto && percorsoAttuale && percorsoRichiesto !== percorsoAttuale) return false;
  if (dati.sessione && dati.sessione === sessione) return true;
  const nomeRichiesto = nomeDaPercorso(dati.nomeFile || "").toLowerCase();
  const nomeAttuale = nomeDaPercorso(nomeFile).toLowerCase();
  if (!nomeRichiesto || nomeRichiesto === nomeAttuale) return true;
  if (nomiVecchi.some((nome) => nomeDaPercorso(nome).toLowerCase() === nomeRichiesto)) return true;
  return !percorsoRichiesto;
}

async function caricaLibroCollegato(dati) {
  if (modificato && !window.confirm("Aprire il foglio collegato? Le modifiche non salvate di questo foglio restano solo se le hai già salvate.")) return false;
  let prossimo = null;
  if (dati.percorso) {
    const testo = await leggiTestoPercorso(dati.percorso);
    if (testo) {
      try {
        prossimo = leggiLibro(testo);
      } catch {
        prossimo = null;
      }
    }
  }
  if (!prossimo) {
    const memoria = libroNoto(nomeDaPercorso(dati.nomeFile || dati.percorso || ""), dati.percorso || "");
    prossimo = memoria?.libro || null;
  }
  if (!prossimo) return false;
  libro = prossimo;
  indice = 0;
  nomeFile = nomeDaPercorso(dati.percorso) || dati.nomeFile || nomeFile;
  percorso = dati.percorso || "";
  sessione = nuovaSessione();
  nomiVecchi = [];
  percorsiVecchi = [];
  modificato = false;
  attiva = { c: 1, r: 1 };
  estesa = { c: 1, r: 1 };
  ricorda();
  disegnaSchede();
  disegna();
  aggiornaFormula();
  aggiornaIntestazione();
  return true;
}

async function vaiAlCollegamento(dati) {
  if (!dati?.foglio || !dati?.da) {
    stato("Non so quale intervallo aprire.");
    return;
  }
  if (!eQuestoLibro(dati)) {
    const aperto = await caricaLibroCollegato(dati);
    if (!aperto) {
      stato("Non trovo il foglio collegato. Aprilo con Apri, poi premi di nuovo Modifica.");
      return;
    }
  }
  mostraIntervallo(dati.foglio, dati.da, dati.a || dati.da);
}

function mostraIntervallo(nomeFoglio, da, a) {
  let posizione = libro.fogli.findIndex((candidato) => candidato.nome === nomeFoglio);
  if (posizione < 0) {
    posizione = libro.fogli.findIndex((candidato) => candidato.nome.toLowerCase() === String(nomeFoglio).toLowerCase());
  }
  if (posizione < 0) {
    stato(`In questo file non c'è il foglio ${nomeFoglio}.`);
    return;
  }
  commitSilenzioso();
  indice = posizione;
  const inizio = analizzaIndirizzo(da);
  const fine = analizzaIndirizzo(a || da) || inizio;
  if (!inizio || !fine) {
    stato("Non riconosco queste celle.");
    return;
  }
  const griglia = corrente();
  const colonnaMax = Math.max(inizio.colonna, fine.colonna);
  const rigaMax = Math.max(inizio.riga, fine.riga);
  if (rigaMax > griglia.righe && griglia.righe < RIGHE_MAX) griglia.righe = Math.min(RIGHE_MAX, rigaMax);
  if (colonnaMax > griglia.colonne && griglia.colonne < COLONNE_MAX) griglia.colonne = Math.min(COLONNE_MAX, colonnaMax);
  attiva = {
    c: Math.min(inizio.colonna, griglia.colonne),
    r: Math.min(inizio.riga, griglia.righe),
  };
  estesa = {
    c: Math.min(colonnaMax, griglia.colonne),
    r: Math.min(rigaMax, griglia.righe),
  };
  disegnaSchede();
  disegna();
  aggiornaFormula();
  const cella = document.querySelector(`#griglia td[data-c="${attiva.c}"][data-r="${attiva.r}"]`);
  cella?.scrollIntoView({ block: "center", inline: "nearest" });
  campo().focus({ preventScroll: true });
  const indirizzo = da === a ? da : `${da}:${a}`;
  stato(`Sei su ${corrente().nome}!${indirizzo}.`);
}

function rinomina(posizione) {
  const foglio = libro.fogli[posizione];
  const scelto = window.prompt("Nome del foglio. Solo lettere, numeri e _. Esempio: Costi", foglio.nome);
  if (scelto == null) return;
  const errore = rinominaFoglio(libro, foglio.nome, scelto);
  if (errore) {
    stato(errore);
    return;
  }
  modificato = true;
  ricorda();
  disegnaSchede();
  disegna();
  aggiornaEtichetta();
  stato("Nome aggiornato. Le formule che citavano il nome vecchio ora usano quello nuovo.");
}

function togliFoglio(posizione) {
  const foglio = libro.fogli[posizione];
  if (!window.confirm(`Togliere il foglio ${foglio.nome}?`)) return;
  libro.fogli.splice(posizione, 1);
  if (indice >= libro.fogli.length) indice = libro.fogli.length - 1;
  modificato = true;
  ricorda();
  disegnaSchede();
  disegna();
  aggiornaFormula();
}

function disegna() {
  const foglio = corrente();
  assicuraAspetto(foglio);
  const viste = visteLibro(libro)[foglio.nome] || {};
  const mappe = mappaUnioni(foglio.unioni);
  const tabella = document.getElementById("griglia");
  tabella.style.width = `${larghezzaTabella(foglio.colonne, foglio.larghezze)}px`;

  const colgroup = document.createElement("colgroup");
  const colAngolo = document.createElement("col");
  colAngolo.style.width = `${LARGHEZZA_INTESTAZIONE}px`;
  colgroup.append(colAngolo);
  for (let colonna = 1; colonna <= foglio.colonne; colonna += 1) {
    const col = document.createElement("col");
    col.dataset.c = String(colonna);
    col.style.width = `${misuraColonna(foglio.larghezze, colonna)}px`;
    colgroup.append(col);
  }

  const thead = document.createElement("thead");
  const testa = document.createElement("tr");
  testa.append(document.createElement("th"));
  for (let colonna = 1; colonna <= foglio.colonne; colonna += 1) {
    const th = document.createElement("th");
    th.className = "intestazione-colonna";
    th.style.width = `${misuraColonna(foglio.larghezze, colonna)}px`;
    th.append(
      lettereDaColonna(colonna),
      maniglia(
        "maniglia-colonna",
        "Trascina per allargare o stringere la colonna. Doppio clic: larghezza normale.",
        (evento) => iniziaRidimensiona("colonna", colonna, evento),
        () => azzeraMisura("larghezze", colonna, "Colonna tornata alla larghezza normale."),
      ),
    );
    testa.append(th);
  }
  thead.append(testa);

  const tbody = document.createElement("tbody");
  for (let riga = 1; riga <= foglio.righe; riga += 1) {
    const tr = document.createElement("tr");
    tr.dataset.r = String(riga);
    tr.style.height = `${misuraRiga(foglio.altezze, riga)}px`;
    const numero = document.createElement("th");
    numero.className = "intestazione-riga";
    numero.append(
      String(riga),
      maniglia(
        "maniglia-riga",
        "Trascina per alzare o abbassare la riga. Doppio clic: altezza normale.",
        (evento) => iniziaRidimensiona("riga", riga, evento),
        () => azzeraMisura("altezze", riga, "Riga tornata all'altezza normale."),
      ),
    );
    tr.append(numero);
    for (let colonna = 1; colonna <= foglio.colonne; colonna += 1) {
      if (mappe.coperta.has(`${colonna},${riga}`)) continue;
      const td = document.createElement("td");
      const indirizzo = etichetta(colonna, riga);
      const info = viste[indirizzo] || { testo: "", numero: null };
      const stile = foglio.formati[indirizzo];
      const unione = mappe.origine.get(`${colonna},${riga}`);
      td.textContent = info.testo;
      td.dataset.c = String(colonna);
      td.dataset.r = String(riga);
      if (unione) {
        td.colSpan = unione.w;
        td.rowSpan = unione.h;
        td.classList.add("unita");
      }
      dipingiCella(td, stile, info);
      td.addEventListener("mousedown", (evento) => {
        if (evento.button !== 0) return;
        evento.preventDefault();
        if (modoFormula()) {
          iniziaPuntamento(colonna, riga, evento.shiftKey);
          return;
        }
        if (!evento.shiftKey && dentroSelezione(colonna, riga, unione)) {
          spostamento = { x: evento.clientX, y: evento.clientY, c: colonna, r: riga, partito: false, zona: limiti() };
          return;
        }
        trascinando = true;
        scegliCella(colonna, riga, evento.shiftKey);
      });
      td.addEventListener("mouseenter", () => {
        if (puntamento?.attivo) {
          estendiPuntamento(colonna, riga);
          return;
        }
        if (!trascinando) return;
        estesa = unione
          ? { c: unione.c + unione.w - 1, r: unione.r + unione.h - 1 }
          : { c: colonna, r: riga };
        evidenzia();
        aggiornaEtichetta();
      });
      tr.append(td);
    }
    tbody.append(tr);
  }
  tabella.replaceChildren(colgroup, thead, tbody);
  evidenzia();
  aggiornaEtichetta();
  if (formulaSporca && sulFoglioDellaFormula()) mostraDigitazione();
}

function maniglia(classe, titolo, avviaTrascinamento, azzera) {
  const nodo = document.createElement("span");
  nodo.className = classe;
  nodo.title = titolo;
  nodo.addEventListener("mousedown", (evento) => {
    if (evento.button !== 0) return;
    evento.preventDefault();
    evento.stopPropagation();
    avviaTrascinamento(evento);
  });
  nodo.addEventListener("dblclick", (evento) => {
    evento.preventDefault();
    evento.stopPropagation();
    azzera();
  });
  return nodo;
}

function dipingiCella(td, stile, info) {
  if (String(info.testo).startsWith("#")) td.classList.add("cella-errore");
  else if (!stile?.allinea && stile?.formato !== "testo" && info.numero != null) td.classList.add("cella-numero");
  if (!stile) return;
  if (stile.grassetto) td.style.fontWeight = "700";
  if (stile.corsivo) td.style.fontStyle = "italic";
  if (stile.sottolineato) td.style.textDecoration = "underline";
  if (stile.acapo) td.classList.add("acapo");
  if (stile.allinea === "sinistra") td.style.textAlign = "left";
  if (stile.allinea === "centro") td.style.textAlign = "center";
  if (stile.allinea === "destra") td.style.textAlign = "right";
  if (stile.colore) td.style.color = stile.colore;
  if (stile.sfondo) td.style.backgroundColor = stile.sfondo;
  if (stile.dimensione) td.style.fontSize = `${stile.dimensione}px`;
  if (stile.bordo?.su) td.classList.add("linea-su");
  if (stile.bordo?.giu) td.classList.add("linea-giu");
  if (stile.bordo?.sx) td.classList.add("linea-sx");
  if (stile.bordo?.dx) td.classList.add("linea-dx");
}

function evidenzia() {
  const zona = limiti();
  const sulPosto = sulFoglioDellaFormula();
  const area = areaFormula && areaFormula.foglio === indice ? areaFormula : null;
  document.querySelectorAll("#griglia td").forEach((td) => {
    const c = Number(td.dataset.c);
    const r = Number(td.dataset.r);
    const w = td.colSpan || 1;
    const h = td.rowSpan || 1;
    const c2 = c + w - 1;
    const r2 = r + h - 1;
    const dentro = !(c2 < zona.c1 || c > zona.c2 || r2 < zona.r1 || r > zona.r2);
    const nelPunto = area && !(c2 < area.c1 || c > area.c2 || r2 < area.r1 || r > area.r2);
    td.classList.toggle("nel-intervallo", sulPosto && dentro);
    td.classList.toggle("attiva", sulPosto && c === attiva.c && r === attiva.r);
    td.classList.toggle("in-formula", Boolean(nelPunto));
  });
  aggiornaBarra();
}

function mostraDigitazione() {
  const td = document.querySelector("#griglia td.attiva");
  if (!td) return;
  td.textContent = campo().value;
  td.classList.remove("cella-numero", "cella-errore");
}

function aggiornaFormula() {
  const indirizzo = etichetta(attiva.c, attiva.r);
  campo().value = corrente().celle[indirizzo] ?? "";
  formulaSporca = false;
}

function aggiornaEtichetta() {
  const zona = limiti();
  const da = etichetta(zona.c1, zona.r1);
  const a = etichetta(zona.c2, zona.r2);
  const pezzo = da === a ? da : `${da}:${a}`;
  document.getElementById("etichetta-indirizzo").textContent = `${corrente().nome}!${pezzo}`;
}

function aggiornaIntestazione() {
  document.getElementById("titolo-foglio").textContent = modificato ? "Foglio di calcolo •" : "Foglio di calcolo";
  document.getElementById("nome-foglio-file").textContent = nomeFile;
  document.title = nomeFile;
}

function inserisciNellaRelazione() {
  if (window.parent === window) {
    stato("Apri questo foglio da Lord, con il pulsante Dal foglio.");
    return;
  }
  commitSilenzioso();
  disegna();
  const zona = limiti();
  const da = etichetta(zona.c1, zona.r1);
  const a = etichetta(zona.c2, zona.r2);
  if (!analizzaIndirizzo(da) || !dentroGriglia(zona.c1, zona.r1) || !dentroGriglia(zona.c2, zona.r2)) {
    stato("Seleziona delle celle del foglio.");
    return;
  }
  const pezzo = matrice(libro, corrente().nome, da, a);
  if (!pezzo) {
    stato("Non riesco a leggere queste celle.");
    return;
  }
  window.parent.postMessage(
    {
      tipo: "selezione-foglio",
      nomeFile,
      percorso,
      sessione,
      foglio: corrente().nome,
      da: pezzo.da,
      a: pezzo.a,
      righe: pezzo.righe,
      larghezze: pezzo.larghezze,
      altezze: pezzo.altezze,
      aspetto: pezzo.aspetto,
    },
    "*",
  );
  stato("Inserito nella relazione. Puoi sceglierne un altro, oppure chiudere.");
}

function assicuraAspetto(foglio) {
  foglio.formati ||= {};
  foglio.larghezze ||= {};
  foglio.altezze ||= {};
  foglio.unioni ||= [];
}

function formatoAttivo() {
  return corrente().formati?.[etichetta(attiva.c, attiva.r)] || {};
}

function cambiaFormato(mutatore) {
  const valoreCambiato = commitSilenzioso();
  const foglio = corrente();
  assicuraAspetto(foglio);
  const zona = limiti();
  let toccato = false;
  for (let riga = zona.r1; riga <= zona.r2; riga += 1) {
    for (let colonna = zona.c1; colonna <= zona.c2; colonna += 1) {
      const indirizzo = etichetta(colonna, riga);
      const prima = foglio.formati[indirizzo] || {};
      const copia = { ...prima, bordo: prima.bordo ? { ...prima.bordo } : undefined };
      const prossimo = pulisciFormato(mutatore(copia, colonna, riga, zona));
      if (JSON.stringify(prima) === JSON.stringify(prossimo || {})) continue;
      toccato = true;
      if (prossimo) foglio.formati[indirizzo] = prossimo;
      else delete foglio.formati[indirizzo];
    }
  }
  if (!toccato) {
    if (valoreCambiato) disegna();
    return false;
  }
  modificato = true;
  ricorda();
  aggiornaIntestazione();
  disegna();
  return true;
}

function alternaFlag(chiave, nome) {
  const accendi = !formatoAttivo()[chiave];
  if (!cambiaFormato((stile) => {
    if (accendi) stile[chiave] = true;
    else delete stile[chiave];
    return stile;
  })) return;
  stato(accendi ? `${nome} attivo.` : `${nome} tolto.`);
}

function impostaAllinea(lato) {
  const togli = formatoAttivo().allinea === lato;
  cambiaFormato((stile) => {
    if (togli) delete stile.allinea;
    else stile.allinea = lato;
    return stile;
  });
  const nomi = { sinistra: "a sinistra", centro: "al centro", destra: "a destra" };
  stato(togli ? "Allineamento automatico." : `Testo allineato ${nomi[lato]}.`);
}

function impostaBordo(tipo) {
  cambiaFormato((stile, colonna, riga, zona) => {
    const bordo = bordoPer(tipo, colonna, riga, zona);
    if (bordo) stile.bordo = bordo;
    else delete stile.bordo;
    return stile;
  });
  const messaggi = {
    tutti: "Bordi su tutti i lati.",
    cornice: "Bordo solo intorno alla selezione.",
    sotto: "Bordo solo sotto.",
    nessuno: "Bordi marcati tolti.",
  };
  stato(messaggi[tipo] || "Bordi aggiornati.");
}

function unisciCelle() {
  commitSilenzioso();
  const zona = limiti();
  if (zona.c1 === zona.c2 && zona.r1 === zona.r2) {
    stato("Trascina per selezionare almeno due celle, poi premi Unisci.");
    return;
  }
  const foglio = corrente();
  assicuraAspetto(foglio);
  foglio.unioni = togliUnioniCheToccano(foglio.unioni, zona);
  foglio.unioni.push({
    c: zona.c1,
    r: zona.r1,
    w: zona.c2 - zona.c1 + 1,
    h: zona.r2 - zona.r1 + 1,
  });
  modificato = true;
  ricorda();
  aggiornaIntestazione();
  disegna();
  stato("Celle unite. Si vede il contenuto della cella in alto a sinistra.");
}

function dividiCelle() {
  commitSilenzioso();
  const foglio = corrente();
  assicuraAspetto(foglio);
  const prima = foglio.unioni.length;
  foglio.unioni = togliUnioniCheToccano(foglio.unioni, limiti());
  if (foglio.unioni.length === prima) {
    stato("Queste celle non sono unite.");
    return;
  }
  modificato = true;
  ricorda();
  aggiornaIntestazione();
  disegna();
  stato("Celle divise.");
}

function spostaDecimali(delta) {
  if (formatoAttivo().formato === "testo") {
    stato("Il formato Testo non ha decimali. Scegli Numero, Euro o Percentuale.");
    return;
  }
  cambiaFormato((stile) => conDecimali(stile, delta));
  stato(testoDecimali(formatoAttivo()) || "Decimali aggiornati.");
}

function cambiaMisure(tipo, delta) {
  commitSilenzioso();
  const foglio = corrente();
  assicuraAspetto(foglio);
  const zona = limiti();
  if (tipo === "colonne") {
    for (let colonna = zona.c1; colonna <= zona.c2; colonna += 1) {
      const ora = misuraColonna(foglio.larghezze, colonna);
      foglio.larghezze[String(colonna)] = limitaMisura(ora + delta, LARGHEZZA_MIN, LARGHEZZA_MAX);
    }
    stato(delta > 0 ? "Colonne allargate." : "Colonne strette.");
  } else {
    for (let riga = zona.r1; riga <= zona.r2; riga += 1) {
      const ora = misuraRiga(foglio.altezze, riga);
      foglio.altezze[String(riga)] = limitaMisura(ora + delta, ALTEZZA_MIN, ALTEZZA_MAX);
    }
    stato(delta > 0 ? "Righe alzate." : "Righe abbassate.");
  }
  modificato = true;
  ricorda();
  aggiornaIntestazione();
  disegna();
}

function azzeraMisura(campoMisure, indice, messaggio) {
  const foglio = corrente();
  assicuraAspetto(foglio);
  if (foglio[campoMisure][String(indice)] == null) return;
  delete foglio[campoMisure][String(indice)];
  modificato = true;
  ricorda();
  aggiornaIntestazione();
  disegna();
  stato(messaggio);
}

function iniziaRidimensiona(tipo, indice, evento) {
  const foglio = corrente();
  assicuraAspetto(foglio);
  ridimensiona = {
    tipo,
    indice,
    x: evento.clientX,
    y: evento.clientY,
    base: tipo === "colonna" ? misuraColonna(foglio.larghezze, indice) : misuraRiga(foglio.altezze, indice),
    cambiato: false,
  };
  document.body.classList.add("sta-ridimensionando", tipo === "colonna" ? "ridimensiona-colonna" : "ridimensiona-riga");
}

function muoviRidimensiona(evento) {
  if (!ridimensiona) return;
  const foglio = corrente();
  if (ridimensiona.tipo === "colonna") {
    const prossima = limitaMisura(ridimensiona.base + (evento.clientX - ridimensiona.x), LARGHEZZA_MIN, LARGHEZZA_MAX);
    foglio.larghezze[String(ridimensiona.indice)] = prossima;
    const col = document.querySelector(`#griglia col[data-c="${ridimensiona.indice}"]`);
    if (col) col.style.width = `${prossima}px`;
    const th = document.querySelector(`#griglia thead tr`).children[ridimensiona.indice];
    if (th) th.style.width = `${prossima}px`;
    document.getElementById("griglia").style.width = `${larghezzaTabella(foglio.colonne, foglio.larghezze)}px`;
  } else {
    const prossima = limitaMisura(ridimensiona.base + (evento.clientY - ridimensiona.y), ALTEZZA_MIN, ALTEZZA_MAX);
    foglio.altezze[String(ridimensiona.indice)] = prossima;
    const riga = document.querySelector(`#griglia tbody tr[data-r="${ridimensiona.indice}"]`);
    if (riga) riga.style.height = `${prossima}px`;
  }
  ridimensiona.cambiato = true;
}

function chiudiRidimensiona() {
  if (!ridimensiona) return;
  const era = ridimensiona;
  ridimensiona = null;
  document.body.classList.remove("sta-ridimensionando", "ridimensiona-colonna", "ridimensiona-riga");
  if (!era.cambiato) return;
  modificato = true;
  ricorda();
  aggiornaIntestazione();
  stato(era.tipo === "colonna" ? "Larghezza della colonna aggiornata." : "Altezza della riga aggiornata.");
}

function dentroSelezione(colonna, riga, unione) {
  const zona = limiti();
  const c1 = unione ? unione.c : colonna;
  const r1 = unione ? unione.r : riga;
  const c2 = unione ? unione.c + unione.w - 1 : colonna;
  const r2 = unione ? unione.r + unione.h - 1 : riga;
  return !(c2 < zona.c1 || c1 > zona.c2 || r2 < zona.r1 || r1 > zona.r2);
}

function cambiaStruttura(tipo, asse, dove) {
  commitSilenzioso();
  const zona = limiti();
  const foglio = corrente();
  assicuraAspetto(foglio);
  let op;
  if (tipo === "inserisci") {
    const da = dove === "prima"
      ? (asse === "riga" ? zona.r1 : zona.c1)
      : (asse === "riga" ? zona.r2 + 1 : zona.c2 + 1);
    op = { tipo: "inserisci", asse, da, quanti: 1 };
  } else {
    const da = asse === "riga" ? zona.r1 : zona.c1;
    const quanti = asse === "riga" ? zona.r2 - zona.r1 + 1 : zona.c2 - zona.c1 + 1;
    const piena = fasciaHaContenuto(foglio, asse, da, quanti);
    if (piena) {
      const cosa = asse === "riga"
        ? (quanti > 1 ? `queste ${quanti} righe` : "questa riga")
        : (quanti > 1 ? `queste ${quanti} colonne` : "questa colonna");
      const dopo = asse === "riga" ? "Le righe sotto salgono." : "Le colonne a destra si avvicinano.";
      if (!window.confirm(`Togliere ${cosa}? ${dopo}`)) return;
    }
    op = { tipo: "togli", asse, da, quanti, piena };
  }
  const esito = applicaTaglio(libro, indice, op);
  if (!esito.ok) {
    stato(esito.messaggio);
    return;
  }
  if (asse === "riga") attiva = { c: Math.min(attiva.c, corrente().colonne), r: esito.cursore };
  else attiva = { c: esito.cursore, r: Math.min(attiva.r, corrente().righe) };
  estesa = { ...attiva };
  modificato = true;
  ricorda();
  aggiornaIntestazione();
  disegna();
  aggiornaFormula();
  const messaggi = {
    "inserisci-riga-prima": "Ho aggiunto una riga sopra.",
    "inserisci-riga-dopo": "Ho aggiunto una riga sotto.",
    "inserisci-colonna-prima": "Ho aggiunto una colonna a sinistra.",
    "inserisci-colonna-dopo": "Ho aggiunto una colonna a destra.",
    "togli-riga": op.piena
      ? "Ho tolto la riga. Se una formula la usava, ora mostra #RIF!."
      : "Ho tolto la riga.",
    "togli-colonna": op.piena
      ? "Ho tolto la colonna. Se una formula la usava, ora mostra #RIF!."
      : "Ho tolto la colonna.",
  };
  stato(messaggi[`${tipo}-${asse}${dove ? `-${dove}` : ""}`] || "Foglio aggiornato.");
}

function mostraArrivo(zona, dc, dr) {
  document.querySelectorAll("#griglia td.arrivo-sposta").forEach((td) => td.classList.remove("arrivo-sposta"));
  if (!dc && !dr) return;
  const foglio = corrente();
  for (let r = zona.r1; r <= zona.r2; r += 1) {
    for (let c = zona.c1; c <= zona.c2; c += 1) {
      const arrivoC = c + dc;
      const arrivoR = r + dr;
      if (arrivoC < 1 || arrivoR < 1 || arrivoC > foglio.colonne || arrivoR > foglio.righe) continue;
      const td = document.querySelector(`#griglia td[data-c="${arrivoC}"][data-r="${arrivoR}"]`);
      if (td) td.classList.add("arrivo-sposta");
    }
  }
}

function muoviSpostamento(evento) {
  if (!spostamento || ridimensiona) return;
  const dx = evento.clientX - spostamento.x;
  const dy = evento.clientY - spostamento.y;
  if (!spostamento.partito) {
    if (Math.hypot(dx, dy) < 5) return;
    spostamento.partito = true;
    trascinando = false;
  }
  const copia = evento.ctrlKey || evento.metaKey;
  document.body.classList.toggle("sta-spostando", !copia);
  document.body.classList.toggle("sta-copiando", copia);
  if (spostamento.partito && spostamento.copia !== copia) {
    spostamento.copia = copia;
    stato(copia ? "Tieni premuto Ctrl e rilascia per copiare." : "Rilascia per spostare le celle.");
  }
  const sotto = document.elementFromPoint(evento.clientX, evento.clientY)?.closest?.("td");
  if (!sotto?.dataset.c || !sotto.closest("#griglia")) {
    document.querySelectorAll("#griglia td.arrivo-sposta").forEach((td) => td.classList.remove("arrivo-sposta"));
    return;
  }
  spostamento.dc = Number(sotto.dataset.c) - spostamento.c;
  spostamento.dr = Number(sotto.dataset.r) - spostamento.r;
  mostraArrivo(spostamento.zona, spostamento.dc, spostamento.dr);
}

function chiudiSpostamento(evento) {
  if (!spostamento) return;
  const gesto = spostamento;
  spostamento = null;
  document.body.classList.remove("sta-spostando", "sta-copiando");
  document.querySelectorAll("#griglia td.arrivo-sposta").forEach((td) => td.classList.remove("arrivo-sposta"));
  const mosso = gesto.partito || Math.hypot(evento.clientX - gesto.x, evento.clientY - gesto.y) >= 5;
  if (!mosso) {
    scegliCella(gesto.c, gesto.r, false);
    return;
  }
  const sotto = document.elementFromPoint(evento.clientX, evento.clientY)?.closest?.("td");
  if (!sotto?.dataset.c || !sotto.closest("#griglia")) {
    stato("Spostamento annullato.");
    return;
  }
  const dc = Number(sotto.dataset.c) - gesto.c;
  const dr = Number(sotto.dataset.r) - gesto.r;
  if (!dc && !dr) return;
  commitSilenzioso();
  const copia = evento.ctrlKey || evento.metaKey;
  const esito = spostaSelezione(libro, indice, gesto.zona, dc, dr, copia);
  if (!esito.ok) {
    stato(esito.messaggio);
    return;
  }
  attiva = { c: esito.zona.c1, r: esito.zona.r1 };
  estesa = { c: esito.zona.c2, r: esito.zona.r2 };
  modificato = true;
  ricorda();
  aggiornaIntestazione();
  disegna();
  aggiornaFormula();
  campo().focus();
  stato(copia
    ? "Celle copiate. L'originale è rimasto al suo posto."
    : "Celle spostate. Le formule che le citavano ora puntano al posto nuovo.");
}

function cancellaContenuto() {
  const zona = limiti();
  const foglio = corrente();
  let tolto = false;
  for (let riga = zona.r1; riga <= zona.r2; riga += 1) {
    for (let colonna = zona.c1; colonna <= zona.c2; colonna += 1) {
      const nome = etichetta(colonna, riga);
      if (!Object.prototype.hasOwnProperty.call(foglio.celle, nome)) continue;
      delete foglio.celle[nome];
      tolto = true;
    }
  }
  formulaSporca = false;
  if (tolto) {
    modificato = true;
    ricorda();
    aggiornaIntestazione();
  }
  disegna();
  aggiornaFormula();
  stato(tolto ? "Contenuto cancellato." : "Non c'era niente da cancellare.");
}

function copiaAppunti() {
  commitSilenzioso();
  const zona = limiti();
  const foglio = corrente();
  assicuraAspetto(foglio);
  const celle = [];
  for (let riga = zona.r1; riga <= zona.r2; riga += 1) {
    for (let colonna = zona.c1; colonna <= zona.c2; colonna += 1) {
      const nome = etichetta(colonna, riga);
      const valore = Object.prototype.hasOwnProperty.call(foglio.celle, nome) ? foglio.celle[nome] : null;
      const stile = foglio.formati[nome] ? JSON.parse(JSON.stringify(foglio.formati[nome])) : null;
      if (valore == null && !stile) continue;
      celle.push({ c: colonna - zona.c1, r: riga - zona.r1, valore, stile });
    }
  }
  const unioni = [];
  for (const unione of foglio.unioni || []) {
    const c2 = unione.c + unione.w - 1;
    const r2 = unione.r + unione.h - 1;
    const dentro = unione.c >= zona.c1 && c2 <= zona.c2 && unione.r >= zona.r1 && r2 <= zona.r2;
    const tocca = !(c2 < zona.c1 || unione.c > zona.c2 || r2 < zona.r1 || unione.r > zona.r2);
    if (dentro) unioni.push({ c: unione.c - zona.c1, r: unione.r - zona.r1, w: unione.w, h: unione.h });
    else if (tocca) {
      stato("Una cella unita è solo in parte nella selezione. Premi Dividi, poi copiala.");
      return;
    }
  }
  if (!celle.length && !unioni.length) {
    stato("Queste celle sono vuote.");
    return;
  }
  appunti = {
    larghezza: zona.c2 - zona.c1 + 1,
    altezza: zona.r2 - zona.r1 + 1,
    origineC: zona.c1,
    origineR: zona.r1,
    celle,
    unioni,
  };
  stato("Celle copiate. Scegli la cella di arrivo e premi Incolla.");
}

function incollaAppunti() {
  if (!appunti) {
    stato("Prima copia delle celle con il pulsante Copia.");
    return;
  }
  commitSilenzioso();
  const esito = incollaBlocco(libro, indice, attiva.c, attiva.r, appunti);
  if (!esito.ok) {
    stato(esito.messaggio);
    return;
  }
  attiva = { c: esito.zona.c1, r: esito.zona.r1 };
  estesa = { c: esito.zona.c2, r: esito.zona.r2 };
  modificato = true;
  ricorda();
  aggiornaIntestazione();
  disegna();
  aggiornaFormula();
  stato("Celle incollate.");
  campo().focus();
}

function aggiornaBarra() {
  const stile = formatoAttivo();
  bloccoBarra = true;
  document.getElementById("fmt-grassetto").classList.toggle("acceso", Boolean(stile.grassetto));
  document.getElementById("fmt-corsivo").classList.toggle("acceso", Boolean(stile.corsivo));
  document.getElementById("fmt-sottolineato").classList.toggle("acceso", Boolean(stile.sottolineato));
  document.getElementById("fmt-acapo").classList.toggle("acceso", Boolean(stile.acapo));
  document.getElementById("fmt-sinistra").classList.toggle("acceso", stile.allinea === "sinistra");
  document.getElementById("fmt-centro").classList.toggle("acceso", stile.allinea === "centro");
  document.getElementById("fmt-destra").classList.toggle("acceso", stile.allinea === "destra");
  document.getElementById("fmt-dimensione").value = stile.dimensione ? String(stile.dimensione) : "";
  document.getElementById("fmt-tipo").value = stile.formato || "";
  document.getElementById("fmt-colore").value = stile.colore || "#1c1915";
  document.getElementById("fmt-sfondo").value = stile.sfondo || "#fff3c4";
  document.getElementById("fmt-decimali-testo").textContent = testoDecimali(stile);
  bloccoBarra = false;
}

function collegaFormato() {
  document.getElementById("barra-formato").addEventListener("mousedown", (evento) => {
    if (evento.target.closest("button")) evento.preventDefault();
  });
  document.getElementById("fmt-grassetto").addEventListener("click", () => alternaFlag("grassetto", "Grassetto"));
  document.getElementById("fmt-corsivo").addEventListener("click", () => alternaFlag("corsivo", "Corsivo"));
  document.getElementById("fmt-sottolineato").addEventListener("click", () => alternaFlag("sottolineato", "Sottolineato"));
  document.getElementById("fmt-acapo").addEventListener("click", () => alternaFlag("acapo", "A capo"));
  document.getElementById("fmt-sinistra").addEventListener("click", () => impostaAllinea("sinistra"));
  document.getElementById("fmt-centro").addEventListener("click", () => impostaAllinea("centro"));
  document.getElementById("fmt-destra").addEventListener("click", () => impostaAllinea("destra"));
  document.getElementById("fmt-dimensione").addEventListener("change", (evento) => {
    if (bloccoBarra) return;
    const valore = evento.target.value;
    cambiaFormato((stile) => {
      if (!valore) delete stile.dimensione;
      else stile.dimensione = Number(valore);
      return stile;
    });
    stato(valore ? `Testo a grandezza ${valore}.` : "Grandezza normale.");
  });
  document.getElementById("fmt-colore").addEventListener("change", (evento) => {
    if (bloccoBarra) return;
    const colore = evento.target.value;
    cambiaFormato((stile) => {
      stile.colore = colore;
      return stile;
    });
    stato("Colore del testo aggiornato.");
  });
  document.getElementById("fmt-sfondo").addEventListener("change", (evento) => {
    if (bloccoBarra) return;
    const colore = evento.target.value;
    cambiaFormato((stile) => {
      stile.sfondo = colore;
      return stile;
    });
    stato("Sfondo aggiornato.");
  });
  document.getElementById("fmt-colore-togli").addEventListener("click", () => {
    cambiaFormato((stile) => {
      delete stile.colore;
      return stile;
    });
    stato("Colore del testo tolto.");
  });
  document.getElementById("fmt-sfondo-togli").addEventListener("click", () => {
    cambiaFormato((stile) => {
      delete stile.sfondo;
      return stile;
    });
    stato("Sfondo tolto.");
  });
  document.getElementById("fmt-bordo").addEventListener("change", (evento) => {
    if (bloccoBarra) return;
    const tipo = evento.target.value;
    evento.target.value = "";
    if (tipo) impostaBordo(tipo);
  });
  document.getElementById("fmt-unisci").addEventListener("click", unisciCelle);
  document.getElementById("fmt-dividi").addEventListener("click", dividiCelle);
  document.getElementById("fmt-tipo").addEventListener("change", (evento) => {
    if (bloccoBarra) return;
    const tipo = evento.target.value;
    cambiaFormato((stile) => conTipo(stile, tipo));
    if (tipo === "percento") stato("Percentuale: scrivi 0,25 per vedere 25%.");
    else if (tipo === "euro") stato("Formato Euro. Usa + decimali e − decimali per i centesimi.");
    else if (tipo === "numero") stato("Formato numero.");
    else if (tipo === "testo") stato("La cella resta testo, anche se contiene cifre.");
    else stato("Formato generale.");
  });
  document.getElementById("fmt-dec-meno").addEventListener("click", () => spostaDecimali(-1));
  document.getElementById("fmt-dec-piu").addEventListener("click", () => spostaDecimali(1));
  document.getElementById("fmt-col-stretta").addEventListener("click", () => cambiaMisure("colonne", -PASSO_COLONNA));
  document.getElementById("fmt-col-larga").addEventListener("click", () => cambiaMisure("colonne", PASSO_COLONNA));
  document.getElementById("fmt-riga-bassa").addEventListener("click", () => cambiaMisure("righe", -PASSO_RIGA));
  document.getElementById("fmt-riga-alta").addEventListener("click", () => cambiaMisure("righe", PASSO_RIGA));
}

function chiudi() {
  commitSilenzioso();
  if (window.parent !== window) {
    window.parent.postMessage({ tipo: "chiudi-foglio" }, "*");
    return;
  }
  stato("Puoi chiudere questa scheda del browser.");
}

avvia();

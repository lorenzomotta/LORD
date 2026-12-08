// Finestra del foglio di calcolo. Le relazioni lo aprono quando serve.

import { analizzaIndirizzo, lettereDaColonna, parseNumero } from "./formule.js";
import { apriTestoConPercorso, leggiTestoPercorso, salvaByteConPercorso, scriviTestoPercorso } from "./file-disco.js";
import {
  COLONNE_MAX,
  RIGHE_MAX,
  calcolaLibro,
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
let formulaSporca = false;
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

  campo().addEventListener("input", () => {
    formulaSporca = true;
  });
  campo().addEventListener("keydown", tastoFormula);
  document.addEventListener("keydown", (evento) => {
    if ((evento.ctrlKey || evento.metaKey) && evento.key.toLowerCase() === "s") {
      evento.preventDefault();
      salva();
    }
  });
  document.addEventListener("mouseup", () => {
    trascinando = false;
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
    const sotto = evento.shiftKey ? attiva.r - 1 : attiva.r + 1;
    scegliCella(attiva.c, Math.max(1, sotto), false);
  } else if (evento.key === "Tab") {
    evento.preventDefault();
    const foglio = corrente();
    if (evento.shiftKey) {
      if (attiva.c > 1) scegliCella(attiva.c - 1, attiva.r, false);
      else scegliCella(foglio.colonne, Math.max(1, attiva.r - 1), false);
    } else if (attiva.c < foglio.colonne) scegliCella(attiva.c + 1, attiva.r, false);
    else scegliCella(1, attiva.r + 1, false);
  } else if (evento.key === "Escape") {
    aggiornaFormula();
  }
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
  const foglio = corrente();
  const indirizzo = etichetta(attiva.c, attiva.r);
  const valore = campo().value;
  const prima = foglio.celle[indirizzo] ?? "";
  formulaSporca = false;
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
  libro.fogli.push({ nome, righe: corrente().righe, colonne: corrente().colonne, celle: {} });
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
  const viste = calcolaLibro(libro)[foglio.nome] || {};
  const tabella = document.getElementById("griglia");
  const thead = document.createElement("thead");
  const testa = document.createElement("tr");
  const angolo = document.createElement("th");
  testa.append(angolo);
  for (let colonna = 1; colonna <= foglio.colonne; colonna += 1) {
    const th = document.createElement("th");
    th.textContent = lettereDaColonna(colonna);
    testa.append(th);
  }
  thead.append(testa);

  const tbody = document.createElement("tbody");
  for (let riga = 1; riga <= foglio.righe; riga += 1) {
    const tr = document.createElement("tr");
    const numero = document.createElement("th");
    numero.textContent = String(riga);
    tr.append(numero);
    for (let colonna = 1; colonna <= foglio.colonne; colonna += 1) {
      const td = document.createElement("td");
      const indirizzo = etichetta(colonna, riga);
      const testo = viste[indirizzo] ?? "";
      td.textContent = testo;
      td.dataset.c = String(colonna);
      td.dataset.r = String(riga);
      if (testo.startsWith("#")) td.classList.add("cella-errore");
      else if (parseNumero(testo) != null) td.classList.add("cella-numero");
      td.addEventListener("mousedown", (evento) => {
        if (evento.button !== 0) return;
        evento.preventDefault();
        trascinando = true;
        scegliCella(colonna, riga, evento.shiftKey);
      });
      td.addEventListener("mouseenter", () => {
        if (!trascinando) return;
        estesa = { c: colonna, r: riga };
        evidenzia();
        aggiornaEtichetta();
      });
      tr.append(td);
    }
    tbody.append(tr);
  }
  tabella.replaceChildren(thead, tbody);
  evidenzia();
  aggiornaEtichetta();
}

function evidenzia() {
  const zona = limiti();
  document.querySelectorAll("#griglia td").forEach((td) => {
    const c = Number(td.dataset.c);
    const r = Number(td.dataset.r);
    const dentro = c >= zona.c1 && c <= zona.c2 && r >= zona.r1 && r <= zona.r2;
    td.classList.toggle("nel-intervallo", dentro);
    td.classList.toggle("attiva", c === attiva.c && r === attiva.r);
  });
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
    },
    "*",
  );
  stato("Inserito nella relazione. Puoi sceglierne un altro, oppure chiudere.");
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

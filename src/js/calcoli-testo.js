// Campi di calcolo nel testo, riutilizzabili come sorgente per i collegamenti.

import { foglio, ripristinaCursore, salvaCursore } from "./editor.js";
import { calcolaTutte, testoRisultato } from "./formule.js";
import { avvisa, chiedi } from "./finestre.js";
import { aggiornaRiferimenti } from "./riferimenti.js";
import { segnaModifica } from "./modifiche.js";

export function avviaCalcoliTesto() {
  const bottone = document.getElementById("btn-calcolo-testo");
  let cursore = null;
  bottone.addEventListener("mousedown", () => {
    cursore = salvaCursore();
  });
  bottone.addEventListener("click", () => modificaCalcolo(null, cursore));

  foglio.addEventListener("dblclick", (evento) => {
    const campo = evento.target.closest(".calcolo-testo");
    if (!campo) return;
    evento.preventDefault();
    evento.stopPropagation();
    modificaCalcolo(campo, null);
  });

  foglio.addEventListener("input", aggiornaCalcoliECollegamenti);
}

export function ricalcolaCalcoliTesto() {
  const campi = [...foglio.querySelectorAll(".calcolo-testo[data-calcolo-id]")];
  if (!campi.length) return;
  const grezze = {};
  foglio.querySelectorAll(".blocco-tabella").forEach((figura) => {
    const id = figura.dataset.id;
    figura.querySelectorAll("td[data-cella]").forEach((td) => {
      grezze[`${id}.${td.dataset.cella}`] = td.dataset.raw ?? "";
    });
  });
  campi.forEach((campo) => {
    grezze[`${campo.dataset.calcoloId}.A1`] = campo.dataset.formula || "";
  });
  const risultati = calcolaTutte(grezze);
  campi.forEach((campo) => {
    const risultato = risultati[`${campo.dataset.calcoloId}.A1`];
    const decimali = decimaliDi(campo);
    let testo;
    if (risultato?.errore) {
      testo = risultato.errore;
    } else if (decimali != null && risultato?.daFormula && typeof risultato.numero === "number") {
      testo = risultato.numero.toLocaleString("it-IT", {
        minimumFractionDigits: decimali,
        maximumFractionDigits: decimali,
      });
    } else {
      testo = testoRisultato(risultato);
    }
    mostraFormulaERisultato(campo, campo.dataset.formula || "", testo);
    campo.classList.toggle("calcolo-errore", Boolean(risultato?.errore));
    campo.title = `Formula: ${campo.dataset.formula}. Doppio clic per modificarla.`;
  });
}

function mostraFormulaERisultato(campo, formula, risultato) {
  let espressione = campo.querySelector(".calcolo-espressione");
  let valore = campo.querySelector(".calcolo-risultato");
  if (!espressione || !valore) {
    campo.replaceChildren();
    espressione = document.createElement("span");
    espressione.className = "calcolo-espressione";
    valore = document.createElement("span");
    valore.className = "calcolo-risultato";
    campo.append(espressione, document.createTextNode(" = "), valore);
  }
  const testoEspressione = formula.replace(/^=/, "");
  if (espressione.textContent !== testoEspressione) espressione.textContent = testoEspressione;
  if (valore.textContent !== risultato) valore.textContent = risultato;
  campo.dataset.risultato = risultato;
}

function aggiornaCalcoliECollegamenti() {
  ricalcolaCalcoliTesto();
  aggiornaRiferimenti();
}

async function modificaCalcolo(campo, cursore) {
  const id = campo?.dataset.calcoloId || prossimoId();
  if (!campo && !cursoreNelTesto(cursore)) {
    await avvisa("Clicca nel testo nel punto in cui vuoi inserire il risultato, poi premi fx.");
    return;
  }
  const dati = await chiedi({
    titolo: campo ? "Modifica campo formula" : "Calcolo nel testo",
    testo: "Scrivi un conto con numeri, parentesi e +, −, × o ÷. Puoi usare la virgola o il punto per i decimali.",
    conferma: campo ? "Aggiorna" : "Inserisci",
    campi: [{
      nome: "formula",
      etichetta: "Formula",
      valore: campo ? campo.dataset.formula : "(3.20+2.50)/2",
    }, {
      nome: "decimali",
      etichetta: "Decimali",
      tipo: "select",
      valore: campo ? campo.dataset.decimali : "",
      opzioni: [
        { valore: "", testo: "Automatico" },
        { valore: "0", testo: "0" },
        { valore: "1", testo: "1" },
        { valore: "2", testo: "2" },
        { valore: "3", testo: "3" },
        { valore: "4", testo: "4" },
        { valore: "5", testo: "5" },
        { valore: "6", testo: "6" },
      ],
    }],
    controlla(valori) {
      const formula = normalizzaFormula(valori.formula);
      if (!formula) return "Scrivi una formula.";
      const risultato = calcolaFormula(id, formula);
      if (risultato?.errore) return `Formula non valida: ${risultato.errore}`;
      return "";
    },
  });
  if (!dati) return;
  const formula = normalizzaFormula(dati.formula);
  if (!formula) return;
  const decimali = dati.decimali === "" ? null : dati.decimali;

  if (campo) {
    if (!foglio.contains(campo)) return;
    campo.dataset.formula = formula;
    if (decimali == null) delete campo.dataset.decimali;
    else campo.dataset.decimali = decimali;
  } else {
    if (!cursoreNelTesto(cursore) || !document.contains(cursore.startContainer)) {
      await avvisa("Il punto in cui inserire il risultato non c’è più. Clicca nel testo e riprova.");
      return;
    }
    ripristinaCursore(cursore);
    const selezione = window.getSelection();
    const range = selezione.getRangeAt(0);
    const nuovoCampo = document.createElement("span");
    nuovoCampo.className = "calcolo-testo";
    nuovoCampo.contentEditable = "false";
    nuovoCampo.dataset.calcoloId = id;
    nuovoCampo.dataset.formula = formula;
    if (decimali != null) nuovoCampo.dataset.decimali = decimali;
    range.deleteContents();
    range.insertNode(nuovoCampo);
    const dopo = document.createTextNode(" ");
    nuovoCampo.after(dopo);
    const cursoreDopo = document.createRange();
    cursoreDopo.setStart(dopo, dopo.textContent.length);
    cursoreDopo.collapse(true);
    selezione.removeAllRanges();
    selezione.addRange(cursoreDopo);
  }
  aggiornaCalcoliECollegamenti();
  segnaModifica();
}

function cursoreNelTesto(cursore) {
  if (!cursore) return false;
  const nodo = cursore.startContainer;
  const elemento = nodo.nodeType === Node.ELEMENT_NODE ? nodo : nodo.parentElement;
  if (!elemento || !foglio.contains(elemento)) return false;
  return !elemento.closest(".blocco-tabella, .blocco-immagine, .blocco-forma, .calcolo-testo, .riferimento");
}

function prossimoId() {
  const usati = new Set([
    ...[...foglio.querySelectorAll(".blocco-tabella")].map((figura) => figura.dataset.id.toLowerCase()),
    ...[...foglio.querySelectorAll(".calcolo-testo[data-calcolo-id]")].map((campo) => campo.dataset.calcoloId.toLowerCase()),
  ]);
  let numero = 1;
  while (usati.has(`calcolotesto${numero}`)) numero += 1;
  return `CalcoloTesto${numero}`;
}

function decimaliDi(campo) {
  const valore = campo.dataset.decimali;
  if (valore == null || valore === "") return null;
  const numero = Number(valore);
  return Number.isInteger(numero) && numero >= 0 && numero <= 6 ? numero : null;
}

function normalizzaFormula(testo) {
  const formula = String(testo || "").trim();
  if (!formula) return "";
  return formula.startsWith("=") ? formula : `=${formula}`;
}

function calcolaFormula(id, formula) {
  const grezze = {};
  foglio.querySelectorAll(".blocco-tabella").forEach((figura) => {
    figura.querySelectorAll("td[data-cella]").forEach((td) => {
      grezze[`${figura.dataset.id}.${td.dataset.cella}`] = td.dataset.raw ?? "";
    });
  });
  foglio.querySelectorAll(".calcolo-testo[data-calcolo-id]").forEach((campo) => {
    grezze[`${campo.dataset.calcoloId}.A1`] = campo.dataset.formula || "";
  });
  const chiave = `${id}.A1`;
  grezze[chiave] = formula;
  return calcolaTutte(grezze)[chiave];
}

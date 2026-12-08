// Campi di calcolo nel testo, riutilizzabili come sorgente per i collegamenti.

import { foglio, ripristinaCursore, salvaCursore } from "./editor.js";
import { calcolaTutte, nomeRiservato, testoRisultato } from "./formule.js";
import { avvisa, chiedi, formulaConValori } from "./finestre.js";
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
  const testi = new Map();
  campi.forEach((campo) => {
    testi.set(campo, testoDelRisultato(risultati[`${campo.dataset.calcoloId}.A1`], decimaliDi(campo)));
  });
  const voci = campi
    .map((campo) => ({ nome: campo.dataset.calcoloId, mostra: numeroDaInserire(testi.get(campo)) }))
    .filter((voce) => voce.nome && voce.mostra && !voce.mostra.startsWith("#"));
  campi.forEach((campo) => {
    const testo = testi.get(campo);
    const risultato = risultati[`${campo.dataset.calcoloId}.A1`];
    const visibile = formulaConValori(campo.dataset.formula || "", voci.filter((voce) => voce.nome !== campo.dataset.calcoloId));
    mostraFormulaERisultato(campo, visibile, testo);
    campo.classList.toggle("calcolo-errore", Boolean(risultato?.errore));
    campo.title = `${campo.dataset.calcoloId}\nFormula: ${campo.dataset.formula}\nSe cambi un calcolo collegato, questo numero si aggiorna. Doppio clic per modificare.`;
  });
}

function testoDelRisultato(risultato, decimali) {
  if (risultato?.errore) return risultato.errore;
  if (decimali != null && risultato?.daFormula && typeof risultato.numero === "number") {
    return risultato.numero.toLocaleString("it-IT", {
      minimumFractionDigits: decimali,
      maximumFractionDigits: decimali,
    });
  }
  return testoRisultato(risultato);
}

function mostraFormulaERisultato(campo, formula, risultato) {
  campo.querySelector(".calcolo-nome")?.remove();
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
  const scrivania = document.getElementById("scrivania");
  const alto = scrivania?.scrollTop ?? 0;
  const sinistra = scrivania?.scrollLeft ?? 0;
  const restaQui = () => {
    if (!scrivania) return;
    scrivania.scrollTop = alto;
    scrivania.scrollLeft = sinistra;
  };
  const tieniPosto = () => {
    restaQui();
    requestAnimationFrame(() => {
      restaQui();
      requestAnimationFrame(restaQui);
    });
  };
  const altri = altriCalcoli(id);
  const dati = await chiedi({
    titolo: campo ? "Modifica campo formula" : "Calcolo nel testo",
    testo: "Scegli un nome che ti ricordi a cosa serve, per esempio CostoOra. Poi scrivi il conto. Se usi un altro calcolo, qui vedi il suo numero: se quel calcolo cambia, questo si aggiorna.",
    conferma: campo ? "Aggiorna" : "Inserisci",
    campi: [{
      nome: "nome",
      etichetta: "Nome",
      valore: id,
    }, {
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
    inserimenti: altri.length ? {
      campo: "formula",
      esempio: campo ? "" : "(3.20+2.50)/2",
      testo: "Clicca un calcolo per usare il suo numero. Il nome sul pulsante ti dice quale scegli. Se quel calcolo cambia, questo numero si aggiorna.",
      voci: altri,
    } : null,
    controlla(valori) {
      const nome = String(valori.nome || "").trim();
      const erroreNome = messaggioNome(nome, campo);
      if (erroreNome) return erroreNome;
      let formula = normalizzaFormula(valori.formula);
      if (!formula) return "Scrivi una formula.";
      if (campo && campo.dataset.calcoloId !== nome) formula = sostituisciNome(formula, campo.dataset.calcoloId, nome);
      const risultato = calcolaFormula(nome, formula, campo);
      if (risultato?.errore) return `Formula non valida: ${risultato.errore}`;
      return "";
    },
  });
  if (!dati) {
    tieniPosto();
    return;
  }
  const nome = String(dati.nome || "").trim();
  if (messaggioNome(nome, campo)) return;
  let formula = normalizzaFormula(dati.formula);
  if (!formula) return;
  const vecchio = campo?.dataset.calcoloId || "";
  if (vecchio && vecchio !== nome) {
    formula = sostituisciNome(formula, vecchio, nome);
    rinominaUsi(vecchio, nome, campo);
  }
  const decimali = dati.decimali === "" ? null : dati.decimali;

  if (campo) {
    if (!foglio.contains(campo)) return;
    campo.dataset.calcoloId = nome;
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
    nuovoCampo.dataset.calcoloId = nome;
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
  document.dispatchEvent(new CustomEvent("calcoli-testo-cambiati"));
  segnaModifica();
  tieniPosto();
}

function altriCalcoli(idCorrente) {
  return [...foglio.querySelectorAll(".calcolo-testo[data-calcolo-id]")]
    .filter((campo) => campo.dataset.calcoloId !== idCorrente)
    .map((campo) => ({
      nome: campo.dataset.calcoloId,
      dettaglio: campo.dataset.risultato || campo.querySelector(".calcolo-risultato")?.textContent || "…",
      titolo: (campo.dataset.formula || "").replace(/^=/, ""),
      mostra: numeroDaInserire(campo.dataset.risultato || campo.querySelector(".calcolo-risultato")?.textContent || ""),
    }));
}

function numeroDaInserire(risultato) {
  const testo = String(risultato || "").trim();
  if (!testo || testo.startsWith("#")) return testo;
  const senzaSpazi = testo.replace(/\s/g, "").replace("€", "");
  if (/^-?\d{1,3}(?:\.\d{3})+(?:,\d+)?$/.test(senzaSpazi) || /^-?\d+(?:,\d+)?$/.test(senzaSpazi)) {
    return senzaSpazi.replace(/\./g, "");
  }
  if (/^-?\d+\.\d+$/.test(senzaSpazi)) return senzaSpazi.replace(".", ",");
  return `"${testo.replaceAll('"', '""')}"`;
}

function messaggioNome(nome, ignora) {
  const codice = String(nome || "").trim();
  if (!codice) return "Scrivi un nome, per esempio CostoOra.";
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(codice)) {
    return "Il nome può contenere lettere, numeri e _. Deve iniziare con una lettera. Esempio: CostoOra.";
  }
  if (/^[A-Za-z]{1,3}\d+$/.test(codice)) return "Il nome non può essere una cella, per esempio A1. Usa CostoOra.";
  if (nomeRiservato(codice)) return "Questo nome è una formula (SOMMA, MEDIA, SE...). Scegline un altro.";
  const duplicatoCalcolo = [...foglio.querySelectorAll(".calcolo-testo[data-calcolo-id]")].some(
    (altro) => altro !== ignora && altro.dataset.calcoloId.toLowerCase() === codice.toLowerCase(),
  );
  if (duplicatoCalcolo) return "Esiste già un calcolo con questo nome.";
  const duplicatoTabella = [...foglio.querySelectorAll(".blocco-tabella")].some(
    (tabella) => (tabella.dataset.id || "").toLowerCase() === codice.toLowerCase(),
  );
  if (duplicatoTabella) return "Esiste già una tabella con questo nome.";
  return "";
}

function sostituisciNome(testo, vecchio, nuovo) {
  const speciale = String(vecchio).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return String(testo).replace(new RegExp(`(?<![A-Za-z0-9_])${speciale}(?![A-Za-z0-9_])`, "gi"), nuovo);
}

function rinominaUsi(vecchio, nuovo, ignora) {
  foglio.querySelectorAll(".calcolo-testo[data-calcolo-id]").forEach((altro) => {
    if (altro === ignora || !altro.dataset.formula) return;
    altro.dataset.formula = sostituisciNome(altro.dataset.formula, vecchio, nuovo);
  });
  foglio.querySelectorAll(".blocco-tabella td[data-raw]").forEach((td) => {
    if (!td.dataset.raw) return;
    td.dataset.raw = sostituisciNome(td.dataset.raw, vecchio, nuovo);
  });
  foglio.querySelectorAll(".riferimento[data-calcolo]").forEach((span) => {
    if ((span.dataset.calcolo || "").toLowerCase() === vecchio.toLowerCase()) span.dataset.calcolo = nuovo;
  });
  const barra = document.getElementById("formula");
  if (barra?.value) barra.value = sostituisciNome(barra.value, vecchio, nuovo);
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

function calcolaFormula(id, formula, ignora) {
  const grezze = {};
  foglio.querySelectorAll(".blocco-tabella").forEach((figura) => {
    figura.querySelectorAll("td[data-cella]").forEach((td) => {
      grezze[`${figura.dataset.id}.${td.dataset.cella}`] = td.dataset.raw ?? "";
    });
  });
  foglio.querySelectorAll(".calcolo-testo[data-calcolo-id]").forEach((campo) => {
    if (campo === ignora) return;
    grezze[`${campo.dataset.calcoloId}.A1`] = campo.dataset.formula || "";
  });
  const chiave = `${id}.A1`;
  grezze[chiave] = formula;
  return calcolaTutte(grezze)[chiave];
}

// Mostra la riga della formula solo quando è selezionata una cella di tabella.
// Il campo formula è attivo proprio quando c'è una cella selezionata: basta guardare quello.

export function avviaBarraFormula() {
  const formula = document.getElementById("formula");
  const assistente = document.getElementById("btn-assistente-formula");
  const aggiorna = () => {
    const visibile = !formula.disabled;
    mostra(visibile);
    assistente.disabled = !visibile;
    if (!visibile) chiudiElenco();
  };
  new MutationObserver(aggiorna).observe(formula, { attributes: true, attributeFilter: ["disabled"] });
  aggiorna();
  avviaElencoFormule();
  avviaAssistenteFormule();
}

function avviaElencoFormule() {
  const formula = document.getElementById("formula");
  const bottone = document.getElementById("btn-formule");
  const pannello = document.getElementById("pannello-formule");
  const contenitore = bottone.closest(".elenco-formule");

  contenitore.addEventListener("mousedown", (evento) => evento.preventDefault());
  bottone.addEventListener("click", () => {
    if (pannello.hidden) apriElenco();
    else chiudiElenco();
  });
  pannello.addEventListener("click", (evento) => {
    const voce = evento.target.closest("[data-esempio]");
    if (!voce || formula.disabled) return;
    formula.value = voce.dataset.esempio;
    formula.focus();
    formula.select();
    document.dispatchEvent(new Event("salva-formula-cella"));
    chiudiElenco();
  });
  document.addEventListener("mousedown", (evento) => {
    if (pannello.hidden || contenitore.contains(evento.target)) return;
    chiudiElenco();
  });
  document.addEventListener("keydown", (evento) => {
    if (evento.key !== "Escape" || pannello.hidden) return;
    evento.preventDefault();
    evento.stopPropagation();
    chiudiElenco();
  }, true);
}

function apriElenco() {
  const bottone = document.getElementById("btn-formule");
  const pannello = document.getElementById("pannello-formule");
  pannello.hidden = false;
  bottone.setAttribute("aria-expanded", "true");
}

function chiudiElenco() {
  const bottone = document.getElementById("btn-formule");
  const pannello = document.getElementById("pannello-formule");
  if (!bottone || !pannello || pannello.hidden) return;
  pannello.hidden = true;
  bottone.setAttribute("aria-expanded", "false");
}

const FUNZIONI_GUIDATE = {
  SOMMA: {
    descrizione: "Somma numeri, riferimenti o intervalli. Separa più argomenti con il punto e virgola.",
    argomenti: [{ nome: "Numeri o intervalli", esempio: "A1:A4;10", valore: "A1:A4" }],
  },
  MEDIA: {
    descrizione: "Calcola la media dei numeri indicati.",
    argomenti: [{ nome: "Numeri o intervalli", esempio: "A1:A4", valore: "A1:A4" }],
  },
  MIN: {
    descrizione: "Restituisce il numero più piccolo tra quelli indicati.",
    argomenti: [{ nome: "Numeri o intervalli", esempio: "A1:A4", valore: "A1:A4" }],
  },
  MAX: {
    descrizione: "Restituisce il numero più grande tra quelli indicati.",
    argomenti: [{ nome: "Numeri o intervalli", esempio: "A1:A4", valore: "A1:A4" }],
  },
  CONTA: {
    descrizione: "Conta quanti valori numerici sono presenti nelle celle o negli intervalli indicati.",
    argomenti: [{ nome: "Numeri o intervalli", esempio: "A1:A4", valore: "A1:A4" }],
  },
  ARROTONDA: {
    descrizione: "Arrotonda un numero al numero di cifre decimali indicato.",
    argomenti: [
      { nome: "Numero", esempio: "A1 o 12,345", valore: "A1" },
      { nome: "Cifre decimali", esempio: "2", valore: "2", facoltativo: true },
    ],
  },
  SE: {
    descrizione: "Restituisce un valore se la condizione è vera e un altro se è falsa. Puoi annidare un'altra SE.",
    argomenti: [
      { nome: "Condizione", esempio: "A1>10", valore: "A1>10" },
      { nome: "Se vero", esempio: "\"alto\" oppure A1", valore: "\"alto\"" },
      { nome: "Se falso", esempio: "\"basso\", A1 o un'altra SE", valore: "\"basso\"", facoltativo: true },
    ],
  },
  CALCOLA: {
    descrizione: "Calcola un'espressione scritta come testo nella cella indicata.",
    argomenti: [{ nome: "Cella con l'espressione", esempio: "A1", valore: "A1" }],
  },
};

function avviaAssistenteFormule() {
  const formula = document.getElementById("formula");
  const bottone = document.getElementById("btn-assistente-formula");
  const modale = document.getElementById("modale-assistente-formula");
  let sequenzaAnnidata = 0;

  bottone.addEventListener("click", () => {
    if (formula.disabled) return;
    modale.hidden = false;
    modale.dispatchEvent(new Event("prepara-assistente-formula"));
  });
  document.addEventListener("keydown", (evento) => {
    if (evento.key !== "Escape") return;
    const aperti = document.querySelectorAll(".modale-assistente-formula:not([hidden])");
    const ultima = aperti.item(aperti.length - 1);
    if (!ultima) return;
    evento.preventDefault();
    evento.stopPropagation();
    ultima.dispatchEvent(new Event("chiudi-assistente-formula"));
  }, true);

  inizializzaModale(modale, 0, null, null, false);

  function inizializzaModale(istanza, livello, campoPadre = null, intervalloPadre = null, prepara = true) {
    const funzione = istanza.querySelector('[data-assistente-ruolo="funzione"]');
    const descrizione = istanza.querySelector('[data-assistente-ruolo="descrizione"]');
    const argomenti = istanza.querySelector('[data-assistente-ruolo="argomenti"]');
    const anteprima = istanza.querySelector('[data-assistente-ruolo="anteprima"]');
    const inserisci = istanza.querySelector('[data-assistente-ruolo="inserisci"]');

    function creaArgomenti() {
      const definizione = FUNZIONI_GUIDATE[funzione.value];
      descrizione.textContent = definizione.descrizione;
      argomenti.replaceChildren();
      definizione.argomenti.forEach((argomento) => {
        const riga = document.createElement("div");
        riga.className = "argomento-assistente-formula";
        const etichetta = document.createElement("label");
        etichetta.className = "campo-assistente-formula";
        etichetta.textContent = argomento.nome;
        const campo = document.createElement("input");
        campo.type = "text";
        campo.autocomplete = "off";
        campo.spellcheck = false;
        campo.placeholder = argomento.esempio;
        campo.value = argomento.valore;
        campo.dataset.facoltativo = String(Boolean(argomento.facoltativo));
        campo.setAttribute("aria-label", argomento.nome);
        campo.addEventListener("input", aggiornaAnteprima);
        etichetta.append(campo);
        const aiuto = document.createElement("span");
        aiuto.textContent = argomento.esempio;
        etichetta.append(aiuto);

        const annida = document.createElement("button");
        annida.type = "button";
        annida.textContent = "fx";
        annida.title = `Inserisci una funzione in ${argomento.nome}`;
        annida.setAttribute("aria-label", `Inserisci una funzione in ${argomento.nome}`);
        annida.addEventListener("mousedown", (evento) => evento.preventDefault());
        annida.addEventListener("click", () => apriAnnidato(campo));

        riga.append(etichetta, annida);
        argomenti.append(riga);
      });
      aggiornaAnteprima();
      const primoCampo = argomenti.querySelector("input");
      if (primoCampo) primoCampo.focus();
    }

    function formulaComposta(conPrefisso = true) {
      const valori = [...argomenti.querySelectorAll("input")].map((campo) => ({
        valore: campo.value.trim(),
        facoltativo: campo.dataset.facoltativo === "true",
      }));
      while (valori.length && valori[valori.length - 1].facoltativo && !valori[valori.length - 1].valore) valori.pop();
      const testo = `${funzione.value}(${valori.map((argomento) => argomento.valore).join(";")})`;
      return conPrefisso ? `=${testo}` : testo;
    }

    function aggiornaAnteprima() {
      const campi = [...argomenti.querySelectorAll("input")];
      const incompleta = campi.some((campo) => campo.dataset.facoltativo !== "true" && !campo.value.trim());
      anteprima.textContent = formulaComposta();
      inserisci.disabled = incompleta || (livello === 0 && formula.disabled);
    }

    function chiudi(intervalloRipristino = intervalloPadre) {
      if (livello === 0) {
        istanza.hidden = true;
        if (!formula.disabled) formula.focus();
        return;
      }
      istanza.remove();
      campoPadre.focus();
      campoPadre.setSelectionRange(intervalloRipristino.inizio, intervalloRipristino.fine);
    }

    function apriAnnidato(campo) {
      const selezione = campo.selectionStart !== campo.selectionEnd
        ? { inizio: campo.selectionStart, fine: campo.selectionEnd }
        : { inizio: 0, fine: campo.value.length };
      const figlio = modale.cloneNode(true);
      const suffisso = `-annidato-${++sequenzaAnnidata}`;
      const elementi = [figlio, ...figlio.querySelectorAll("[id]")];
      const idNuovi = new Map();
      elementi.forEach((elemento) => {
        if (!elemento.id) return;
        idNuovi.set(elemento.id, `${elemento.id}${suffisso}`);
      });
      elementi.forEach((elemento) => {
        if (elemento.id) elemento.id = idNuovi.get(elemento.id);
        ["aria-labelledby", "aria-describedby", "aria-controls", "for"].forEach((attributo) => {
          const valore = elemento.getAttribute(attributo);
          if (!valore) return;
          elemento.setAttribute(attributo, valore.split(/\s+/).map((id) => idNuovi.get(id) || id).join(" "));
        });
      });
      figlio.style.zIndex = String(60 + livello + 1);
      figlio.hidden = false;
      document.body.append(figlio);
      inizializzaModale(figlio, livello + 1, campo, selezione);
    }

    function inserisciFormula() {
      if (inserisci.disabled) return;
      const composta = formulaComposta();
      if (livello === 0) {
        formula.value = composta;
        istanza.hidden = true;
        formula.focus();
        formula.select();
        document.dispatchEvent(new Event("salva-formula-cella"));
        return;
      }
      const inserita = composta.slice(1);
      const valore = campoPadre.value;
      campoPadre.value = valore.slice(0, intervalloPadre.inizio) + inserita + valore.slice(intervalloPadre.fine);
      const posizione = intervalloPadre.inizio + inserita.length;
      campoPadre.setSelectionRange(posizione, posizione);
      campoPadre.dispatchEvent(new Event("input", { bubbles: true }));
      chiudi({ inizio: posizione, fine: posizione });
    }

    funzione.addEventListener("change", creaArgomenti);
    istanza.addEventListener("prepara-assistente-formula", creaArgomenti);
    istanza.addEventListener("chiudi-assistente-formula", chiudi);
    istanza.addEventListener("click", (evento) => {
      if (evento.target === istanza || evento.target.closest("[data-chiudi-assistente-formula]")) {
        chiudi();
        return;
      }
      if (evento.target.closest('[data-assistente-ruolo="inserisci"]')) inserisciFormula();
    });

    if (livello > 0) funzione.value = "SOMMA";
    if (prepara) creaArgomenti();
  }
}

// Quando la riga compare o sparisce il foglio si sposterebbe in su o in giù:
// si corregge lo scorrimento, così la tabella resta ferma sotto il mouse.
function mostra(visibile) {
  const barra = document.getElementById("barra-formula");
  if (barra.classList.contains("nascosta") === !visibile) return;
  const scrivania = document.getElementById("scrivania");
  const prima = scrivania.getBoundingClientRect().top;
  barra.classList.toggle("nascosta", !visibile);
  scrivania.scrollTop += scrivania.getBoundingClientRect().top - prima;
}

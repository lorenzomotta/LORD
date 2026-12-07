// Pulsante "Collega cella": scegli col mouse la cella da mostrare nel testo.

import { foglio, salvaCursore } from "./editor.js";
import { avvisa } from "./finestre.js";
import { collegaCalcoloAlCursore, collegaCellaAlCursore, inserisciDaFinestra } from "./riferimenti.js";

let cursoreTesto = null;
let attivo = false;

export function avviaCollegaCella() {
  const bottone = document.getElementById("btn-riferimento");
  let cursore = null;
  bottone.addEventListener("mousedown", () => {
    cursore = salvaCursore();
  });
  bottone.addEventListener("click", () => iniziaCollegaCella(cursore));

  document.addEventListener("mousedown", sceltaConMouse, true);
  document.addEventListener("keydown", (evento) => {
    if (attivo && evento.key === "Escape") chiudi();
  });
  document.getElementById("collega-annulla").addEventListener("click", chiudi);
  document.getElementById("collega-a-mano").addEventListener("click", () => {
    const cursore = cursoreTesto;
    chiudi();
    inserisciDaFinestra(cursore);
  });
}

function iniziaCollegaCella(cursore) {
  const tabelle = document.querySelectorAll("#foglio .blocco-tabella");
  const calcoli = document.querySelectorAll("#foglio .calcolo-testo[data-calcolo-id]");
  if (!tabelle.length && !calcoli.length) {
    avvisa("Prima inserisci una tabella o un campo formula.");
    return;
  }
  if (!cursoreNelTesto(cursore)) {
    avvisa("Prima clicca nel testo, nel punto dove vuoi far comparire il valore. Poi premi Collega cella.");
    return;
  }
  cursoreTesto = cursore;
  attivo = true;
  document.getElementById("collega-a-mano").hidden = !tabelle.length;
  document.body.classList.add("scegli-cella-collega");
  document.getElementById("avviso-collega").hidden = false;
}

function cursoreNelTesto(cursore) {
  if (!cursore) return false;
  const nodo = cursore.startContainer;
  const elemento = nodo.nodeType === Node.ELEMENT_NODE ? nodo : nodo.parentElement;
  if (!elemento || !foglio.contains(elemento)) return false;
  return !elemento.closest(".blocco-tabella, .blocco-immagine, .blocco-forma, .calcolo-testo, .riferimento");
}

function sceltaConMouse(evento) {
  if (!attivo || evento.button !== 0) return;
  if (evento.target.closest("#avviso-collega")) return;
  const td = evento.target.closest("td[data-cella]");
  const calcolo = evento.target.closest(".calcolo-testo[data-calcolo-id]");
  if ((!td && !calcolo) || !foglio.contains(td || calcolo)) {
    chiudi();
    return;
  }
  evento.preventDefault();
  evento.stopPropagation();
  const cursore = cursoreTesto;
  chiudi();
  if (!cursore || !document.contains(cursore.startContainer)) {
    avvisa("Il punto nel testo non c’è più. Clicca di nuovo nel testo e riprova.");
    return;
  }
  if (calcolo) {
    collegaCalcoloAlCursore(cursore, calcolo.dataset.calcoloId);
    return;
  }
  const id = td.closest(".blocco-tabella")?.dataset.id;
  if (!id) {
    avvisa("Non riesco a trovare la tabella di questa cella.");
    return;
  }
  collegaCellaAlCursore(cursore, id, td.dataset.cella);
}

function chiudi() {
  attivo = false;
  cursoreTesto = null;
  document.getElementById("collega-a-mano").hidden = false;
  document.body.classList.remove("scegli-cella-collega");
  document.getElementById("avviso-collega").hidden = true;
}

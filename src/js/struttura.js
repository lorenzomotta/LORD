// Segni di struttura come in Word: spazi, tabulazioni, ritorni a capo e punti di paragrafo.

let attivo = false;
let osservatore = null;

export function avviaStruttura() {
  const pulsante = document.getElementById("btn-struttura");
  if (!pulsante) return;

  pulsante.addEventListener("mousedown", (evento) => evento.preventDefault());
  pulsante.addEventListener("click", () => {
    attivo = !attivo;
    document.body.classList.toggle("mostra-struttura", attivo);
    pulsante.classList.toggle("premuto", attivo);
    pulsante.setAttribute("aria-pressed", String(attivo));
    if (attivo) applica();
    else rimuovi();
  });

  document.addEventListener("keydown", gestisciCancellaSegnoACapo, true);

  osservatore = new MutationObserver(() => {
    if (attivo) applica();
  });
  osservatore.observe(document.getElementById("app") || document.body, {
    childList: true,
    subtree: true,
    characterData: true,
  });
}

function radici() {
  return [document.getElementById("foglio"), document.getElementById("intestazione-foglio"), document.getElementById("pie-foglio")]
    .filter(Boolean);
}

function applica() {
  for (const radice of radici()) {
    marcaSpazi(radice);
    marcaACapo(radice);
  }
}

function marcaSpazi(radice) {
  const giro = document.createTreeWalker(radice, NodeFilter.SHOW_TEXT);
  const testi = [];
  while (giro.nextNode()) {
    const nodo = giro.currentNode;
    if (!/[ \u00a0]/.test(nodo.textContent)) continue;
    const elemento = nodo.parentElement;
    if (elemento?.closest(".segno-spazio, .tabulazione, script, style, input, textarea, select, button")) continue;
    testi.push(nodo);
  }

  testi.forEach((nodo) => {
    const testo = nodo.textContent;
    const frammento = document.createDocumentFragment();
    let normale = "";

    const scaricaNormale = () => {
      if (!normale) return;
      frammento.append(document.createTextNode(normale));
      normale = "";
    };

    for (const carattere of testo) {
      if (carattere === " " || carattere === "\u00a0") {
        scaricaNormale();
        const segno = document.createElement("span");
        segno.className = "segno-spazio";
        segno.dataset.nbsp = carattere === "\u00a0" ? "1" : "0";
        segno.textContent = carattere;
        frammento.append(segno);
      } else {
        normale += carattere;
      }
    }
    scaricaNormale();
    nodo.replaceWith(frammento);
  });
}

function marcaACapo(radice) {
  radice.querySelectorAll("br").forEach((br) => {
    const paragrafo = br.closest("p, div, h1, h2, h3, h4, li");
    if (paragrafo && paragrafo.children.length === 1 && paragrafo.textContent.trim() === "") return;
    if (br.previousSibling?.nodeType === Node.ELEMENT_NODE && br.previousSibling.classList.contains("segno-a-capo")) return;
    const segno = document.createElement("span");
    segno.className = "segno-a-capo";
    segno.contentEditable = "false";
    segno.setAttribute("aria-hidden", "true");
    br.before(segno);
  });
}

function rimuovi() {
  for (const radice of radici()) {
    radice.querySelectorAll(".segno-spazio").forEach((segno) => {
      segno.replaceWith(document.createTextNode(segno.dataset.nbsp === "1" ? "\u00a0" : " "));
    });
    radice.querySelectorAll(".segno-a-capo").forEach((segno) => segno.remove());
  }
}

function gestisciCancellaSegnoACapo(evento) {
  if (evento.key !== "Delete" && evento.key !== "Backspace") return;
  const selezione = window.getSelection();
  if (!selezione?.rangeCount || !selezione.isCollapsed) return;

  const range = selezione.getRangeAt(0);
  const origine = range.startContainer.nodeType === Node.ELEMENT_NODE
    ? range.startContainer
    : range.startContainer.parentElement;

  let segno = origine?.closest?.(".segno-a-capo") || null;

  if (!segno) {
    const rettangoliCursore = range.getClientRects();
    if (rettangoliCursore.length) {
      const cursore = rettangoliCursore[0];
      segno = [...document.querySelectorAll(".segno-a-capo")].find((elemento) => {
        const box = elemento.getBoundingClientRect();
        const vicinoX = cursore.left >= box.left - 8 && cursore.left <= box.right + 8;
        const vicinoY = cursore.top >= box.top - 4 && cursore.bottom <= box.bottom + 4;
        return vicinoX && vicinoY;
      }) || null;
    }
  }

  if (!segno) return;

  evento.preventDefault();
  evento.stopImmediatePropagation();

  const paragrafo = segno.parentNode;
  const precedente = segno.previousSibling;
  const br = segno.nextSibling?.nodeType === Node.ELEMENT_NODE && segno.nextSibling.tagName === "BR"
    ? segno.nextSibling
    : null;
  const successivo = br?.nextSibling;

  segno.remove();
  br?.remove();

  const nuovoRange = document.createRange();
  if (precedente && precedente.nodeType === Node.TEXT_NODE) {
    nuovoRange.setStart(precedente, precedente.textContent.length);
  } else if (precedente && precedente.nodeType === Node.ELEMENT_NODE) {
    nuovoRange.selectNodeContents(precedente);
    nuovoRange.collapse(false);
  } else if (successivo?.nodeType === Node.TEXT_NODE) {
    nuovoRange.setStart(successivo, 0);
  } else if (successivo?.nodeType === Node.ELEMENT_NODE) {
    nuovoRange.selectNodeContents(successivo);
    nuovoRange.collapse(true);
  } else if (paragrafo) {
    nuovoRange.setStart(paragrafo, paragrafo.childNodes.length);
    nuovoRange.collapse(true);
  }

  selezione.removeAllRanges();
  selezione.addRange(nuovoRange);
  document.dispatchEvent(new CustomEvent("relazione-modificata"));
}

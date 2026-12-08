// Finestre semplici per chiedere dati all'utente.

export function chiedi({ titolo, testo = "", campi = [], conferma = "Ok", controlla = null, inserimenti = null }) {
  return new Promise((resolve) => {
    const sfondo = document.createElement("div");
    sfondo.className = "finestra-sfondo";
    const form = document.createElement("form");
    form.className = "finestra";

    const h2 = document.createElement("h2");
    h2.textContent = titolo;
    form.append(h2);

    if (testo) {
      const p = document.createElement("p");
      p.textContent = testo;
      form.append(p);
    }

    for (const campo of campi) {
      const etichetta = document.createElement(campo.tipo === "caselle" ? "div" : "label");
      etichetta.className = "campo";
      etichetta.textContent = campo.etichetta;
      if (campo.tipo === "caselle") {
        const gruppo = document.createElement("div");
        gruppo.className = "caselle";
        for (const opzione of campo.opzioni) {
          const voce = document.createElement("label");
          const box = document.createElement("input");
          box.type = "checkbox";
          box.name = campo.nome;
          box.value = opzione.valore;
          box.checked = Boolean(opzione.scelto);
          voce.append(box, document.createTextNode(` ${opzione.testo}`));
          gruppo.append(voce);
        }
        etichetta.append(gruppo);
        form.append(etichetta);
        continue;
      }
      let controllo;
      if (campo.tipo === "select") {
        controllo = document.createElement("select");
        for (const opzione of campo.opzioni) {
          const voce = document.createElement("option");
          voce.value = opzione.valore;
          voce.textContent = opzione.testo;
          controllo.append(voce);
        }
      } else if (campo.tipo === "area") {
        controllo = document.createElement("textarea");
        controllo.rows = 4;
      } else {
        controllo = document.createElement("input");
        controllo.type = campo.tipo || "text";
      }
      controllo.name = campo.nome;
      controllo.value = campo.valore ?? "";
      if (campo.min != null) controllo.min = campo.min;
      if (campo.max != null) controllo.max = campo.max;
      etichetta.append(controllo);
      form.append(etichetta);
    }

    if (inserimenti?.voci?.length && inserimenti.campo) {
      const inputFormula = form.elements[inserimenti.campo];
      const voci = inserimenti.voci.filter((voce) => voce.nome && voce.mostra);
      let reale = inputFormula?.value ?? "";
      let silenzioso = false;
      if (inputFormula && voci.length) {
        inputFormula.dataset.reale = reale;
        silenzioso = true;
        inputFormula.value = formulaVisibile(reale, voci);
        silenzioso = false;
        inputFormula.addEventListener("input", () => {
          if (silenzioso) return;
          const visibile = inputFormula.value;
          const atteso = formulaVisibile(reale, voci);
          if (visibile === atteso) return;
          reale = applicaModificaFormula(reale, atteso, visibile, voci);
          inputFormula.dataset.reale = reale;
        });
      }

      const blocco = document.createElement("div");
      blocco.className = "inserimenti-formula";
      const spiegazione = document.createElement("p");
      spiegazione.textContent = inserimenti.testo || "Clicca un nome per metterlo nella formula.";
      const lista = document.createElement("div");
      lista.className = "inserimenti-voci";
      for (const voce of inserimenti.voci) {
        const bottone = document.createElement("button");
        bottone.type = "button";
        bottone.textContent = voce.dettaglio ? `${voce.nome} = ${voce.dettaglio}` : voce.nome;
        bottone.title = voce.titolo ? `${voce.nome}: ${voce.titolo}` : `Inserisci ${voce.nome} nella formula`;
        bottone.addEventListener("mousedown", (evento) => evento.preventDefault());
        bottone.addEventListener("click", () => {
          const input = form.elements[inserimenti.campo];
          if (!input) return;
          const esempio = inserimenti.esempio || "";
          const realeOra = input.dataset.reale ?? input.value;
          const pezzo = voce.mostra ? voce.nome : (voce.inserisci || voce.nome);
          let cursoreReale = pezzo.length;
          if (!realeOra.trim() || (esempio && (realeOra.trim() === esempio || input.value.trim() === esempio))) {
            reale = pezzo;
          } else if (voce.mostra) {
            const inizio = indiceReale(reale, voci, input.selectionStart ?? input.value.length, "inizio");
            const fine = indiceReale(reale, voci, input.selectionEnd ?? input.value.length, "fine");
            reale = reale.slice(0, inizio) + pezzo + reale.slice(fine);
            cursoreReale = inizio + pezzo.length;
          } else {
            const inizio = input.selectionStart ?? input.value.length;
            const fine = input.selectionEnd ?? input.value.length;
            const attuale = input.value;
            input.value = attuale.slice(0, inizio) + pezzo + attuale.slice(fine);
            input.setSelectionRange(inizio + pezzo.length, inizio + pezzo.length);
            input.focus({ preventScroll: true });
            return;
          }
          silenzioso = true;
          input.dataset.reale = reale;
          input.value = formulaVisibile(reale, voci);
          const cursore = formulaVisibile(reale.slice(0, cursoreReale), voci).length;
          input.setSelectionRange(cursore, cursore);
          silenzioso = false;
          input.focus({ preventScroll: true });
        });
        lista.append(bottone);
      }
      blocco.append(spiegazione, lista);
      form.append(blocco);
    }

    const errore = document.createElement("div");
    errore.className = "errore-finestra";
    form.append(errore);

    const azioni = document.createElement("div");
    azioni.className = "finestra-azioni";
    const annulla = document.createElement("button");
    annulla.type = "button";
    annulla.textContent = "Annulla";
    const ok = document.createElement("button");
    ok.type = "submit";
    ok.className = "primario";
    ok.textContent = conferma;
    azioni.append(annulla, ok);
    form.append(azioni);
    sfondo.append(form);
    document.body.append(sfondo);

      const primo = form.querySelector("input, select, textarea");
    if (primo) primo.focus({ preventScroll: true });

    function chiudi(valore) {
      sfondo.remove();
      resolve(valore);
    }

    annulla.addEventListener("click", () => chiudi(null));
    sfondo.addEventListener("mousedown", (evento) => {
      if (evento.target === sfondo) chiudi(null);
    });
    form.addEventListener("keydown", (evento) => {
      if (evento.key === "Escape") {
        evento.preventDefault();
        chiudi(null);
      }
    });
    form.addEventListener("submit", (evento) => {
      evento.preventDefault();
      const inputFormula = inserimenti?.campo ? form.elements[inserimenti.campo] : null;
      const visibile = inputFormula?.dataset.reale != null ? inputFormula.value : null;
      if (inputFormula?.dataset.reale != null) inputFormula.value = inputFormula.dataset.reale;
      const dati = {};
      for (const campo of campi) {
        if (campo.tipo === "caselle") {
          dati[campo.nome] = [...form.querySelectorAll(`input[name="${campo.nome}"]:checked`)].map((el) => el.value);
        } else {
          dati[campo.nome] = form.elements[campo.nome].value;
        }
      }
      if (controlla) {
        const messaggio = controlla(dati);
        if (messaggio) {
          if (visibile != null && inputFormula) inputFormula.value = visibile;
          errore.textContent = messaggio;
          return;
        }
      }
      chiudi(campi.length ? dati : true);
    });
  });
}

function vociFormula(voci) {
  return (voci || [])
    .filter((voce) => voce.nome && voce.mostra)
    .sort((a, b) => b.nome.length - a.nome.length);
}

function segmentiFormula(reale, voci) {
  const nomi = vociFormula(voci);
  const parti = [];
  let indice = 0;
  const testo = String(reale ?? "");
  while (indice < testo.length) {
    const trovato = nomi.find((voce) => {
      if (!testo.startsWith(voce.nome, indice)) return false;
      const prima = indice > 0 ? testo[indice - 1] : "";
      const dopo = testo[indice + voce.nome.length] || "";
      return !/[A-Za-z0-9_]/.test(prima) && !/[A-Za-z0-9_]/.test(dopo);
    });
    if (trovato) {
      parti.push({ tipo: "riferimento", nome: trovato.nome, mostra: trovato.mostra });
      indice += trovato.nome.length;
      continue;
    }
    const ultimo = parti[parti.length - 1];
    if (ultimo?.tipo === "testo") ultimo.testo += testo[indice];
    else parti.push({ tipo: "testo", testo: testo[indice] });
    indice += 1;
  }
  return parti;
}

export function formulaConValori(reale, voci) {
  return formulaVisibile(reale, voci);
}

function formulaVisibile(reale, voci) {
  return segmentiFormula(reale, voci).map((parte) => (parte.tipo === "riferimento" ? parte.mostra : parte.testo)).join("");
}

function indiceReale(reale, voci, posizione, bordo) {
  let visibile = 0;
  let realePos = 0;
  for (const parte of segmentiFormula(reale, voci)) {
    const visLen = parte.tipo === "riferimento" ? parte.mostra.length : parte.testo.length;
    const realLen = parte.tipo === "riferimento" ? parte.nome.length : parte.testo.length;
    if (posizione < visibile + visLen) {
      if (parte.tipo !== "riferimento") return realePos + (posizione - visibile);
      if (posizione === visibile) return realePos;
      return bordo === "fine" ? realePos + realLen : realePos;
    }
    visibile += visLen;
    realePos += realLen;
  }
  return realePos;
}

function applicaModificaFormula(reale, atteso, visibile, voci) {
  let pre = 0;
  while (pre < atteso.length && pre < visibile.length && atteso[pre] === visibile[pre]) pre += 1;
  let suf = 0;
  while (
    suf < atteso.length - pre &&
    suf < visibile.length - pre &&
    atteso[atteso.length - 1 - suf] === visibile[visibile.length - 1 - suf]
  ) suf += 1;
  const inizio = indiceReale(reale, voci, pre, "inizio");
  const fine = indiceReale(reale, voci, atteso.length - suf, "fine");
  return reale.slice(0, inizio) + visibile.slice(pre, visibile.length - suf) + reale.slice(fine);
}

export function avvisa(testo) {
  return chiedi({ titolo: "Attenzione", testo, conferma: "Ho capito" });
}

export function conferma(testo) {
  return chiedi({ titolo: "Conferma", testo, conferma: "Sì" });
}

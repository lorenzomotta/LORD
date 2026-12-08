// Salva e apre i file. Dentro Tauri usa la finestra di Windows.
// Nel browser, per le prove, scarica il file.

function dentroTauri() {
  return Boolean(window.__TAURI_INTERNALS__ || window.__TAURI__);
}

function scarica(nome, byte, mime) {
  const blob = new Blob([byte], { type: mime });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = nome;
  link.click();
  URL.revokeObjectURL(link.href);
}

export async function salvaByte(nome, estensione, nomeFiltro, byte, mime) {
  if (dentroTauri()) {
    const { invoke } = await import("@tauri-apps/api/core");
    return invoke("salva_file", {
      nome,
      nomeFiltro,
      estensione,
      byte: Array.from(byte),
    });
  }
  scarica(nome, byte, mime);
  return true;
}

// Come salvaByte, ma restituisce il percorso scelto. Null se l'utente annulla.
export async function salvaByteConPercorso(nome, estensione, nomeFiltro, byte, mime) {
  if (dentroTauri()) {
    const { invoke } = await import("@tauri-apps/api/core");
    try {
      return await invoke("salva_file_con_percorso", {
        nome,
        nomeFiltro,
        estensione,
        byte: Array.from(byte),
      });
    } catch {
      const ok = await invoke("salva_file", {
        nome,
        nomeFiltro,
        estensione,
        byte: Array.from(byte),
      });
      return ok ? "" : null;
    }
  }
  scarica(nome, byte, mime);
  return "";
}

export async function scriviTestoPercorso(percorso, testo) {
  if (!percorso || !dentroTauri()) return false;
  try {
    const { invoke } = await import("@tauri-apps/api/core");
    await invoke("scrivi_testo", { percorso, testo });
    return true;
  } catch {
    return false;
  }
}

export async function leggiTestoPercorso(percorso) {
  if (!percorso || !dentroTauri()) return null;
  try {
    const { invoke } = await import("@tauri-apps/api/core");
    return await invoke("leggi_testo", { percorso });
  } catch {
    return null;
  }
}

export async function apriTestoConPercorso(nomeFiltro, estensioni) {
  const lista = Array.isArray(estensioni) ? estensioni : [estensioni];
  if (dentroTauri()) {
    const { invoke } = await import("@tauri-apps/api/core");
    try {
      return await invoke("apri_file_con_percorso", { nomeFiltro, estensioni: lista });
    } catch {
      const testo = await invoke("apri_file", { nomeFiltro, estensioni: lista });
      if (!testo) return null;
      return { percorso: "", nome: "", testo };
    }
  }

  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = `${lista.map((estensione) => `.${estensione}`).join(",")},application/json`;
    input.addEventListener("change", () => {
      const file = input.files?.[0];
      if (!file) {
        resolve(null);
        return;
      }
      const lettore = new FileReader();
      lettore.onload = () => resolve({ percorso: "", nome: file.name, testo: String(lettore.result) });
      lettore.onerror = () => resolve(null);
      lettore.readAsText(file);
    });
    input.click();
  });
}

export async function apriTesto(nomeFiltro, estensioni) {
  const lista = Array.isArray(estensioni) ? estensioni : [estensioni];
  if (dentroTauri()) {
    const { invoke } = await import("@tauri-apps/api/core");
    return invoke("apri_file", { nomeFiltro, estensioni: lista });
  }

  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = `${lista.map((estensione) => `.${estensione}`).join(",")},application/json`;
    input.addEventListener("change", () => {
      const file = input.files?.[0];
      if (!file) {
        resolve(null);
        return;
      }
      const lettore = new FileReader();
      lettore.onload = () => resolve(String(lettore.result));
      lettore.onerror = () => resolve(null);
      lettore.readAsText(file);
    });
    input.click();
  });
}

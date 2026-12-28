// Fondos de la pantalla de proyección: las fotos que trae la app (1 a 11), las que se agregan a mano en esta PC ("p:…")
// y el liso azul y negro (0). Las propias se guardan solo aquí (IndexedDB): nunca salen de la PC.
import { backendIndexedDB } from "../biblias.js";

export const N_FONDOS = 11, LISO = 0;

// Lo guardado puede ser de una foto propia que ya se quitó, o de una versión vieja: entonces, la primera.
export const fondoValido = (f, propios) => f === LISO || (Number.isInteger(f) && f >= 1 && f <= N_FONDOS) || propios.includes(f) ? f : 1;

// «Cambiar con cada pasaje» recorre las de la app y después las propias. El liso no entra en la rueda.
export function siguienteFondo(f, propios) {
  const todos = [...Array.from({ length: N_FONDOS }, (_, i) => i + 1), ...propios];
  return todos[(todos.indexOf(f) + 1) % todos.length];
}

export function crearFondos(backend = backendIndexedDB("uc-fondos")) {
  return {
    ids: async () => (await backend.keys()).map(String).filter(k => k.startsWith("p:")).sort(),
    leer: id => backend.get(id),
    quitar: id => backend.del(id),
    async agregar(blob) {
      const id = `p:${Date.now().toString(36).padStart(9, "0")}${Math.random().toString(36).slice(2, 6)}`;
      await backend.put(id, blob);
      return id;
    },
  };
}

// Una foto del celular puede pesar 10 MB: se recorta a la forma de la pantalla y se guarda a 1920×1080.
export async function prepararFoto(archivo) {
  const img = await createImageBitmap(archivo);
  const k = Math.max(1920 / img.width, 1080 / img.height), w = img.width * k, h = img.height * k;
  const c = document.createElement("canvas");
  c.width = 1920; c.height = 1080;
  const x = c.getContext("2d");
  x.imageSmoothingQuality = "high";
  x.drawImage(img, (1920 - w) / 2, (1080 - h) / 2, w, h);
  img.close();
  return new Promise((ok, mal) => c.toBlob(b => b ? ok(b) : mal(new Error("No se pudo convertir la foto")), "image/jpeg", .88));
}

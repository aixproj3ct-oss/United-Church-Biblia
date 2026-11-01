// Clave de la cuenta de ntfy (plan pagado): con ella los mensajes cuentan para la cuenta y no para el límite gratis
// de la conexión a internet. Cada aparato guarda la suya; no viaja en la copia de respaldo ni en el código de la app.
const CLAVE = "uc-ntfy-clave";

// Las claves de ntfy empiezan con "tk_" seguido de letras y números. Devuelve la clave limpia o "" si no lo parece.
export function normalizarClave(c) {
  const t = typeof c === "string" ? c.trim() : "";
  return /^tk_[A-Za-z0-9]{10,60}$/.test(t) ? t : "";
}

export function leerClave() {
  try { return normalizarClave(localStorage.getItem(CLAVE)); } catch { return ""; }
}

// Guarda la clave (o la borra con ""). Devuelve si se pudo guardar.
export function guardarClave(c) {
  try {
    if (c) localStorage.setItem(CLAVE, c); else localStorage.removeItem(CLAVE);
    return true;
  } catch { return false; }
}

// Para mostrarla sin descubrirla: "tk_…a1b2".
export const claveOculta = c => (c ? `tk_…${c.slice(-4)}` : "");

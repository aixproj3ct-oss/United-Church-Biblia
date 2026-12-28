// Reglas del canal propio, sin nada de Cloudflare para poder probarlas con `npm test`.
export const HISTORIAL_MS = 12 * 60 * 60 * 1000; // lo que se guarda: igual que pide la app (since=12h)
export const MAX_BYTES = 4096;                   // tope de un mensaje: la app ya arma los suyos para caber aquí
export const MAX_MENSAJES = 1000;                // tope guardado por tema
export const MAX_POR_MINUTO = 200;               // tope por tema: un bosquejo largo se parte en decenas de trozos
export const MAX_ESCUCHAS = 50;                  // conexiones abiertas a la vez por tema

// Solo existen dos clases de tema: el de la pantalla (uc-proy-<código>) y el del teléfono (uc-bosq-<16 hexadecimales>).
const TEMA = /^(uc-proy-[2-9a-hjkmnp-z]{8}|uc-bosq-[0-9a-f]{16})$/;
export const temaValido = t => typeof t === "string" && TEMA.test(t);

// Devuelve {tema, accion} o null. Acciones: publicar (POST /tema), recientes (GET /tema/recientes), escuchar (GET /tema/ws).
export function ruta(metodo, camino) {
  const [tema, sub, ...resto] = camino.replace(/^\//, "").split("/");
  if (!temaValido(tema) || resto.length) return null;
  if (metodo === "POST" && sub === undefined) return { tema, accion: "publicar" };
  if (metodo === "GET" && sub === "recientes") return { tema, accion: "recientes" };
  if (metodo === "GET" && sub === "ws") return { tema, accion: "escuchar" };
  return null;
}

// Un navegador siempre dice de qué página viene. Se aceptan solo las de la lista (separadas por coma).
export const origenPermitido = (origen, lista) => !!origen && String(lista ?? "").split(",").map(x => x.trim()).includes(origen);

// Un mensaje es un objeto JSON de hasta MAX_BYTES. Devuelve null si sirve, o el código HTTP del rechazo.
export function revisarMensaje(texto) {
  if (typeof texto !== "string" || !texto) return 400;
  if (new TextEncoder().encode(texto).length > MAX_BYTES) return 413;
  try { const m = JSON.parse(texto); return m && typeof m === "object" && !Array.isArray(m) ? null : 400; } catch { return 400; }
}

// Canal en tiempo real entre la tablet y la pantalla, por nuestro propio servicio (carpeta canal/, en Cloudflare).
// Hasta diciembre de 2026 iba por ntfy.sh, que dejó de aceptar envíos hechos desde páginas web.
// fetch, WebSocket y el reloj se inyectan para probar sin red ni esperar.
import { leer as leerMensaje } from "./mensajes.js";

// Dirección del canal. Si cambia, hay que cambiarla también en connect-src de index.html y proyeccion.html (lo cuida una prueba).
export const BASE = "https://united-church-canal.yo-soy-republicano.workers.dev";

const ESPERAS = [1000, 2000, 5000, 10000]; // espera creciente entre reconexiones (la última es el tope)

// Error de publicar: tipo "red" (no hubo conexión o no respondió a tiempo) o "rechazo" (el canal contestó con un código de error).
export function errorCanal(tipo, mensaje, codigo) {
  const e = new Error(mensaje);
  e.tipo = tipo;
  if (codigo !== undefined) e.codigo = codigo;
  return e;
}

// Señal que se cancela sola pasado el plazo. Con reloj propio (pruebas) se usa AbortController.
function senalConLimite(ms, st, ct, propio) {
  if (!propio && globalThis.AbortSignal?.timeout) return { signal: AbortSignal.timeout(ms), fin() {} };
  const c = new AbortController();
  const id = st(() => c.abort(), ms);
  return { signal: c.signal, fin: () => ct(id) };
}

// `leer` convierte el texto de cada mensaje en un mensaje válido (o null): el tema de la pantalla usa el de mensajes.js
// y el del teléfono usa otro, así cada tema tiene su propio formato sin tocar el de la pantalla.
export function crearCanal(tema, { leer = leerMensaje, fetch: f, WebSocket: WS, base = BASE, setTimeout: stp, clearTimeout: ctp, ahora = () => Date.now(),
  plazo = 8000, esperas = ESPERAS, silencio = 40000, revision = 5000, latido = 15000 } = {}) {
  const url = `${base}/${tema}`;
  const propio = !!(stp || ctp);
  const st = stp ?? ((...a) => globalThis.setTimeout(...a));
  const ct = ctp ?? (id => globalThis.clearTimeout(id));
  let despertar = null; // reabre ya la escucha si está esperando para reintentar
  const pedir = (...a) => (f ?? globalThis.fetch)(...a);

  async function recientesConEstado(de) {
    const lim = senalConLimite(plazo, st, ct, propio);
    try {
      const r = await pedir(`${url}/recientes`, { signal: lim.signal });
      if (!r.ok) return { mensajes: [], ok: false };
      const ms = (await r.json()).mensajes.map(leer).filter(m => m && m.de === de);
      return { mensajes: ms.sort((x, y) => x.t - y.t), ok: true };
    } catch { return { mensajes: [], ok: false }; }
    finally { lim.fin(); }
  }

  return {
    async publicar(msg) {
      const lim = senalConLimite(plazo, st, ct, propio);
      let r;
      try { r = await pedir(url, { method: "POST", body: JSON.stringify(msg), signal: lim.signal }); }
      catch { throw errorCanal("red", "Sin red o el canal no respondió"); }
      finally { lim.fin(); }
      if (!r.ok) throw errorCanal("rechazo", "canal " + r.status, r.status);
      despertar?.(); // si se pudo publicar, el servicio está: no hay por qué esperar para volver a escuchar
    },
    // alEstado(true/false): hay o no conexión. alReconectar(): se reabrió tras una caída (conviene pedir lo reciente otra vez).
    // Si la conexión se cierra o pasan `silencio` ms sin señal de vida, se reabre con espera creciente.
    // Cada `latido` ms se manda "ping"; el canal contesta "pong", y eso cuenta como señal de vida.
    escuchar(alRecibir, alEstado = () => {}, alReconectar = () => {}) {
      let ws = null, cerrado = false, intentos = 0, caida = false, vida = ahora(), ping = ahora(), reabrir = null, vigia = null;

      function abrir() {
        const mio = new (WS ?? globalThis.WebSocket)(`${url.replace(/^http/, "ws")}/ws`);
        ws = mio; vida = ping = ahora();
        const vigente = () => !cerrado && ws === mio;
        mio.onopen = () => {
          if (!vigente()) return;
          vida = ahora(); intentos = 0; alEstado(true);
          if (caida) { caida = false; alReconectar(); }
        };
        mio.onclose = () => { // también llega cuando no se pudo abrir (después de onerror)
          if (!vigente()) return;
          alEstado(false); caida = true;
          reabrirConEspera();
        };
        mio.onmessage = ev => {
          if (!vigente()) return;
          vida = ahora(); // cualquier cosa que llegue es señal de vida
          if (ev.data === "pong") return;
          const m = leer(ev.data);
          if (m) alRecibir(m);
        };
      }
      function reabrirConEspera() {
        ws = null;
        const espera = esperas[Math.min(intentos, esperas.length - 1)];
        intentos++;
        ct(reabrir);
        reabrir = st(() => { reabrir = null; if (!cerrado) abrir(); }, espera);
      }
      function revisar() {
        if (cerrado) return;
        if (ws && ahora() - vida > silencio) {
          const viejo = ws;
          alEstado(false); caida = true;
          abrir();
          viejo.close();
        } else if (ws?.readyState === 1 && ahora() - ping >= latido) {
          ping = ahora();
          try { ws.send("ping"); } catch { /* se está cerrando: onclose la reabre */ }
        }
        vigia = st(revisar, revision);
      }

      abrir();
      vigia = st(revisar, revision);
      const mia = despertar = () => { if (!cerrado && reabrir !== null) { ct(reabrir); reabrir = null; abrir(); } };
      return () => { cerrado = true; if (despertar === mia) despertar = null; ct(reabrir); ct(vigia); ws?.close(); };
    },
    // Mensajes válidos de un origen en las últimas 12 h, ordenados por t, y si se pudo pedir (ok:false = sin red o el canal falló).
    recientesConEstado,
    // Igual, pero sin distinguir fallo de "no hay nada" (vacío si no hay red).
    async recientes(de) { return (await recientesConEstado(de)).mensajes; },
    async ultimo(de) { return (await this.recientes(de)).at(-1) ?? null; },
  };
}

// Pide lo reciente hasta lograrlo, esperando `espera` ms entre intentos (la PC puede arrancar antes que la red).
// alFallo(true/false) informa cada intento. Devuelve los mensajes, o null si `vigente()` dejó de ser verdad.
export async function recientesHastaLograr(canal, de, { espera = 10000, setTimeout: st = (...a) => globalThis.setTimeout(...a),
  alFallo = () => {}, vigente = () => true } = {}) {
  for (;;) {
    const { mensajes, ok } = await canal.recientesConEstado(de);
    if (!vigente()) return null;
    alFallo(!ok);
    if (ok) return mensajes;
    await new Promise(r => st(r, espera));
    if (!vigente()) return null;
  }
}

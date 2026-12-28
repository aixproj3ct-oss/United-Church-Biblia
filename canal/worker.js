// Canal propio de United Church: lleva los mensajes de la tablet a la pantalla de proyección (y del teléfono a la tablet).
// Cada tema (código) es un Durable Object: guarda 12 h de mensajes y los reparte por WebSocket a quien escucha.
// Con hibernación, una pantalla abierta todo el día sin mensajes no gasta tiempo de cómputo.
import { DurableObject } from "cloudflare:workers";
import { HISTORIAL_MS, MAX_MENSAJES, MAX_POR_MINUTO, MAX_ESCUCHAS, ruta, origenPermitido, revisarMensaje } from "./reglas.js";

const json = (cuerpo, status = 200) => Response.json(cuerpo, { status, headers: { "Cache-Control": "no-store" } });

export class Tema extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    // "ping" se contesta solo, sin despertar al objeto: es la señal de vida que espera la app.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
  }
  #sql(...a) {
    // Tras vaciarse, el almacén queda sin tabla: se crea al usarla.
    this.ctx.storage.sql.exec("CREATE TABLE IF NOT EXISTS mensajes (id INTEGER PRIMARY KEY AUTOINCREMENT, hora INTEGER NOT NULL, texto TEXT NOT NULL)");
    return this.ctx.storage.sql.exec(...a);
  }

  async publicar(texto) {
    const hora = Date.now();
    const { n } = this.#sql("SELECT COUNT(*) AS n FROM mensajes WHERE hora > ?", hora - 60000).one();
    if (n >= MAX_POR_MINUTO) return { status: 429 };
    this.#sql("INSERT INTO mensajes (hora, texto) VALUES (?, ?)", hora, texto);
    this.#sql("DELETE FROM mensajes WHERE id <= (SELECT MAX(id) FROM mensajes) - ?", MAX_MENSAJES);
    if (await this.ctx.storage.getAlarm() === null) await this.ctx.storage.setAlarm(hora + HISTORIAL_MS);
    let escuchan = 0;
    for (const ws of this.ctx.getWebSockets()) {
      try { ws.send(texto); escuchan++; } catch { /* esa conexión ya se cerró */ }
    }
    return { status: 200, escuchan };
  }

  recientes() {
    return this.#sql("SELECT texto FROM mensajes WHERE hora > ? ORDER BY id", Date.now() - HISTORIAL_MS).toArray().map(f => f.texto);
  }

  // Borra lo que ya cumplió 12 h; si no queda nada, no deja rastro del tema.
  async alarm() {
    this.#sql("DELETE FROM mensajes WHERE hora <= ?", Date.now() - HISTORIAL_MS);
    const { viejo } = this.#sql("SELECT MIN(hora) AS viejo FROM mensajes").one();
    if (viejo === null) await this.ctx.storage.deleteAll();
    else await this.ctx.storage.setAlarm(viejo + HISTORIAL_MS);
  }

  // La conexión para escuchar llega como petición normal (Upgrade: websocket).
  fetch() {
    if (this.ctx.getWebSockets().length >= MAX_ESCUCHAS) return json({ error: "demasiadas_conexiones" }, 429);
    const [cliente, servidor] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(servidor);
    return new Response(null, { status: 101, webSocket: cliente });
  }
  webSocketMessage() { /* por aquí solo se escucha: publicar va por POST */ }
  webSocketClose(ws, codigo) { try { ws.close(codigo === 1005 || codigo === 1006 ? 1000 : codigo); } catch { /* ya cerrada */ } }
  webSocketError() { /* el cierre lo limpia Cloudflare */ }
}

async function atender(req, env) {
  const url = new URL(req.url);
  if (req.method === "GET" && url.pathname === "/salud") return json({ ok: true });
  const r = ruta(req.method, url.pathname);
  if (!r) return json({ error: "no_existe" }, 404);
  if (!origenPermitido(req.headers.get("Origin"), env.ORIGENES)) return json({ error: "origen" }, 403);
  if (env.LIMITE && !(await env.LIMITE.limit({ key: req.headers.get("CF-Connecting-IP") ?? "local" })).success) return json({ error: "limite" }, 429);

  const tema = env.TEMAS.get(env.TEMAS.idFromName(r.tema));
  if (r.accion === "recientes") return json({ mensajes: await tema.recientes() });
  if (r.accion === "escuchar") {
    if (req.headers.get("Upgrade") !== "websocket") return json({ error: "falta_websocket" }, 426);
    return tema.fetch(req);
  }
  const texto = await req.text();
  const malo = revisarMensaje(texto);
  if (malo) return json({ error: malo === 413 ? "muy_largo" : "mensaje" }, malo);
  const { status, escuchan } = await tema.publicar(texto);
  return status === 200 ? json({ ok: true, escuchan }) : json({ error: "limite" }, status);
}

export default {
  async fetch(req, env) {
    let res;
    if (req.method === "OPTIONS") res = new Response(null, { status: 204 });
    else {
      try { res = await atender(req, env); }
      catch (e) { console.error("Canal:", e); res = json({ error: "interno" }, 500); }
    }
    if (res.status === 101) return res;
    // Las cabeceras CORS van siempre, también en los errores: así la app puede leer el código y decir qué pasó.
    res = new Response(res.body, res);
    res.headers.set("Access-Control-Allow-Origin", "*");
    res.headers.set("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    res.headers.set("Access-Control-Allow-Headers", "Content-Type");
    res.headers.set("Access-Control-Max-Age", "86400");
    return res;
  },
};

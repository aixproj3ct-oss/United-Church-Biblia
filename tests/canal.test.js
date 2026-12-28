import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { crearCanal, BASE } from "../src/proyeccion/canal.js";
import { msgPasaje, msgEspera, msgEstado } from "../src/proyeccion/mensajes.js";

const fetchFalso = (respuesta = { ok: true, status: 200 }) => {
  const llamadas = [];
  const f = async (url, opc = {}) => {
    llamadas.push({ url, method: opc.method || "GET", body: opc.body });
    if (respuesta instanceof Error) throw respuesta;
    return { ok: respuesta.ok, status: respuesta.status, json: async () => ({ mensajes: respuesta.mensajes ?? [] }) };
  };
  return { f, llamadas };
};

class WSFalso {
  static ultimo = null;
  constructor(url) { this.url = url; this.cerrado = false; WSFalso.ultimo = this; }
  close() { this.cerrado = true; }
}

test("publicar hace POST al tema", async () => {
  const { f, llamadas } = fetchFalso();
  const m = msgEspera(3);
  await crearCanal("uc-proy-abc", { fetch: f }).publicar(m);
  assert.equal(llamadas[0].url, `${BASE}/uc-proy-abc`);
  assert.equal(llamadas[0].method, "POST");
  assert.deepEqual(JSON.parse(llamadas[0].body), m);
});

test("publicar lanza si el canal responde error", async () => {
  const { f } = fetchFalso({ ok: false, status: 429 });
  await assert.rejects(crearCanal("t", { fetch: f }).publicar(msgEspera(1)), /canal 429/);
});

test("escuchar entrega solo mensajes válidos (Review Focus 3)", () => {
  const recibidos = [], estados = [];
  const cerrar = crearCanal("uc-proy-abc", { WebSocket: WSFalso }).escuchar(m => recibidos.push(m), c => estados.push(c));
  const es = WSFalso.ultimo;
  assert.equal(es.url, `${BASE.replace("https", "wss")}/uc-proy-abc/ws`);
  es.onopen();
  for (const data of [JSON.stringify(msgEspera(1)), "{roto", "pong", "no es json", '{"v":2}']) es.onmessage({ data });
  assert.deepEqual(recibidos, [msgEspera(1)]);
  assert.deepEqual(estados, [true]);
  cerrar();
  assert.equal(es.cerrado, true);
});

test("ultimo devuelve el último de la tablet aunque haya uno de pantalla después (Review Focus 1)", async () => {
  const lineas = [msgPasaje({ codigo: "JHN.3.16", sigla: "TLA", completo: false }, 10), msgPasaje({ codigo: "PSA.23", sigla: "TLA", completo: true }, 20),
    msgEstado({ codigo: "PSA.23", partes: 1, parte: 0 }, 30)].map(m => JSON.stringify(m));
  const { f, llamadas } = fetchFalso({ ok: true, status: 200, mensajes: lineas });
  const canal = crearCanal("uc-proy-abc", { fetch: f });
  assert.equal((await canal.ultimo("tablet")).t, 20);
  assert.equal((await canal.ultimo("pantalla")).t, 30);
  assert.equal(llamadas[0].url, `${BASE}/uc-proy-abc/recientes`);
});

test("ultimo da null sin red", async () => {
  const { f } = fetchFalso(new Error("sin red"));
  assert.equal(await crearCanal("t", { fetch: f }).ultimo("tablet"), null);
});

test("recientes devuelve los válidos de un origen en orden de t (para reconstruir el estado al recargar)", async () => {
  const ms = [msgPasaje({ codigo: "PSA.119", sigla: "TLA", completo: true }, 10), { v: 1, de: "tablet", tipo: "parte", parte: 3, t: 30 },
    msgEstado({ codigo: "PSA.119", partes: 9, parte: 3 }, 31), { v: 1, de: "tablet", tipo: "parte", parte: 2, t: 20 }];
  const { f } = fetchFalso({ ok: true, status: 200, mensajes: ms.map(m => JSON.stringify(m)) });
  assert.deepEqual((await crearCanal("t", { fetch: f }).recientes("tablet")).map(m => m.t), [10, 20, 30]);
});

test("las dos páginas permiten conectarse al canal (https y wss) y a nada más", () => {
  for (const h of ["index.html", "proyeccion.html"]) {
    const csp = readFileSync(new URL(`../${h}`, import.meta.url), "utf8").match(/connect-src ([^;]+);/)[1];
    assert.equal(csp, `${BASE} ${BASE.replace("https", "wss")}`, h);
  }
});

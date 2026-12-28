import { test } from "node:test";
import assert from "node:assert/strict";
import { ruta, temaValido, origenPermitido, revisarMensaje, MAX_BYTES } from "../canal/reglas.js";
import { temaDe, generarCodigo } from "../src/proyeccion/mensajes.js";
import { temaTelefono } from "../src/bosquejo/cifrado.js";

test("el canal acepta los temas que arma la app y ningún otro", async () => {
  for (let i = 0; i < 200; i++) assert.ok(temaValido(temaDe(generarCodigo())));
  assert.ok(temaValido(await temaTelefono("UC-ABCD-2345")));
  for (const t of ["", "uc-proy-", "uc-proy-abc", "uc-proy-abcd23451", "otro", "uc-bosq-xyz", "UC-PROY-ABCD2345", null]) assert.ok(!temaValido(t), String(t));
});

test("rutas: publicar, recientes y escuchar; lo demás no existe", () => {
  const t = "uc-proy-abcd2345";
  assert.deepEqual(ruta("POST", `/${t}`), { tema: t, accion: "publicar" });
  assert.deepEqual(ruta("GET", `/${t}/recientes`), { tema: t, accion: "recientes" });
  assert.deepEqual(ruta("GET", `/${t}/ws`), { tema: t, accion: "escuchar" });
  for (const [m, c] of [["GET", `/${t}`], ["DELETE", `/${t}`], ["POST", `/${t}/ws`], ["GET", `/${t}/ws/x`], ["GET", "/"], ["POST", "/otro"]]) assert.equal(ruta(m, c), null, m + c);
});

test("origen: solo las páginas de la lista", () => {
  const l = "https://a.github.io, http://localhost:8080";
  assert.ok(origenPermitido("https://a.github.io", l) && origenPermitido("http://localhost:8080", l));
  for (const o of [null, "", "null", "https://b.github.io", "https://a.github.io.malo.com"]) assert.ok(!origenPermitido(o, l), String(o));
  assert.ok(!origenPermitido("https://a.github.io", undefined));
});

test("mensaje: objeto JSON de hasta 4096 bytes (cuenta bytes, no letras)", () => {
  assert.equal(revisarMensaje('{"v":1}'), null);
  for (const m of ["", "hola", "[1]", "null", "5", undefined]) assert.equal(revisarMensaje(m), 400, String(m));
  assert.equal(revisarMensaje(JSON.stringify({ a: "x".repeat(MAX_BYTES - 8) })), null);
  assert.equal(revisarMensaje(JSON.stringify({ a: "ñ".repeat(MAX_BYTES / 2) })), 413);
});

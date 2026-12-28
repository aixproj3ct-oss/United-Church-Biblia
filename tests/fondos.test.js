import { test } from "node:test";
import assert from "node:assert/strict";
import { backendMemoria } from "../src/biblias.js";
import { crearFondos, fondoValido, siguienteFondo, N_FONDOS, LISO } from "../src/proyeccion/fondos.js";

test("los fondos propios se agregan, se leen en orden y se quitan", async () => {
  const f = crearFondos(backendMemoria());
  assert.deepEqual(await f.ids(), []);
  const a = await f.agregar("foto-a");
  await new Promise(r => setTimeout(r, 3));
  const b = await f.agregar("foto-b");
  assert.deepEqual(await f.ids(), [a, b]);
  assert.equal(await f.leer(b), "foto-b");
  await f.quitar(a);
  assert.deepEqual(await f.ids(), [b]);
});

test("se respeta el fondo elegido; si la foto propia ya no está, vuelve a la primera", () => {
  assert.equal(fondoValido(3, []), 3);
  assert.equal(fondoValido(LISO, []), LISO);
  assert.equal(fondoValido("p:x", ["p:x"]), "p:x");
  for (const malo of ["p:x", N_FONDOS + 1, -1, 2.5, "3", null, undefined]) assert.equal(fondoValido(malo, []), 1);
});

test("cambiar con cada pasaje recorre las de la app y después las propias", () => {
  assert.equal(siguienteFondo(1, []), 2);
  assert.equal(siguienteFondo(N_FONDOS, []), 1);
  assert.equal(siguienteFondo(N_FONDOS, ["p:a", "p:b"]), "p:a");
  assert.equal(siguienteFondo("p:b", ["p:a", "p:b"]), 1);
  assert.equal(siguienteFondo(LISO, ["p:a"]), 1);
});

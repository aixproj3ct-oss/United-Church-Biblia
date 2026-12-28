import { test } from "node:test";
import assert from "node:assert/strict";
import { proximoDomingo, fechaLarga, repartirPorFecha, fechaConAnio } from "../src/fechas.js";

const dia = iso => new Date(iso + "T12:00");

test("proximoDomingo: entre semana va al domingo siguiente; el domingo es hoy", () => {
  assert.equal(proximoDomingo(dia("2026-10-21")), "2026-10-25");
  assert.equal(proximoDomingo(dia("2026-10-25")), "2026-10-25");
  assert.equal(proximoDomingo(dia("2026-10-31")), "2026-11-01");
});

test("fechaLarga en español", () => {
  assert.equal(fechaLarga("2026-10-25"), "domingo, 25 de octubre");
});

test("repartirPorFecha: actual, próximos y anteriores, sin perder ni repetir ninguno", () => {
  const f = (id, fecha) => ({ id, fecha }), ids = l => l.map(x => x.id).join("");
  const l = [f("a", "2026-12-13"), f("d", "2027-01-10"), f("b", "2026-12-27"), f("c", "2027-01-03"), f("x", "2025-12-28")];
  const caso = hoy => { const r = repartirPorFecha(l, hoy); return `${r.actual.id}|${ids(r.proximos)}|${ids(r.anteriores)}`; };
  assert.equal(caso("2026-12-27"), "b|cd|ax", "el mismo domingo");
  assert.equal(caso("2026-12-28"), "c|d|bax", "el lunes ya manda el próximo");
  assert.equal(caso("2027-02-01"), "d||cbax", "si no hay próximo, el último");
  const r = repartirPorFecha([f("1", "2026-12-27"), f("2", "2026-12-27")], "2026-12-27");
  assert.deepEqual([r.actual.id, ids(r.proximos), ids(r.anteriores)], ["1", "", "2"], "dos con la misma fecha: ninguno desaparece");
  assert.deepEqual(repartirPorFecha([], "2026-12-27"), { actual: null, proximos: [], anteriores: [] });
  assert.equal(fechaConAnio("2025-12-28", "2026-12-27"), "28 de diciembre de 2025");
  assert.equal(fechaConAnio("2026-12-13", "2026-12-27"), "13 de diciembre");
});

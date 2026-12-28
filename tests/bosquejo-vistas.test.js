import { test } from "node:test";
import assert from "node:assert/strict";
import { vistaInicioBosquejo, vistaHistorialBosquejos, vistaFormBosquejo, revisarCrudo, bosquejoACrudo } from "../src/bosquejo/vistas.js";

// Ayudantes: una cita {codigo, etiqueta} y un bosquejo válido con fecha real.
const v = (codigo, etiqueta = codigo) => ({ codigo, etiqueta });
const ejemplo = (o = {}) => ({
  id: "b1", domingoId: null, fecha: "2026-10-25", titulo: "La gracia", cita: null, intro: "", aplicacion: "", recuerda: "Confía",
  conclusion: "", actualizado: "2026-10-23T10:00:00.000Z", ...o,
  puntos: o.puntos ?? [{ frase: "Primero", versos: [], explicacion: "", ilustracion: "" }],
});
const punto = (frase = "", versos = []) => ({ frase, versos, explicacion: "", ilustracion: "" });
// El <label for="id"> completo de un campo.
const etiqueta = (html, id) => html.match(new RegExp(`<label for="${id}">[\\s\\S]*?</label>`))?.[0] ?? "";

test("el formulario trae las 7 partes en orden", () => {
  const h = vistaFormBosquejo(ejemplo(), { maxPuntos: 6 });
  const orden = ['for="b-titulo"', 'for="b-fecha"', 'for="b-cita"', 'for="b-intro"', "Punto 1", 'for="b-aplicacion"', 'for="b-recuerda"', 'for="b-conclusion"'];
  let desde = 0;
  for (const t of orden) {
    const i = h.indexOf(t, desde);
    assert.ok(i >= 0, `falta o está fuera de orden: ${t}`);
    desde = i + t.length;
  }
  for (const t of ["Título", "Fecha", "Cita principal", "Introducción", "Aplicación", "¡Recuerda!", "Conclusión"]) assert.ok(h.includes(t), t);
});

test("con 6 puntos no se ofrece Agregar punto", () => {
  const seis = ejemplo({ puntos: Array.from({ length: 6 }, (_, i) => punto(`P${i}`)) });
  assert.ok(!/Agregar punto/.test(vistaFormBosquejo(seis, { maxPuntos: 6 })));
  assert.match(vistaFormBosquejo(ejemplo(), { maxPuntos: 6 }), /Agregar punto/);
  assert.match(vistaFormBosquejo(ejemplo({ puntos: [punto(), punto(), punto()] }), { maxPuntos: 6 }), /Agregar punto/);
});

test("Quitar punto solo aparece si hay más de uno", () => {
  assert.ok(!/Quitar punto/.test(vistaFormBosquejo(ejemplo(), { maxPuntos: 6 })));
  const h = vistaFormBosquejo(ejemplo({ puntos: [punto(), punto()] }), { maxPuntos: 6 });
  assert.equal(h.match(/Quitar punto/g).length, 2);
});

test("lo escrito por el pastor sale escapado", () => {
  const raro = `<script>alert("x")</script> & 'q'`;
  const b = ejemplo({ titulo: raro, intro: raro, recuerda: raro, aplicacion: raro, conclusion: raro,
    puntos: [{ frase: raro, versos: [], explicacion: raro, ilustracion: raro }] });
  for (const h of [vistaFormBosquejo(b, { maxPuntos: 6 }), vistaInicioBosquejo([b], { hoy: "2026-10-25" }), vistaHistorialBosquejos([b, { ...b, id: "z", fecha: "2026-11-01" }], { hoy: "2026-11-01" })]) {
    assert.ok(!h.includes("<script>"), "no debe quedar HTML suelto");
    assert.ok(h.includes("&lt;script&gt;"));
  }
  assert.ok(vistaFormBosquejo(b, { maxPuntos: 6 }).includes("&quot;x&quot;"));
});

test("cada campo privado dice 'Solo para ti' y cada campo proyectado 'Se proyecta'", () => {
  const h = vistaFormBosquejo(ejemplo(), { maxPuntos: 6 });
  for (const id of ["b-intro", "p0-expl", "p0-ilus", "b-aplicacion", "b-conclusion"]) {
    const e = etiqueta(h, id);
    assert.ok(e, `no hay etiqueta de ${id}`);
    assert.match(e, /Solo para ti/, id);
    assert.ok(!/Se proyecta/.test(e), id);
  }
  for (const id of ["b-titulo", "b-fecha", "b-cita", "p0-frase", "p0-versos", "b-recuerda"]) {
    const e = etiqueta(h, id);
    assert.ok(e, `no hay etiqueta de ${id}`);
    assert.match(e, /Se proyecta/, id);
    assert.ok(!/Solo para ti/.test(e), id);
  }
});

test("los textos tienen el máximo del modelo", () => {
  const h = vistaFormBosquejo(ejemplo(), { maxPuntos: 6 });
  const max = (id, n) => assert.match(h, new RegExp(`id="${id}"[^>]*maxlength="${n}"`), id);
  max("b-titulo", 120); max("p0-frase", 160); max("b-recuerda", 200);
  for (const id of ["b-intro", "p0-expl", "p0-ilus", "b-aplicacion", "b-conclusion"]) max(id, 4000);
});

test("un bosquejo nuevo trae un punto vacío, la fecha del próximo domingo y se guarda sin 'Borrar'", () => {
  const h = vistaFormBosquejo(null, { maxPuntos: 6 });
  assert.match(h, /data-punto="0"/);
  assert.ok(!/data-punto="1"/.test(h));
  assert.match(h, /id="b-fecha"[^>]*value="\d{4}-\d{2}-\d{2}"/);
  assert.match(h, /Guardar bosquejo/);
  assert.ok(!/Borrar bosquejo/.test(h));
});

test("uno que ya existe trae sus valores, las citas como texto y el botón Borrar bosquejo", () => {
  const b = ejemplo({ cita: v("EPH.2.8-9", "Efesios 2:8-9"), intro: "Hola",
    puntos: [{ frase: "A", versos: [v("EPH.2.8", "Efesios 2:8"), v("ROM.3.24", "Romanos 3:24")], explicacion: "Exp", ilustracion: "Ilus" }] });
  const h = vistaFormBosquejo(b, { maxPuntos: 6 });
  assert.match(h, /id="b-titulo"[^>]*value="La gracia"/);
  assert.match(h, /id="b-cita"[^>]*value="Efesios 2:8-9"/);
  assert.match(h, /id="b-fecha"[^>]*value="2026-10-25"/);
  assert.match(h, /id="p0-versos"[^>]*>Efesios 2:8\nRomanos 3:24<\/textarea>/);
  assert.match(h, /Borrar bosquejo/);
  assert.match(h, /✓ Efesios 2:8-9/);
});

test("un versículo mal escrito se marca con ✗ y bloquea el guardado", () => {
  const crudo = { ...bosquejoACrudo(ejemplo()), puntos: [{ frase: "A", versos: "ef 2 8\nxyz 99", explicacion: "", ilustracion: "" }] };
  const r = revisarCrudo(crudo);
  assert.equal(r.malo, true);
  assert.match(r.puntos[0].html, /✓ Efesios 2:8/);
  assert.match(r.puntos[0].html, /✗ “xyz 99”/);
  const h = vistaFormBosquejo(null, { maxPuntos: 6, crudo });
  assert.match(h, /✗ “xyz 99”/);
  assert.match(h, /id="b-guardar"[^>]*disabled/);
  assert.match(h, /id="p0-versos"[^>]*>ef 2 8\nxyz 99<\/textarea>/);
});

test("el versículo 21 de un punto se marca con ✗ y bloquea el guardado; 20 se pueden", () => {
  const veintiuno = Array.from({ length: 21 }, (_, i) => `jn 3 ${i + 1}`).join("\n");
  const r = revisarCrudo({ ...bosquejoACrudo(ejemplo()), puntos: [{ frase: "A", versos: veintiuno, explicacion: "", ilustracion: "" }] });
  assert.equal(r.malo, true);
  assert.match(r.puntos[0].html, /Máximo 20 versículos por punto/);
  assert.equal(r.puntos[0].html.match(/✗/g).length, 1);
  const veinte = revisarCrudo({ ...bosquejoACrudo(ejemplo()), puntos: [{ frase: "A", versos: veintiuno.split("\n").slice(0, 20).join("\n"), explicacion: "", ilustracion: "" }] });
  assert.equal(veinte.malo, false);
  assert.equal(veinte.b.puntos[0].versos.length, 20);
});

test("seis puntos con 20 citas y frases normales caben; si no caben en la pantalla, ✗ en el último punto", () => {
  const citas = Array.from({ length: 20 }, (_, i) => `1 co 13 ${i + 1}-${i + 3}`).join("\n");
  const p = frase => ({ frase, versos: citas, explicacion: "", ilustracion: "" });
  const normal = revisarCrudo({ ...bosquejoACrudo(ejemplo()), puntos: Array.from({ length: 6 }, () => p("Una frase de punto de tamaño normal, con acentos aquí y allá")) });
  assert.equal(normal.malo, false);
  const largo = revisarCrudo({ ...bosquejoACrudo(ejemplo()), titulo: "ñ".repeat(120), recuerda: "ñ".repeat(200), puntos: Array.from({ length: 6 }, () => p("ñ".repeat(160))) });
  assert.equal(largo.malo, true);
  assert.equal(largo.puntos.slice(0, 5).some(x => x.malo), false);
  assert.match(largo.puntos[5].html, /demasiado largo para la pantalla/);
});

test("la cita principal vacía es válida (null) y una mal escrita bloquea", () => {
  const base = bosquejoACrudo(ejemplo());
  assert.equal(revisarCrudo({ ...base, cita: "  " }).b.cita, null);
  assert.equal(revisarCrudo({ ...base, cita: "  " }).malo, false);
  const ok = revisarCrudo({ ...base, cita: "ef 2 8-9" });
  assert.deepEqual(ok.b.cita, { codigo: "EPH.2.8-9", etiqueta: "Efesios 2:8-9" });
  const mal = revisarCrudo({ ...base, cita: "nolibro 4" });
  assert.equal(mal.malo, true);
  assert.match(mal.cita.html, /✗/);
});

test("revisarCrudo arma el bosquejo con las citas de cada línea, sin líneas vacías", () => {
  const crudo = { ...bosquejoACrudo(ejemplo()), puntos: [{ frase: " A ", versos: "\n ef 2 8 \n\nrom 3 24\n", explicacion: "e", ilustracion: "i" }] };
  const r = revisarCrudo(crudo);
  assert.deepEqual(r.b.puntos[0].versos.map(c => c.codigo), ["EPH.2.8", "ROM.3.24"]);
  assert.equal(r.b.puntos[0].explicacion, "e");
  assert.equal(r.b.fecha, "2026-10-25");
});

test("de un bosquejo al crudo y de vuelta no pierde nada", () => {
  const b = ejemplo({ cita: v("EPH.2.8-9", "Efesios 2:8-9"), intro: "I", aplicacion: "A", conclusion: "C", recuerda: "R",
    puntos: [{ frase: "F", versos: [v("EPH.2.8", "Efesios 2:8")], explicacion: "E", ilustracion: "L" }, punto("Dos")] });
  const r = revisarCrudo(bosquejoACrudo(b));
  assert.equal(r.malo, false);
  assert.deepEqual(r.b.cita, b.cita);
  assert.deepEqual(r.b.puntos, b.puntos);
  for (const k of ["titulo", "intro", "aplicacion", "recuerda", "conclusion", "fecha"]) assert.equal(r.b[k], b[k], k);
});

test("un borrador con forma rara no rompe el formulario", () => {
  const h = vistaFormBosquejo(null, { maxPuntos: 6, crudo: { titulo: 5, puntos: [] } });
  assert.match(h, /data-punto="0"/);
  const mucho = vistaFormBosquejo(null, { maxPuntos: 6, crudo: { puntos: Array.from({ length: 9 }, () => ({})) } });
  assert.ok(!/data-punto="6"/.test(mucho));
});

test("la entrada muestra solo el bosquejo actual; los anteriores quedan detrás de su botón", () => {
  const lista = [ejemplo({ id: "c", fecha: "2026-11-08", titulo: "Lo que viene" }), ejemplo({ id: "a", fecha: "2026-11-01", titulo: "La gracia", puntos: [punto("Uno"), punto("Dos"), punto("Tres")] }),
    ejemplo({ id: "b", titulo: "", puntos: [punto()] })];
  const h = vistaInicioBosquejo(lista, { hoy: "2026-10-28", presentar: b => `[presentar ${b.id}]` });
  for (const r of [/Próximo · domingo, 1 de noviembre/, /data-bq-abrir="a"/, /La gracia/, /3 puntos/, /Dos/, /\[presentar a\]/, /Nuevo bosquejo/, /Lo que viene/, /data-bq-historial/]) assert.match(h, r);
  assert.ok(!h.includes('data-bq-abrir="b"'), "el anterior no se ve en la entrada");
  const ant = vistaHistorialBosquejos(lista, { hoy: "2026-10-28" });
  for (const r of [/data-bq-abrir="b"/, /Sin título/, /25 de octubre/, /1 punto(?!s)/]) assert.match(ant, r);
  assert.ok(!ant.includes('data-bq-abrir="a"'));
  assert.ok(!vistaInicioBosquejo([lista[1]], { hoy: "2026-10-28" }).includes("data-bq-historial"), "sin anteriores no hay botón");
});

test("la entrada vacía invita a escribir el primero", () => {
  const h = vistaInicioBosquejo([], { hoy: "2026-10-28" });
  assert.match(h, /Nuevo bosquejo/);
  assert.match(h, /Todavía no hay bosquejos/);
});

test("un título vacío o un punto sin frase se marcan con ✗ y bloquean el guardado", () => {
  const base = bosquejoACrudo(ejemplo());
  const sinTitulo = revisarCrudo({ ...base, titulo: "   " });
  assert.equal(sinTitulo.malo, true);
  assert.match(sinTitulo.titulo.html, /✗ Escribe el título/);
  const sinFrase = revisarCrudo({ ...base, puntos: [{ frase: " ", versos: "ef 2 8", explicacion: "", ilustracion: "" }] });
  assert.equal(sinFrase.malo, true);
  assert.match(sinFrase.puntos[0].html, /✗ Escribe la frase del punto/);
  assert.match(sinFrase.puntos[0].html, /✓ Efesios 2:8/);
  const h = vistaFormBosquejo(null, { maxPuntos: 6 });
  assert.match(h, /✗ Escribe el título/);
  assert.match(h, /✗ Escribe la frase del punto/);
  assert.match(h, /id="b-guardar"[^>]*disabled/);
  assert.ok(!/opcional\)/.test(etiqueta(h, "b-titulo")));
  assert.equal(revisarCrudo(base).malo, false);
  assert.ok(!/Escribe el título/.test(vistaFormBosquejo(ejemplo(), { maxPuntos: 6 })));
});

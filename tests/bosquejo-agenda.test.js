import { test } from "node:test";
import assert from "node:assert/strict";
import { INSTRUCCIONES, leerAgenda, separarCitas, citasQueNoEstan } from "../src/bosquejo/agenda.js";
import { revisarCrudo, vistaAgenda, vistaFormBosquejo } from "../src/bosquejo/vistas.js";

const entrega = `Claro, aquí está:

\`\`\`
BOSQUEJO UNITED CHURCH
TÍTULO: Las dimensiones de la oración
CITA PRINCIPAL: Lucas 11:1-4
INTRODUCCIÓN: Primera línea.

Segunda línea.
PUNTO 1: La oración de necesidad
VERSÍCULOS:
Marcos 10:46
Juan 3:18-20
EXPLICACIÓN: Se pide con fe.
Recuerda: esto sigue siendo explicación.
ILUSTRACIÓN:
PUNTO 2: La oración de comunión
VERSÍCULOS: Daniel 6:10
EXPLICACIÓN:
ILUSTRACIÓN: Un hijo con su papá.
APLICACIÓN: Orar cada mañana.
RECUERDA: Haz de tu oración un encuentro
CONCLUSIÓN: Una invitación.
FIN
\`\`\`
¿Quieres que cambie algo?`;

test("cada parte cae en su campo y lo de fuera se ignora", () => {
  const { crudo, avisos, error } = leerAgenda(entrega);
  assert.equal(error, undefined);
  assert.deepEqual(avisos, []);
  assert.deepEqual(crudo, { titulo: "Las dimensiones de la oración", cita: "Lucas 11:1-4", intro: "Primera línea.\n\nSegunda línea.",
    puntos: [{ frase: "La oración de necesidad", versos: "Marcos 10:46\nJuan 3:18\nJuan 3:19\nJuan 3:20",
      explicacion: "Se pide con fe.\nRecuerda: esto sigue siendo explicación.", ilustracion: "" },
    { frase: "La oración de comunión", versos: "Daniel 6:10", explicacion: "", ilustracion: "Un hijo con su papá." }],
    aplicacion: "Orar cada mañana.", recuerda: "Haz de tu oración un encuentro", conclusion: "Una invitación." });
  assert.equal(revisarCrudo({ ...crudo, fecha: "2027-01-03" }).malo, false);
});

test("un versículo por línea, sin agregar los que no se anotaron", () => {
  const cinco = "Juan 3:16\nJuan 3:18\nJuan 3:19\nJuan 3:20\nJuan 3:21";
  for (const t of [cinco, "Juan 3:16, 18-21", "Juan 3:16 y 18 al 21", "- Juan 3:16; Juan 3:18–21", "Juan 3:16, Juan 3:18-21."]) assert.equal(separarCitas(t), cinco, t);
  assert.equal(separarCitas("1 Juan 4:8, 5:1"), "1 Juan 4:8\n1 Juan 5:1");
  assert.equal(separarCitas("Salmo 23"), "Salmo 23");
  assert.equal(separarCitas("Lucas 10:38-11:2"), "Lucas 10:38-11:2"); // no se entiende: queda para corregirla
  assert.equal(revisarCrudo({ titulo: "T", puntos: [{ frase: "F", versos: "Juan 3:[?]" }] }).malo, true);
});

test("acepta rótulos con negritas, sin acentos o en minúsculas", () => {
  const r = leerAgenda("**Titulo:** La fe\n## Punto uno: Creer\n**Versiculos:**\nJuan 3:16\n**¡Recuerda!:** Cree\nFin");
  assert.equal(r.crudo.titulo, "La fe");
  assert.equal(r.crudo.puntos[0].frase, "Creer");
  assert.equal(r.crudo.puntos[0].versos, "Juan 3:16");
  assert.equal(r.crudo.recuerda, "Cree");
});

test("lo que no sirve se rechaza con el motivo", () => {
  assert.match(leerAgenda("").error, /rótulos/);
  assert.match(leerAgenda("hola, este es mi sermón").error, /rótulos/);
  assert.match(leerAgenda(INSTRUCCIONES).error, /instrucciones/);
  const siete = Array.from({ length: 7 }, (_, i) => `PUNTO ${i + 1}: P${i}`).join("\n");
  assert.match(leerAgenda(`TÍTULO: T\n${siete}\nFIN`).error, /7 puntos y caben 6/);
  assert.match(leerAgenda(`TÍTULO: ${"a".repeat(121)}\nPUNTO 1: P\nFIN`).error, /121 letras y caben 120/);
});

test("avisa de dudas, texto cortado, lo que no tiene lugar y puntos sin versículos", () => {
  const { avisos } = leerAgenda("BOSQUEJO UNITED CHURCH\nPara el retiro\nTÍTULO: La [?]\nPUNTO 1: Creer en [?]");
  assert.equal(avisos.length, 4);
  for (const re of [/2 palabras/, /cortado/, /Para el retiro/, /punto 1 no trae versículos/]) assert.ok(avisos.some(a => re.test(a)), String(re));
});

test("si se pegó toda la conversación vale la última entrega", () => {
  const r = leerAgenda(`${INSTRUCCIONES}\n${entrega}\n${entrega.replace("Las dimensiones de la oración", "Corregido")}`);
  assert.equal(r.crudo.titulo, "Corregido");
  assert.equal(r.crudo.puntos.length, 2);
});

test("señala los versículos que no están en la Biblia cargada", async () => {
  const citas = [{ codigo: "JHN.3.16", etiqueta: "Juan 3:16" }, { codigo: "JHN.3.99", etiqueta: "Juan 3:99" }, { codigo: "PSA.23", etiqueta: "Salmo 23" }];
  assert.deepEqual(await citasQueNoEstan(citas, async () => ({ 1: "a", 36: "z" })), ["Juan 3:99"]);
  assert.deepEqual(await citasQueNoEstan(citas, async () => null), []);
});

test("las instrucciones y la pantalla traen lo acordado", () => {
  assert.match(INSTRUCCIONES, /un solo versículo por línea/);
  assert.match(INSTRUCCIONES, /Juan 3:16\nJuan 3:18\nJuan 3:19\nJuan 3:20\nJuan 3:21/);
  for (const t of ["VERIFICA ANTES DE ENTREGAR", "Compara número por número", "Nunca adivines", "«Aquí solo paso el bosquejo de tu agenda»"]) assert.ok(INSTRUCCIONES.includes(t), t);
  const h = vistaAgenda("a <b>");
  for (const id of ["a-copiar", "a-pegar", "a-archivo", "a-llenar", "a-texto"]) assert.ok(h.includes(`id="${id}"`), id);
  assert.ok(h.includes("a &lt;b&gt;"));
  assert.match(vistaFormBosquejo(null, { revisar: ["Ojo <aquí>"] }), /Ojo &lt;aquí&gt;/);
  assert.ok(!vistaFormBosquejo(null).includes("revisar-imp"));
});

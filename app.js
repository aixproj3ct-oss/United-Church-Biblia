// Interfaz de United Church. El texto bíblico lo muestra el lector propio desde las Biblias cargadas en esta tablet.
import { parseCita, ordenBiblico } from "./src/citas.js";
import { crearAlmacen } from "./src/datos.js";
import { crearBiblias } from "./src/biblias.js";
import { cargarBiblia, ErrorBiblia } from "./src/importar.js";
import { refDeCodigo, etiquetaRef, codigoRef, abreviatura } from "./src/pasaje.js";
import { LIBROS } from "./src/libros.js";
import { nuevaLectura, seguirProyeccion } from "./src/lectura.js";
import { normalizarCodigo, generarCodigo } from "./src/proyeccion/mensajes.js";
import { crearCanal, recientesHastaLograr } from "./src/proyeccion/canal.js";
import { claveDe, temaTelefono } from "./src/bosquejo/cifrado.js";
import { leerEnvio, enviarBosquejo, crearReceptor, mensajeRecibido } from "./src/bosquejo/envio.js";
import { armarIndiceDesde, buscar, fichas, palabrasResaltar } from "./src/busqueda.js";
import { fechaLarga, proximoDomingo, fechaConAnio, repartirPorFecha } from "./src/fechas.js";
import { esc, aviso } from "./src/ui.js";
import { MAX_PUNTOS, unirDomingo, recibirBosquejo } from "./src/bosquejo/modelo.js";
import { vistaInicioBosquejo, vistaHistorialBosquejos, vistaFormBosquejo, vistaAgenda, revisarCrudo, cuando } from "./src/bosquejo/vistas.js";
import { INSTRUCCIONES, leerAgenda, citasQueNoEstan } from "./src/bosquejo/agenda.js";
import { crearPresentacion, vistaPresentar, htmlContenido, htmlReloj } from "./src/bosquejo/presentar.js";
import { LETRAS } from "./src/datos.js";
import { proy, iniciarLector, conectarPantalla, hayPantalla, sinRespuesta, soltarPantalla, vistaLector, pintarLector,
  sincronizarProyeccion, proyectarActual, reintentar, cambiarParte, quitarDePantalla, alVolver,
  probarConexion, alReconectarPantalla, luzDelLector, luzAlVolver, pintarHerramientas, canalPantalla, alEstadoBosquejo, alProyectarPasaje, textoFallo } from "./src/lector.js";

// Si algo falla sin que nadie lo atrape, el pastor ve un aviso corto (sin detalles) y el detalle queda en la consola.
let ultimoFallo = 0;
function falloGeneral(detalle) {
  console.error("Error no controlado:", detalle);
  if (Date.now() - ultimoFallo < 4000) return;
  ultimoFallo = Date.now();
  aviso("Algo falló; intenta de nuevo");
}
window.addEventListener("error", ev => { if (!String(ev.message).startsWith("ResizeObserver")) falloGeneral(ev.error ?? ev.message); });
window.addEventListener("unhandledrejection", ev => falloGeneral(ev.reason));

const almacen = crearAlmacen();
const biblias = crearBiblias();
iniciarLector({ almacen, biblias });

// Presentación del bosquejo: usa el mismo canal que el lector. Mientras se presenta, el lector no proyecta ningún pasaje, y al
// revés: si se proyecta un pasaje, la presentación se suelta (la lámina del bosquejo ya no está en pantalla).
const presentacion = crearPresentacion({ canal: canalPantalla, alCambiar: () => repintarPresentacion(),
  alFallar: e => aviso(textoFallo(e), 6000), alEsperar: () => aviso("La pantalla de la iglesia quedó en espera", 6000) });
alEstadoBosquejo(m => presentacion.recibirEstado(m));
alProyectarPasaje(() => presentacion.soltar());
alReconectarPantalla(() => presentacion.consultar());
let versionesP = [], relojP = null;
const $ = (s, r = document) => r.querySelector(s);
const enc = o => encodeURIComponent(JSON.stringify(o));
const dec = s => JSON.parse(decodeURIComponent(s));
const ic = (id, extra = "") => `<svg class="ico" ${extra}><use href="#i-${id}"/></svg>`;
const hoyISO = () => new Date().toLocaleDateString("en-CA");
const citaDe = r => ({ codigo: r.codigoRef, etiqueta: r.etiqueta });
const VISTAS = ["domingo", "biblia", "bosquejo", "guardados", "config", "lector", "presentar"];
const vistaInicial = () => almacen.domingoActual(hoyISO()) ? "domingo" : "biblia";
const vistaDeHash = () => { const h = location.hash.slice(1); return VISTAS.includes(h) && h !== "lector" && h !== "presentar" ? h : vistaInicial(); };
let vista = vistaDeHash(), favPendiente = null;
// Pantallas dentro de Domingo y de Bosquejo. Van en el historial del navegador, así el botón Atrás de la tablet también las recorre.
// Domingo: "inicio" (el sermón actual), "plan" (las citas de verDomingo) o "historial"; con editando se ve el editor de domingoSel (null = nuevo).
// Bosquejo: "inicio" (el actual) o "historial"; con editandoB se ve el formulario de bosquejoSel (null = nuevo).
let pantD, verDomingo, editando, domingoSel, pantB, editandoB, bosquejoSel;
const subActual = () => ({ pantD, verDomingo, editando, domingoSel, pantB, editandoB, bosquejoSel });
function ponerSub(sub = {}) {
  ({ pantD, verDomingo, editando, domingoSel, pantB, editandoB, bosquejoSel } =
    { pantD: "inicio", verDomingo: null, editando: false, domingoSel: null, pantB: "inicio", editandoB: false, bosquejoSel: null, ...sub });
}
ponerSub();
// Lo que muestra el lector: la cita, si se ve el capítulo completo y qué versión (null = la principal).
let lectura = null, libroSel = null, testamento = "at", pestana = "historial";
// Búsqueda por texto: el índice se arma una vez (al primer uso) y se descarta si cambian las versiones.
let indice = null, busqueda = null;

const SIN_ESPACIO = "No se pudo guardar en la tablet: falta espacio";
// Muestra msg solo si lo último quedó escrito en la tablet; si no, avisa que falta espacio (nunca dice "guardado").
function avisoGuardado(msg, ms) {
  if (almacen.persistido()) { if (msg) aviso(msg, ms); return true; }
  aviso(SIN_ESPACIO, 7000);
  return false;
}

// Confirmación con el diálogo propio (no el confirm() del navegador). Devuelve true si elige "si".
function confirmar(texto, si, no) {
  return new Promise(res => {
    const dlg = $("#dlg-confirmar");
    if (dlg.open) return res(false);
    $("#conf-texto").textContent = texto; $("#conf-si").textContent = si; $("#conf-no").textContent = no;
    dlg.returnValue = "no";
    const fin = () => { dlg.removeEventListener("close", fin); res(dlg.returnValue === "si"); };
    dlg.addEventListener("close", fin);
    dlg.showModal();
  });
}

// Pide la sigla de una Biblia con el diálogo propio (no el prompt() del navegador). Devuelve "" si se cancela.
function pedirSigla() {
  return new Promise(res => {
    const dlg = $("#dlg-sigla"), campo = $("#sigla-campo");
    if (dlg.open) return res("");
    campo.value = ""; dlg.returnValue = "cancelar";
    const fin = () => { dlg.removeEventListener("close", fin); res(dlg.returnValue === "ok" ? campo.value.trim().slice(0, 20) : ""); };
    dlg.addEventListener("close", fin);
    dlg.showModal();
  });
}

// Pide el código de la tablet con su diálogo (como pedirSigla). Devuelve el código ya normalizado, o "" si se cancela.
// El diálogo no se cierra con un código mal escrito (el control está en el envío del formulario).
function pedirCodigoTablet() {
  return new Promise(res => {
    const dlg = $("#dlg-tablet"), campo = $("#tablet-campo");
    if (dlg.open) return res("");
    campo.value = ""; $("#tablet-error").hidden = true; dlg.returnValue = "cancelar";
    const fin = () => { dlg.removeEventListener("close", fin); res(dlg.returnValue === "ok" ? normalizarCodigo(campo.value) ?? "" : ""); };
    dlg.addEventListener("close", fin);
    dlg.showModal();
  });
}

// Borrador del editor de domingos: vive en sessionStorage mientras la pestaña siga abierta.
const CLAVE_BORRADOR = "uc-borrador-domingo";
let baseEd = null;   // lo que mostraba el editor al abrirlo (para saber si hay cambios sin guardar)
const leerBorrador = () => { try { return JSON.parse(sessionStorage.getItem(CLAVE_BORRADOR)); } catch { return null; } };
const borrarBorrador = () => { try { sessionStorage.removeItem(CLAVE_BORRADOR); } catch { /* sin sessionStorage */ } };
const valoresEditor = () => $("#d-fecha") ? { fecha: $("#d-fecha").value, titulo: $("#d-titulo").value, citas: $("#d-citas").value } : null;
function hayCambiosEditor() {
  const v = valoresEditor();
  return !!(v && baseEd && (v.fecha !== baseEd.fecha || v.titulo !== baseEd.titulo || v.citas !== baseEd.citas));
}
function guardarBorradorEditor() {
  if (!hayCambiosEditor()) return borrarBorrador();
  try { sessionStorage.setItem(CLAVE_BORRADOR, JSON.stringify({ sel: domingoSel, ...valoresEditor() })); } catch { /* sin sessionStorage */ }
}
// Antes de salir del editor (otra sección o «Atrás»): si hay cambios, pide confirmar.
async function puedeSalirEditor() {
  if (vista !== "domingo" || !editando || !hayCambiosEditor()) return true;
  if (!await confirmar("Tienes cambios sin guardar. ¿Salir sin guardar?", "Salir sin guardar", "Seguir editando")) return false;
  borrarBorrador();
  return true;
}
// Al abrir el editor: si quedó un borrador de este mismo domingo, ofrece recuperarlo.
async function ofrecerBorrador() {
  const b = leerBorrador(), v = valoresEditor();
  if (!b || !v || b.sel !== domingoSel) return;
  if (b.fecha === v.fecha && b.titulo === v.titulo && b.citas === v.citas) return borrarBorrador();
  if (await confirmar("Tienes un borrador sin guardar de este domingo. ¿Quieres recuperarlo?", "Recuperar", "Descartar")) {
    if (!$("#d-fecha")) return;
    $("#d-fecha").value = b.fecha; $("#d-titulo").value = b.titulo; $("#d-citas").value = b.citas;
    previstaDomingo(); aviso("Borrador recuperado");
  } else borrarBorrador();
}

function hace(iso) {
  const m = Math.round((Date.now() - Date.parse(iso)) / 60000);
  if (m < 1) return "ahora"; if (m < 60) return `hace ${m} min`;
  const h = Math.round(m / 60); if (h < 24) return `hace ${h} h`;
  const d = Math.round(h / 24); return d === 1 ? "ayer" : `hace ${d} días`;
}

function abrir(cita, { completo = false, navegando = false, domingo = null, sigla = null } = {}) {
  const ref = refDeCodigo(cita.codigo);
  if (!ref) return aviso("No pude abrir esa cita");
  proy.seguir = seguirProyeccion(proy, { navegando, domingo });
  almacen.registrarHistorial({ codigo: cita.codigo, etiqueta: cita.etiqueta });
  if (domingo) marcarSermon(domingo);
  const r = nuevaLectura(lectura, { codigo: cita.codigo, etiqueta: cita.etiqueta }, ref, { completo, navegando, domingo });
  lectura = r.lectura;
  if (sigla) lectura.sigla = sigla;
  if (!r.reemplazar) return ir("lector", true);
  history.replaceState({ vista: "lector", lectura }, "", "#lector");
  pintar();
}

function abrirCapitulo(codigo, cap) {
  const ref = { codigo, cap, v1: null, v2: null };
  abrir({ codigo: codigoRef(ref), etiqueta: etiquetaRef(ref) }, { completo: true, navegando: vista === "lector" });
}

// "Buenos días, pastor Juan" según la hora de la tablet. El nombre va tal como se escribió en Configuración
// (con "pastor", "hermano" o lo que sea); sin nombre, solo el saludo.
function saludo() {
  const h = new Date().getHours(), s = h < 12 ? "Buenos días" : h < 19 ? "Buenas tardes" : "Buenas noches";
  const n = almacen.config().pastor;
  return `<p class="saludo">${s}${n ? `, <b>${esc(n)}</b>` : ""}</p>`;
}

// ---------- Domingo ----------
// Por dónde va el sermón: la cita que se lee ahora y las ya abiertas (solo referencias, en esta tablet).
const CLAVE_SERMON = "uc-sermon";
function leerSermon() {
  try {
    const s = JSON.parse(localStorage.getItem(CLAVE_SERMON));
    return s && typeof s.id === "string" && Number.isInteger(s.i) && Array.isArray(s.vistas) ? s : null;
  } catch { return null; }
}
function marcarSermon({ id, i }) {
  const s = leerSermon(), antes = s?.id === id ? s.vistas.filter(Number.isInteger) : [];
  try { localStorage.setItem(CLAVE_SERMON, JSON.stringify({ id, i, vistas: [...new Set([...antes, i])] })); } catch { /* sin espacio: solo se pierde la marca */ }
}

const nCitas = n => `${n} ${n === 1 ? "cita" : "citas"}`;
const atras = texto => `<button type="button" class="atras" data-atras>${ic("izq")}${texto}</button>`;
const filaDomingo = d => `<li><button class="fila-n" data-ver-domingo="${esc(d.id)}"><span class="fila-t"><b>${esc(d.titulo || "Sin título")}</b>
  <small>${esc(fechaConAnio(d.fecha, hoyISO()))} · ${nCitas(d.citas.length)}</small></span>${ic("der")}</button></li>`;
const bosquejoDe = d => almacen.bosquejos().find(x => x.domingoId === d.id);
// Por dónde va el sermón de este domingo, o null si no se ha empezado.
const progresoDe = d => { const s = leerSermon(); return s?.id === d.id && d.citas[s.i] ? s : null; };
const botonSermon = (d, prog) => !d.citas.length ? ""
  : `<button class="btn pri" data-empezar="${esc(d.id)}" data-desde="${prog?.i ?? 0}">${ic("play")}${prog ? `Seguir sermón · cita ${prog.i + 1}` : "Empezar sermón"}</button>`;

// El anillo de la ficha: cuántas citas (o puntos) tiene y, si el sermón ya empezó, por cuál va.
const aro = (n, total, que) => `<span class="aro"><svg viewBox="0 0 124 124" aria-hidden="true"><circle cx="62" cy="62" r="56"/>${n ? `<circle cx="62" cy="62" r="56" pathLength="100" stroke-dasharray="${Math.round(n / total * 100)} 200"/>` : ""}</svg>
  <span><b>${n || total}</b><span class="aro-t">${n ? `de ${total} ${que}` : que}</span></span></span>`;

function vistaDomingo() {
  if (editando) return vistaEditor();
  const partes = repartirPorFecha(almacen.domingos(), hoyISO());
  if (pantD === "historial") return vistaHistorialDomingos(partes.anteriores);
  const d = pantD === "plan" && almacen.domingos().find(x => x.id === verDomingo);
  return d ? vistaPlan(d, partes) : vistaInicioDomingo(partes);
}

// La entrada: solo el sermón actual. Sus citas se ven al tocarlo y los domingos anteriores quedan detrás de su botón.
function vistaInicioDomingo({ actual: d, proximos, anteriores }) {
  const otro = `<li><button class="fila-n accion" data-editar="">${ic("mas")}<span class="fila-t"><b>${d ? "Preparar otro domingo" : "Preparar el domingo"}</b></span></button></li>`;
  if (!d) return `${saludo()}<h1>Domingo</h1><p class="vacio">Aún no hay un domingo preparado. Anota las citas del sermón y aquí aparecerán, listas para proyectar.</p><ul class="grupo">${otro}</ul>`;
  const prog = progresoDe(d);
  return `${saludo()}<h1>Domingo</h1><section class="card ficha"><button class="ficha-c" data-ver-domingo="${esc(d.id)}">
      <span class="fila-t"><span class="eti">${esc(cuando(d.fecha, hoyISO()))}</span><b class="ficha-t">${esc(d.titulo || "Sin título")}</b>
      <small>${bosquejoDe(d) ? "Con bosquejo" : "Toca para ver las citas"}</small></span>${aro(prog ? prog.i + 1 : 0, d.citas.length, d.citas.length === 1 ? "cita" : "citas")}</button>
      ${prog ? `<div class="acciones">${botonSermon(d, prog)}</div>` : ""}</section>
    ${proximos.length ? `<h2 class="sec">Próximos domingos</h2><ul class="grupo">${proximos.map(filaDomingo).join("")}</ul>` : ""}
    <ul class="grupo mosaico">${anteriores.length ? `<li><button class="fila-n" data-historial-dom>${ic("hist")}<span class="fila-t"><b>Domingos anteriores</b></span><span class="cuantos">${anteriores.length}</span>${ic("der")}</button></li>` : ""}${otro}</ul>`;
}

function vistaHistorialDomingos(anteriores) {
  return `${atras("Domingo")}<h1>Domingos anteriores</h1>
    ${anteriores.length ? `<ul class="grupo">${anteriores.map(filaDomingo).join("")}</ul>` : `<p class="vacio">Todavía no hay domingos anteriores.</p>`}`;
}

// Un domingo por dentro: empezar, presentar, editar y la lista de citas.
// Uno anterior es solo para consultar: sus citas se abren sueltas, sin el plan en la barra.
function vistaPlan(d, { anteriores }) {
  const consulta = anteriores.includes(d), prog = consulta ? null : progresoDe(d), bq = bosquejoDe(d);
  const citas = d.citas.map((c, i) => {
    const estado = prog?.i === i ? "actual" : prog?.vistas.includes(i) ? "leida" : "";
    const enPantalla = proy.activo && proy.codigo === c.codigo;
    const marca = estado === "actual" ? `<span class="marca-c"><i></i>Leyendo ahora${enPantalla ? " · en pantalla" : ""}</span>`
      : estado === "leida" ? `<span class="marca-c">Leída</span>` : "";
    return `<li><button class="cita ${estado}" data-cita="${enc(c)}" ${consulta ? "" : `data-domingo-i="${enc({ id: d.id, i })}"`} ${estado === "actual" ? 'aria-current="step"' : ""}>
      <span class="num-c">${estado === "leida" ? ic("ok") : i + 1}</span><span class="fila-t"><b>${esc(c.etiqueta)}</b>${c.titulo ? `<small>${esc(c.titulo)}</small>` : ""}</span>${marca}${ic("der")}</button></li>`;
  }).join("");
  return `<div class="sup">${atras(consulta ? "Anteriores" : "Domingo")}<button class="atras" data-editar="${esc(d.id)}">Editar</button></div>
    <div class="eti">${esc(consulta ? `Domingo anterior · ${fechaConAnio(d.fecha, hoyISO())}` : cuando(d.fecha, hoyISO()))}</div>
    <h1>${esc(d.titulo || "Sin título")}</h1>
    <div class="acciones">${consulta ? "" : botonSermon(d, prog)}${bq ? botonPresentar(bq) : ""}</div>
    <h2 class="sec">${nCitas(d.citas.length)}</h2><ol class="grupo">${citas}</ol>`;
}

function lineasDomingo(txt) {
  return txt.split("\n").map(l => l.trim()).filter(Boolean).map(l => {
    const [c, ...t] = l.split("/");
    return { linea: l, r: parseCita(c), titulo: t.join("/").trim() };
  });
}

function vistaEditor() {
  const d = almacen.domingos().find(x => x.id === domingoSel) || null;
  const texto = d ? d.citas.map(c => c.etiqueta + (c.titulo ? ` / ${c.titulo}` : "")).join("\n") : "";
  return `${atras("Atrás")}<h1>${d ? "Editar domingo" : "Nuevo domingo"}</h1>
    <form id="f-domingo" class="card form">
      <label for="d-fecha">Fecha<input type="date" id="d-fecha" required value="${esc(d?.fecha || proximoDomingo(new Date()))}"></label>
      <label for="d-titulo">Título del sermón (opcional)<input id="d-titulo" maxlength="80" value="${esc(d?.titulo || "")}"></label>
      <label for="d-citas">Una cita por línea. Ejemplo: ef 2 8-9 / La salvación por gracia
        <textarea id="d-citas" spellcheck="false" autocorrect="off" autocapitalize="off" aria-describedby="d-prevista">${esc(texto)}</textarea></label>
      <ul id="d-prevista" class="prevista"></ul>
      <div class="acciones">${d ? `<button type="button" class="btn peli" id="d-borrar">Borrar</button>` : ""}<button type="submit" class="btn pri" id="d-guardar" aria-describedby="d-ayuda">Guardar domingo</button></div>
      <p id="d-ayuda" class="meta" hidden></p>
    </form>`;
}

function previstaDomingo() {
  const ls = lineasDomingo($("#d-citas").value);
  $("#d-prevista").innerHTML = ls.map(l => l.r.ok
    ? `<li class="ok">✓ ${esc(l.r.etiqueta)}${l.titulo ? ` · ${esc(l.titulo)}` : ""}</li>`
    : `<li class="mal">✗ “${esc(l.linea)}”: ${esc(l.r.error)}</li>`).join("");
  const hayMal = ls.some(l => !l.r.ok);
  $("#d-guardar").disabled = !ls.length || hayMal;
  const ay = $("#d-ayuda");
  ay.textContent = hayMal ? "Corrige las líneas marcadas con ✗" : "Escribe al menos una cita";
  ay.hidden = ls.length > 0 && !hayMal;
}

// ---------- Bosquejo ----------
// Borrador del formulario del bosquejo: mismo patrón que el del domingo (sessionStorage mientras la pestaña siga abierta).
const CLAVE_BORRADOR_BQ = "uc-borrador-bosquejo";
let baseBq = null;   // lo que mostraba el formulario al abrirlo (para saber si hay cambios sin guardar)
let guardandoBq = false;
const leerBorradorBq = () => { try { return JSON.parse(sessionStorage.getItem(CLAVE_BORRADOR_BQ)); } catch { return null; } };
const borrarBorradorBq = () => { try { sessionStorage.removeItem(CLAVE_BORRADOR_BQ); } catch { /* sin sessionStorage */ } };
const bosquejoActual = () => (bosquejoSel ? almacen.bosquejos().find(x => x.id === bosquejoSel) ?? null : null);

// Lo escrito en el formulario, todo como texto (la cita y los versículos todavía sin leer).
function crudoDeForm(form = $("#f-bosquejo")) {
  if (!form) return null;
  const v = sel => form.querySelector(sel)?.value ?? "";
  return { fecha: v("#b-fecha"), titulo: v("#b-titulo"), cita: v("#b-cita"), intro: v("#b-intro"),
    puntos: [...form.querySelectorAll("[data-punto]")].map(p => ({ frase: p.querySelector(".p-frase").value, versos: p.querySelector(".p-versos").value,
      explicacion: p.querySelector(".p-expl").value, ilustracion: p.querySelector(".p-ilus").value })),
    aplicacion: v("#b-aplicacion"), recuerda: v("#b-recuerda"), conclusion: v("#b-conclusion") };
}
// El bosquejo que dice el formulario, sin sanear (el almacén lo sanea al guardar). Las líneas con ✗ no entran.
function leerFormBosquejo(form) {
  const { b } = revisarCrudo(crudoDeForm(form));
  return { ...b, id: bosquejoSel ?? "", domingoId: bosquejoActual()?.domingoId ?? null };
}
// Pone al día los ✓/✗ del título, la cita, las frases y los versículos; con algún ✗ no se puede guardar.
function revisarFormBq() {
  const form = $("#f-bosquejo");
  if (!form) return null;
  const r = revisarCrudo(crudoDeForm(form));
  const poner = (ul, html) => { if (ul && ul.innerHTML !== html) ul.innerHTML = html; };
  poner($("#b-titulo-prevista"), r.titulo.html);
  poner($("#b-cita-prevista"), r.cita.html);
  r.puntos.forEach((p, i) => poner($(`#p${i}-prevista`), p.html));
  $("#b-guardar").disabled = r.malo; $("#b-ayuda").hidden = !r.malo;
  return r;
}
// Vuelve a dibujar el formulario con lo escrito (al agregar o quitar un punto, o al recuperar un borrador), sin tocar la base de cambios.
function repintarFormBq(crudo) {
  const y = $("#vista").scrollTop;
  $("#vista").innerHTML = vistaFormBosquejo(bosquejoActual(), { maxPuntos: MAX_PUNTOS, crudo, revisar: revisarBq, presentar: bosquejoActual() ? botonPresentar(bosquejoActual()) : "", enviar: bosquejoActual() ? htmlEnviar() : "" });
  $("#vista").scrollTop = y; revisarFormBq();
}

// ---------- Pasar de la agenda ----------
let textoAgenda = "";  // lo pegado: sigue ahí si se sale un momento a buscar algo
let revisarBq = [];    // lo que hay que mirar en el formulario recién llenado
function errorAgenda(msg) { const e = $("#a-error"); if (e) { e.textContent = msg; e.hidden = !msg; } }
function ponerAgenda(texto) { textoAgenda = texto; const c = $("#a-texto"); if (c) c.value = texto; errorAgenda(""); }
async function copiarInstrucciones() {
  try { await navigator.clipboard.writeText(INSTRUCCIONES); aviso("Instrucciones copiadas. Pégalas en ChatGPT o Gemini.", 5000); }
  catch (e) { console.error("Copiar instrucciones:", e); aviso("Este dispositivo no dejó copiar las instrucciones. Intenta otra vez.", 6000); }
}
async function pegarAgenda() {
  try {
    const t = await navigator.clipboard.readText();
    if (!t.trim()) return errorAgenda("No hay nada copiado. Copia primero la respuesta de la IA.");
    ponerAgenda(t);
  } catch (e) { console.error("Pegar:", e); errorAgenda("No pude leer lo copiado. Deja el dedo sobre el cuadro y elige «Pegar»."); }
}
// Lee el texto y abre un bosquejo nuevo con los campos llenos. No guarda nada: eso lo decide el pastor.
async function llenarDeAgenda() {
  const r = leerAgenda(textoAgenda);
  if (r.error) return errorAgenda(r.error);
  const medio = leerBorradorBq();
  if (medio?.crudo && medio.sel === null && !await confirmar("Tienes otro bosquejo nuevo sin guardar. ¿Reemplazarlo por este?", "Sí, reemplazar", "Cancelar")) return;
  const { b } = revisarCrudo(r.crudo);
  const sigla = await biblias.principal();
  const faltan = sigla ? await citasQueNoEstan([b.cita, ...b.puntos.flatMap(p => p.versos)].filter(Boolean), (c, n) => biblias.capitulo(sigla, c, n)) : [];
  if (vista !== "bosquejo" || pantB !== "agenda") return; // cambió de pantalla mientras se leía
  borrarBorradorBq();
  ponerSub({ editandoB: true }); history.replaceState(estadoNav(), "", "#" + vista); // «Atrás» vuelve a Bosquejo, no aquí
  pintar();
  const fecha = crudoDeForm().fecha;
  revisarBq = [`Quedó para el ${fechaLarga(fecha)}. Si es otro día, cambia la fecha.`,
    ...(faltan.length ? [`No están en tu Biblia ${sigla}: ${faltan.join(", ")}.`] : []), ...r.avisos];
  repintarFormBq({ ...r.crudo, fecha }); guardarBorradorBq();
  $("#vista").scrollTop = 0; textoAgenda = "";
  aviso("Campos llenos. Revísalos y guarda.", 5000);
}
const mismoCrudo = (a, b) => JSON.stringify(a) === JSON.stringify(b);
function hayCambiosBq() {
  const v = crudoDeForm();
  return !!(v && baseBq && !mismoCrudo(v, baseBq));
}
function guardarBorradorBq() {
  if (!hayCambiosBq()) return borrarBorradorBq();
  try { sessionStorage.setItem(CLAVE_BORRADOR_BQ, JSON.stringify({ sel: bosquejoSel, crudo: crudoDeForm() })); } catch { /* sin sessionStorage */ }
}
// Antes de salir del formulario (otra sección, "Volver"): si hay cambios, pide confirmar.
async function puedeSalirBosquejo() {
  if (vista !== "bosquejo" || !editandoB || !hayCambiosBq()) return true;
  if (!await confirmar("Tienes cambios sin guardar. ¿Salir sin guardar?", "Salir sin guardar", "Seguir editando")) return false;
  borrarBorradorBq();
  return true;
}
// Al abrir el formulario: si quedó un borrador de este mismo bosquejo, ofrece recuperarlo.
async function ofrecerBorradorBq() {
  const b = leerBorradorBq(), v = crudoDeForm();
  if (!b || !v || !b.crudo || b.sel !== bosquejoSel) return;
  if (mismoCrudo(b.crudo, v)) return borrarBorradorBq();
  if (await confirmar("Tienes un borrador sin guardar de este bosquejo. ¿Quieres recuperarlo?", "Recuperar", "Descartar")) {
    if (!$("#f-bosquejo")) return;
    repintarFormBq(b.crudo); aviso("Borrador recuperado");
  } else borrarBorradorBq();
}

function vistaBosquejo() {
  if (!editandoB && pantB === "agenda") return vistaAgenda(textoAgenda);
  if (!editandoB) return pantB === "historial" ? vistaHistorialBosquejos(almacen.bosquejos(), { hoy: hoyISO() })
    : `${saludo()}${vistaInicioBosquejo(almacen.bosquejos(), { hoy: hoyISO(), presentar: botonPresentar })}`;
  const b = bosquejoActual();
  if (!b) bosquejoSel = null; // el bosquejo ya no existe (p. ej. se restauró una copia): se trata como uno nuevo
  return vistaFormBosquejo(b, { maxPuntos: MAX_PUNTOS, presentar: b ? botonPresentar(b) : "", enviar: b ? htmlEnviar() : "" });
}

// ---------- Presentar el bosquejo ----------
// El botón de Domingo y del formulario. Sin pantalla conectada se ve apagado, con la razón (así se sabe que existe).
function botonPresentar(b) {
  const sigue = presentacion.activa() && presentacion.bosquejo().id === b.id, hay = hayPantalla();
  return `<span class="dom-bq"><button type="button" class="btn tinte" data-presentar="${esc(b.id)}" ${hay ? "" : "disabled"}>${ic("pant")}${sigue ? "Seguir presentando" : "Presentar bosquejo"}</button>
    ${hay ? "" : `<span class="meta">Conecta la pantalla en Configuración</span>`}</span>`;
}
const horaActual = () => new Date().toLocaleTimeString("es", { hour: "2-digit", minute: "2-digit" });

// Empieza (lámina 1 en la pantalla de la iglesia) o, si ya se estaba presentando este mismo bosquejo, vuelve a la vista sin tocar la pantalla.
let iniciandoP = false; // dos toques seguidos no empiezan dos veces
async function presentarBosquejo(id) {
  const b = almacen.bosquejos().find(x => x.id === id);
  if (!b) return aviso("No encontré ese bosquejo");
  if (!hayPantalla()) return aviso("Conecta la pantalla en Configuración", 5000);
  if (iniciandoP) return;
  iniciandoP = true;
  try {
    if (vista === "bosquejo" && !await puedeSalirBosquejo()) return;
    if (!(presentacion.activa() && presentacion.bosquejo().id === id)) {
      const [ms, sigla] = await Promise.all([biblias.versiones(), biblias.principal()]);
      versionesP = ms.map(m => m.sigla);
      soltarPantalla(); // el pasaje que hubiera proyectado ya no está en pantalla
      presentacion.empezar(b, sigla || "Biblia"); // sin Biblia en la tablet, la PC usa la suya
    }
    else presentacion.retomar(); // al volver: si la lámina no llegó se manda otra vez; si llegó, que la pantalla diga qué muestra
    ir("presentar");
  } finally { iniciandoP = false; }
}
// Redibuja lo que cambia (lámina en pantalla, notas, barra) sin tocar el encabezado; las notas conservan su desplazamiento.
function repintarPresentacion() {
  const c = vista === "presentar" && presentacion.activa() ? $("#p-cont") : null;
  if (!c) return;
  const antes = c.querySelector(".p-notas"), lam = antes?.dataset.lam, y = antes?.scrollTop ?? 0;
  c.innerHTML = htmlContenido(presentacion);
  document.querySelectorAll("#p-versiones button").forEach(b => { const on = b.dataset.pVersion === presentacion.sigla(); b.classList.toggle("on", on); b.setAttribute("aria-pressed", String(on)); });
  const ahora = c.querySelector(".p-notas");
  if (ahora && ahora.dataset.lam === lam) ahora.scrollTop = y;
  pintarMasTexto(); pintarRelojP();
}
// «Hay más texto»: solo se ve mientras quede algo de las notas por debajo de la pantalla.
function pintarMasTexto() {
  const n = $(".p-notas"), m = $(".p-mas");
  if (n && m) m.hidden = n.scrollHeight - n.scrollTop - n.clientHeight < 12;
}
document.addEventListener("scroll", ev => { if (ev.target.classList?.contains("p-notas")) pintarMasTexto(); }, { capture: true, passive: true });
window.addEventListener("resize", pintarMasTexto);
function pintarRelojP() { const r = $("#p-reloj"); if (r && presentacion.activa()) r.innerHTML = htmlReloj(horaActual(), presentacion.estado().minutos); }
// El reloj se actualiza cada 15 s, solo mientras la vista de presentar está abierta.
function ajustarRelojP() {
  clearInterval(relojP); relojP = null;
  if (vista === "presentar") relojP = setInterval(pintarRelojP, 15000);
}
async function quitarPresentacion() {
  try { await presentacion.quitar(); }
  catch (e) { return aviso(textoFallo(e), 6000); }
  if (history.state?.vista === "presentar") volver(); else ir(vistaInicial());
}

// Guarda el bosquejo y deja el domingo de esa fecha con su título y sus citas (si ya tenía otras, antes pregunta).
// `cerrar: false` (al enviar a la tablet) deja el formulario abierto. Devuelve true si el bosquejo quedó guardado.
async function guardarBosquejoForm(form, { cerrar = true } = {}) {
  if (guardandoBq) return false;
  const r = revisarFormBq();
  if (!r || r.malo) return false;
  guardandoBq = true;
  try {
    const id = almacen.guardarBosquejo(leerFormBosquejo(form));
    if (!id) { aviso("Ese bosquejo no se puede guardar: revisa la fecha y los puntos.", 6000); return false; }
    bosquejoSel = id;
    // Sin espacio: el formulario queda abierto con lo escrito (y el borrador) para reintentar; no se dice "guardado".
    if (!almacen.persistido()) { aviso(`${SIN_ESPACIO}. Lo que escribiste sigue aquí.`, 8000); return false; }
    const { domingoId } = await unirDomingo(almacen, bosquejoActual(),
      { preguntar: () => confirmar("Las citas de ese domingo son distintas a las del bosquejo. ¿Reemplazarlas?", "Sí, reemplazar", "Dejar las del domingo") });
    if (!domingoId) aviso("El bosquejo se guardó, pero no se pudo actualizar el domingo.", 7000);
    if (!almacen.persistido()) { aviso(`${SIN_ESPACIO}. Lo que escribiste sigue aquí.`, 8000); return false; }
    borrarBorradorBq();
    if (cerrar) {
      volver(); // a la pantalla desde la que se abrió el formulario
      if (domingoId) avisoGuardado("Bosquejo guardado");
    } else { const y = $("#vista").scrollTop; pintar(); $("#vista").scrollTop = y; }
    return true;
  } finally { guardandoBq = false; }
}

// ---------- Teléfono: enviar (teléfono) y recibir (tablet) ----------
// El bosquejo viaja cifrado con el código de la tablet (src/bosquejo/cifrado.js); por el canal nunca pasa en claro.
let enviandoBq = false;
// Un aparato con código de tablet (config().telefono) es la tablet que recibe: ahí no se envía.
const htmlEnviar = () => almacen.config().telefono ? "" : `<button type="button" class="btn" id="b-enviar" ${enviandoBq ? "disabled" : ""}>${enviandoBq ? "Enviando…" : "Enviar a la tablet"}</button>`
  + (almacen.config().destino ? `<button type="button" class="enlace" id="b-cambiar-tablet">Cambiar tablet</button>` : "");
function pintarBotonEnviar() {
  const b = $("#b-enviar");
  if (b) { b.disabled = enviandoBq; b.textContent = enviandoBq ? "Enviando…" : "Enviar a la tablet"; }
}

async function enviarATablet() {
  if (enviandoBq) return;
  const r = revisarFormBq();
  if (!r) return;
  if (r.malo) return aviso("Corrige las líneas marcadas con ✗ antes de enviar", 5000);
  let codigo = almacen.config().destino;
  if (!codigo) {
    codigo = await pedirCodigoTablet();
    if (!codigo) return;
    if (!almacen.guardarConfig({ destino: codigo })) aviso(SIN_ESPACIO, 7000);
    pintarBotonEnviar();
  }
  enviandoBq = true; pintarBotonEnviar();
  try {
    // Primero se guarda (si hay algo nuevo); lo que se envía es lo guardado.
    if (!bosquejoActual() || hayCambiosBq()) { if (!await guardarBosquejoForm($("#f-bosquejo"), { cerrar: false })) return; }
    const b = bosquejoActual();
    if (!b) return;
    const canal = crearCanal(await temaTelefono(codigo), { leer: leerEnvio });
    const res = await enviarBosquejo(canal, await claveDe(codigo), b);
    aviso(res === "confirmado" ? "Enviado a la tablet" : "Enviado: aparecerá cuando abras la app en la tablet (dentro de 12 horas)", res === "confirmado" ? 4000 : 8000);
  } catch (e) {
    console.error("Enviar a la tablet:", e);
    aviso(e?.tipo === "rechazo" ? "No se pudo enviar: el servicio no aceptó el mensaje" : "Sin conexión: no se pudo enviar", 7000);
  } finally { enviandoBq = false; pintarBotonEnviar(); }
}

async function cambiarTablet() {
  const codigo = await pedirCodigoTablet();
  if (!codigo) return;
  avisoGuardado(almacen.guardarConfig({ destino: codigo }) && "Tablet cambiada");
}

// Los ids de los envíos ya procesados (los últimos 50) se guardan aparte: al reabrir la app, el historial de 12 h no los repite.
const CLAVE_ENVIOS = "uc-envios-recibidos";
const enviosHechos = () => { try { const l = JSON.parse(localStorage.getItem(CLAVE_ENVIOS)); return Array.isArray(l) ? l.filter(x => typeof x === "string") : []; } catch { return []; } };
const guardarEnviosHechos = ids => { try { localStorage.setItem(CLAVE_ENVIOS, JSON.stringify(ids)); } catch { /* sin espacio: se repetiría como "repetido", sin dañar nada */ } };

// Tablet: escucha el tema del código mientras la app esté abierta y, al abrir, revisa las últimas 12 h.
let cerrarTelefono = null, generacionTel = 0, colaTel = Promise.resolve();
async function conectarTelefono() {
  cerrarTelefono?.(); cerrarTelefono = null;
  const mia = ++generacionTel; // un código nuevo deja sin efecto todo lo que quedó en vuelo del anterior
  const codigo = almacen.config().telefono;
  if (!codigo) return;
  try {
    const [clave, tema] = await Promise.all([claveDe(codigo), temaTelefono(codigo)]);
    if (mia !== generacionTel) return;
    const canal = crearCanal(tema, { leer: leerEnvio });
    const receptor = crearReceptor(clave, (b, envio) => alLlegarBosquejo(canal, b, envio), { yaHechos: enviosHechos(), alHechos: guardarEnviosHechos });
    // De uno en uno: dos envíos no se pisan al guardar. Si uno falla, ya se avisó; el siguiente sigue.
    const procesar = m => { colaTel = colaTel.then(() => (mia === generacionTel ? receptor.recibir(m) : null)).catch(e => console.error("Bosquejo recibido:", e)); };
    const recientes = async () => { for (const m of await recientesHastaLograr(canal, "telefono", { vigente: () => mia === generacionTel }) ?? []) procesar(m); };
    cerrarTelefono = canal.escuchar(procesar, undefined, recientes);
    recientes();
  } catch (e) { console.error("Conectar el teléfono:", e); }
}

async function alLlegarBosquejo(canal, b, envio) {
  const r = await recibirBosquejo(almacen, b);
  if (r.estado === "sin_espacio") { aviso(SIN_ESPACIO, 8000); throw new Error("Sin espacio para guardar el bosquejo"); }
  if (r.estado === "invalido") return;
  // Ya estaba: no se anuncia otra vez, pero se confirma (el teléfono pudo no haber oído la primera confirmación).
  if (r.estado === "repetido" && !almacen.persistido()) return;
  canal.publicar(mensajeRecibido(envio, Date.now())).catch(() => { /* sin red: el teléfono dirá que quedó pendiente */ });
  if (r.estado === "repetido") return;
  aviso(`Llegó el bosquejo «${r.titulo}» del teléfono${r.conflicto ? ". Las citas del domingo no se cambiaron: revisa el bosquejo" : ""}`, r.conflicto ? 9000 : 6000);
  if (vista === "bosquejo" && !editandoB) pintar(); // la lista se actualiza sola; si se está editando, no se toca lo escrito
}

// ---------- Biblia y búsqueda ----------
function vistaBiblia() {
  const h = almacen.historial()[0];
  const ultimo = h && refDeCodigo(h.cita.codigo);
  const libro = libroSel && LIBROS.find(l => l[0] === libroSel);
  const libros = testamento === "at" ? LIBROS.slice(0, 39) : LIBROS.slice(39);
  return `${saludo()}<h1>Biblia</h1>
    <form id="f-buscar" autocomplete="off">${ic("bus", "style='color:var(--sub)'")}
      <input id="q" type="search" enterkeyhint="search" value="${esc(busqueda?.consulta || "")}" placeholder="Una cita (jn 3 16) o unas palabras del versículo" aria-label="Cita o texto">
      <button type="submit" class="btn pri" id="b-abrir" disabled>Abrir</button></form>
    <div id="pista" class="pista"></div>
    <div id="resultados">${busqueda ? htmlResultados() : ""}</div>
    ${busqueda ? "" : `${ultimo ? `<div class="acciones"><button class="btn peq" data-capitulo="${enc({ codigo: ultimo.codigo, cap: ultimo.cap })}">${ic("bib")}Seguir leyendo: <b class="seguir-cap">${esc(etiquetaRef({ ...ultimo, v1: null, v2: null }))}</b></button></div>` : ""}
    <div class="pestanas" style="margin-top:16px"><button class="${testamento === "at" ? "on" : ""}" data-testamento="at">Antiguo Testamento</button><button class="${testamento === "nt" ? "on" : ""}" data-testamento="nt">Nuevo Testamento</button></div>
    ${libro ? `<div class="cab-dom" style="margin-bottom:10px"><h2 style="margin:0">${esc(libro[1])}</h2><button class="enlace" data-libro="">Todos los libros</button></div>
        <div class="caps">${Array.from({ length: libro[2] }, (_, i) => `<button data-capitulo="${enc({ codigo: libro[0], cap: i + 1 })}">${i + 1}</button>`).join("")}</div>`
      : `<div class="libros">${libros.map(l => `<button data-libro="${l[0]}">${esc(l[1])}</button>`).join("")}</div>`}`}`;
}

function pista() {
  const q = $("#q").value, p = $("#pista"), b = $("#b-abrir");
  b.disabled = !q.trim();
  if (!q.trim()) { p.innerHTML = ""; b.textContent = "Abrir"; return; }
  const r = parseCita(q);
  b.textContent = r.ok ? "Abrir" : "Buscar";
  p.innerHTML = r.ok
    ? `Se abrirá <b>${esc(r.etiqueta)}</b>${r.corregido ? " (ordené el rango)" : ""} <button type="button" class="estrella" data-fav="${enc(citaDe(r))}" aria-label="Guardar en favoritos">${ic("est")}</button>`
    : `Pulsa Buscar para buscar esas palabras en tus Biblias${r.sugerencias.length ? " · ¿Quisiste decir?" : ""}
      ${r.sugerencias.map(s => `<button type="button" class="sugerencia" data-sugerir="${esc(s + (r.numeros ? " " + r.numeros : ""))}">${esc(s)}</button>`).join("")}`;
}

// El índice de búsqueda se arma por partes (sin congelar la pantalla) y una sola vez. Si falla, se descarta
// para que la próxima búsqueda lo intente de nuevo. Se empieza a armar al abrir la vista Biblia.
function prepararIndice() {
  if (!indice) {
    const p = armarIndiceDesde(biblias).catch(e => { if (indice === p) indice = null; throw e; });
    indice = p;
  }
  return indice;
}

async function buscarTexto(consulta, sigla = null) {
  const mia = busqueda = { consulta, sigla, resultados: null, versiones: busqueda?.versiones ?? [] };
  pintar();
  const mostrar = () => { if (vista === "biblia" && busqueda === mia && $("#resultados")) $("#resultados").innerHTML = htmlResultados(); };
  try {
    mia.versiones = (await biblias.versiones()).map(m => m.sigla);
    if (!indice && $("#resultados")) $("#resultados").innerHTML = `<p class="meta">Preparando la búsqueda… (solo la primera vez)</p>`;
    const idx = await prepararIndice();
    if (busqueda !== mia) return;
    mia.resultados = buscar(idx, consulta, { sigla, max: 20 });
    mostrar();
  } catch (e) {
    console.error("Búsqueda:", e);
    if (busqueda === mia) { mia.error = true; mostrar(); }
    aviso("No se pudo preparar la búsqueda, intenta de nuevo");
  }
}

// Resalta las palabras completas de la consulta sobre el texto ya escapado (nunca dentro de una palabra).
function resaltar(texto, consulta) {
  const q = new Set(palabrasResaltar(consulta).flatMap(fichas));
  return texto.split(/([\p{L}\p{N}]+)/u).map((p, i) => i % 2 && q.has(fichas(p)[0]) ? `<mark>${esc(p)}</mark>` : esc(p)).join("");
}
const recortar = t => t.length > 170 ? t.slice(0, t.lastIndexOf(" ", 165)) + "…" : t;

function htmlResultados() {
  const { consulta, sigla, resultados, versiones } = busqueda;
  const filtro = `<div class="modo">No es una cita, así que busqué ese texto en tus Biblias ·
    <button class="${sigla ? "" : "on"}" data-filtro="">Todas las versiones</button>
    ${versiones.length > 1 ? versiones.map(s => `<button class="${sigla === s ? "on" : ""}" data-filtro="${esc(s)}">Solo ${esc(s)}</button>`).join("") : ""}
    <button data-limpiar>✕ Limpiar</button></div>`;
  if (busqueda.error) return filtro + `<p class="vacio">No se pudo preparar la búsqueda, intenta de nuevo</p>`;
  if (!resultados) return filtro + `<p class="meta">Buscando…</p>`;
  if (!versiones.length) return filtro + `<p class="vacio">Primero carga una Biblia en Configuración.</p>`;
  if (!resultados.length) return filtro + `<p class="vacio">No encontré versículos con esas palabras. Prueba con menos palabras o con otras más particulares.</p>`;
  return filtro + `<div class="resultados">${resultados.map((r, i) => {
    const ref = { codigo: LIBROS[r.libro - 1][0], cap: r.cap, v1: r.v, v2: null };
    const cita = { codigo: codigoRef(ref), etiqueta: etiquetaRef(ref) };
    return `<button class="res" data-cita="${enc(cita)}" data-sigla="${esc(r.sigla)}"><span class="ref">${esc(cita.etiqueta)}</span>
      <span><span class="t">${resaltar(recortar(r.texto), consulta)}</span><small>${esc(r.sigla)}${i === 0 ? " · MEJOR COINCIDENCIA" : ""}</small></span></button>`;
  }).join("")}</div>`;
}

// ---------- Guardados ----------
function vistaGuardados() {
  const tabs = `<h1>Guardados</h1><div class="pestanas"><button class="${pestana === "historial" ? "on" : ""}" data-pestana="historial">Historial</button><button class="${pestana === "favoritos" ? "on" : ""}" data-pestana="favoritos">Favoritos</button></div>`;
  const fila = (cita, extra, accion) => `<div class="fila"><button class="abrir" data-cita="${enc(cita)}"><span class="abr">${esc(abreviatura(cita.codigo.slice(0, 3)))}</span>
    <span><span class="ref-txt">${esc(cita.etiqueta)}</span>${extra ? ` <small>· ${esc(extra)}</small>` : ""}</span></button>${accion}</div>`;
  if (pestana === "historial") {
    const h = almacen.historial();
    return tabs + (h.length ? `<div class="card">${h.map(x => fila(x.cita, hace(x.cuando),
      `<button class="estrella" data-fav="${enc(x.cita)}" aria-label="Guardar en favoritos">${ic("est")}</button>`)).join("")}</div>`
      : `<p class="vacio">Aquí aparecerán los pasajes que abras.</p>`);
  }
  const porSerie = new Map();
  for (const f of almacen.favoritos()) porSerie.set(f.serie, [...(porSerie.get(f.serie) || []), f]);
  if (!porSerie.size) return tabs + `<p class="vacio">Toca la estrella en cualquier pasaje para guardarlo en una serie.</p>`;
  return tabs + almacen.series().map(s => `<div class="serie">${esc(s)}</div><div class="card">${porSerie.get(s)
    .sort((x, y) => ordenBiblico(x.cita.codigo) - ordenBiblico(y.cita.codigo))
    .map(f => fila(f.cita, "", `<button class="estrella" data-quitar="${esc(f.id)}" aria-label="Quitar de favoritos">${ic("x")}</button>`)).join("")}</div>`).join("");
}

function pedirSerie(cita) {
  favPendiente = cita;
  $("#fav-etiqueta").textContent = cita.etiqueta;
  $("#fav-nueva").value = "";
  $("#fav-series").innerHTML = almacen.series().map(s => `<button type="button" class="chip" data-serie="${esc(s)}">${esc(s)}</button>`).join("");
  $("#dlg-fav").showModal();
}

// ---------- Configuración ----------
function aplicarTema() {
  const c = almacen.config(), oscuro = c.tema === "oscuro";
  document.documentElement.dataset.tema = oscuro ? "oscuro" : "claro";
  document.documentElement.dataset.letra = c.letra;
  $('meta[name="theme-color"]')?.setAttribute("content", oscuro ? "#000000" : "#f2f2f7");
}

// Resultado de «Probar conexión». Se redibuja solo su renglón, para no borrar lo que se esté escribiendo en Configuración.
let pruebaC = null, pruebaNo = 0;
const htmlPrueba = () => !pruebaC ? "" : pruebaC.probando ? `<span class="pill">Probando…</span>`
  : `<span class="pill ${pruebaC.ok ? "ok" : "mal"}">● ${pruebaC.ok ? "Responde" : "Con problema"}</span> ${esc(pruebaC.texto)}`;
function pintarPrueba() {
  const el = $("#c-prueba"), b = $("#c-probar");
  if (el) { el.innerHTML = htmlPrueba(); el.hidden = !pruebaC; }
  if (pruebaC) $("#c-estado")?.remove(); // manda lo que diga la prueba
  if (b) b.disabled = !!pruebaC?.probando;
}
async function hacerPrueba() {
  const mia = ++pruebaNo;
  pruebaC = { probando: true }; pintarPrueba();
  const r = await probarConexion();
  if (mia !== pruebaNo) return; // se desconectó o se pidió otra prueba
  pruebaC = r; pintarPrueba();
}

function vistaConfig() {
  const c = almacen.config();
  const seg = (attr, ops, val) => `<span class="seg">${ops.map(([v, t, st]) => `<button class="${v === val ? "on" : ""}" data-${attr}="${v}" ${st ? `style="${st}"` : ""}>${t}</button>`).join("")}</span>`;
  const estado = !c.pantalla ? "" : pruebaC ? "" : proy.activo && sinRespuesta() ? `<span class="pill mal" id="c-estado">● Sin respuesta</span>` : proy.respuesta ? `<span class="pill ok" id="c-estado">● Responde</span>` : "";
  // Dos columnas que se llenan por separado: Apariencia (la más alta) a la izquierda y las otras tres a la derecha,
  // así ninguna tarjeta deja un hueco debajo de otra.
  return `<h1>Configuración</h1><div class="cfg"><div class="cfg-col">
    <section class="card"><h2>Apariencia</h2>
      <form id="f-pastor" class="lin saludo-f"><label for="c-pastor">Saludo<small>La app dice «Buenos días, …» con lo que escribas aquí</small></label>
        <span class="saludo-campo"><input id="c-pastor" class="campo" maxlength="40" value="${esc(c.pastor)}" placeholder="Por ejemplo: pastor Juan Pérez" autocomplete="off" autocapitalize="sentences" spellcheck="false">
        <button class="btn pri peq">Guardar</button></span></form>
      <div class="lin">Tema ${seg("tema", [["claro", "Claro"], ["oscuro", "Oscuro"]], c.tema)}</div>
      <div class="lin">Tamaño de letra ${seg("letra", [["normal", "A", "font-size:14px"], ["grande", "A", "font-size:18px"], ["muy-grande", "A", "font-size:22px"]], c.letra)}</div>
      <div class="lin">Orientación de la pantalla ${seg("orientacion", [["horizontal", "Horizontal"], ["vertical", "Vertical"]], c.orientacion)}</div>
      <div class="lin"><p class="texto-biblia" id="c-previa" style="margin:0;font-size:calc(var(--base) * 1.1)"><span class="ref">Juan 3:16</span></p></div></section></div>
    <div class="cfg-col"><section class="card"><h2>Pantalla de proyección</h2>
      ${c.pantalla ? `<div class="lin">Código de la pantalla <b>${esc(c.pantalla)}</b> ${estado}</div>
        <div class="lin prueba" id="c-prueba" role="status" ${pruebaC ? "" : "hidden"}>${htmlPrueba()}</div>
        <div class="lin meta">Lo que proyectas aparece en la pantalla de la iglesia.</div>
        <div class="acciones"><button type="button" class="btn peq pri" id="c-probar" ${pruebaC?.probando ? "disabled" : ""}>Probar conexión</button>
          <button type="button" class="btn peq peli" id="c-desconectar">Desconectar la pantalla</button></div>`
      : `<form id="f-pantalla" class="lin" style="display:grid;gap:10px;border:0"><label class="meta" for="c-pantalla">Código que muestra la pantalla de la iglesia (tecla F2)</label>
        <input id="c-pantalla" class="campo" placeholder="UC-XXXX-XXXX" autocomplete="off" autocapitalize="characters" autocorrect="off" spellcheck="false" maxlength="20">
        <div><button class="btn pri peq">Conectar</button></div></form>`}</section>
    <section class="card"><h2>Teléfono</h2>
      ${c.telefono ? `<div class="lin meta">Código de esta tablet</div><div class="codigo-tel" id="c-codigo-tel">${esc(c.telefono)}</div>
        <div class="lin meta">En el teléfono, abre esta app, escribe el bosquejo y toca «Enviar a la tablet». La primera vez te pedirá este código.</div>
        <div class="acciones"><button type="button" class="btn peq" id="c-cambiar-codigo">Cambiar código</button>
          <button type="button" class="btn peq peli" id="c-borrar-codigo">Borrar código</button></div>`
      : `<div class="lin meta">Escribe el bosquejo en el teléfono y recíbelo aquí, listo para presentar.</div>
        <div class="acciones"><button type="button" class="btn pri peq" id="c-conectar-tel">Conectar un teléfono</button></div>`}</section>
    <section class="card" id="c-versiones"><h2>Versiones de la Biblia</h2><p class="meta">Cargando…</p></section>
    <section class="card"><h2>Copia de respaldo</h2>
      <div class="lin">Última copia <b>${c.ultimoRespaldo ? esc(hace(c.ultimoRespaldo)) : "nunca"}</b></div>
      <div class="lin meta">Domingos, favoritos e historial. Guárdala fuera de la tablet (WhatsApp, Drive o correo).</div>
      <div class="acciones"><button type="button" class="btn pri peq" id="c-compartir">Compartir copia</button>
        <button type="button" class="btn peq" id="c-exportar">Descargar</button>
        <label class="btn peq">Restaurar…<input type="file" id="c-importar" accept="application/json,.json,text/plain,.txt" hidden></label></div></section></div>
  </div>`;
}

async function pintarVersiones() {
  const s = $("#c-versiones");
  const [ms, principal] = await Promise.all([biblias.versiones(), biblias.principal()]);
  if (!s?.isConnected) return;
  const n = x => x.toLocaleString("es");
  s.innerHTML = `<h2>Versiones de la Biblia</h2>
    ${ms.length ? ms.map(m => `<div class="lin version"><span><b>${esc(m.sigla)}</b> · ${esc(m.nombre)}
      <small>${n(m.resumen.libros)} libros, ${n(m.resumen.versiculos)} versículos${m.resumen.agrupados ? ` (${n(m.resumen.agrupados)} agrupados)` : ""}</small></span>
      <span class="acciones" style="margin:0">${m.sigla === principal ? `<span class="pill">Principal</span>` : `<button class="btn peq" data-principal="${esc(m.sigla)}">Hacer principal</button>`}
      <button class="btn peq peli" data-quitar-version="${esc(m.sigla)}">Quitar</button></span></div>`).join("")
      : `<p class="meta">No hay ninguna Biblia cargada. Carga un archivo XML (formato Zefania o «bible»).</p>`}
    <div class="acciones"><label class="btn peq">Cargar archivo<input type="file" id="c-biblia" accept=".xml,.XML,text/xml,application/xml" hidden></label></div>`;
  const cap = principal && await biblias.capitulo(principal, "JHN", 3);
  const p = $("#c-previa");
  if (cap?.[16] && p?.isConnected) p.innerHTML = `<b class="num">16</b>${esc(cap[16])} <span class="ref">Juan 3:16</span>`;
}

const nombreCopia = ext => `united-church-respaldo-${hoyISO()}.${ext}`;
function descargarCopia(texto, msg) {
  try {
    const blob = new Blob([texto], { type: "application/json" });
    const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: nombreCopia("json") });
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  } catch (e) {
    console.error("Descarga de la copia:", e);
    return aviso("No se pudo preparar la descarga de la copia. Intenta con «Compartir copia».", 8000);
  }
  almacen.marcarRespaldo(); pintar(); aviso(msg, 8000);
}

// Orientación fija según Configuración (la app no gira sola). Si el navegador no deja, avisa una sola vez.
let avisoOrientacion = false;
// Al abrir la app se fija en silencio; solo si el pastor la elige en Configuración y no se puede, se avisa.
async function fijarOrientacion({ callado = false } = {}) {
  const modo = almacen.config().orientacion === "vertical" ? "portrait" : "landscape";
  try { await screen.orientation.lock(modo); }
  catch {
    if (callado || avisoOrientacion) return;
    avisoOrientacion = true; aviso("Tu tablet no permite fijar la orientación desde la app", 6000);
  }
}

function desconectar() {
  almacen.guardarConfig({ pantalla: null }); soltarPantalla(); presentacion.soltar(); proy.respuesta = null; pruebaC = null; pruebaNo++;
  conectarPantalla(); pintar();
  return almacen.persistido();
}

// Pinta el lector; si el pasaje no se puede abrir, avisa en vez de dejar la pantalla a medias.
const repintarLector = () => pintarLector(lectura).then(sincronizarProyeccion)
  .catch(e => { console.error("Lector:", e); aviso("No se pudo abrir el pasaje"); });

// ---------- Navegación ----------
function pintar() {
  aplicarTema();
  $("#vista").classList.remove("entra", "sale"); // el deslizamiento es de una sola vez: no se repite al redibujar
  const completa = vista === "lector" || vista === "presentar"; // a pantalla completa, sin la barra lateral
  luzDelLector(completa); // la tablet no se apaga mientras se lee o se presenta
  document.body.classList.toggle("en-lector", completa);
  $("#vista").innerHTML = { domingo: vistaDomingo, biblia: vistaBiblia, bosquejo: vistaBosquejo, guardados: vistaGuardados, config: vistaConfig, lector: () => vistaLector(lectura),
    presentar: () => vistaPresentar(presentacion, { hora: horaActual(), versiones: versionesP }) }[vista]();
  ajustarRelojP();
  if (vista === "presentar") { pintarHerramientas(); pintarMasTexto(); }
  document.querySelectorAll(".nav [data-ir]").forEach(b => b.classList.toggle("activa", b.dataset.ir === vista));
  if (vista === "domingo" && editando) { previstaDomingo(); baseEd = valoresEditor(); }
  revisarBq = [];
  if (vista === "bosquejo" && editandoB) { revisarFormBq(); baseBq = crudoDeForm(); }
  if (vista === "biblia") pista();
  if (vista === "config") pintarVersiones();
  if (vista === "lector") repintarLector();
}

// Cada paso guarda qué se veía; al volver, se retoma la misma pantalla y a la misma altura.
const estadoNav = () => ({ vista, lectura: vista === "lector" ? lectura : null, sub: subActual() });
const recordarAltura = () => history.replaceState({ ...history.state, y: $("#vista").scrollTop }, "");
const deslizar = clase => $("#vista").classList.add(clase); // después de pintar(), que quita la anterior
function ir(v, nueva = false) {
  if (v !== vista || nueva) { recordarAltura(); vista = v; history.pushState(estadoNav(), "", "#" + v); }
  pintar(); $("#vista").scrollTop = 0;
}
// Abre una pantalla de adentro de la misma pestaña (las citas, el historial, un editor).
function entrar(cambios) {
  recordarAltura();
  ponerSub({ ...subActual(), ...cambios }); history.pushState(estadoNav(), "", "#" + vista);
  pintar(); $("#vista").scrollTop = 0; deslizar("entra");
}
// Volver tarda un instante: mientras tanto no se aceptan toques (un doble toque en «Atrás» no retrocede dos pantallas).
let volviendo = 0;
function volver() {
  if (volviendo) return;
  volviendo = setTimeout(() => { volviendo = 0; }, 1500); // por si no había a dónde volver
  history.back();
}
window.addEventListener("popstate", ev => {
  clearTimeout(volviendo); volviendo = 0;
  const v = VISTAS.includes(ev.state?.vista) ? ev.state.vista : vistaDeHash(), misma = v === vista;
  ponerSub(ev.state?.sub);
  if ((v === "lector" && !ev.state?.lectura) || (v === "presentar" && !presentacion.activa())) { vista = vistaInicial(); ponerSub(); }
  else { vista = v; if (v === "lector") { lectura = ev.state.lectura; alVolver(lectura); } }
  pintar(); $("#vista").scrollTop = ev.state?.y ?? 0;
  if (misma) deslizar("sale");
  if (vista === "domingo" && editando) ofrecerBorrador();
  if (vista === "bosquejo" && editandoB) ofrecerBorradorBq();
});

// ---------- Eventos ----------
document.addEventListener("click", async ev => {
  const t = ev.target.closest("button,[data-ir]");
  if (!t || volviendo) return;
  const d = t.dataset;
  if (d.ir) {
    if (!await puedeSalirEditor() || !await puedeSalirBosquejo()) return;
    // Tocar la pestaña en la que ya se está vuelve a su entrada.
    const adentro = d.ir === vista && ((vista === "domingo" && (editando || pantD !== "inicio")) || (vista === "bosquejo" && (editandoB || pantB !== "inicio")));
    ponerSub(); ir(d.ir, adentro);
    // Al entrar a Biblia se escribe de una vez, salvo que ya haya resultados o un pasaje abierto en pantalla (no abrir el teclado).
    if (d.ir === "biblia" && !busqueda && !proy.activo) $("#q")?.focus();
    // Con la tablet quieta en la vista Biblia (nunca desde el lector) se empieza a armar la búsqueda.
    if (d.ir === "biblia" && !proy.activo) prepararIndice().catch(() => {});
    return;
  }
  if (t.hasAttribute("data-volver")) return volver();
  // Inicio: de un salto a la pantalla principal (Domingo, o Biblia si no hay domingo), sin ir atrás varias veces.
  // Lo proyectado sigue en la pantalla de la iglesia; "Seguir sermón" vuelve a la cita.
  if (t.hasAttribute("data-inicio")) { ponerSub(); return ir(vistaInicial()); }
  if (t.hasAttribute("data-atras")) {
    if (!await puedeSalirEditor() || !await puedeSalirBosquejo()) return;
    return volver();
  }
  if (t.hasAttribute("data-buscar")) { ir("biblia"); return $("#q")?.focus(); }
  if (d.presentar !== undefined) return presentarBosquejo(d.presentar);
  if (t.hasAttribute("data-p-ant")) return presentacion.anterior();
  if (t.hasAttribute("data-p-sig")) return presentacion.siguiente();
  if (d.pIr !== undefined) return presentacion.irA(Number(d.pIr));
  if (d.pVersion) return presentacion.cambiarVersion(d.pVersion);
  if (t.hasAttribute("data-p-mas")) { // baja casi una pantalla: las dos últimas líneas quedan arriba para no perder el hilo
    const n = $(".p-notas");
    return n.scrollBy({ top: n.clientHeight - 130, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }
  if (t.hasAttribute("data-p-reintentar")) return presentacion.reintentar();
  if (t.hasAttribute("data-p-quitar")) return quitarPresentacion();
  if (t.hasAttribute("data-proyectar")) return proyectarActual();
  if (t.hasAttribute("data-reintentar")) return reintentar();
  if (d.parte) return cambiarParte(Number(d.parte));
  if (t.hasAttribute("data-quitar-pantalla")) return quitarDePantalla();
  if (t.id === "b-enviar") return enviarATablet();
  if (t.id === "b-cambiar-tablet") return cambiarTablet();
  if (t.id === "c-conectar-tel") {
    const ok = almacen.guardarConfig({ telefono: generarCodigo() }); conectarTelefono(); pintar();
    return avisoGuardado(ok && "Listo: escribe este código en el teléfono");
  }
  if (t.id === "c-cambiar-codigo") {
    if (!await confirmar("¿Cambiar el código? El teléfono que usas ahora ya no podrá enviar hasta que le escribas el código nuevo.", "Sí, cambiar", "Cancelar")) return;
    const ok = almacen.guardarConfig({ telefono: generarCodigo() }); conectarTelefono(); pintar();
    return avisoGuardado(ok && "Código nuevo listo");
  }
  // Borrar el código: este aparato deja de recibir bosquejos y vuelve a tener «Enviar a la tablet».
  if (t.id === "c-borrar-codigo") {
    if (!await confirmar("¿Borrar el código? Este aparato dejará de recibir bosquejos del teléfono y podrá enviarlos a otra tablet.", "Sí, borrar", "Cancelar")) return;
    const ok = almacen.guardarConfig({ telefono: null }); conectarTelefono(); pintar();
    return avisoGuardado(ok && "Código borrado: este aparato ya puede enviar a la tablet");
  }
  if (t.id === "c-probar") return hacerPrueba();
  if (t.id === "c-desconectar") {
    const queda = proy.activo ? " Lo que está proyectado se queda en la pantalla." : "";
    if (!await confirmar(`¿Desconectar la pantalla de la iglesia?${queda} Tendrás que escribir el código otra vez.`, "Sí, desconectar", "Cancelar")) return;
    desconectar(); return avisoGuardado("Pantalla desconectada");
  }
  // Desde el lector: letra y tema cambian al instante, sin volver a dibujar el pasaje (no se pierde la posición).
  if (d.letraPaso) {
    const i = LETRAS.indexOf(almacen.config().letra) + Number(d.letraPaso);
    if (!LETRAS[i]) return;
    almacen.guardarConfig({ letra: LETRAS[i] }); aplicarTema(); pintarHerramientas(); pintarMasTexto(); return avisoGuardado();
  }
  if (t.hasAttribute("data-tema-cambiar")) {
    almacen.guardarConfig({ tema: almacen.config().tema === "oscuro" ? "claro" : "oscuro" });
    aplicarTema(); pintarHerramientas(); return avisoGuardado();
  }
  if (d.verDomingo) return entrar({ pantD: "plan", verDomingo: d.verDomingo });
  if (t.hasAttribute("data-historial-dom")) return entrar({ pantD: "historial" });
  if (t.hasAttribute("data-bq-historial")) return entrar({ pantB: "historial" });
  if (t.hasAttribute("data-bq-agenda")) return entrar({ pantB: "agenda" });
  if (t.id === "a-copiar") return copiarInstrucciones();
  if (t.id === "a-pegar") return pegarAgenda();
  if (t.id === "a-llenar") return llenarDeAgenda();
  if (d.tema) { almacen.guardarConfig({ tema: d.tema }); pintar(); return avisoGuardado(); }
  if (d.letra) { almacen.guardarConfig({ letra: d.letra }); pintar(); return avisoGuardado(); }
  if (d.orientacion) { almacen.guardarConfig({ orientacion: d.orientacion }); pintar(); fijarOrientacion(); return avisoGuardado(); }
  if (d.capitulo) {
    const c = dec(d.capitulo);
    return abrirCapitulo(c.codigo, c.cap);
  }
  if (d.versiculo) { const r = dec(d.versiculo); return abrir({ codigo: codigoRef(r), etiqueta: etiquetaRef(r) }, { navegando: true }); }
  if (d.libro !== undefined) { libroSel = d.libro || null; pintar(); return ($("#vista").scrollTop = 0); }
  if (d.testamento) { testamento = d.testamento; libroSel = null; return pintar(); }
  if (d.pestana) { pestana = d.pestana; return pintar(); }
  if (d.filtro !== undefined) return buscarTexto(busqueda.consulta, d.filtro || null);
  if (t.hasAttribute("data-limpiar")) { busqueda = null; return pintar(); }
  if (t.hasAttribute("data-completo")) {
    lectura.completo = !lectura.completo; history.replaceState({ vista, lectura }, "", "#lector");
    return repintarLector();
  }
  if (d.version) {
    const cuerpo = $("#l-cuerpo"), y = cuerpo.scrollTop;
    lectura.sigla = d.version; history.replaceState({ vista, lectura }, "", "#lector");
    try { await pintarLector(lectura); cuerpo.scrollTop = y; await sincronizarProyeccion(); }
    catch (e) { console.error("Lector:", e); aviso("No se pudo abrir el pasaje"); }
    return;
  }
  if (d.principal) { await biblias.hacerPrincipal(d.principal); return pintarVersiones(); }
  if (d.quitarVersion) {
    if (!await confirmar(`¿Quitar la versión ${d.quitarVersion} de esta tablet?`, "Sí, quitar", "Cancelar")) return;
    await biblias.quitar(d.quitarVersion); indice = null; aviso("Versión quitada"); return pintarVersiones();
  }
  if (d.domPaso) {
    const dom = lectura?.domingo, dm = dom && almacen.domingos().find(x => x.id === dom.id), i = dom ? dom.i + Number(d.domPaso) : -1;
    if (dm?.citas[i]) abrir(dm.citas[i], { domingo: { id: dm.id, i } });
    return;
  }
  if (d.empezar) {
    const dm = almacen.domingos().find(x => x.id === d.empezar);
    if (!dm?.citas.length) return;
    const i = dm.citas[Number(d.desde)] ? Number(d.desde) : 0; // "Seguir sermón" retoma la cita en la que iba
    abrir(dm.citas[i], { domingo: { id: dm.id, i } });
    if (hayPantalla()) proyectarActual();
    return;
  }
  if (d.cita) return abrir(dec(d.cita), { domingo: d.domingoI ? dec(d.domingoI) : null, sigla: d.sigla || null });
  if (d.fav) return pedirSerie(dec(d.fav));
  if (d.quitar) { almacen.quitarFavorito(d.quitar); pintar(); return avisoGuardado(); }
  if (d.sugerir !== undefined) { $("#q").value = d.sugerir; pista(); return $("#q").focus(); }
  if (d.editar !== undefined) {
    entrar({ editando: true, domingoSel: d.editar || null });
    return ofrecerBorrador();
  }
  if (d.bqAbrir !== undefined) {
    entrar({ editandoB: true, bosquejoSel: d.bqAbrir || null });
    return ofrecerBorradorBq();
  }
  if (t.hasAttribute("data-bq-agregar")) {
    const c = crudoDeForm();
    if (!c || c.puntos.length >= MAX_PUNTOS) return;
    c.puntos.push({ frase: "", versos: "", explicacion: "", ilustracion: "" });
    repintarFormBq(c); guardarBorradorBq(); return $(`#p${c.puntos.length - 1}-frase`)?.focus();
  }
  if (d.bqQuitar !== undefined) {
    const i = Number(d.bqQuitar), p = crudoDeForm()?.puntos[i];
    if (!p || crudoDeForm().puntos.length < 2) return;
    if ((p.frase + p.versos + p.explicacion + p.ilustracion).trim()
      && !await confirmar(`¿Quitar el punto ${i + 1} con todo lo que escribiste en él?`, "Sí, quitar", "Cancelar")) return;
    const c = crudoDeForm();
    if (!c || c.puntos.length < 2) return;
    c.puntos.splice(i, 1);
    repintarFormBq(c); return guardarBorradorBq();
  }
  if (t.id === "b-borrar") {
    if (!await confirmar("¿Borrar este bosquejo? El domingo no se toca.", "Sí, borrar", "Cancelar")) return;
    almacen.borrarBosquejo(bosquejoSel); borrarBorradorBq(); volver();
    return avisoGuardado("Bosquejo borrado");
  }
  if (d.serie) { document.querySelectorAll("#fav-series .chip").forEach(c => c.classList.toggle("sel", c === t)); $("#fav-nueva").value = d.serie; }
  if (t.id === "d-borrar" && await confirmar("¿Borrar este domingo?", "Sí, borrar", "Cancelar")) {
    almacen.borrarDomingo(domingoSel); borrarBorrador(); volver();
    avisoGuardado("Domingo borrado");
  }
  if (t.id === "c-exportar") descargarCopia(almacen.exportar(), `Se inició la descarga de la copia (${nombreCopia("json")}). Búscala en la carpeta Descargas.`);
  if (t.id === "c-compartir") {
    const texto = almacen.exportar();
    const file = new File([texto], nombreCopia("txt"), { type: "text/plain" });
    let motivo = "Este dispositivo no permite compartir archivos";
    if (navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: "Copia de United Church", text: "Copia de respaldo de United Church (guárdala en Drive, WhatsApp o correo)." });
        almacen.marcarRespaldo(); pintar(); return aviso("Copia compartida");
      } catch (e) {
        if (e?.name === "AbortError") return;   // el pastor cerró el menú de compartir
        console.error("Compartir:", e);
        motivo = `No se pudo compartir la copia (${e?.message || e?.name || "motivo desconocido"})`;
      }
    }
    descargarCopia(texto, `${motivo}. Se inició la descarga de la copia.`);
  }
});

document.addEventListener("input", ev => {
  if (ev.target.id === "q") pista();
  if (ev.target.id === "d-citas") previstaDomingo();
  if (["d-fecha", "d-titulo", "d-citas"].includes(ev.target.id)) guardarBorradorEditor();
  if (ev.target.id === "a-texto") { textoAgenda = ev.target.value; errorAgenda(""); }
  if (ev.target.closest?.("#f-bosquejo")) { revisarFormBq(); guardarBorradorBq(); }
});

document.addEventListener("submit", ev => {
  ev.preventDefault();
  const f = ev.target;
  if (f.id === "f-buscar") {
    const q = $("#q").value.trim();
    if (!q) return;
    const r = parseCita(q);
    if (r.ok) { busqueda = null; return abrir(citaDe(r)); }
    return buscarTexto(q);
  }
  if (f.id === "f-domingo") {
    const ls = lineasDomingo($("#d-citas").value);
    if (!ls.length || ls.some(l => !l.r.ok)) return;
    const id = almacen.guardarDomingo({ id: domingoSel, fecha: $("#d-fecha").value, titulo: $("#d-titulo").value.trim(),
      citas: ls.map(l => ({ ...citaDe(l.r), ...(l.titulo ? { titulo: l.titulo } : {}) })) });
    if (!id) return aviso("Ese domingo no se puede guardar: revisa la fecha y las citas.", 6000);
    domingoSel = id;
    // Sin espacio: el editor queda abierto con lo escrito (y el borrador) para reintentar; no se dice "guardado".
    if (!almacen.persistido()) return aviso(`${SIN_ESPACIO}. Lo que escribiste sigue aquí.`, 8000);
    borrarBorrador(); volver(); aviso("Domingo guardado");
  }
  if (f.id === "f-bosquejo") return guardarBosquejoForm(f);
  if (f.id === "f-pastor") {
    almacen.guardarConfig({ pastor: $("#c-pastor").value }); pintar();
    return avisoGuardado(almacen.config().pastor ? "Saludo guardado" : "Saludo borrado");
  }
  if (f.id === "f-pantalla") {
    const codigo = normalizarCodigo($("#c-pantalla").value);
    if (!codigo) return aviso("Ese código no es válido. Cópialo de la pantalla (tecla F2), por ejemplo UC-7K4P-9QX2.", 6000);
    const ok = almacen.guardarConfig({ pantalla: codigo }); conectarPantalla(); pintar(); hacerPrueba(); // el código solo es válido si la pantalla contesta
    return aviso(ok ? "Código guardado: probando la conexión…" : "No se pudo guardar el código en la tablet: falta espacio", ok ? 3500 : 7000);
  }
  if (f.id === "f-tablet") {
    if (ev.submitter?.value !== "cancelar" && !normalizarCodigo($("#tablet-campo").value)) return ($("#tablet-error").hidden = false);
    return $("#dlg-tablet").close(ev.submitter?.value === "cancelar" ? "cancelar" : "ok");
  }
  if (f.id === "f-sigla") $("#dlg-sigla").close(ev.submitter?.value === "cancelar" ? "cancelar" : "ok");
  if (f.id === "f-fav") {
    const guardar = ev.submitter?.value !== "cancelar" && favPendiente;
    const ok = guardar ? almacen.agregarFavorito($("#fav-nueva").value, favPendiente) : false;
    $("#dlg-fav").close();
    if (guardar) { if (vista !== "lector") pintar(); aviso(ok ? "Guardado en favoritos" : almacen.persistido() ? "No se pudo guardar ese favorito" : SIN_ESPACIO, ok ? 3500 : 7000); }
  }
});

document.addEventListener("change", async ev => {
  if (ev.target.id === "c-biblia" && ev.target.files[0]) {
    const inp = ev.target, archivo = inp.files[0];
    inp.value = "";
    // La misma carga que la pantalla de la PC (src/importar.js): lee, pide sigla, confirma el reemplazo y guarda.
    try {
      await cargarBiblia(archivo, biblias, {
        avisar: aviso,
        invalidar: () => { indice = null; },
        pedirSigla,
        confirmar: sigla => confirmar(`Ya hay una versión ${sigla}. ¿Reemplazarla por este archivo?`, "Sí, reemplazar", "Cancelar"),
      });
    } catch (e) {
      console.error("Cargar Biblia:", e);
      aviso(e instanceof ErrorBiblia ? e.message : e?.cancelada ? "Carga cancelada"
        : "No se pudo guardar la Biblia (¿falta espacio en la tablet?). La versión anterior sigue igual.", e?.cancelada ? 3500 : 8000);
    }
    return pintarVersiones();
  }
  if (ev.target.id === "a-archivo" && ev.target.files[0]) {
    const inp = ev.target, archivo = inp.files[0];
    inp.value = "";
    if (archivo.size > 200000) return errorAgenda("Ese archivo es demasiado grande para ser un bosquejo.");
    try { ponerAgenda(await archivo.text()); }
    catch (e) { console.error("Leer bosquejo:", e); errorAgenda("No se pudo leer el archivo. Vuelve a elegirlo."); }
    return;
  }
  if (ev.target.id !== "c-importar" || !ev.target.files[0]) return;
  const inp = ev.target;
  // 1) Leer el archivo. 2) Restaurar los datos. 3) Pintar. Cada paso avisa qué falló.
  let texto;
  try { texto = await inp.files[0].text(); }
  catch (e) { console.error("Leer copia:", e); inp.value = ""; return aviso("No se pudo leer el archivo. Vuelve a elegirlo."); }
  if (await confirmar("Esto reemplaza todos los datos actuales por los de la copia. ¿Continuar?", "Sí, restaurar", "Cancelar")) {
    let n;
    try { n = almacen.importar(texto); }
    catch (e) {
      console.error("Restaurar copia:", e);
      inp.value = "";
      return aviso(e?.message === "Archivo no válido" ? "Ese archivo no es una copia válida de United Church" : "No se pudo restaurar la copia; tus datos siguen como estaban.", 7000);
    }
    borrarBorrador(); borrarBorradorBq(); ponerSub();
    try { pintar(); }
    catch (e) { console.error("Pintar tras restaurar:", e); inp.value = ""; return aviso("La copia se restauró, pero la pantalla no se pudo actualizar. Cierra y abre la app.", 8000); }
    const resto = n ? `${n} elementos dañados se omitieron. ` : "";
    aviso(almacen.persistido()
      ? `Copia restaurada. ${resto}Tu conexión con la pantalla no cambió.`
      : `Copia restaurada, pero no se pudo guardar en la tablet: falta espacio. ${resto}Tu conexión con la pantalla no cambió.`, 9000);
  }
  inp.value = "";
});

$("#dlg-fav").addEventListener("close", () => { favPendiente = null; });
$("#conf-si").addEventListener("click", () => $("#dlg-confirmar").close("si"));
$("#conf-no").addEventListener("click", () => $("#dlg-confirmar").close("no"));
$("#b-actualizar").addEventListener("click", () => location.reload());
// Al volver a la app, si sigue en el lector se pide de nuevo que la pantalla no se apague.
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") luzAlVolver(); });
// Pide al navegador que no borre los datos de la tablet cuando falte espacio (sin esperar la respuesta).
try { navigator.storage?.persist?.()?.catch?.(() => {}); } catch { /* no disponible */ }
{
  // Si al abrir se apartaron datos dañados, se avisa (queda una copia cruda en la tablet).
  const { descartados, ilegible, copia } = almacen.infoCarga();
  if (ilegible) aviso(`Los datos guardados no se pudieron leer y se apartaron${copia ? " (hay copia)" : ""}. Empiezas con la app vacía.`, 10000);
  else if (descartados) aviso(`${descartados} ${descartados === 1 ? "elemento dañado se apartó" : "elementos dañados se apartaron"}${copia ? " (hay copia)" : ""}`, 10000);
}
history.replaceState(estadoNav(), "", "#" + vista);
if ("serviceWorker" in navigator) {
  // Solo avisa si ya había una versión controlando la página (la primera instalación no es una actualización).
  const habia = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener("controllerchange", () => { if (habia) $("#actualizar").hidden = false; });
  // En la tablet la app casi nunca arranca de cero: también se busca versión nueva al volver a ella.
  navigator.serviceWorker.register("sw.js").then(reg => document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") reg.update().catch(() => {});
  })).catch(() => {});
}
conectarPantalla();
conectarTelefono();
fijarOrientacion({ callado: true });
// Si la app se recargó con un pasaje en la pantalla de la iglesia, se vuelve al lector en ese pasaje:
// así el pastor tiene a mano "Quitar" y "Reintentar" (la barra dice "Sin confirmar" hasta que la PC responda).
const refProyectada = proy.activo ? refDeCodigo(proy.codigo) : null;
if (refProyectada) abrir({ codigo: proy.codigo, etiqueta: etiquetaRef(refProyectada) }, { completo: !!proy.completo, sigla: proy.sigla });
else pintar();

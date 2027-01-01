/* ============================================================
   HorasApp Pro v2 — núcleo: utilidades, datos, cálculo, nóminas,
   migración y auditoría. Sin dependencias.
   ============================================================ */
"use strict";

const STORAGE_KEY = "horasapp_pro_v1";           // misma clave que la v1: los datos existentes se migran solos
const BACKUP_PRE_V2 = "horasapp_pro_v1_pre_v2";  // copia de seguridad previa a la migración
const SCHEMA = 2;
const APP_VERSION = "2.6.0";

const MESES = ["Enero","Febrero","Marzo","Abril","Mayo","Junio","Julio","Agosto","Septiembre","Octubre","Noviembre","Diciembre"];
const DIAS = ["Domingo","Lunes","Martes","Miércoles","Jueves","Viernes","Sábado"];
const DIAS_C = ["Dom","Lun","Mar","Mié","Jue","Vie","Sáb"];
const COLORES = ["#8a2be2","#16d6a4","#ffb020","#ff5c7a","#4cc9f0","#f472b6","#34d399","#fb923c","#60a5fa","#a78bfa"];

/* ---------- utilidades ---------- */
const $  = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const pad = n => String(n).padStart(2, "0");
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const num = v => { const n = parseFloat(String(v ?? "").replace(",", ".")); return isFinite(n) ? n : 0; };
const r2 = x => Math.round((x + (x >= 0 ? 1e-9 : -1e-9)) * 100) / 100;
const esc = s => String(s ?? "").replace(/[&<>"']/g, m => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m]));

/* Fechas: SIEMPRE locales (la v1 usaba toISOString y movía las semanas un día por la zona horaria). */
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseISO = s => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
const hoyISO = () => ymd(new Date());
const addDays = (s, n) => { const d = parseISO(s); d.setDate(d.getDate() + n); return ymd(d); };
const dowLun = s => (parseISO(s).getDay() + 6) % 7;                 // 0 = lunes
const mesDe = s => s.slice(0, 7);
const finMes = ym => { const [y, m] = ym.split("-").map(Number); return `${ym}-${pad(new Date(y, m, 0).getDate())}`; };
const addMeses = (ym, n) => { const [y, m] = ym.split("-").map(Number); const d = new Date(y, m - 1 + n, 1); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; };
const nombreMes = ym => `${MESES[+ym.slice(5, 7) - 1]} ${ym.slice(0, 4)}`;
const fechaDMY = s => s ? `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}` : "";
const fechaCorta = s => `${DIAS_C[parseISO(s).getDay()]} ${s.slice(8, 10)}`;
const rangoTxt = (a, b) => {
  if (a === b) return `${+a.slice(8, 10)} ${MESES[+a.slice(5, 7) - 1].slice(0, 3).toLowerCase()}`;
  const ma = MESES[+a.slice(5, 7) - 1].slice(0, 3).toLowerCase(), mb = MESES[+b.slice(5, 7) - 1].slice(0, 3).toLowerCase();
  return a.slice(5, 7) === b.slice(5, 7) ? `${+a.slice(8, 10)}–${+b.slice(8, 10)} ${mb}` : `${+a.slice(8, 10)} ${ma} – ${+b.slice(8, 10)} ${mb}`;
};

/* Semanas de un mes: lunes a domingo, recortadas por el día 1 y el último día del mes
   (así “cortan” las nóminas: p. ej. septiembre 2026 → Semana 1 = 1–6, Semana 2 = 7–13 …). */
function semanasDelMes(ym) {
  const n = +finMes(ym).slice(8, 10), sem = []; let cur = null;
  for (let d = 1; d <= n; d++) {
    const iso = `${ym}-${pad(d)}`;
    if (!cur || dowLun(iso) === 0) { cur = { n: sem.length + 1, desde: iso, hasta: iso, dias: [] }; sem.push(cur); }
    cur.hasta = iso; cur.dias.push(iso);
  }
  return sem;
}
const semanaDe = iso => semanasDelMes(mesDe(iso)).find(s => s.dias.includes(iso));

const fmtEur = n => (n < 0 ? "−" : "") + Math.abs(num(n)).toLocaleString("es-ES", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " €";
const fmtNum = (n, d = 2) => num(n).toLocaleString("es-ES", { minimumFractionDigits: d, maximumFractionDigits: d });
const fmtH = n => fmtNum(n, 2) + " h";
const hCorta = t => { if (!t) return ""; const [h, m] = t.split(":"); return m === "00" ? String(+h) : `${+h}:${m}`; };

function horasEntre(ent, sal, desc = 0) {
  if (!ent || !sal) return 0;
  const [h1, m1] = ent.split(":").map(Number), [h2, m2] = sal.split(":").map(Number);
  let min = (h2 * 60 + m2) - (h1 * 60 + m1); if (min < 0) min += 1440;
  return Math.max(0, (min - num(desc)) / 60);
}

/* ---------- estado global ---------- */
let S = null;

function configDefault() {
  return {
    irpf: 2, contingenciasComunes: 4.7, desempleo: 1.55, formacion: 0.1, mei: 0.15,
    valorHora: 12.59, puesto: "Camarero", servicioDefectoId: null,
    moneda: "€", tema: "oscuro", ocultarMontos: false,
    syncAuto: true
  };
}

/* Turnos de fábrica (el usuario puede crear más) */
function turnosDefault() {
  return [
    { id: "t_m1", codigo: "M1", nombre: "Mañana", tipo: "Mañana", tramos: [["08:00", "16:00"]], descanso: 0, color: "#ffb020", sistema: true },
    { id: "t_p", codigo: "P", nombre: "Partido", tipo: "Partido", tramos: [["09:00", "14:30"], ["18:30", "21:00"]], descanso: 0, color: "#4cc9f0", sistema: true },
    { id: "t_t1", codigo: "T1", nombre: "Tarde", tipo: "Tarde", tramos: [["14:00", "22:00"]], descanso: 0, color: "#a78bfa", sistema: true }
  ];
}
/* Complementos de la nómina real de TuETT (Gadel ETT, 01–06/09/2026).
   €/hora con 3 decimales: reproducen la nómina al céntimo y suman 12,59 €/h. */
const PLANTILLA_TUETT = [
  { nombre: "Salario base", valor: 8.62, cotiza: true },
  { nombre: "Prorrata pagas extras", valor: 1.567, cotiza: true },
  { nombre: "Prorrata vacaciones", valor: 0.784, cotiza: true },
  { nombre: "Bolsa vacaciones", valor: 0.866, cotiza: true },
  { nombre: "Plus transporte", valor: 0.529, cotiza: true },
  { nombre: "Uniformidad", valor: 0.224, cotiza: true }
];
const DED_TUETT = { irpf: 2, contingenciasComunes: 4.7, desempleo: 1.55, formacion: 0.1, mei: 0.15 };

/* ---------- almacenamiento ---------- */
const DB = {
  load() { try { const r = localStorage.getItem(STORAGE_KEY); return r ? JSON.parse(r) : null; } catch (e) { return null; } },
  save(d) {
    try { d.meta = Object.assign(d.meta || {}, { version: APP_VERSION, schema: SCHEMA, savedAt: new Date().toISOString() }); localStorage.setItem(STORAGE_KEY, JSON.stringify(d)); return true; }
    catch (e) { if (typeof toast === "function") toast("No se pudo guardar (almacenamiento lleno)", "err"); return false; }
  }
};

/* ---------- getters ---------- */
const getEtt = id => (S.etts || []).find(e => e.id === id);
const getHotel = id => (S.hoteles || []).find(h => h.id === id);
const getServ = id => (S.servicios || []).find(s => s.id === id);
const getTurno = id => (S.turnos || []).find(t => t.id === id);
const getJornada = id => (S.jornadas || []).find(j => j.id === id);
const getNomina = id => (S.nominas || []).find(n => n.id === id);
const nombreCentro = j => { const h = getHotel(j.hotelId); return h ? (h.zona ? `${h.nombre.trim()} (${h.zona.trim()})` : h.nombre.trim()) : (getServ(j.servicioId)?.nombre || "—"); };

/* ---------- turnos ---------- */
function turnoTexto(t) { return t.tramos.map(([a, b]) => `${hCorta(a)}-${hCorta(b)}`).join(" / "); }
function turnoEtiqueta(t) { return `${t.codigo} (${turnoTexto(t)})`; }
function turnoHoras(t) { return t.tramos.reduce((a, [x, y]) => a + horasEntre(x, y), 0) - num(t.descanso) / 60; }
const tramosKey = tr => tr.map(([a, b]) => a + "-" + b).join("|");
function tramosDe(j) {
  const t = [];
  if (j.horaEntrada && j.horaSalida) t.push([j.horaEntrada, j.horaSalida]);
  if (j.horaEntrada2 && j.horaSalida2) t.push([j.horaEntrada2, j.horaSalida2]);
  return t;
}
/* Turno de una jornada: el guardado, o el que coincide exactamente con su horario */
function turnoDeJornada(j) {
  const k = tramosKey(tramosDe(j));
  if (j.turnoId) { const t = getTurno(j.turnoId); if (t && tramosKey(t.tramos) === k) return t; }
  return (S.turnos || []).find(t => tramosKey(t.tramos) === k) || null;
}
function aplicarTurno(j, t) {
  j.turnoId = t ? t.id : null;
  if (!t) return;
  j.horaEntrada = t.tramos[0]?.[0] || ""; j.horaSalida = t.tramos[0]?.[1] || "";
  j.horaEntrada2 = t.tramos[1]?.[0] || ""; j.horaSalida2 = t.tramos[1]?.[1] || "";
  j.descanso = num(t.descanso); j.descanso2 = 0;
}
const tipoTurnoDia = j => { const t = turnoDeJornada(j); if (t) return t.tipo; const tr = tramosDe(j); if (tr.length > 1) return "Partido"; if (!tr.length) return "—"; const h = +tr[0][0].slice(0, 2); return h >= 20 || h < 5 ? "Noche" : h >= 13 ? "Tarde" : "Mañana"; };

/* ============================================================
   CÁLCULO DE JORNADA
   ============================================================ */
function snapshotTarifas(srv, fecha) {
  const h = srv?.historialTarifas; if (!h || !h.length) return srv;
  let el = h[0]; for (const s of h) if ((s.desde || "") <= (fecha || "")) el = s; return el;
}
function tarifaEfectiva(srv, ettId, fecha) {
  const snap = snapshotTarifas(srv, fecha || hoyISO());
  const b = { n: num(snap?.tarifaNormal), noc: num(snap?.tarifaNocturna), fes: num(snap?.tarifaFestiva), ext: num(snap?.tarifaExtra), pt: num(snap?.plusTransporte), pd: num(snap?.plusDesplazamiento) };
  const ov = snap?.tarifasPorEtt?.[ettId]; if (!ov) return b;
  const m = { ...b };
  [["tarifaNormal", "n"], ["tarifaNocturna", "noc"], ["tarifaFestiva", "fes"], ["tarifaExtra", "ext"], ["plusTransporte", "pt"], ["plusDesplazamiento", "pd"]].forEach(([k, a]) => { if (ov[k] !== undefined && ov[k] !== "" && ov[k] !== null) m[a] = num(ov[k]); });
  return m;
}
function dedEtt(ettId) {
  const g = S?.config || configDefault(), d = getEtt(ettId)?.deducciones;
  const base = { irpf: num(g.irpf), contingenciasComunes: num(g.contingenciasComunes), desempleo: num(g.desempleo), formacion: num(g.formacion), mei: num(g.mei) };
  if (!d) return base;
  const p = k => (d[k] !== undefined && d[k] !== "" && d[k] !== null) ? num(d[k]) : base[k];
  return { irpf: p("irpf"), contingenciasComunes: p("contingenciasComunes"), desempleo: p("desempleo"), formacion: p("formacion"), mei: p("mei") };
}
const DED_ITEMS = [["contingenciasComunes", "Contingencias comunes"], ["mei", "MEI"], ["desempleo", "Desempleo"], ["formacion", "Formación"], ["irpf", "IRPF"]];
/* Deducciones concepto a concepto, redondeando cada una (como la nómina real) */
function calcDed(base, ded) {
  const items = DED_ITEMS.map(([k, nombre]) => ({ k, nombre, pct: num(ded[k]), imp: r2(base * num(ded[k]) / 100) }));
  const ss = r2(items.filter(i => i.k !== "irpf").reduce((a, i) => a + i.imp, 0));
  const irpf = items.find(i => i.k === "irpf").imp;
  return { items, ss, irpf, total: r2(ss + irpf) };
}
/* €/hora: si la ETT tiene complementos y suman lo mismo que la tarifa del servicio (o éste no tiene tarifa),
   se usan los complementos; si no (p. ej. contratos antiguos a otra tarifa) manda la tarifa del servicio. */
const sumaConceptos = ettId => (getEtt(ettId)?.conceptos || []).reduce((a, c) => a + num(c.valor), 0);
function usaConceptos(ettId, srv, fecha, tarifa) {
  const cs = getEtt(ettId)?.conceptos || []; if (!cs.length) return false;
  const tN = tarifa ?? tarifaEfectiva(srv, ettId, fecha).n; return !tN || Math.abs(sumaConceptos(ettId) - tN) < 0.005;
}
const valorHoraEtt = (ettId, srv, fecha) => usaConceptos(ettId, srv, fecha) ? sumaConceptos(ettId) : tarifaEfectiva(srv, ettId, fecha).n;
function lineasConceptos(ettId, horas) {
  const cs = getEtt(ettId)?.conceptos || [];
  return cs.map(c => ({ nombre: c.nombre, valorHora: num(c.valor), cotiza: c.cotiza !== false, unidades: r2(horas), importe: r2(horas * num(c.valor)) }));
}

function recalcular(j) {
  const srv = getServ(j.servicioId);
  const tr = tramosDe(j);
  const noc = num(j.horasNocturnas), fes = num(j.horasFestivas), ext = num(j.horasExtra);
  let total;
  if (tr.length) total = horasEntre(j.horaEntrada, j.horaSalida, j.descanso) + horasEntre(j.horaEntrada2, j.horaSalida2, j.descanso2);
  else total = num(j.horasManual ?? j.horasNormales) + noc + fes + ext;
  total = +total.toFixed(2);
  const hn = Math.max(0, +(total - noc - fes - ext).toFixed(2));
  j.horasNormales = hn; j.horasNocturnas = noc; j.horasFestivas = fes; j.horasExtra = ext;
  j.horasTotales = total; j.horasPagables = total;

  const tar = tarifaJornada(j);   // precio de la jornada; si no, del contrato; si no, tarifa del servicio
  const tN = tar.n, tNo = tar.noc || tN, tF = tar.fes || tN, tE = tar.ext || tN;
  j.plusTransporte = num(j.plusTransporte) || tar.pt; j.plusDesplazamiento = num(j.plusDesplazamiento) || tar.pd;
  const dietas = num(j.dietas), propinas = num(j.propinas);
  if (usaConceptos(j.ettId, srv, j.fecha, tar.n)) {
    const L = lineasConceptos(j.ettId, total);
    j.devengoLineas = L;
    const bruto = r2(L.reduce((a, x) => a + x.importe, 0));
    j.tarifaAplicada = r2(sumaConceptos(j.ettId) * 1000) / 1000;
    j.impNormales = bruto; j.impNocturnas = 0; j.impFestivas = 0; j.impExtra = 0; j.plusTotal = 0;
    j.brutoEstimado = r2(bruto + dietas + propinas);
    j.baseCotizacion = r2(L.filter(x => x.cotiza).reduce((a, x) => a + x.importe, 0));
  } else {
    j.devengoLineas = null; j.tarifaAplicada = tN;
    j.impNormales = r2(hn * tN); j.impNocturnas = r2(noc * tNo); j.impFestivas = r2(fes * tF); j.impExtra = r2(ext * tE);
    j.plusTotal = r2(j.plusTransporte + j.plusDesplazamiento);
    j.brutoEstimado = r2(j.impNormales + j.impNocturnas + j.impFestivas + j.impExtra + j.plusTotal + dietas + propinas);
    j.baseCotizacion = r2(Math.max(0, j.brutoEstimado - dietas - propinas));
  }
  const d = calcDed(j.baseCotizacion, dedEtt(j.ettId));
  j.deduccionesPct = r2((d.total / (j.baseCotizacion || 1)) * 10000) / 10000;
  j.deducciones = d.total;
  j.netoEstimado = r2(j.brutoEstimado - d.total);
  const cm = contratoMensualDe(j); if (cm) cuotaMensual(j, cm);
  j.updatedAt = new Date().toISOString();
  return j;
}
function nuevaJornada(p) {
  return recalcular(Object.assign({
    id: uid(), fecha: hoyISO(), ettId: null, hotelId: null, servicioId: null, turnoId: null,
    horaEntrada: "", horaSalida: "", descanso: 0, horaEntrada2: "", horaSalida2: "", descanso2: 0,
    horasNormales: 0, horasNocturnas: 0, horasFestivas: 0, horasExtra: 0,
    plusTransporte: 0, plusDesplazamiento: 0, dietas: 0, propinas: 0,
    estadoJornada: "Confirmada", estadoCobro: "Pendiente de cobro", estadoParte: "Sin enviar",
    contacto: "", referencia: "", contratoRef: "", precioHora: "", contratoId: "", incidencia: "", pagoId: null, nominaId: null, observaciones: "",
    createdAt: new Date().toISOString()
  }, p || {}));
}
function servicioDefecto() {
  return getServ(S.config.servicioDefectoId) || [...(S.servicios || [])].reverse().find(s => s.activo !== false) || (S.servicios || [])[0] || null;
}
function jornadasDia(iso) { return (S.jornadas || []).filter(j => j.fecha === iso).sort((a, b) => (a.horaEntrada || a.horaEntrada2 || "").localeCompare(b.horaEntrada || b.horaEntrada2 || "")); }
function observacionAuto(j) {
  const t = turnoDeJornada(j), puesto = getEtt(j.ettId)?.puesto || S.config.puesto || "";
  const tr = t ? turnoEtiqueta(t) : tramosDe(j).map(([a, b]) => `${hCorta(a)}-${hCorta(b)}`).join(" / ");
  return [puesto, tr].filter(Boolean).join(" · ") + (j.observaciones ? " · " + j.observaciones : "");
}

/* ============================================================
   NÓMINAS — se registran por día (cortan por semana)
   ============================================================ */
function resolverNomina(n) {
  // n.lineas: [{nombre,importe,cotiza}] · n.dedPct: {irpf,...} → totales
  n.lineas = n.lineas || [];
  if (n.contratoId) n.horasPagadas = horasRegistradas(n);   // sueldo mensual: no se paga por horas
  n.bruto = r2(n.lineas.reduce((a, l) => a + num(l.importe), 0));
  const base = r2(n.lineas.filter(l => l.cotiza !== false).reduce((a, l) => a + num(l.importe), 0));
  n.baseCot = base;
  const d = calcDed(base, n.dedPct || dedEtt(n.ettId));
  n.deds = d.items; n.totalSS = d.ss; n.totalIRPF = d.irpf; n.totalDed = d.total;
  n.liquido = r2(n.bruto - d.total);
  n.cuadra = n.liquidoReal === null || n.liquidoReal === undefined || n.liquidoReal === "" ? null : Math.abs(n.liquido - num(n.liquidoReal)) <= 0.05;
  return n;
}
function horasRegistradas(n) { return +(n.jornadaIds || []).map(getJornada).filter(Boolean).reduce((a, j) => a + num(j.horasTotales), 0).toFixed(2); }
function jornadasSinNomina(ettId, desde, hasta) {
  return (S.jornadas || []).filter(j => j.ettId === ettId && j.fecha >= desde && j.fecha <= hasta && !j.nominaId);
}
function crearNomina({ ettId, desde, hasta, horasPagadas, liquidoReal, fechaPago, estado, jornadaIds, origen, estimada, notas, lineas, dedPct }) {
  const ids = jornadaIds || jornadasSinNomina(ettId, desde, hasta).map(j => j.id);
  const n = {
    id: uid(), ettId, desde, hasta, fechaPago: fechaPago || "", estado: estado || "Cobrada",
    horasPagadas: num(horasPagadas), jornadaIds: ids, origen: origen || "manual", estimada: !!estimada, notas: notas || "",
    liquidoReal: liquidoReal === undefined || liquidoReal === "" ? null : num(liquidoReal), createdAt: new Date().toISOString()
  };
  n.dedPct = dedPct || dedEtt(ettId);
  const srv0 = getServ(getJornada(ids[0])?.servicioId);
  n.lineas = lineas || (usaConceptos(ettId, srv0, desde)
    ? lineasConceptos(ettId, n.horasPagadas).map(l => ({ nombre: l.nombre, importe: l.importe, cotiza: l.cotiza, unidades: l.unidades }))
    : [{ nombre: "Salario", importe: r2(n.horasPagadas * tarifaEfectiva(srv0, ettId, desde).n), cotiza: true, unidades: n.horasPagadas }]);
  return resolverNomina(n);
}
/* Reparto de la nómina por día. Cada concepto se reparte por horas (acumulado redondeado: la suma
   de los días + el ajuste da EXACTAMENTE el total de la nómina). */
function repartoDias(n) {
  const mapa = new Map();
  (n.jornadaIds || []).map(getJornada).filter(Boolean).forEach(j => {
    const d = mapa.get(j.fecha) || { fecha: j.fecha, horas: 0, turnos: [], jornadas: [] };
    d.horas += num(j.horasTotales); d.jornadas.push(j.id); const t = tipoTurnoDia(j), tt = turnoDeJornada(j); d.turnos.push(tt ? tt.codigo : t); mapa.set(j.fecha, d);
  });
  const filas = [...mapa.values()].sort((a, b) => a.fecha.localeCompare(b.fecha)).map(f => ({ ...f, horas: +f.horas.toFixed(2) }));
  const Hp = num(n.horasPagadas) || filas.reduce((a, f) => a + f.horas, 0), Hr = filas.reduce((a, f) => a + f.horas, 0);
  const dif = +(Hp - Hr).toFixed(2);
  if (Math.abs(dif) > 0.004) filas.push({ fecha: null, ajuste: true, horas: dif, turnos: [], jornadas: [] });
  const sinHoras = !!n.contratoId;                           // sueldo fijo del mes: todo en una fila, no es la paga de ningún día
  if (sinHoras) filas.splice(0, filas.length, { fecha: null, ajuste: true, mensual: true, horas: +Hp.toFixed(2), turnos: [], jornadas: [] });
  const W = filas.map(f => sinHoras ? 1 : f.horas), Ht = sinHoras ? 1 : Hp, cum = []; W.reduce((a, w, i) => (cum[i] = a + w, a + w), 0);
  const reparte = total => { let prev = 0; return filas.map((f, i) => { const c = Ht ? r2(total * cum[i] / Ht) : 0; const v = r2(c - prev); prev = c; return v; }); };
  const dev = filas.map(() => 0), ss = filas.map(() => 0), irpf = filas.map(() => 0);
  (n.lineas || []).forEach(l => reparte(num(l.importe)).forEach((v, i) => dev[i] = r2(dev[i] + v)));
  (n.deds || []).forEach(d => reparte(d.imp).forEach((v, i) => { if (d.k === "irpf") irpf[i] = r2(irpf[i] + v); else ss[i] = r2(ss[i] + v); }));
  filas.forEach((f, i) => { f.devengo = dev[i]; f.ss = ss[i]; f.irpf = irpf[i]; f.liquido = r2(dev[i] - ss[i] - irpf[i]); });
  return { filas, Hp, Hr: +Hr.toFixed(2), dif };
}
function estadoCobroJornada(j) { const n = getNomina(j.nominaId); return n ? (n.estado === "Cobrada" ? "Cobrada" : "Pendiente de cobro") : "Pendiente de cobro"; }
function vincularNomina(n) {
  (n.jornadaIds || []).map(getJornada).filter(Boolean).forEach(j => { j.nominaId = n.id; j.pagoId = n.id; j.estadoCobro = n.estado === "Cobrada" ? "Cobrada" : "Pendiente de cobro"; });
}
function borrarNomina(id) {
  S.jornadas.forEach(j => { if (j.nominaId === id) { j.nominaId = null; j.pagoId = null; j.estadoCobro = "Pendiente de cobro"; } });
  S.nominas = S.nominas.filter(n => n.id !== id);
}

/* ============================================================
   MIGRACIÓN v1 → v2  (idempotente; el estado ya debe estar en S)
   ============================================================ */
function migrar(st) {
  S = st; const log = [];
  st.meta = st.meta || {};
  ["etts", "hoteles", "servicios", "jornadas", "pagos", "nominas", "contratos"].forEach(k => st[k] = st[k] || []);
  st.sss = Object.assign({ adj: [], per: [], map: {} }, st.sss || {});
  st.servicios.forEach(s => { if (!s.tipo) s.tipo = s.hotelId ? "Hotel" : "Servicio"; });
  st.config = Object.assign(configDefault(), st.config || {});
  if (!st.turnos || !st.turnos.length) st.turnos = turnosDefault();
  st.etts.forEach(e => { if (!Array.isArray(e.conceptos)) e.conceptos = []; if (e.deducciones === undefined) e.deducciones = null; if (!e.puesto) e.puesto = st.config.puesto || "Camarero"; });
  st.jornadas.forEach(j => { if (j.contratoRef === undefined) j.contratoRef = ""; if (j.horaEntrada2 === undefined || j.horaEntrada2 === null) { j.horaEntrada2 = ""; j.horaSalida2 = j.horaSalida2 || ""; j.descanso2 = j.descanso2 || 0; } });
  if ((st.meta.schema || 1) < 2) pasoV2(st, log);
  st.meta.schema = SCHEMA;
  st.jornadas.forEach(j => { try { recalcular(j); } catch (e) { } });
  try { repartirMensuales(); } catch (e) { }
  st.nominas.forEach(n => { try { resolverNomina(n); } catch (e) { } });
  return log;
}

function pasoV2(st, log) {
  const L = m => log.push(m);
  /* 1 · porcentajes y valor hora según la nómina real */
  if (num(st.config.mei) === 0.13) { st.config.mei = 0.15; L("MEI del trabajador corregido de 0,13 % a 0,15 % (según la nómina del 01–06/09/2026)."); }
  st.config.valorHora = st.config.valorHora || 12.59;

  /* 2 · complementos y deducciones de TuETT según la nómina */
  st.etts.forEach(e => {
    if (/tu\s*ett/i.test(e.nombre || "")) {
      if (!e.conceptos.length) { e.conceptos = PLANTILLA_TUETT.map(c => ({ ...c })); L(`TuETT: cargados los 6 complementos de la nómina (suman ${fmtNum(PLANTILLA_TUETT.reduce((a, c) => a + c.valor, 0), 3)} €/h).`); }
      if (!e.deducciones) { e.deducciones = { ...DED_TUETT }; L("TuETT: deducciones fijadas (CC 4,70 · MEI 0,15 · Desempleo 1,55 · Formación 0,10 · IRPF 2,00 = 8,50 %)."); }
      e.modoLiquidacion = "semanal";
    }
  });

  /* 3 · centro de trabajo “Andorra (Guía de Isora)” para el servicio sin hotel */
  st.servicios.filter(s => /andorra/i.test(s.nombre || "") && !s.hotelId).forEach(s => {
    let h = st.hoteles.find(x => /^andorra/i.test((x.nombre || "").trim()));
    if (!h) { h = { id: uid(), nombre: "Andorra", zona: "Guía de Isora", color: "#8a2be2", ettId: s.ettId, activo: true, contacto: "", direccion: "Av. Isora 35", observaciones: "" }; st.hoteles.push(h); L("Creado el centro de trabajo «Andorra (Guía de Isora)»."); }
    s.hotelId = h.id;
    st.jornadas.forEach(j => { if (j.servicioId === s.id && !j.hotelId) j.hotelId = h.id; });
  });

  /* 4 · jornadas repetidas / partidas en dos registros */
  const grupos = new Map();
  st.jornadas.forEach(j => { const k = j.ettId + "|" + j.fecha; (grupos.get(k) || grupos.set(k, []).get(k)).push(j); });
  const quitar = new Set(), reemplazo = new Map();
  grupos.forEach(g => {
    if (g.length < 2) return;
    const refer = id => st.pagos.some(p => (p.jornadasAsociadas || []).includes(id));
    g.sort((a, b) => (refer(b.id) - refer(a.id)) || a.createdAt.localeCompare(b.createdAt));
    const base = g[0];
    for (const o of g.slice(1)) {
      const kb = tramosKey(tramosDe(base)), ko = tramosKey(tramosDe(o));
      const sub = tramosDe(o).length && tramosDe(o).every(t => tramosDe(base).some(b => b[0] === t[0] && b[1] === t[1]));
      if (kb === ko || sub) { quitar.add(o.id); reemplazo.set(o.id, base.id); L(`${fechaDMY(o.fecha)}: registro repetido eliminado (${fmtH(o.horasTotales)} ya contadas en el otro registro).`); }
      else if (o.servicioId === base.servicioId && tramosDe(base).length + tramosDe(o).length <= 2) {
        const todos = [...tramosDe(base), ...tramosDe(o)].sort((a, b) => a[0].localeCompare(b[0]));
        base.horaEntrada = todos[0][0]; base.horaSalida = todos[0][1]; base.horaEntrada2 = todos[1]?.[0] || ""; base.horaSalida2 = todos[1]?.[1] || "";
        quitar.add(o.id); reemplazo.set(o.id, base.id); L(`${fechaDMY(o.fecha)}: dos registros fusionados en una jornada partida.`);
      }
    }
  });
  if (quitar.size) {
    st.jornadas = st.jornadas.filter(j => !quitar.has(j.id));
    st.pagos.forEach(p => { p.jornadasAsociadas = [...new Set((p.jornadasAsociadas || []).map(id => reemplazo.get(id) || id))]; });
  }

  /* 5 · turno de cada jornada (por coincidencia exacta de horario) */
  S = st;
  st.jornadas.forEach(j => { if (!j.turnoId) { const t = turnoDeJornada(j); if (t) j.turnoId = t.id; } });

  /* 6 · pagos antiguos → nóminas con reparto por día */
  const vistos = new Map();
  [...st.pagos].sort((a, b) => (a.createdAt || "").localeCompare(b.createdAt || "")).forEach(p => {
    const clave = [...(p.jornadasAsociadas || [])].sort().join(",");
    if (clave && vistos.has(clave)) { L(`Nómina repetida (mismas jornadas) del ${fechaDMY(vistos.get(clave).fechaPago)}: se conserva la más reciente (${fmtEur(p.importeCobrado)}).`); vistos.set(clave, p); return; }
    vistos.set(clave, p);
  });
  const vigentes = new Set([...vistos.values()].map(p => p.id));
  st.pagos.filter(p => vigentes.has(p.id)).forEach(p => {
    const js = (p.jornadasAsociadas || []).map(id => st.jornadas.find(j => j.id === id)).filter(Boolean).sort((a, b) => a.fecha.localeCompare(b.fecha));
    if (!js.length) return;
    const mes = p.mesCorrespondiente || mesDe(js[0].fecha);
    let desde = js[0].fecha, hasta = js[js.length - 1].fecha;
    if ((p.semanaRef || "").startsWith("w:")) {
      const lun = addDays(p.semanaRef.slice(2), 1);               // la v1 guardaba el domingo anterior (desfase de zona horaria)
      desde = lun < `${mes}-01` ? `${mes}-01` : lun; const dom = addDays(lun, 6); hasta = dom > finMes(mes) ? finMes(mes) : dom;
      if (js[0].fecha < desde) desde = js[0].fecha; if (js[js.length - 1].fecha > hasta) hasta = js[js.length - 1].fecha;
    }
    const ett = st.etts.find(e => e.id === p.ettId), reg = +js.reduce((a, j) => a + num(j.horasTotales), 0).toFixed(2);
    const srv = st.servicios.find(s => s.id === js[0].servicioId);
    const vh = valorHoraEtt(p.ettId, srv, js[0].fecha), pct = Object.values(dedEtt(p.ettId)).reduce((a, v) => a + v, 0) / 100;
    const horasImp = vh ? num(p.importeCobrado) / (1 - pct) / vh : 0;
    const limpio = Math.abs(horasImp * 4 - Math.round(horasImp * 4)) < 0.12;      // múltiplo de 0,25 h (±0,03 h)
    const horasPag = limpio && horasImp > 0 ? Math.round(horasImp * 4) / 4 : reg;
    const n = crearNomina({ ettId: p.ettId, desde, hasta, horasPagadas: horasPag, liquidoReal: p.importeCobrado, fechaPago: p.fechaPago, estado: "Cobrada", jornadaIds: js.map(j => j.id), origen: "migrada", estimada: true, notas: p.observaciones || "" });
    n.pagoLegacyId = p.id; st.nominas.push(n); vincularNomina(n);
  });
  st.jornadas.forEach(j => { if (!j.nominaId) { j.pagoId = null; if (j.estadoCobro === "Cobrada" && !st.pagos.some(p => (p.jornadasAsociadas || []).includes(j.id))) { /* se conserva el estado histórico */ } } });
  /* nómina real del PDF (01–06/09/2026): se marca como verificada */
  const real = st.nominas.find(n => n.desde === "2026-09-01" && n.hasta === "2026-09-06" && /tu\s*ett/i.test(st.etts.find(e => e.id === n.ettId)?.nombre || ""));
  if (real && real.cuadra && Math.abs(real.horasPagadas - 36) < 0.01) { real.origen = "pdf"; real.estimada = false; real.notas = (real.notas ? real.notas + " · " : "") + "Verificada con la nómina PDF (Gadel ETT, 01–06/09/2026)."; L("Nómina 01–06/09/2026 verificada con el PDF."); }
}

/* ============================================================
   REVISIÓN — validación de datos
   ============================================================ */
/* Incidencias borradas: se calculan solas, así que borrar = recordar su clave en S.descartadas.
   La clave lleva los datos del aviso: si esos datos cambian, es una incidencia nueva y vuelve a salir. */
const estaBorrada = clave => !!(S.descartadas && S.descartadas[clave]);
function borrarIncidencias(items) { S.descartadas = S.descartadas || {}; items.forEach(x => x.claves.forEach(k => { S.descartadas[k] = 1; })); }
function restaurarIncidencias(items) { items.forEach(x => x.claves.forEach(k => { delete S.descartadas?.[k]; })); }

/* cada ítem lleva claves (qué se borra) y anio ("" si no depende de una fecha); borradas = true devuelve solo las borradas */
function auditar(borradas = false) {
  const out = [], add = (nivel, titulo, detalle, accion, clave, fecha) => out.push({ nivel, titulo, detalle, accion, claves: [clave], anio: (fecha || "").slice(0, 4) });
  const hoy = hoyISO();
  /* nóminas: horas pagadas vs registradas */
  const porMes = new Map();
  [...S.nominas].sort((a, b) => a.desde.localeCompare(b.desde)).forEach(n => {
    const Hr = horasRegistradas(n), Hp = num(n.horasPagadas), ett = getEtt(n.ettId)?.nombre || "";
    const m = mesDe(n.desde), a = porMes.get(m + "|" + n.ettId) || { Hp: 0, Hr: 0, m, ett }; a.Hp += Hp; a.Hr += Hr; porMes.set(m + "|" + n.ettId, a);
    if (Math.abs(Hp - Hr) > 0.01 && !n.estimada) add("warn", `Nómina ${rangoTxt(n.desde, n.hasta)} · ${ett}: paga ${fmtH(Hp)} y hay ${fmtH(Hr)} registradas`, `Diferencia ${Hp - Hr > 0 ? "+" : ""}${fmtNum(Hp - Hr)} h. En el detalle por día aparece como “Ajuste”.`, { t: "nomina", id: n.id }, `n|${n.id}|horas|${Hp.toFixed(2)}|${Hr.toFixed(2)}`, n.desde);
    else if (Math.abs(Hp - Hr) > 0.01) add("warn", `Nómina ${rangoTxt(n.desde, n.hasta)} · ${ett}: horas pagadas (estimadas ${fmtH(Hp)}) ≠ registradas (${fmtH(Hr)})`, "Deducida del importe cobrado. Si tienes el PDF, edita la nómina con las horas reales.", { t: "nomina", id: n.id }, `n|${n.id}|horas|${Hp.toFixed(2)}|${Hr.toFixed(2)}`, n.desde);
    if (n.cuadra === false) add("warn", `Nómina ${rangoTxt(n.desde, n.hasta)} · ${ett}: el desglose no cuadra con lo cobrado`, `Calculado ${fmtEur(n.liquido)} · cobrado ${fmtEur(n.liquidoReal)}. Ajusta complementos/deducciones con el PDF.`, { t: "nomina", id: n.id }, `n|${n.id}|cuadre|${num(n.liquidoReal).toFixed(2)}`, n.desde);
  });
  porMes.forEach((a, k) => { const clave = `m|${k}|${a.Hp.toFixed(2)}|${a.Hr.toFixed(2)}`; if (Math.abs(a.Hp - a.Hr) <= 0.01) add("ok", `${nombreMes(a.m)} · ${a.ett}: horas pagadas = horas registradas (${fmtH(a.Hp)})`, "El mes cuadra aunque las semanas se corten distinto.", null, clave, a.m); else add("warn", `${nombreMes(a.m)} · ${a.ett}: pagadas ${fmtH(a.Hp)} · registradas ${fmtH(a.Hr)}`, `Diferencia ${fmtNum(a.Hp - a.Hr)} h en las nóminas ya registradas del mes.`, null, clave, a.m); });
  /* semanas pasadas sin nómina */
  const sin = new Map();
  S.jornadas.filter(tocaNomina).forEach(j => { const s = periodoNomina(j), k = j.ettId + "|" + s.desde + "|" + (s.ct || ""); const a = sin.get(k) || { ett: j.ettId, s, h: 0, n: 0 }; a.h += num(j.horasTotales); a.n++; sin.set(k, a); });
  [...sin.values(), ...sueldosSinNomina()].sort((a, b) => a.s.desde.localeCompare(b.s.desde)).forEach(a => add("info", `Sin nómina: ${rangoTxt(a.s.desde, a.s.hasta)} · ${getEtt(a.ett)?.nombre || "?"} (${a.s.ct ? "sueldo mensual" : `${a.n} jornadas, ${fmtH(a.h)}`})`, a.s.ct ? "Contrato mensual: registra la nómina del mes." : "Registra la nómina de esa semana para repartirla por días.", { t: "nueva-nomina", ett: a.ett, ct: a.s.ct, desde: a.s.desde, hasta: a.s.hasta }, `sn|${a.ett}|${a.s.desde}|${a.s.ct || ""}|${a.s.ct ? "" : a.n}`, a.s.desde));
  /* nóminas duplicadas por solapamiento */
  const ns = [...S.nominas];
  for (let i = 0; i < ns.length; i++) for (let k = i + 1; k < ns.length; k++) {
    const A = ns[i], B = ns[k]; if (A.ettId !== B.ettId) continue;
    const com = A.jornadaIds.filter(id => B.jornadaIds.includes(id)); if (com.length) add("warn", `Nóminas solapadas ${rangoTxt(A.desde, A.hasta)} y ${rangoTxt(B.desde, B.hasta)}`, "Comparten jornadas: probablemente una está duplicada.", { t: "nomina", id: A.id }, `so|${A.id}|${B.id}`, A.desde);
  }
  /* turno P con horario distinto al definido */
  const P = S.turnos.find(t => t.id === "t_p" || t.codigo === "P");
  if (P) S.jornadas.filter(j => tramosDe(j).length === 2 && !turnoDeJornada(j)).forEach(j => {
    const hp = horasEntre(...tramosDe(j)[0]) + horasEntre(...tramosDe(j)[1]);
    if (Math.abs(hp - turnoHoras(P)) < 0.01) add("info", `${fechaDMY(j.fecha)}: partido ${tramosDe(j).map(t => t.join("–")).join(" y ")} (turno P = ${turnoTexto(P)})`, "Mismas horas, distinto horario. Puedes aplicarle el turno P.", { t: "aplicar-turno", id: j.id, turno: P.id }, `tp|${j.id}|${tramosKey(tramosDe(j))}`, j.fecha);
  });
  /* jornadas sin horas / servicio / tarifa */
  S.jornadas.forEach(j => {
    if (j.horasTotales <= 0) add("error", `${fechaDMY(j.fecha)}: jornada sin horas`, "Revisa entrada y salida.", { t: "jornada", id: j.id }, `j|${j.id}|error|Jornada sin horas`, j.fecha);
    if (!getServ(j.servicioId)) add("error", `${fechaDMY(j.fecha)}: sin servicio asignado`, "", { t: "jornada", id: j.id }, `j|${j.id}|error|Sin servicio asignado`, j.fecha);
  });
  /* complementos de ETT vs valor hora */
  S.etts.forEach(e => { if (e.conceptos.length) { const s = e.conceptos.reduce((a, c) => a + num(c.valor), 0); if (Math.abs(s - num(S.config.valorHora)) > 0.005 && /tu\s*ett/i.test(e.nombre)) add("warn", `${e.nombre}: los complementos suman ${fmtNum(s, 3)} €/h y el valor hora es ${fmtNum(S.config.valorHora)} €/h`, "Ajusta los complementos en Ajustes → ETT.", null, `e|${e.id}|${s.toFixed(3)}|${num(S.config.valorHora)}`); } });
  return out.filter(x => estaBorrada(x.claves[0]) === borradas).concat(typeof auditarContratos === "function" ? auditarContratos(borradas) : []);
}

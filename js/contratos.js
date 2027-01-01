/* ============================================================
   HorasApp Pro v2.1 — contratos, alta/baja en la Seguridad Social,
   tipo de trabajo (Hotel / Servicio) y cruce de incidencias:
   jornadas ↔ contrato ↔ SSS ↔ nóminas ↔ límites de horas.
   ============================================================ */
"use strict";

const TIPOS_TRABAJO = {
  Hotel: { color: "#2dd4bf", xl: "FF0F766E", xlTxt: "FFFFFFFF", ico: "🏨" },
  Servicio: { color: "#fb923c", xl: "FFC2410C", xlTxt: "FFFFFFFF", ico: "🎉" }
};
const TIPOS_CONTRATO = ["Eventual (circunstancias de la producción)", "Obra o servicio", "Fijo discontinuo", "Indefinido", "Otro"];
const LIM_DIA = 9, LIM_DIA_ERR = 12, LIM_SEMANA = 40, DESCANSO_MIN_H = 12;

const diasEntre = (a, b) => Math.round((parseISO(b) - parseISO(a)) / 864e5);
const tipoDe = j => j.tipoTrabajo || getServ(j.servicioId)?.tipo || (getServ(j.servicioId) && !getServ(j.servicioId).hotelId ? "Servicio" : "Hotel");
const getContrato = id => (S.contratos || []).find(c => c.id === id);
const etiquetaContrato = c => (c.numero ? "Nº " + c.numero : "Contrato sin número") + (c.ident ? " · " + c.ident : "");
const cubre = (c, f) => (!c.desde || c.desde <= f) && (!c.hasta || c.hasta >= f);

/* ¿el contrato vale para esta jornada? (misma ETT, fecha dentro, y servicio / centro si el contrato los fija) */
const valePara = (c, j) => c.ettId === j.ettId && cubre(c, j.fecha) && (!c.hotelId || c.hotelId === j.hotelId) && (!c.servicioId || c.servicioId === j.servicioId);
/* contrato elegido a mano en la jornada: manda mientras siga siendo de su ETT y servicio y cubra ese día */
function contratoFijado(j) {
  const c = j.contratoId ? getContrato(j.contratoId) : null;
  return c && c.ettId === j.ettId && cubre(c, j.fecha) && (!c.servicioId || c.servicioId === j.servicioId) ? c : null;
}
const aplicaA = (c, j) => { const f = contratoFijado(j); return f ? f.id === c.id : valePara(c, j); };
/* contrato que cubre una jornada: el elegido a mano o, si no, el más concreto (servicio, luego centro) */
function contratoDe(j) {
  const fijo = contratoFijado(j); if (fijo) return fijo;
  const peso = c => (c.servicioId ? 2 : 0) + (c.hotelId ? 1 : 0); let mejor = null;
  (S.contratos || []).forEach(c => { if (aplicaA(c, j) && (!mejor || peso(c) > peso(mejor))) mejor = c; });
  return mejor;
}
function datosContrato(c) {
  const js = S.jornadas.filter(j => aplicaA(c, j));
  const dias = c.desde && c.hasta ? diasEntre(c.desde, c.hasta) + 1 : null;
  return { jornadas: js.length, dias, trabajados: new Set(js.map(j => j.fecha)).size, horas: +js.reduce((a, j) => a + num(j.horasTotales), 0).toFixed(2) };
}
const finMin = j => { const t = tramosDe(j); if (!t.length) return null; const [h, m] = t[t.length - 1][1].split(":").map(Number), [h0, m0] = t[t.length - 1][0].split(":").map(Number); return (h * 60 + m) + ((h * 60 + m) <= (h0 * 60 + m0) ? 1440 : 0); };
const iniMin = j => { const t = tramosDe(j); if (!t.length) return null; const [h, m] = t[0][0].split(":").map(Number); return h * 60 + m; };
const diaN = f => Math.round(parseISO(f).getTime() / 864e5);

/* ------------------------------------------------------------
   analizar(): devuelve { pj: Map(jornadaId → [{nivel, txt, marca}]),
   pc: Map(contratoId → [{nivel, txt}]), glob: [{nivel,titulo,detalle,accion}] }
   ------------------------------------------------------------ */
const ANALISIS_EXT = [];
function analizar() {
  const pj = new Map(), pc = new Map(), glob = [], hoy = hoyISO(), cs = S.contratos || [];
  const addJ = (j, nivel, txt, marca, gen, clave) => { const a = pj.get(j.id) || pj.set(j.id, []).get(j.id); if (!a.some(x => x.txt === txt)) a.push({ nivel, txt, marca: !!marca, gen, clave: clave || `j|${j.id}|${nivel}|${gen || txt}` }); };
  const addC = (c, nivel, txt) => { const a = pc.get(c.id) || pc.set(c.id, []).get(c.id); a.push({ nivel, txt, clave: `c|${c.id}|${nivel}|${txt}` }); };
  const dmy = fechaDMY;

  /* ETT con jornadas pero sin ningún contrato registrado */
  [...new Set(S.jornadas.map(j => j.ettId))].forEach(id => {
    if (!cs.some(c => c.ettId === id)) glob.push({ nivel: "info", titulo: `${getEtt(id)?.nombre || "ETT"}: no hay contratos registrados`, detalle: "Añade el contrato (nº, fechas, alta y baja en la SSS) en Ajustes → Contratos para poder validar las jornadas.", accion: { t: "contrato-nuevo", ett: id }, clave: `g|sin-contratos|${id}` });
  });

  /* contratos */
  cs.forEach(c => {
    if (!c.desde) addC(c, "error", "Falta la fecha de inicio del contrato");
    if (c.desde && c.hasta && c.hasta < c.desde) addC(c, "error", "La fecha de fin es anterior al inicio");
    if (esMensual(c) && !(num(c.brutoMes) > 0)) addC(c, "error", "Contrato mensual sin el bruto del mes");
    if (!c.altaSS) { if (!c.desde || c.desde <= hoy) addC(c, "warn", "Falta la fecha de alta en la Seguridad Social"); else addC(c, "info", "Alta en la SSS pendiente de registrar"); }
    else {
      if (c.desde && c.altaSS > c.desde) addC(c, "error", `Alta SSS (${dmy(c.altaSS)}) posterior al inicio del contrato (${dmy(c.desde)}): ${diasEntre(c.desde, c.altaSS)} día(s) sin cobertura`);
      if (c.desde && c.altaSS < c.desde) addC(c, "warn", `Alta SSS (${dmy(c.altaSS)}) anterior al inicio del contrato (${dmy(c.desde)})`);
    }
    if (c.bajaSS) {
      if (c.altaSS && c.bajaSS < c.altaSS) addC(c, "error", "La baja en la SSS es anterior al alta");
      if (c.hasta && c.bajaSS < c.hasta) addC(c, "error", `Baja SSS (${dmy(c.bajaSS)}) antes del fin del contrato (${dmy(c.hasta)}): ${diasEntre(c.bajaSS, c.hasta)} día(s) sin cobertura`);
      if (c.hasta && c.bajaSS > c.hasta) addC(c, "warn", `Baja SSS (${dmy(c.bajaSS)}) posterior al fin del contrato (${dmy(c.hasta)})`);
    } else if (c.hasta && c.hasta < hoy) addC(c, "warn", "El contrato ya terminó y no consta la baja en la SSS");
    const d = datosContrato(c);
    if (c.hasta && c.hasta < hoy && !d.jornadas) addC(c, "info", "Sin jornadas registradas dentro del contrato");
    cs.forEach(o => { if (o.id > c.id && o.ettId === c.ettId && (!c.hotelId || !o.hotelId || c.hotelId === o.hotelId) && (c.servicioId || "") === (o.servicioId || "") && (!c.desde || !o.hasta || c.desde <= o.hasta) && (!o.desde || !c.hasta || o.desde <= c.hasta)) addC(c, "warn", `Se solapa con ${etiquetaContrato(o)}`); });
  });

  /* jornadas ↔ contrato ↔ SSS */
  S.jornadas.forEach(j => {
    if (j.horasTotales <= 0) addJ(j, "error", "Jornada sin horas", true);
    if (!getServ(j.servicioId)) addJ(j, "error", "Sin servicio asignado", true);
    const hayCt = cs.some(c => c.ettId === j.ettId); if (!hayCt) return;
    const cub = cs.filter(c => c.ettId === j.ettId && cubre(c, j.fecha));
    if (!cub.length) {
      if (j.fecha > hoy) return;
      const mc = cs.filter(c => c.ettId === j.ettId && c.desde), lo = mc.reduce((a, c) => c.desde < a ? c.desde : a, "9999"), hi = mc.reduce((a, c) => (c.hasta || "9999") > a ? (c.hasta || "9999") : a, "0000");
      if (j.fecha >= lo && j.fecha <= hi) addJ(j, "error", "Trabajado sin contrato vigente ese día", false, "Trabajado en un día sin contrato / orden de servicio vigente");
      else addJ(j, "warn", `Fuera de los contratos cargados (${dmy(lo)} → ${hi === "9999" ? "…" : dmy(hi)}): ¿falta la orden de servicio?`, false, "Fuera de los contratos cargados: ¿falta la orden de servicio?");
      return;
    }
    const c = contratoDe(j);
    if (!c) { addJ(j, "warn", `El contrato vigente (${etiquetaContrato(cub[0])}) es de otro ${cub[0].servicioId && cub[0].servicioId !== j.servicioId ? "servicio" : "centro de trabajo"}`); return; }
    if (j.contratoId && getContrato(j.contratoId) && !contratoFijado(j)) addJ(j, "warn", `El contrato elegido (${etiquetaContrato(getContrato(j.contratoId))}) ya no vale para este día: se usa ${etiquetaContrato(c)}`);
    if (!c.altaSS) addJ(j, "warn", `${etiquetaContrato(c)}: sin alta SSS registrada`);
    else if (j.fecha < c.altaSS) addJ(j, "error", `Trabajado antes del alta en la SSS (alta ${dmy(c.altaSS)})`);
    if (c.bajaSS && j.fecha > c.bajaSS) addJ(j, "error", `Trabajado después de la baja en la SSS (baja ${dmy(c.bajaSS)})`);
  });

  /* límites de horas, descansos y días seguidos */
  const dias = new Map(); S.jornadas.forEach(j => (dias.get(j.fecha) || dias.set(j.fecha, []).get(j.fecha)).push(j));
  const fechas = [...dias.keys()].sort();
  fechas.forEach((f, i) => {
    const js = dias.get(f), tot = js.reduce((a, j) => a + num(j.horasTotales), 0);
    if (tot > LIM_DIA) js.forEach(j => addJ(j, tot > LIM_DIA_ERR ? "error" : "warn", `${fmtH(tot)} ese día (límite ordinario ${LIM_DIA} h)`, false, `Más de ${LIM_DIA} h en un día`));
    if (js.length > 1) { const tr = js.flatMap(j => tramosDe(j).map(t => [t[0], t[1], j])).sort((a, b) => a[0].localeCompare(b[0])); for (let k = 1; k < tr.length; k++) if (tr[k][0] < tr[k - 1][1] && tr[k - 1][1] > tr[k - 1][0]) js.forEach(j => addJ(j, "error", "Horarios solapados con otra jornada del mismo día")); }
    const prev = fechas[i - 1];
    if (prev && diaN(f) - diaN(prev) === 1) {
      const fin = Math.max(...dias.get(prev).map(finMin).filter(x => x != null)), ini = Math.min(...js.map(iniMin).filter(x => x != null));
      if (isFinite(fin) && isFinite(ini)) { const desc = (1440 + ini - fin) / 60; if (desc < DESCANSO_MIN_H) js.forEach(j => addJ(j, "warn", `Solo ${fmtNum(Math.max(0, desc), 1)} h de descanso desde el día anterior (mín. ${DESCANSO_MIN_H} h)`, false, `Descanso inferior a ${DESCANSO_MIN_H} h entre jornadas`)); }
    }
  });
  let racha = 0, ult = null;
  fechas.forEach(f => { racha = ult && diaN(f) - diaN(ult) === 1 ? racha + 1 : 1; ult = f; if (racha >= 7) dias.get(f).forEach(j => addJ(j, "warn", `${racha} días seguidos trabajados sin descanso semanal`, false, "Más de 6 días seguidos sin descanso semanal")); });
  const lunes = f => { const d = parseISO(f).getDay(); return addDays(f, -((d + 6) % 7)); };
  const sem = new Map(); S.jornadas.forEach(j => { const k = lunes(j.fecha); (sem.get(k) || sem.set(k, []).get(k)).push(j); });
  sem.forEach((js, k) => {
    const tot = js.reduce((a, j) => a + num(j.horasTotales), 0);
    const lim = Math.min(...js.map(j => num(contratoDe(j)?.horasSemana) || LIM_SEMANA));
    if (tot > lim + 0.001) js.forEach(j => addJ(j, "warn", `Semana ${rangoTxt(k, addDays(k, 6))}: ${fmtH(tot)} (límite ${fmtNum(lim, 0)} h${lim !== LIM_SEMANA ? " del contrato" : ""})`));
  });

  /* nóminas: período dentro de contrato y horas pagadas = registradas */
  S.nominas.forEach(n => {
    const Hr = horasRegistradas(n), Hp = num(n.horasPagadas), per = rangoTxt(n.desde, n.hasta);
    if (Math.abs(Hp - Hr) > 0.01) (n.jornadaIds || []).map(getJornada).filter(Boolean).forEach(j => addJ(j, "warn", `Nómina ${per}: paga ${fmtH(Hp)} y hay ${fmtH(Hr)} registradas (${Hp - Hr > 0 ? "+" : ""}${fmtNum(Hp - Hr)} h)${n.estimada ? " · estimada" : ""}`, true, null, `n|${n.id}|horas|${Hp.toFixed(2)}|${Hr.toFixed(2)}`));
    if (n.cuadra === false) (n.jornadaIds || []).map(getJornada).filter(Boolean).forEach(j => addJ(j, "warn", `Nómina ${per}: el desglose no cuadra con lo cobrado`, true, null, `n|${n.id}|cuadre|${num(n.liquidoReal).toFixed(2)}`));
    if (cs.some(c => c.ettId === n.ettId)) {
      const sin = []; for (let f = n.desde; f <= n.hasta; f = addDays(f, 1)) if (!cs.some(c => c.ettId === n.ettId && cubre(c, f))) sin.push(f);
      if (sin.length && (n.jornadaIds || []).length) glob.push({ nivel: "warn", titulo: `Nómina ${per} · ${getEtt(n.ettId)?.nombre || ""}: ${sin.length} día(s) fuera de cualquier contrato`, detalle: `Sin contrato: ${sin.slice(0, 8).map(dmy).join(", ")}${sin.length > 8 ? "…" : ""}`, accion: { t: "nomina", id: n.id }, clave: `n|${n.id}|sin-contrato|${sin.join()}`, fecha: n.desde });
    }
  });
  ANALISIS_EXT.forEach(f => f({ pj, pc, glob, addJ, addC }));
  /* lo borrado en Revisión deja de contar en toda la app (avisos del día, contratos, Excel) */
  const parte = b => { const f = l => l.filter(x => estaBorrada(x.clave) === b), fm = m => new Map([...m].map(([k, l]) => [k, f(l)]).filter(([, l]) => l.length)); return { pj: fm(pj), pc: fm(pc), glob: f(glob) }; };
  return { ...parte(false), borradas: parte(true) };
}

let _inc = null;
const incidencias = () => _inc || (_inc = analizar());
const invalidarInc = () => { _inc = null; };
const incDe = j => incidencias().pj.get(j.id) || [];
const nivelMax = l => l.some(x => x.nivel === "error") ? "error" : l.some(x => x.nivel === "warn") ? "warn" : l.length ? "info" : "";

/* ítems para la pestaña Revisión (agrupados para no repetir 80 líneas) */
function auditarContratos(borradas) {
  const out = [], A = borradas ? incidencias().borradas : incidencias();
  A.glob.forEach(g => out.push({ ...g, claves: [g.clave], anio: (g.fecha || "").slice(0, 4) }));
  (S.contratos || []).forEach(c => (A.pc.get(c.id) || []).forEach(x => out.push({ nivel: x.nivel, titulo: `${etiquetaContrato(c)} (${getEtt(c.ettId)?.nombre || "?"}): ${x.txt}`, detalle: c.desde ? `Contrato ${fechaDMY(c.desde)} – ${c.hasta ? fechaDMY(c.hasta) : "indefinido"}` : "", accion: { t: "contrato", id: c.id }, claves: [x.clave], anio: (c.desde || "").slice(0, 4) })));
  const g = new Map();
  S.jornadas.slice().sort((a, b) => a.fecha.localeCompare(b.fecha)).forEach(j => (A.pj.get(j.id) || []).filter(x => !x.marca).forEach(x => { const t = x.gen || x.txt, anio = j.fecha.slice(0, 4), k = x.nivel + "|" + t + "|" + anio; const a = g.get(k) || g.set(k, { nivel: x.nivel, txt: t, anio, js: [], claves: [] }).get(k); a.js.push(j); a.claves.push(x.clave); }));
  g.forEach(a => out.push({ nivel: a.nivel, titulo: `${a.txt} · ${a.js.length} día${a.js.length > 1 ? "s" : ""} de ${a.anio}`, claves: a.claves, anio: a.anio, detalle: a.js.slice(0, 12).map(j => fechaCorta(j.fecha)).join(", ") + (a.js.length > 12 ? "…" : ""), accion: { t: "jornada", id: a.js[0].id } }));
  return out;
}

/* aviso al cargar / guardar datos */
function resumenIncidencias() {
  const A = incidencias(); let e = 0, w = 0;
  A.pj.forEach(l => { const n = nivelMax(l); if (n === "error") e++; else if (n === "warn") w++; });
  A.pc.forEach(l => l.forEach(x => { if (x.nivel === "error") e++; else if (x.nivel === "warn") w++; }));
  A.glob.forEach(x => { if (x.nivel === "error") e++; else if (x.nivel === "warn") w++; });
  return { e, w };
}
function avisoCarga(origen) {
  invalidarInc(); const { e, w } = resumenIncidencias(); if (!e && !w) return;
  toast(`⚠ ${origen || "Datos cargados"}: ${e ? e + " error(es)" : ""}${e && w ? " y " : ""}${w ? w + " aviso(s)" : ""}. Revisa la pestaña Revisión.`, e ? "err" : "");
}
function avisarJornada(j) {
  invalidarInc(); const l = incDe(j).filter(x => x.nivel !== "info"); if (!l.length) return;
  if (nivelMax(l) === "error") modal(`⛔ Esta jornada no cuadra (${fechaDMY(j.fecha)})`, `<p class="hint">Se guardó, pero hay discrepancias que conviene corregir:</p>${l.map(x => `<div class="rev ${x.nivel}"><span>${x.nivel === "error" ? "⛔" : "⚠️"}</span><div><b>${esc(x.txt)}</b></div></div>`).join("")}<div class="row end"><button class="btn" data-act="cerrar">Entendido</button></div>`);
  else toast("⚠ " + l.map(x => x.txt).join(" · "), "");
}

/* ------------------------------------------------------------
   v2.4 — cómo se paga el contrato: precio por hora propio o sueldo mensual
   ------------------------------------------------------------ */
const esMensual = c => c?.modalidad === "mensual";
const contratoMensualDe = j => { const c = contratoDe(j); return esMensual(c) ? c : null; };
/* tarifas de una jornada: manda el precio del contrato; si no tiene, la tarifa del servicio */
/* precio puesto a mano en una jornada desde Registro (con sueldo mensual no se aplica) */
const precioPropio = j => num(j.precioHora) > 0 && !contratoMensualDe(j) ? num(j.precioHora) : 0;
function pistaPrecio(j) {
  if (contratoMensualDe(j)) return "sueldo mensual";
  const b = { ...j, precioHora: "" }, n = tarifaJornada(b).n, c = contratoDe(b);
  return n ? `${fmtNum(n)} (${c && num(c.precioHora) > 0 ? "contrato" : "servicio"})` : "p. ej. 12,59";
}
function tarifaJornada(j) {
  const t = tarifaEfectiva(getServ(j.servicioId), j.ettId, j.fecha), c = contratoDe(j);
  const p = precioPropio(j) || (c && !esMensual(c) ? num(c.precioHora) : 0);   // jornada > contrato > servicio
  if (!(p > 0)) return t;
  const alMenos = x => x > p ? x : 0;                        // nocturna/festiva/extra: solo si el servicio paga más que el contrato
  return { ...t, n: p, noc: alMenos(t.noc), fes: alMenos(t.fes), ext: alMenos(t.ext) };
}
const dedContrato = c => ({ ...dedEtt(c.ettId), ...(c.dedPct || {}) });
function periodoMensual(c, ym) {
  const a = `${ym}-01`, b = finMes(ym);
  return { desde: c.desde && c.desde > a && c.desde <= b ? c.desde : a, hasta: c.hasta && c.hasta < b && c.hasta >= a ? c.hasta : b };
}
/* sueldo de un mes: bruto + complementos − deducciones. Si el contrato no cubre el mes entero, en proporción a los días naturales. */
function calcMensual(c, ym) {
  let dias = 1, total = 1;
  if (ym) { const p = periodoMensual(c, ym); dias = diasEntre(p.desde, p.hasta) + 1; total = +finMes(ym).slice(8); }
  const f = x => r2(num(x) * dias / total);
  const lineas = [{ nombre: "Salario bruto mensual", importe: f(c.brutoMes), cotiza: true }, ...(c.complementos || []).map(x => ({ nombre: x.nombre || "Complemento", importe: f(x.importe), cotiza: x.cotiza !== false }))];
  const bruto = r2(lineas.reduce((a, l) => a + l.importe, 0)), base = Math.max(0, r2(lineas.filter(l => l.cotiza).reduce((a, l) => a + l.importe, 0)));
  const ded = calcDed(base, dedContrato(c));
  return { lineas, bruto, base, ded, neto: r2(bruto - ded.total), dias, total };
}
function ponCuota(j, bruto, base, ded) {
  const extra = num(j.dietas) + num(j.propinas);
  j.devengoLineas = null; j.impNormales = bruto; j.impNocturnas = 0; j.impFestivas = 0; j.impExtra = 0; j.plusTotal = 0;
  j.brutoEstimado = r2(bruto + extra); j.baseCotizacion = base; j.deducciones = ded; j.netoEstimado = r2(j.brutoEstimado - ded);
  j.deduccionesPct = r2((ded / (base || 1)) * 10000) / 10000; j.tarifaAplicada = j.horasTotales ? r2(bruto / j.horasTotales * 1000) / 1000 : 0;
}
/* parte del sueldo que toca a una jornada (por horas, entre las del mes) */
function cuotaMensual(j, c) {
  const ym = mesDe(j.fecha), M = sueldoDe(c, ym);
  const H = S.jornadas.filter(x => x.id !== j.id && mesDe(x.fecha) === ym && contratoDe(x) === c).reduce((a, x) => a + num(x.horasTotales), 0) + num(j.horasTotales);
  const k = H ? num(j.horasTotales) / H : 0; ponCuota(j, r2(M.bruto * k), r2(M.base * k), r2(M.ded.total * k));
}
/* reparto exacto: la suma de las jornadas del mes da el sueldo del mes al céntimo */
function repartirMensuales() {
  if (!(S.contratos || []).some(esMensual)) return;
  const g = new Map();
  S.jornadas.forEach(j => { const c = contratoMensualDe(j); if (!c) return; const k = c.id + "|" + mesDe(j.fecha); (g.get(k) || g.set(k, { c, ym: mesDe(j.fecha), js: [] }).get(k)).js.push(j); });
  g.forEach(({ c, ym, js }) => {
    const M = sueldoDe(c, ym), H = js.reduce((a, j) => a + num(j.horasTotales), 0); let h = 0, pb = 0, ps = 0, pd = 0;
    js.sort((a, b) => a.fecha.localeCompare(b.fecha)).forEach(j => {
      h += num(j.horasTotales); const k = H ? h / H : 0, b = r2(M.bruto * k), s = r2(M.base * k), d = r2(M.ded.total * k);
      ponCuota(j, r2(b - pb), r2(s - ps), r2(d - pd)); pb = b; ps = s; pd = d;
    });
  });
}
const notaTarifa = j => contratoMensualDe(j) ? "va dentro del sueldo mensual" : fmtNum(j.tarifaAplicada, 3) + " €/h" + (precioPropio(j) ? ", precio de esta jornada" : "");
/* período de nómina de una jornada: el mes si el contrato es mensual, la semana si es por horas */
function periodoNomina(j) { const c = contratoMensualDe(j); return c ? { ...periodoMensual(c, mesDe(j.fecha)), ct: c.id } : semanaDe(j.fecha); }
const tocaNomina = j => !j.nominaId && !contratoMensualDe(j) && j.fecha < addDays(hoyISO(), -6);   // los sueldos mensuales van por sueldosSinNomina()

/* ---- nómina: líneas según el precio de cada contrato ---- */
function lineasPorPrecio(nf, js, srv) {
  const g = new Map(); js.forEach(j => { const p = tarifaJornada(j).n; g.set(p, (g.get(p) || 0) + num(j.horasTotales)); });
  if (!g.size) g.set(tarifaEfectiva(srv, nf.ettId, nf.desde).n, 0);
  const ps = [...g.keys()].sort((a, b) => g.get(b) - g.get(a)), Hr = [...g.values()].reduce((a, h) => a + h, 0);
  g.set(ps[0], g.get(ps[0]) + num(nf.horasPagadas) - Hr);     // la diferencia pagadas/registradas va al precio con más horas
  return ps.flatMap(p => usaConceptos(nf.ettId, srv, nf.desde, p)
    ? lineasConceptos(nf.ettId, g.get(p)).map(l => ({ nombre: l.nombre, importe: l.importe, cotiza: l.cotiza }))
    : [{ nombre: ps.length > 1 ? `Salario (${fmtNum(p)} €/h)` : "Salario", importe: r2(g.get(p) * p), cotiza: true }]);
}
function autoNominaMensual(reset) {
  const nf = ui.nf, c = getContrato(nf.contratoId), ym = mesDe(nf.desde);
  if (!c) return resolverNomina(nf);                          // contrato borrado: se conserva lo que había
  nf.jornadaIds = S.jornadas.filter(j => mesDe(j.fecha) === ym && contratoDe(j) === c && (!j.nominaId || j.nominaId === nf.id)).map(j => j.id);
  if (reset) { nf.lineas = calcMensual(c, ym).lineas; nf.dedPct = dedContrato(c); }
  resolverNomina(nf);
}
function cambioNominaMensual(campo) {
  const nf = ui.nf; let c = getContrato(nf.contratoId);
  if (campo === "ettId" && c && c.ettId !== nf.ettId) { nf.contratoId = ""; c = null; }
  if (!c) return autoNomina(true);
  if (campo === "hasta") return autoNomina(false);
  nf.ettId = c.ettId; Object.assign(nf, periodoMensual(c, mesDe(nf.desde))); autoNomina(true);
}
function opcionesContratoNomina(nf) {
  const cs = (S.contratos || []).filter(esMensual); if (!cs.length && !nf.contratoId) return "";
  return `<label>Tipo de nómina<select data-n="contratoId"><option value="">Por horas</option>${cs.map(c => `<option value="${c.id}"${c.id === nf.contratoId ? " selected" : ""}>Mensual · ${esc(getEtt(c.ettId)?.nombre || "")} · ${esc(etiquetaContrato(c))}</option>`).join("")}${nf.contratoId && !cs.some(c => c.id === nf.contratoId) ? `<option value="${nf.contratoId}" selected>Mensual (contrato eliminado)</option>` : ""}</select></label>`;
}

/* ---- formulario del contrato: bloque de pago ---- */
const resumenPago = c => esMensual(c) ? ` · ${money(calcMensual(c).bruto)}/mes brutos (neto ${money(calcMensual(c).neto)})` : num(c.precioHora) > 0 ? ` · ${money(c.precioHora)}/h` : "";
function pintarPagoContrato() {
  const w = ui.ec, el = $("#ec-pago"); if (!el) return;
  if (!esMensual(w)) {
    const s = getServ(w.servicioId) || S.servicios.find(x => x.ettId === w.ettId), t = s ? tarifaEfectiva(s, w.ettId, w.desde || hoyISO()).n || sumaConceptos(w.ettId) : 0;
    el.innerHTML = `<label>Precio de la hora bruta (€)<input type="number" min="0" step="0.001" data-c="precioHora" value="${w.precioHora ?? ""}" placeholder="${t ? fmtNum(t) + " (tarifa del servicio)" : "p. ej. 12,59"}"></label><p class="hint">Se aplica solo a las jornadas de este contrato. Vacío = la tarifa del servicio.</p><div id="ec-calc"></div>`;
  } else {
    const g = dedEtt(w.ettId);
    el.innerHTML = `<label>Bruto del mes (€)<input type="number" min="0" step="0.01" data-c="brutoMes" value="${w.brutoMes ?? ""}" placeholder="p. ej. 1600"></label>
    <h4>Complementos (€ al mes) <small>se suman al bruto</small></h4>
    ${w.complementos.map((x, i) => `<div class="g-c"><input type="text" data-cc="${i}:nombre" value="${esc(x.nombre)}" aria-label="Complemento"><input type="number" step="0.01" data-cc="${i}:importe" value="${x.importe}" aria-label="Importe (€)"><label class="chk"><input type="checkbox" data-cc="${i}:cotiza" ${x.cotiza !== false ? "checked" : ""}>cotiza</label><button class="mini" data-act="ec-del" data-i="${i}" aria-label="Quitar">✕</button></div>`).join("")}
    <button class="btn ghost" data-act="ec-add">＋ Añadir complemento</button>
    <h4>Deducciones (%) <small>vacío = las de la ETT</small></h4>
    <div class="g5">${DED_ITEMS.map(([k, n]) => `<label>${n}<input type="number" min="0" step="0.01" data-cd="${k}" value="${w.dedPct[k] ?? ""}" placeholder="${fmtNum(g[k])}"></label>`).join("")}</div>
    <div id="ec-calc"></div>`;
  }
}
function calcPagoHTML(w) {
  if (!esMensual(w) || !(num(w.brutoMes) > 0)) return "";
  const M = calcMensual(w);
  return `<div class="tw"><table class="t"><tbody>${M.lineas.map(l => `<tr><td>${esc(l.nombre)}</td><td>${moneyN(l.importe)}</td></tr>`).join("")}<tr class="tot"><td>Total bruto</td><td>${moneyN(M.bruto)}</td></tr>${M.ded.items.map(d => `<tr><td>${esc(d.nombre)} <small>${fmtNum(d.pct)} %</small></td><td>−${moneyN(d.imp)}</td></tr>`).join("")}<tr class="tot"><td>Neto del mes</td><td>${moneyN(M.neto)}</td></tr></tbody></table></div><p class="hint">Mes completo. Si el contrato empieza o termina a mitad de mes, se calcula por los días que abarca.</p>`;
}

/* ------------------------------------------------------------
   Editor de contratos (Ajustes)
   ------------------------------------------------------------ */
function listaContratosHTML() {
  const cs = [...(S.contratos || [])].sort((a, b) => (b.desde || "").localeCompare(a.desde || ""));
  if (!cs.length) return `<p class="hint">Aún no has registrado contratos. Anota el nº, la identificación, los días que abarca y el alta/baja en la Seguridad Social: la app avisará si algo no cuadra con lo trabajado.</p>`;
  const A = incidencias();
  return cs.map(c => {
    const d = datosContrato(c), lv = nivelMax(A.pc.get(c.id) || []), ico = { error: "⛔", warn: "⚠️", info: "ℹ️", "": "✅" }[lv];
    return `<div class="item"><span class="ico">${ico}</span><div><b>${esc(etiquetaContrato(c))}</b><small>${esc(getEtt(c.ettId)?.nombre || "")}${getServ(c.servicioId) ? " · " + esc(getServ(c.servicioId).nombre) : ""}${resumenPago(c)} · ${c.desde ? fechaDMY(c.desde) : "?"} → ${c.hasta ? fechaDMY(c.hasta) : "indefinido"}${d.dias ? ` (${d.dias} d)` : ""} · alta SSS ${c.altaSS ? fechaDMY(c.altaSS) : "—"} · baja ${c.bajaSS ? fechaDMY(c.bajaSS) : "—"} · ${d.jornadas} jornadas, ${fmtNum(d.horas)} h</small></div><button class="chip" data-act="contrato-ed" data-id="${c.id}">Editar</button></div>`;
  }).join("");
}
/* ---- elegir contrato desde la jornada ---- */
function opcionesContratoJornada(b) {
  const cs = [...(S.contratos || [])].sort((x, y) => (y.desde || "").localeCompare(x.desde || "")), fijo = contratoFijado(b), auto = contratoDe({ ...b, contratoId: "" });
  const nom = c => c.numero || c.ident ? etiquetaContrato(c) : "Sin número";
  const txt = c => [getEtt(c.ettId)?.nombre || "", nom(c), getServ(c.servicioId)?.nombre, `${c.desde ? fechaDMY(c.desde) : "…"} a ${c.hasta ? fechaDMY(c.hasta) : "indefinido"}`, esMensual(c) ? money(c.brutoMes) + "/mes" : num(c.precioHora) > 0 ? money(c.precioHora) + "/h" : ""].filter(Boolean).join(" · ");
  const op = (c, no) => `<option value="${c.id}"${fijo === c ? " selected" : ""}${no ? " disabled" : ""}>${esc(txt(c))}</option>`;
  const si = cs.filter(c => cubre(c, b.fecha)), no = cs.filter(c => !cubre(c, b.fecha));
  return `<option value=""${fijo ? "" : " selected"}>Automático (${auto ? esc((getEtt(auto.ettId)?.nombre || "") + " · " + nom(auto)) : "ningún contrato vale para este día"})</option>` +
    (si.length ? `<optgroup label="Vigentes ese día">${si.map(c => op(c)).join("")}</optgroup>` : "") + (no.length ? `<optgroup label="No vigentes ese día">${no.map(c => op(c, true)).join("")}</optgroup>` : "") +
    (S.etts.length ? `<optgroup label="Crear"><option value="__cont">＋ Nuevo contrato…</option></optgroup>` : "");
}
/* servicio que encaja con el contrato: el suyo; si no fija ninguno, el actual, el de su centro, el último usado o el primero de la ETT */
function servicioDeContrato(c, actual) {
  if (c.servicioId) return getServ(c.servicioId) || null;
  const l = S.servicios.filter(s => s.ettId === c.ettId), a = l.find(s => s.id === actual), h = c.hotelId ? l.filter(s => s.hotelId === c.hotelId) : [];
  if (a && (!h.length || h.includes(a))) return a; if (h.length) return h[0];
  const u = S.jornadas.filter(j => l.some(s => s.id === j.servicioId)).sort((x, y) => y.fecha.localeCompare(x.fecha))[0];
  return u ? getServ(u.servicioId) : l.find(s => s.activo !== false) || l[0] || null;
}
/* aplica un contrato a los datos de una jornada sin guardar; devuelve false si falta su servicio */
function ponerContrato(b, c) {
  b.contratoId = c.id; if (esMensual(c) || num(c.precioHora) > 0) b.precioHora = "";     // se usa el precio del contrato
  const s = servicioDeContrato(c, b.servicioId); if (!s) return false;
  b.servicioId = s.id; b.ettId = s.ettId; b.hotelId = s.hotelId || null; return true;
}
function elegirContratoJornada(v) {
  leerEditor(); const { j, base } = ui.ed;
  const volver = () => abrirEditor(j, base.fecha, base);
  const aplicar = c => {
    if (ponerContrato(base, c)) return volver();
    toast("Esa ETT aún no tiene servicio: créalo para usar el contrato", "err");
    editarServicio(null, { ettId: c.ettId, cancelar: () => { base.contratoId = ""; volver(); }, listo: () => { ponerContrato(base, c); volver(); } });
  };
  if (v === "__cont") return editarContrato(null, { ettId: base.ettId || S.etts[0].id, servicioId: base.servicioId || "", desde: base.fecha }, { cancelar: volver, listo: c => cubre(c, base.fecha) ? aplicar(c) : (volver(), toast("Contrato guardado, pero no cubre el día de esta jornada", "err")) });
  if (!v) { base.contratoId = ""; return volver(); }
  const c = getContrato(v); if (c) aplicar(c);
}
function editarContrato(id, pre, vuelta) {   // vuelta: { listo(contrato), cancelar() } si se abre desde la jornada
  ui.vueltaCont = vuelta || null;
  const c = id ? getContrato(id) : null;
  ui.ec = c ? { ...c } : Object.assign({ id: null, ettId: S.etts[0]?.id || "", numero: "", ident: "", tipo: TIPOS_CONTRATO[0], hotelId: "", servicioId: "", modalidad: "horas", precioHora: "", brutoMes: "", complementos: [], dedPct: {}, desde: "", hasta: "", horasSemana: "", altaSS: "", bajaSS: "", notas: "" }, pre || {});
  const w = ui.ec; w.modalidad = w.modalidad || "horas"; w.complementos = (w.complementos || []).map(x => ({ ...x })); w.dedPct = { ...(w.dedPct || {}) };
  modal(c ? "Contrato · " + esc(etiquetaContrato(c)) : "Nuevo contrato", `<div class="form" id="ec">
    <div class="g2"><label>Nº de contrato<input type="text" data-c="numero" value="${esc(w.numero)}" placeholder="p. ej. 2026/123456"></label>
    <label>ETT / empresa<select data-c="ettId">${S.etts.map(e => `<option value="${e.id}"${e.id === w.ettId ? " selected" : ""}>${esc(e.nombre)}</option>`).join("")}</select></label></div>
    <label>Servicio (opcional)<select data-c="servicioId"><option value="">Todos los de esta ETT</option>${S.servicios.map(s => `<option value="${s.id}"${s.id === w.servicioId ? " selected" : ""}>${esc(getEtt(s.ettId)?.nombre || "")} · ${esc(s.nombre)}</option>`).join("")}</select></label>
    <label>Cómo se paga<select data-c="modalidad"><option value="horas"${esMensual(w) ? "" : " selected"}>Por horas</option><option value="mensual"${esMensual(w) ? " selected" : ""}>Sueldo mensual</option></select></label>
    <div id="ec-pago" class="form"></div>
    <label>Identificación del contrato<input type="text" data-c="ident" value="${esc(w.ident)}" placeholder="Obra/servicio, referencia, centro… (como aparece en el contrato)"></label>
    <div class="g2"><label>Tipo<select data-c="tipo">${TIPOS_CONTRATO.map(t => `<option${t === w.tipo ? " selected" : ""}>${esc(t)}</option>`).join("")}</select></label>
    <label>Centro (opcional)<select data-c="hotelId"><option value="">Cualquiera</option>${S.hoteles.map(h => `<option value="${h.id}"${h.id === w.hotelId ? " selected" : ""}>${esc(h.nombre.trim())}${h.zona ? " (" + esc(h.zona.trim()) + ")" : ""}</option>`).join("")}</select></label></div>
    <div class="g2"><label>Inicio del contrato<input type="date" data-c="desde" value="${w.desde || ""}"></label><label>Fin (vacío = indefinido)<input type="date" data-c="hasta" value="${w.hasta || ""}"></label></div>
    <div class="g2"><label>Alta en la SSS<input type="date" data-c="altaSS" value="${w.altaSS || ""}"></label><label>Baja en la SSS<input type="date" data-c="bajaSS" value="${w.bajaSS || ""}"></label></div>
    <label>Horas semanales pactadas (opcional)<input type="number" min="0" step="0.5" data-c="horasSemana" value="${w.horasSemana ?? ""}" placeholder="40"></label>
    <label>Notas<input type="text" data-c="notas" value="${esc(w.notas || "")}"></label>
    <div id="ec-prev"></div>
    <div class="row end">${c ? `<button class="btn danger ghost" data-act="contrato-del">Eliminar</button>` : ""}<button class="btn" data-act="contrato-guardar">Guardar contrato</button></div></div>`, vuelta?.cancelar);
  const prev = e => {
    const k = e?.target?.dataset?.c;
    if (k === "servicioId") { const s = getServ(e.target.value); if (s?.ettId) $('[data-c="ettId"]', $("#ec")).value = s.ettId; }
    if (k === "ettId") { const sel = $('[data-c="servicioId"]', $("#ec")), s = getServ(sel.value); if (s && s.ettId !== e.target.value) sel.value = ""; }
    leerContrato(); if (k === "modalidad" || k === "servicioId" || k === "ettId") pintarPagoContrato(); const t = ui.ec, copia = (S.contratos || []).filter(x => x.id !== t.id); const orig = S.contratos;
    S.contratos = [...copia, { ...t, id: t.id || "__tmp" }]; invalidarInc();
    let h = ""; try {
      const d = datosContrato(t), A = incidencias(), l = A.pc.get(t.id || "__tmp") || [];
      const jl = S.jornadas.filter(j => (A.pj.get(j.id) || []).some(x => !x.marca && x.nivel !== "info") && j.ettId === t.ettId && j.fecha >= (t.desde || "0") && (!t.hasta || j.fecha <= t.hasta)).length;
      h = `<div class="calc"><b>${d.dias ? d.dias + " días" : "Duración abierta"}</b> · ${d.jornadas} jornadas (${d.trabajados} días trabajados) · ${fmtNum(d.horas)} h${jl ? ` · <span class="bad">${jl} con incidencias</span>` : ""}</div>` + l.map(x => `<div class="rev ${x.nivel}"><span>${{ error: "⛔", warn: "⚠️", info: "ℹ️" }[x.nivel]}</span><div><b>${esc(x.txt)}</b></div></div>`).join("");
    } finally { S.contratos = orig; invalidarInc(); }
    $("#ec-prev").innerHTML = h; const cp = $("#ec-calc"); if (cp) cp.innerHTML = calcPagoHTML(ui.ec);
  };
  ui.ec.prev = prev; pintarPagoContrato(); $("#ec").addEventListener("input", prev); $("#ec").addEventListener("change", prev); prev();
}
function leerContrato() { const w = ui.ec; $$("[data-c]", $("#ec")).forEach(i => { const k = i.dataset.c; w[k] = ["horasSemana", "precioHora", "brutoMes"].includes(k) ? (i.value === "" ? "" : num(i.value)) : i.value; });
  w.complementos.forEach((x, i) => { const n = $(`[data-cc="${i}:nombre"]`, $("#ec")); if (!n) return; x.nombre = n.value; x.importe = num($(`[data-cc="${i}:importe"]`, $("#ec")).value); x.cotiza = $(`[data-cc="${i}:cotiza"]`, $("#ec")).checked; });
  $$("[data-cd]", $("#ec")).forEach(i => { if (i.value === "") delete w.dedPct[i.dataset.cd]; else w.dedPct[i.dataset.cd] = num(i.value); });
  return w; }
Object.assign(ACT, {
  "contrato-ed"(a) { editarContrato(a.dataset.id || null); },
  "contrato-nuevo"() { editarContrato(null); },
  "contrato-guardar"() {
    const w = leerContrato(); if (!w.ettId) return toast("Elige la ETT", "err"); if (!w.desde) return toast("Indica el inicio del contrato", "err");
    if (esMensual(w) && !(num(w.brutoMes) > 0)) return toast("Indica el bruto del mes", "err");
    const { prev, ...datos } = w; S.contratos = S.contratos || [];
    if (datos.id) { const i = S.contratos.findIndex(x => x.id === datos.id); S.contratos[i] = datos; } else { datos.id = uid(); S.contratos.push(datos); }
    const v = ui.vueltaCont; ui.vueltaCont = null;
    S.jornadas.forEach(recalcular); guardar(); cerrarModal(); render(); if (v) { toast("Contrato guardado", "ok"); return v.listo(getContrato(datos.id)); } toast("Contrato guardado", "ok"); setTimeout(() => { const { e, w: ww } = resumenIncidencias(); if (e || ww) toast(`⚠ Quedan ${e + ww} incidencia(s) en total: mira Revisión`, e ? "err" : ""); }, 400);
  },
  "contrato-del"() { const c = ui.ec; confirmar("¿Eliminar este contrato? Las jornadas no se borran.", () => { S.contratos = S.contratos.filter(x => x.id !== c.id); S.jornadas.forEach(recalcular); guardar(); cerrarModal(); render(); }, "Eliminar"); },
  "ec-add"() { leerContrato(); ui.ec.complementos.push({ nombre: "Nuevo complemento", importe: 0, cotiza: true }); pintarPagoContrato(); ui.ec.prev(); },
  "ec-del"(a) { leerContrato(); ui.ec.complementos.splice(+a.dataset.i, 1); pintarPagoContrato(); ui.ec.prev(); },
  "ver-inc"(a) {
    const j = getJornada(a.dataset.id); if (!j) return; const l = incDe(j);
    modal(`Incidencias · ${fechaDMY(j.fecha)}`, `${l.map(x => `<div class="rev ${x.nivel}"><span>${{ error: "⛔", warn: "⚠️", info: "ℹ️" }[x.nivel]}</span><div><b>${esc(x.txt)}</b></div></div>`).join("")}<div class="row end"><button class="btn ghost" data-act="ed-jornada" data-id="${j.id}">Abrir jornada</button></div>`);
  },
  "filtro-tipo"(a) { ui.filtroTipo = a.dataset.v || ""; render(); },
  "filtro-inc"() { ui.soloInc = !ui.soloInc; render(); }
});

/* ------------------------------------------------------------
   v2.5 — sueldo mensual como línea propia del mes (Registro) y días libres del contrato.
   El sueldo no depende de las jornadas: cuenta aunque no haya ninguna y se muestra una sola vez.
   ------------------------------------------------------------ */
const nominaDelSueldo = (c, ym) => (S.nominas || []).find(n => n.contratoId === c.id && mesDe(n.desde) === ym);
/* lo que vale el mes: la nómina recibida si ya está puesta; si no, lo que dice el contrato */
function sueldoDe(c, ym) {
  const M = calcMensual(c, ym), n = nominaDelSueldo(c, ym); if (!n) return M;
  return { ...M, lineas: n.lineas, bruto: num(n.bruto), base: num(n.baseCot), ded: { items: n.deds || [], total: num(n.totalDed) }, neto: num(n.liquido), nom: n };
}
function sueldosMes(ym) {
  const a = `${ym}-01`, b = finMes(ym);
  return (S.contratos || []).filter(c => esMensual(c) && num(c.brutoMes) > 0 && (!c.desde || c.desde <= b) && (!c.hasta || c.hasta >= a)).map(c => {
    const js = S.jornadas.filter(j => mesDe(j.fecha) === ym && contratoDe(j) === c), M = sueldoDe(c, ym), h = js.reduce((t, j) => t + num(j.horasTotales), 0);
    return { c, js, M, h, nom: M.nom, pagado: !!M.nom || (js.length > 0 && js.every(j => j.nominaId)), ...periodoMensual(c, ym) };
  });
}
/* totales de un mes: jornadas + sueldos que no tienen horas entre las que repartirse */
function totalesMes(ym) {
  const js = S.jornadas.filter(j => mesDe(j.fecha) === ym), ss = sueldosMes(ym), sum = (l, k) => l.reduce((a, j) => a + num(j[k]), 0);
  const T = { js, sueldos: ss, H: sum(js, "horasTotales"), B: sum(js, "brutoEstimado"), N: sum(js, "netoEstimado"), P: sum(js.filter(j => !j.nominaId && !contratoMensualDe(j)), "netoEstimado") };
  ss.forEach(s => { const solo = !(s.h > 0); if (solo) { T.B += s.M.bruto; T.N += s.M.neto; } if (!s.pagado) T.P += sum(s.js, "netoEstimado") + (solo ? s.M.neto : 0); });
  return T;
}
/* meses con sueldo de un contrato, hasta el actual */
function mesesSueldo(c) {
  const ini = c.desde || S.jornadas.filter(j => contratoDe(j) === c).map(j => j.fecha).sort()[0], fin = c.hasta && c.hasta < hoyISO() ? c.hasta : hoyISO(), l = [];
  if (ini && esMensual(c) && num(c.brutoMes) > 0) for (let m = mesDe(ini); m <= mesDe(fin) && l.length < 600; m = addMeses(m, 1)) l.push(m);
  return l;
}
const mesesConDatos = () => [...new Set([...S.jornadas.map(j => mesDe(j.fecha)), ...(S.contratos || []).flatMap(mesesSueldo)])].sort();
/* meses ya terminados de sueldo mensual sin nómina */
const sueldosSinNomina = () => [...new Set((S.contratos || []).flatMap(mesesSueldo))].flatMap(sueldosMes).filter(s => !s.pagado && s.hasta < hoyISO())
  .map(s => ({ ett: s.c.ettId, s: { desde: s.desde, hasta: s.hasta, ct: s.c.id }, h: s.h, n: s.js.length }));
/* importe que aporta la jornada aparte del sueldo (dietas y propinas) */
const importePropio = j => contratoMensualDe(j) ? r2(num(j.dietas) + num(j.propinas)) : j.brutoEstimado;

const libresDe = (c, ym) => (c.libres || []).filter(f => cubre(c, f) && (!ym || mesDe(f) === ym));
const contratosLibres = iso => (S.contratos || []).filter(c => esMensual(c) && cubre(c, iso) && (c.libres || []).includes(iso));
const nomSueldo = c => [getEtt(c.ettId)?.nombre, getServ(c.servicioId)?.nombre, c.numero ? "Nº " + c.numero : ""].filter(Boolean).join(" · ");
function lineaSueldo(ym) {
  const ss = sueldosMes(ym);
  return `<section class="semana sueldo"><header><div><b>Sueldo mensual</b><span>Contratos con un bruto fijo al mes</span></div><button class="chip" data-act="sueldo-nuevo">＋ Contrato mensual</button></header>` + ss.map(s => {
    const { c, M, nom } = s, lib = libresDe(c, ym).length, trab = new Set(s.js.map(j => j.fecha)).size, comp = r2(M.bruto - num(M.lineas[0]?.importe));
    return `<div class="sue" data-ct="${c.id}"><div class="sue-t"><div><b><i class="dot" style="background:${getEtt(c.ettId)?.color || "#8a2be2"}"></i>${esc(nomSueldo(c))}</b><small>${c.desde ? fechaDMY(c.desde) : "…"} → ${c.hasta ? fechaDMY(c.hasta) : "indefinido"}${M.dias < M.total ? ` · este mes ${M.dias} de ${M.total} días` : ""}</small></div><div class="sue-n"><b>${money(M.bruto)}</b><small>bruto</small></div></div>
      <small>${comp ? `Complementos ${money(comp)} incluidos · ` : ""}Deducciones −${money(M.ded.total)} · <b>neto ${money(M.neto)}</b>${nom ? ` · <span class="ok">según tu nómina</span>` : ""}</small>
      <small>${s.js.length ? `${trab} día${trab === 1 ? "" : "s"} registrado${trab === 1 ? "" : "s"} (${fmtNum(s.h)} h) · ` : ""}${lib} día${lib === 1 ? "" : "s"} libre${lib === 1 ? "" : "s"}</small>
      <div class="sue-a"><button class="chip" data-act="libres" data-id="${c.id}">📅 Días libres</button><button class="chip" data-act="contrato-ed" data-id="${c.id}">✏️ Contrato</button>${nom ? `<button class="chip ${nom.estado === "Cobrada" ? "ok" : "warn"}" data-act="nom-editar" data-id="${nom.id}">Ajustar nómina</button>` : `<button class="chip${s.hasta < hoyISO() ? " bad" : ""}" data-act="nueva-nomina-sem" data-ct="${c.id}" data-fecha="${s.desde}">Poner nómina</button>`}</div></div>`;
  }).join("") + (ss.length ? "" : `<p class="hint sue">Ninguno este mes. Añádelo con su bruto, inicio y fin: las deducciones y los complementos se calculan solos.</p>`) + `</section>`;
}
/* ---- calendario de días libres ---- */
function calendarioLibres(id, ym) {
  const c = getContrato(id); if (!c) return; ui.cal = { id, ym };
  modal("Días libres · " + esc(nomSueldo(c)), `<div id="cal"></div>`); pintarCalendario();
}
function pintarCalendario() {
  const { id, ym } = ui.cal, c = getContrato(id), dias = +finMes(ym).slice(8), off = (parseISO(ym + "-01").getDay() + 6) % 7, lib = new Set(c.libres || []);
  const trab = new Set(S.jornadas.filter(j => mesDe(j.fecha) === ym && contratoDe(j) === c).map(j => j.fecha));
  let g = ""; for (let i = 0; i < off; i++) g += `<span></span>`;
  for (let d = 1; d <= dias; d++) { const f = `${ym}-${String(d).padStart(2, "0")}`, on = lib.has(f) && cubre(c, f);
    g += `<button class="cal-d${on ? " on" : ""}${trab.has(f) ? " trab" : ""}" data-act="libre-dia" data-f="${f}" aria-pressed="${on}" aria-label="${fechaDMY(f)}${on ? ", libre" : ""}${trab.has(f) ? ", con turno" : ""}"${cubre(c, f) ? "" : " disabled"}>${d}</button>`; }
  const n = libresDe(c, ym).length;
  $("#cal").innerHTML = `<div class="mes-nav"><button class="icon" data-act="libre-mes" data-d="-1" aria-label="Mes anterior"${c.desde && ym <= mesDe(c.desde) ? " disabled" : ""}>‹</button><div><h2>${nombreMes(ym)}</h2></div><button class="icon" data-act="libre-mes" data-d="1" aria-label="Mes siguiente"${c.hasta && ym >= mesDe(c.hasta) ? " disabled" : ""}>›</button></div>
    <div class="cal">${[1, 2, 3, 4, 5, 6, 0].map(d => `<button class="cal-h" data-act="libre-col" data-d="${d}" aria-label="Marcar o quitar todos los ${DIAS[d]}">${DIAS_C[d]}</button>`).join("")}${g}</div>
    <p class="hint"><b>${n} día${n === 1 ? "" : "s"} libre${n === 1 ? "" : "s"}</b> este mes. Toca un día para marcarlo o quitarlo, o el nombre del día (${DIAS_C[1]}, ${DIAS_C[2]}…) para toda la columna. El punto indica un turno registrado. Los días libres no cambian el sueldo.</p>
    <div class="row end"><button class="btn" data-act="cerrar">Listo</button></div>`;
}
function marcarLibres(fs, on) {
  const c = getContrato(ui.cal.id), s = new Set(c.libres || []); fs.forEach(f => on ? s.add(f) : s.delete(f));
  c.libres = [...s].sort(); guardar(); render(); pintarCalendario();
}
ANALISIS_EXT.push(({ addJ }) => S.jornadas.forEach(j => { const c = contratoMensualDe(j); if (c && (c.libres || []).includes(j.fecha)) addJ(j, "warn", "Hay un turno en un día marcado como libre en el contrato mensual", false, "Turno en día libre del contrato mensual"); }));
Object.assign(ACT, {
  "sueldo-nuevo"() { if (!S.etts.length) return toast("Primero crea una ETT en Ajustes", "err"); editarContrato(null, { modalidad: "mensual", desde: `${ui.mes}-01` }); },
  "libres"(a) { calendarioLibres(a.dataset.id, ui.mes); },
  "libre-mes"(a) { ui.cal.ym = addMeses(ui.cal.ym, +a.dataset.d); pintarCalendario(); },
  "libre-dia"(a) { marcarLibres([a.dataset.f], !(getContrato(ui.cal.id).libres || []).includes(a.dataset.f)); },
  "libre-col"(a) {
    const { id, ym } = ui.cal, c = getContrato(id), fs = [];
    for (let f = ym + "-01"; f <= finMes(ym); f = addDays(f, 1)) if (parseISO(f).getDay() === +a.dataset.d && cubre(c, f)) fs.push(f);
    if (fs.length) marcarLibres(fs, !fs.every(f => (c.libres || []).includes(f)));
  }
});

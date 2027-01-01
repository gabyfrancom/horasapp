/* ============================================================
   HorasApp Pro v2 — exportación a Excel con el formato de
   «Control Laboral» (hoja oscura, cabecera violeta, una hoja por mes).
   ============================================================ */
"use strict";

const XL = {
  bg: "FF1A1A1A", libre: "FF2E2E55", head: "FF8A2BE2", extra: "FFB23CFF", titulo: "FFC9A8FF", titulo2: "FFB388FF",
  txt: "FFFFFFFF", azul: "FF6EC5FF", azulH: "FFA9B8FF", gris: "FF9A9AB8", borde: "FF3A3A5C", nota: "FFD6C8F5", tabMes: "FFB388FF", tabRes: "FF8A2BE2",
  err: "FF7A1F32", errTxt: "FFFFD6DD", warn: "FF6B4A0B", warnTxt: "FFFFE9B8", info: "FF1E4A66", infoTxt: "FFCFEFFF"
};
const xlFill = c => ({ type: "pattern", pattern: "solid", fgColor: { argb: c } });
const xlBorde = c => ({ top: { style: "thin", color: { argb: c } }, left: { style: "thin", color: { argb: c } }, bottom: { style: "thin", color: { argb: c } }, right: { style: "thin", color: { argb: c } } });
const xlDate = iso => { const [y, m, d] = iso.split("-").map(Number); return new Date(Date.UTC(y, m - 1, d)); };
const xlTime = t => { if (!t) return null; const [h, m] = t.split(":").map(Number); return (h * 60 + m) / 1440; };
const colL = n => { let s = ""; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };
const nombreHoja = (ym, conAnio) => MESES[+ym.slice(5, 7) - 1].toUpperCase() + (conAnio ? " " + ym.slice(0, 4) : "");

const COLS = [
  ["Semana", 11], ["Día semana", 13], ["Fecha", 12], ["Empresa", 11], ["Tipo", 11], ["Centro de trabajo", 30], ["Contrato", 16], ["Entrada 1", 9], ["Salida 1", 9], ["Entrada 2", 9], ["Salida 2", 9],
  ["Descanso minutos", 12], ["Horas trabajadas", 12], ["Horas extras", 10], ["Turno", 11], ["Importe día (€)", 13], ["Incidencias", 62], ["Observaciones", 40],
  ["Horas nocturnas", 11], ["Horas festivas", 11], ["€/hora", 9], ["Deducciones (€)", 13], ["Neto día (€)", 12], ["Estado cobro", 19], ["Nómina (período)", 26], ["Líquido nómina del día (€)", 17]
];
/* índice de cada columna (1-based) */
const CI = {}; ["sem", "dia", "fecha", "emp", "tipo", "centro", "contrato", "e1", "s1", "e2", "s2", "desc", "horas", "extra", "turno", "importe", "inc", "obs", "noct", "fest", "eur", "ded", "neto", "estado", "nomina", "liq"].forEach((k, i) => CI[k] = i + 1);
const CL = k => colL(CI[k]);
const NC = COLS.length;

function estiloBase(cell, o = {}) {
  cell.fill = xlFill(o.fill || XL.bg); cell.border = xlBorde(XL.borde);
  cell.font = { name: "Arial", size: 10, color: { argb: o.color || XL.txt }, bold: !!o.bold, italic: !!o.italic };
  cell.alignment = { vertical: "middle", horizontal: o.h || "center", wrapText: !!o.wrap };
}

/* líquido por día de cada nómina (para la última columna) */
function mapaLiquidoDia() {
  const m = new Map();
  S.nominas.forEach(n => { repartoDias(resolverNomina(n)).filas.forEach(f => { if (f.fecha) f.jornadas.forEach((id, i) => { m.set(id, (m.get(id) || 0) + f.liquido / f.jornadas.length); }); }); });
  return m;
}

function hojaMes(wb, ym, nombre, liqDia) {
  const ws = wb.addWorksheet(nombre, { pageSetup: { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0 }, properties: { tabColor: { argb: XL.tabMes } }, views: [{ state: "frozen", xSplit: 3, ySplit: 4, showGridLines: false }] });
  COLS.forEach(([t, w], i) => { ws.getColumn(i + 1).width = w; });
  for (let c = NC + 1; c <= NC + 6; c++) ws.getColumn(c).style = { fill: xlFill(XL.bg) };
  const sem = semanasDelMes(ym), semDe = {}; sem.forEach(s => s.dias.forEach(d => semDe[d] = s.n));
  /* filas de datos */
  const filas = sueldosMes(ym).map(s => ({ s }));            // el sueldo mensual, en su propia fila al principio
  sem.forEach(s => s.dias.forEach(d => { const js = jornadasDia(d); if (!js.length) filas.push({ d, j: null }); else js.forEach(j => filas.push({ d, j })); }));
  const R0 = 5, RL = R0 + filas.length - 1;
  /* título */
  ws.getRow(1).height = 32; ws.getRow(2).height = 18; ws.getRow(3).height = 20; ws.getRow(4).height = 40;
  for (let r = 1; r <= 3; r++) for (let c = 1; c <= NC; c++) { const k = ws.getCell(r, c); k.fill = xlFill(XL.bg); }
  ws.getCell("A1").value = { richText: [{ text: "📅  ", font: { size: 20, color: { argb: XL.titulo2 } } }, { text: nombre.split(" ")[0] + " ", font: { name: "Arial", size: 20, bold: true, color: { argb: XL.titulo } } }, { text: "· Registro diario de jornada", font: { name: "Arial", size: 17, bold: true, color: { argb: XL.titulo2 } } }] };
  ws.getCell("A2").value = "Azul = editable · blanco = fórmula. Horario partido: usa Entrada 2 / Salida 2. Día con color (Festivo, Vacaciones, Falta) sin horas ni importe = día libre. Fila 3 = totales (respetan filtros). Filtra por Tipo (Hotel/Servicio) o por Incidencias: rojo = error, ámbar = aviso.";
  ws.getCell("A2").font = { name: "Arial", size: 10, italic: true, color: { argb: XL.nota } };
  ws.getCell("A3").value = "TOTALES"; ws.getCell("A3").font = { name: "Arial", size: 10, bold: true, color: { argb: XL.titulo } };
  /* cabecera */
  COLS.forEach(([t], i) => { const k = ws.getCell(4, i + 1); k.value = t; k.fill = xlFill(XL.head); k.font = { name: "Arial", size: 10, bold: true, color: { argb: XL.txt } }; k.alignment = { horizontal: "center", vertical: "middle", wrapText: true }; k.border = xlBorde(XL.borde); });
  /* datos */
  let sumK = 0, sumL = 0, sumN = 0, sumP = 0, sumQ = 0, sumS = 0, sumT = 0, sumW = 0, nInc = 0;
  filas.forEach(({ d, j, s }, idx) => {
    const r = R0 + idx, row = ws.getRow(r); row.height = 20;
    if (s) {
      const M = s.M, liq = s.nom ? num(s.nom.liquido) : null, eur = '#,##0.00 "€"', lib = libresDe(s.c, ym).length;
      const V = { sem: "Mes", dia: "Sueldo", emp: getEtt(s.c.ettId)?.nombre || "", centro: getServ(s.c.servicioId)?.nombre || "", contrato: s.c.numero || "s/n", turno: "Mensual", importe: M.bruto, obs: `Sueldo mensual · ${rangoTxt(s.desde, s.hasta)}${M.dias < M.total ? ` (${M.dias} de ${M.total} días)` : ""} · ${lib} día(s) libre(s)`, ded: M.ded.total, neto: { formula: `${CL("importe")}${r}-${CL("ded")}${r}`, result: M.neto }, estado: s.nom ? (s.nom.estado === "Cobrada" ? "Cobrada" : "Pendiente de cobro") : s.pagado ? "Cobrada" : "Sin nómina", nomina: s.nom ? rangoTxt(s.nom.desde, s.nom.hasta) : "", liq };
      for (let c = 1; c <= NC; c++) estiloBase(ws.getCell(r, c), { fill: XL.libre, color: XL.titulo, bold: true });
      Object.entries(V).forEach(([k, v]) => { const x = ws.getCell(r, CI[k]); x.value = v; if (["importe", "ded", "neto", "liq"].includes(k)) x.numFmt = eur; if (k === "obs") x.alignment = { vertical: "middle", horizontal: "left" }; });
      sumN += M.bruto; sumS += M.ded.total; sumT += M.neto; sumW += liq || 0; return;
    }
    const men = !!(j && contratoMensualDe(j)), IMP = j ? importePropio(j) : 0, DED = men ? 0 : j ? j.deducciones : 0;   // la paga de estas jornadas ya está en la fila del sueldo
    const dow = parseISO(d).getDay();
    const libre = !j, fill = libre ? XL.libre : XL.bg, tx = libre ? XL.gris : XL.txt;
    const set = (c, v, o = {}) => { const k = ws.getCell(r, c); k.value = v; estiloBase(k, { fill, color: o.color || tx, h: o.h }); if (o.fmt) k.numFmt = o.fmt; return k; };
    set(CI.sem, "Semana " + semDe[d]); set(CI.dia, DIAS[dow]); set(CI.fecha, xlDate(d), { fmt: "dd/mm/yyyy" });
    if (libre) { for (let c = 4; c <= NC; c++) set(c, c === CI.turno ? "Libre" : null); return; }
    const e = getEtt(j.ettId), t = turnoDeJornada(j), tr = tramosDe(j), tp = tipoDe(j), tpi = TIPOS_TRABAJO[tp], inc = incDe(j).filter(x => x.nivel !== "info" || true), lv = nivelMax(inc), ct = contratoDe(j);
    set(CI.emp, e?.nombre || "", { color: XL.azul });
    const kt = set(CI.tipo, `${tpi.ico} ${tp}`, { color: tpi.xlTxt, bold: true }); kt.fill = xlFill(tpi.xl);
    set(CI.centro, nombreCentro(j), { color: XL.azul, h: "left" });
    set(CI.contrato, ct ? (ct.numero || "s/n") : (S.contratos || []).some(c => c.ettId === j.ettId) ? "SIN CONTRATO" : "", { color: ct ? XL.azulH : XL.errTxt });
    set(CI.e1, xlTime(j.horaEntrada), { color: XL.azulH, fmt: "hh:mm" }); set(CI.s1, xlTime(j.horaSalida), { color: XL.azulH, fmt: "hh:mm" });
    set(CI.e2, xlTime(j.horaEntrada2), { color: XL.azulH, fmt: "hh:mm" }); set(CI.s2, xlTime(j.horaSalida2), { color: XL.azulH, fmt: "hh:mm" });
    set(CI.desc, num(j.descanso) + num(j.descanso2), { color: XL.azulH, fmt: "0" });
    const [E1, S1, E2, S2, DE, HO, EU, IM] = [CL("e1"), CL("s1"), CL("e2"), CL("s2"), CL("desc"), CL("horas"), CL("eur"), CL("importe")];
    set(CI.horas, { formula: `IF(${E1}${r}="","",ROUND((MOD(${S1}${r}-${E1}${r},1)+IF(${E2}${r}="",0,MOD(${S2}${r}-${E2}${r},1)))*24-${DE}${r}/60,2))`, result: j.horasTotales }, { fmt: "0.00" });
    const kx = set(CI.extra, num(j.horasExtra), { fmt: "0.00" }); kx.fill = xlFill(XL.extra);
    set(CI.turno, tipoTurnoDia(j));
    set(CI.importe, { formula: `IF(${HO}${r}="","",ROUND(${HO}${r}*${EU}${r},2))`, result: IMP }, { fmt: '#,##0.00 "€"' });
    const ki = set(CI.inc, inc.map(x => ({ error: "⛔ ", warn: "⚠ ", info: "ℹ " }[x.nivel]) + x.txt).join("\n"), { h: "left", wrap: true });
    if (lv) { const [f, c] = lv === "error" ? [XL.err, XL.errTxt] : lv === "warn" ? [XL.warn, XL.warnTxt] : [XL.info, XL.infoTxt]; ki.fill = xlFill(f); ki.font = { name: "Arial", size: 10, bold: lv !== "info", color: { argb: c } }; const kf = ws.getCell(r, CI.fecha); kf.fill = xlFill(f); kf.font = { name: "Arial", size: 10, bold: true, color: { argb: c } }; const nl = inc.reduce((n, x) => n + Math.ceil((x.txt.length + 2) / 62), 0); if (nl > 1) row.height = Math.min(8 + 13.5 * nl, 120); }
    set(CI.obs, observacionAuto(j), { color: XL.azul, h: "left" });
    set(CI.noct, num(j.horasNocturnas), { color: XL.azulH, fmt: "0.00" }); set(CI.fest, num(j.horasFestivas), { color: XL.azulH, fmt: "0.00" });
    set(CI.eur, +(IMP / (j.horasTotales || 1)).toFixed(men ? 6 : 3), { color: XL.azulH, fmt: '0.000 "€"' });
    set(CI.ded, DED, { fmt: '#,##0.00 "€"' });
    set(CI.neto, { formula: `IF(${IM}${r}="","",${IM}${r}-${CL("ded")}${r})`, result: r2(IMP - DED) }, { fmt: '#,##0.00 "€"' });
    set(CI.estado, j.nominaId ? (getNomina(j.nominaId)?.estado === "Cobrada" ? "Cobrada" : "Pendiente de cobro") : "Sin nómina");
    const nm = getNomina(j.nominaId); set(CI.nomina, nm ? `${rangoTxt(nm.desde, nm.hasta)}` : "");
    const ld = liqDia.get(j.id); set(CI.liq, ld === undefined ? null : r2(ld), { fmt: '#,##0.00 "€"' });
    sumK += j.horasTotales; sumL += num(j.horasExtra); sumN += IMP; sumP += num(j.horasNocturnas); sumQ += num(j.horasFestivas); sumS += DED; sumT += IMP - DED; sumW += ld || 0;
    if (lv === "error" || lv === "warn") nInc++;
  });
  /* totales (fila 3) con SUBTOTAL: respetan filtros */
  const tot = (c, v, fmt) => { const L = colL(c), k = ws.getCell(3, c); k.value = { formula: `SUBTOTAL(109,${L}${R0}:${L}${RL})`, result: v }; k.numFmt = fmt; k.fill = xlFill(XL.bg); k.font = { name: "Arial", size: 10, bold: true, color: { argb: XL.titulo } }; k.alignment = { horizontal: "center", vertical: "middle" }; k.border = xlBorde(XL.head); };
  tot(CI.horas, sumK, "0.00"); tot(CI.extra, sumL, "0.00"); tot(CI.importe, sumN, '#,##0.00 "€"'); tot(CI.noct, sumP, "0.00"); tot(CI.fest, sumQ, "0.00"); tot(CI.ded, sumS, '#,##0.00 "€"'); tot(CI.neto, sumT, '#,##0.00 "€"'); tot(CI.liq, sumW, '#,##0.00 "€"');
  { const k = ws.getCell(3, CI.inc); k.value = nInc ? `${nInc} día(s) con incidencias` : "Sin incidencias"; k.font = { name: "Arial", size: 10, bold: true, color: { argb: nInc ? XL.errTxt : XL.titulo } }; k.fill = xlFill(nInc ? XL.err : XL.bg); k.alignment = { horizontal: "center", vertical: "middle" }; k.border = xlBorde(XL.head); }
  ws.autoFilter = { from: { row: 4, column: 1 }, to: { row: RL, column: NC } };
  /* desplegables para editar en Excel */
  const lista = f => ({ type: "list", allowBlank: true, formulae: [`"${f}"`], showErrorMessage: false });
  for (let r = R0; r <= RL; r++) { ws.getCell(r, CI.turno).dataValidation = lista("Mañana,Tarde,Partido,Noche,Libre,Festivo,Vacaciones,Falta"); }
  return { ws, R0, RL, sumK, sumL, sumN, sumS, sumT, nInc };
}

const ICO_NIV = { error: "⛔ ", warn: "⚠ ", info: "ℹ " };
const incTxt = l => l.map(x => (ICO_NIV[x.nivel] || "") + x.txt).join("\n");
function pintaInc(k, l) { const lv = nivelMax(l); if (!lv) return; const [f, c] = lv === "error" ? [XL.err, XL.errTxt] : lv === "warn" ? [XL.warn, XL.warnTxt] : [XL.info, XL.infoTxt]; k.fill = xlFill(f); k.font = { name: "Arial", size: 10, bold: true, color: { argb: c } }; k.alignment = { vertical: "middle", horizontal: "left", wrapText: true }; }

function hojaContratos(wb) {
  const ws = wb.addWorksheet("CONTRATOS", { pageSetup: { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0 }, properties: { tabColor: { argb: XL.tabRes } }, views: [{ state: "frozen", ySplit: 4, showGridLines: false }] });
  const cols = [["Nº contrato", 16], ["Identificación", 34], ["ETT", 12], ["Tipo", 24], ["Centro", 22], ["Inicio", 12], ["Fin", 12], ["Días que abarca", 11], ["Alta SSS", 12], ["Baja SSS", 12], ["Jornadas", 10], ["Horas", 10], ["Horas/sem.", 10], ["Incidencias", 60], ["Notas", 30], ["Servicio", 18], ["Cómo se paga", 14], ["€/hora bruta", 12], ["Bruto mes (€)", 14], ["Neto mes (€)", 14]];
  cols.forEach(([t, w], i) => ws.getColumn(i + 1).width = w);
  for (let c = cols.length + 1; c <= cols.length + 6; c++) ws.getColumn(c).style = { fill: xlFill(XL.bg) };
  for (let r = 1; r <= 3; r++) for (let c = 1; c <= cols.length; c++) ws.getCell(r, c).fill = xlFill(XL.bg);
  ws.getRow(1).height = 32;
  ws.getCell("A1").value = { richText: [{ text: "📄  ", font: { size: 20, color: { argb: XL.titulo2 } } }, { text: "CONTRATOS ", font: { name: "Arial", size: 20, bold: true, color: { argb: XL.titulo } } }, { text: "· Alta y baja en la Seguridad Social", font: { name: "Arial", size: 17, bold: true, color: { argb: XL.titulo2 } } }] };
  ws.getCell("A2").value = "Rojo = no cuadra (jornadas fuera de contrato o de alta/baja SSS, fechas incoherentes); ámbar = aviso; sin color = correcto."; ws.getCell("A2").font = { name: "Arial", size: 10, italic: true, color: { argb: XL.nota } };
  cols.forEach(([t], i) => { const k = ws.getCell(4, i + 1); k.value = t; k.fill = xlFill(XL.head); k.font = { name: "Arial", size: 10, bold: true, color: { argb: XL.txt } }; k.alignment = { horizontal: "center", vertical: "middle", wrapText: true }; k.border = xlBorde(XL.borde); });
  ws.getRow(4).height = 30;
  const A = incidencias(); let r = 5;
  [...(S.contratos || [])].sort((a, b) => (a.desde || "").localeCompare(b.desde || "")).forEach(c => {
    const d = datosContrato(c), inc = A.pc.get(c.id) || [], hotel = getHotel(c.hotelId);
    const ex = S.jornadas.filter(j => aplicaA(c, j) && (A.pj.get(j.id) || []).some(x => !x.marca && x.nivel !== "info")).length;
    if (ex) inc.push({ nivel: "warn", txt: `${ex} jornada(s) del contrato con incidencias (ver hojas mensuales)` });
    const vals = [c.numero || "", c.ident || "", getEtt(c.ettId)?.nombre || "", c.tipo || "", hotel ? hotel.nombre.trim() : "Cualquiera", c.desde ? xlDate(c.desde) : null, c.hasta ? xlDate(c.hasta) : "Indefinido", d.dias ?? "", c.altaSS ? xlDate(c.altaSS) : "—", c.bajaSS ? xlDate(c.bajaSS) : "—", d.jornadas, d.horas, c.horasSemana === "" || c.horasSemana == null ? "" : num(c.horasSemana), incTxt(inc) || "✓ Todo cuadra", c.notas || "", getServ(c.servicioId)?.nombre.trim() || "Todos", esMensual(c) ? "Mensual" : "Por horas", !esMensual(c) && num(c.precioHora) ? num(c.precioHora) : "", esMensual(c) ? calcMensual(c).bruto : "", esMensual(c) ? calcMensual(c).neto : ""];
    vals.forEach((v, i) => { const k = ws.getCell(r, i + 1); k.value = v; estiloBase(k, { color: i === 13 ? XL.txt : XL.azul, h: [1, 13, 14].includes(i) ? "left" : "center", wrap: i === 13 }); if ([5, 6, 8, 9].includes(i) && v instanceof Date) k.numFmt = "dd/mm/yyyy"; if (i === 11) k.numFmt = "0.00"; if (i >= 17) k.numFmt = '#,##0.00 "€"'; });
    pintaInc(ws.getCell(r, 14), inc); if (inc.length > 1) ws.getRow(r).height = Math.min(20 + 13 * (inc.length - 1), 90); r++;
  });
  if (r === 5) { ws.getCell(5, 1).value = "Aún no has registrado contratos (Ajustes → Contratos)."; ws.getCell(5, 1).font = { name: "Arial", size: 10, italic: true, color: { argb: XL.gris } }; }
  else ws.autoFilter = { from: { row: 4, column: 1 }, to: { row: r - 1, column: cols.length } };
  return ws;
}
function hojaIncidencias(wb) {
  const ws = wb.addWorksheet("INCIDENCIAS", { pageSetup: { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0 }, properties: { tabColor: { argb: "FFB23C50" } }, views: [{ state: "frozen", ySplit: 4, showGridLines: false }] });
  const cols = [["Nivel", 10], ["Qué no cuadra", 80], ["Detalle", 70]];
  cols.forEach(([t, w], i) => ws.getColumn(i + 1).width = w);
  for (let c = 4; c <= 9; c++) ws.getColumn(c).style = { fill: xlFill(XL.bg) };
  for (let r = 1; r <= 3; r++) for (let c = 1; c <= cols.length; c++) ws.getCell(r, c).fill = xlFill(XL.bg);
  ws.getRow(1).height = 32;
  ws.getCell("A1").value = { richText: [{ text: "⚠️  ", font: { size: 20, color: { argb: XL.titulo2 } } }, { text: "INCIDENCIAS ", font: { name: "Arial", size: 20, bold: true, color: { argb: XL.titulo } } }, { text: "· Todo lo que no cuadra", font: { name: "Arial", size: 17, bold: true, color: { argb: XL.titulo2 } } }] };
  ws.getCell("A2").value = "Cruce de jornadas, contratos, alta/baja SSS, nóminas y límites de horas/descansos."; ws.getCell("A2").font = { name: "Arial", size: 10, italic: true, color: { argb: XL.nota } };
  cols.forEach(([t], i) => { const k = ws.getCell(4, i + 1); k.value = t; k.fill = xlFill(XL.head); k.font = { name: "Arial", size: 10, bold: true, color: { argb: XL.txt } }; k.alignment = { horizontal: "center", vertical: "middle" }; k.border = xlBorde(XL.borde); });
  const orden = { error: 0, warn: 1, info: 2 }, nom = { error: "ERROR", warn: "AVISO", info: "INFO" };
  const L = auditar().filter(x => x.nivel !== "ok").sort((a, b) => orden[a.nivel] - orden[b.nivel]); let r = 5;
  L.forEach(x => {
    const [f, c] = x.nivel === "error" ? [XL.err, XL.errTxt] : x.nivel === "warn" ? [XL.warn, XL.warnTxt] : [XL.info, XL.infoTxt];
    [nom[x.nivel], x.titulo, x.detalle || ""].forEach((v, i) => { const k = ws.getCell(r, i + 1); k.value = v; estiloBase(k, { fill: i === 0 ? f : XL.bg, color: i === 0 ? c : XL.txt, bold: i === 0, h: i === 0 ? "center" : "left", wrap: true }); });
    r++;
  });
  if (r === 5) { ws.getCell(5, 1).value = "✓ Sin incidencias: todo cuadra."; ws.getCell(5, 1).font = { name: "Arial", size: 11, bold: true, color: { argb: XL.titulo } }; }
  else ws.autoFilter = { from: { row: 4, column: 1 }, to: { row: r - 1, column: 3 } };
  return ws;
}

function hojaNominas(wb, desde, hasta) {
  const ws = wb.addWorksheet("NÓMINAS", { pageSetup: { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0 }, properties: { tabColor: { argb: XL.tabRes } }, views: [{ state: "frozen", ySplit: 4, showGridLines: false }] });
  const cols = [["Período", 20], ["ETT", 12], ["Fecha", 12], ["Día", 13], ["Turno", 12], ["Horas", 10], ["Devengo (€)", 13], ["Seg. Social (€)", 14], ["IRPF (€)", 11], ["Líquido (€)", 13], ["Estado", 18], ["Incidencias", 46], ["Notas", 40]];
  cols.forEach(([t, w], i) => ws.getColumn(i + 1).width = w);
  for (let c = cols.length + 1; c <= cols.length + 6; c++) ws.getColumn(c).style = { fill: xlFill(XL.bg) };
  for (let r = 1; r <= 3; r++) for (let c = 1; c <= cols.length; c++) ws.getCell(r, c).fill = xlFill(XL.bg);
  ws.getRow(1).height = 32;
  ws.getCell("A1").value = { richText: [{ text: "💶  ", font: { size: 20, color: { argb: XL.titulo2 } } }, { text: "NÓMINAS ", font: { name: "Arial", size: 20, bold: true, color: { argb: XL.titulo } } }, { text: "· Reparto por día (cortan por semana)", font: { name: "Arial", size: 17, bold: true, color: { argb: XL.titulo2 } } }] };
  ws.getCell("A2").value = "Cada nómina se reparte entre los días registrados según las horas. La fila «Ajuste» recoge horas pagadas distintas de las registradas. Los totales de cada nómina coinciden con el recibo.";
  ws.getCell("A2").font = { name: "Arial", size: 10, italic: true, color: { argb: XL.nota } };
  cols.forEach(([t], i) => { const k = ws.getCell(4, i + 1); k.value = t; k.fill = xlFill(XL.head); k.font = { name: "Arial", size: 10, bold: true, color: { argb: XL.txt } }; k.alignment = { horizontal: "center", vertical: "middle", wrapText: true }; k.border = xlBorde(XL.borde); });
  ws.getRow(4).height = 30;
  let r = 5; const lista = [...S.nominas].filter(n => mesDe(n.desde) >= desde && mesDe(n.desde) <= hasta).sort((a, b) => a.desde.localeCompare(b.desde) || a.ettId.localeCompare(b.ettId));
  const ini = r; let TH = 0, TD = 0, TS = 0, TI = 0, TL = 0;
  lista.forEach(n => {
    resolverNomina(n); const rp = repartoDias(n), per = rangoTxt(n.desde, n.hasta), e = getEtt(n.ettId)?.nombre || "";
    const pon = (rr, vals, fill, color, bold) => vals.forEach((v, i) => { const k = ws.getCell(rr, i + 1); k.value = v; estiloBase(k, { fill, color: color || XL.txt, bold, h: i >= 11 ? "left" : "center", wrap: i === 11 }); if (i === 2) k.numFmt = "dd/mm/yyyy"; if ([5].includes(i)) k.numFmt = "0.00"; if ([6, 7, 8, 9].includes(i)) k.numFmt = '#,##0.00 "€"'; });
    rp.filas.forEach(f => {
      const incF = f.fecha ? (f.jornadas || []).flatMap(id => { const jj = getJornada(id); return jj ? incDe(jj).filter(x => !x.marca) : []; }) : f.mensual ? [] : [{ nivel: "warn", txt: f.horas > 0 ? `Pagadas ${fmtH(f.horas)} más de las registradas` : `Registradas ${fmtH(-f.horas)} más de las pagadas` }];
      pon(r, [per, e, f.fecha ? xlDate(f.fecha) : null, f.fecha ? DIAS[parseISO(f.fecha).getDay()] : f.mensual ? "Sueldo del mes" : "Ajuste de nómina", f.fecha ? [...new Set(f.turnos)].join(" + ") : "", f.horas, f.devengo, f.ss, f.irpf, f.liquido, n.estado, incTxt(incF), f.mensual ? "Sueldo fijo: no va por días" : f.ajuste ? (f.horas > 0 ? "Horas pagadas no registradas" : "Horas registradas no pagadas en esta nómina") : ""], f.ajuste ? XL.libre : XL.bg, f.ajuste ? XL.gris : XL.txt);
      pintaInc(ws.getCell(r, 12), incF);
      TH += f.horas; TD += f.devengo; TS += f.ss; TI += f.irpf; TL += f.liquido; r++;
    });
    const incN = []; if (Math.abs(num(n.horasPagadas) - horasRegistradas(n)) > 0.01) incN.push({ nivel: "warn", txt: `Paga ${fmtH(n.horasPagadas)} y hay ${fmtH(horasRegistradas(n))} registradas` }); if (n.cuadra === false) incN.push({ nivel: "warn", txt: "El desglose no cuadra con lo cobrado" });
    pon(r, [per + " · TOTAL", e, null, "", "", n.horasPagadas, n.bruto, n.totalSS, n.totalIRPF, n.liquido, n.estado, incTxt(incN), (n.adjuntos || []).length ? "📎 Recibo adjunto · " + (n.origen === "pdf" ? "verificada con el PDF" : "sin cotejar") : n.origen === "pdf" ? "Verificada con la nómina PDF" : n.estimada ? "Estimada a partir del importe cobrado" : (n.notas || "")], XL.libre, XL.titulo, true); pintaInc(ws.getCell(r, 12), incN); r++;
  });
  ws.autoFilter = { from: { row: 4, column: 1 }, to: { row: Math.max(5, r - 1), column: cols.length } };
  return ws;
}

function hojaConfig(wb) {
  const ws = wb.addWorksheet("CONFIG", { properties: { tabColor: { argb: XL.tabRes } }, views: [{ showGridLines: false }] });
  [26, 14, 14, 12, 12, 12, 12, 10].forEach((w, i) => ws.getColumn(i + 1).width = w);
  for (let c = 9; c <= 16; c++) ws.getColumn(c).style = { fill: xlFill(XL.bg) };
  for (let r = 1; r <= 60; r++) for (let c = 1; c <= 8; c++) ws.getCell(r, c).fill = xlFill(XL.bg);
  ws.getCell("A1").value = { richText: [{ text: "⚙️  ", font: { size: 20, color: { argb: XL.titulo2 } } }, { text: "CONFIG ", font: { name: "Arial", size: 20, bold: true, color: { argb: XL.titulo } } }, { text: "· Parámetros", font: { name: "Arial", size: 17, bold: true, color: { argb: XL.titulo2 } } }] };
  ws.getRow(1).height = 32;
  const cab = (r, vals) => vals.forEach((v, i) => { const k = ws.getCell(r, i + 1); k.value = v; k.fill = xlFill(XL.head); k.font = { name: "Arial", size: 10, bold: true, color: { argb: XL.txt } }; k.alignment = { horizontal: "center", vertical: "middle", wrapText: true }; k.border = xlBorde(XL.borde); });
  const fila = (r, vals, fmts = []) => vals.forEach((v, i) => { const k = ws.getCell(r, i + 1); k.value = v; estiloBase(k, { color: i === 0 ? XL.txt : XL.azul, h: i === 0 ? "left" : "center" }); if (fmts[i]) k.numFmt = fmts[i]; });
  cab(3, ["Parámetro", "Valor"]);
  fila(4, ["Valor de la hora (€)", num(S.config.valorHora)], [null, '0.00 "€"']);
  DED_ITEMS.forEach(([k, n], i) => fila(5 + i, [n + " (%)", num(S.config[k])], [null, '0.00"%"']));
  fila(10, ["Puesto", S.config.puesto || ""]);
  cab(12, ["Turno", "Código", "Tipo", "Entrada 1", "Salida 1", "Entrada 2", "Salida 2", "Horas"]);
  S.turnos.forEach((t, i) => fila(13 + i, [t.nombre, t.codigo, t.tipo, xlTime(t.tramos[0]?.[0]), xlTime(t.tramos[0]?.[1]), xlTime(t.tramos[1]?.[0]), xlTime(t.tramos[1]?.[1]), +turnoHoras(t).toFixed(2)], [null, null, null, "hh:mm", "hh:mm", "hh:mm", "hh:mm", "0.00"]));
  let r = 13 + S.turnos.length + 1;
  S.etts.filter(e => e.conceptos.length).forEach(e => {
    cab(r, [`Complementos ${e.nombre}`, "€ / hora"]); r++;
    e.conceptos.forEach(c => { fila(r, [c.nombre, num(c.valor)], [null, '0.000 "€"']); r++; });
    const k1 = ws.getCell(r, 1), k2 = ws.getCell(r, 2); k1.value = "Total €/hora"; k2.value = { formula: `SUM(B${r - e.conceptos.length}:B${r - 1})`, result: sumaConceptos(e.id) }; [k1, k2].forEach(k => estiloBase(k, { fill: XL.libre, color: XL.titulo, bold: true })); k2.numFmt = '0.000 "€"'; r += 2;
  });
  return ws;
}

function construirLibro(desde, hasta) {
  invalidarInc();
  const wb = new ExcelJS.Workbook(); wb.creator = "HorasApp Pro"; wb.created = new Date(); wb.calcProperties = { fullCalcOnLoad: true };
  const meses = []; for (let m = desde; m <= hasta; m = addMeses(m, 1)) meses.push(m);
  const conAnio = new Set(meses.map(m => m.slice(0, 4))).size > 1;
  const res = wb.addWorksheet("RESUMEN GENERAL", { properties: { tabColor: { argb: XL.tabRes } }, views: [{ showGridLines: false }] });
  const liq = mapaLiquidoDia(), info = [];
  meses.forEach(m => { const nombre = nombreHoja(m, conAnio); const r = hojaMes(wb, m, nombre, liq); info.push({ m, nombre, ...r }); });
  /* resumen general */
  [16, 12, 12, 12, 16, 16, 16, 18, 16, 16].forEach((w, i) => res.getColumn(i + 1).width = w);
  for (let c = 11; c <= 16; c++) res.getColumn(c).style = { fill: xlFill(XL.bg) };
  for (let r = 1; r <= 30 + meses.length; r++) for (let c = 1; c <= 10; c++) res.getCell(r, c).fill = xlFill(XL.bg);
  res.getRow(1).height = 32;
  res.getCell("A1").value = { richText: [{ text: "📊  ", font: { size: 20, color: { argb: XL.titulo2 } } }, { text: "RESUMEN GENERAL ", font: { name: "Arial", size: 20, bold: true, color: { argb: XL.titulo } } }, { text: `· ${nombreMes(desde)} – ${nombreMes(hasta)}`, font: { name: "Arial", size: 17, bold: true, color: { argb: XL.titulo2 } } }] };
  res.getCell("A2").value = "Los totales se leen de cada hoja mensual (fila 3). «Cobrado» = líquido de las nóminas cobradas del mes; «Pendiente» = neto estimado de las jornadas y sueldos mensuales sin nómina.";
  res.getCell("A2").font = { name: "Arial", size: 10, italic: true, color: { argb: XL.nota } };
  ["Mes", "Jornadas", "Horas", "Horas extras", "Importe bruto (€)", "Deducciones (€)", "Neto estimado (€)", "Nóminas cobradas (€)", "Pendiente (€)", "Días con incidencias"].forEach((t, i) => { const k = res.getCell(4, i + 1); k.value = t; k.fill = xlFill(XL.head); k.font = { name: "Arial", size: 10, bold: true, color: { argb: XL.txt } }; k.alignment = { horizontal: "center", vertical: "middle", wrapText: true }; k.border = xlBorde(XL.borde); });
  res.getRow(4).height = 36;
  let T = { j: 0, h: 0, x: 0, b: 0, d: 0, n: 0, c: 0, p: 0 };
  info.forEach((s, i) => {
    const r = 5 + i, js = S.jornadas.filter(j => mesDe(j.fecha) === s.m), q = `'${s.nombre}'`;
    const cob = S.nominas.filter(n => mesDe(n.desde) === s.m && n.estado === "Cobrada").reduce((a, n) => a + num(n.liquidoReal ?? n.liquido), 0), pen = totalesMes(s.m).P;
    const v = [[s.nombre.split(" ")[0] + (s.nombre.includes(" ") ? " " + s.nombre.split(" ")[1] : ""), null], [{ formula: `COUNTIF(${q}!${CL("horas")}${s.R0}:${CL("horas")}${s.RL},">0")`, result: js.length }, "0"], [{ formula: `${q}!${CL("horas")}3`, result: s.sumK }, "0.00"], [{ formula: `${q}!${CL("extra")}3`, result: s.sumL }, "0.00"], [{ formula: `${q}!${CL("importe")}3`, result: s.sumN }, '#,##0.00 "€"'], [{ formula: `${q}!${CL("ded")}3`, result: s.sumS }, '#,##0.00 "€"'], [{ formula: `${q}!${CL("neto")}3`, result: s.sumT }, '#,##0.00 "€"'], [r2(cob), '#,##0.00 "€"'], [r2(pen), '#,##0.00 "€"'], [s.nInc, "0"]];
    v.forEach(([val, fmt], c) => { const k = res.getCell(r, c + 1); k.value = val; estiloBase(k, { color: c === 0 ? XL.titulo : (c === 7 || c === 8 ? XL.azul : c === 9 && s.nInc ? XL.warnTxt : XL.txt), bold: c === 0, h: c === 0 ? "left" : "center" }); if (fmt) k.numFmt = fmt; });
    T.j += js.length; T.h += s.sumK; T.x += s.sumL; T.b += s.sumN; T.d += s.sumS; T.n += s.sumT; T.c += cob; T.p += pen; T.i = (T.i || 0) + s.nInc;
  });
  const rt = 5 + info.length, L = n => colL(n);
  [["TOTAL", null, null], [{ formula: `SUM(B5:B${rt - 1})`, result: T.j }, "0"], [{ formula: `SUM(C5:C${rt - 1})`, result: T.h }, "0.00"], [{ formula: `SUM(D5:D${rt - 1})`, result: T.x }, "0.00"], [{ formula: `SUM(E5:E${rt - 1})`, result: T.b }, '#,##0.00 "€"'], [{ formula: `SUM(F5:F${rt - 1})`, result: T.d }, '#,##0.00 "€"'], [{ formula: `SUM(G5:G${rt - 1})`, result: T.n }, '#,##0.00 "€"'], [{ formula: `SUM(H5:H${rt - 1})`, result: T.c }, '#,##0.00 "€"'], [{ formula: `SUM(I5:I${rt - 1})`, result: T.p }, '#,##0.00 "€"'], [{ formula: `SUM(J5:J${rt - 1})`, result: T.i || 0 }, "0"]]
    .forEach(([val, fmt], c) => { const k = res.getCell(rt, c + 1); k.value = val; estiloBase(k, { fill: XL.libre, color: XL.titulo, bold: true, h: c === 0 ? "left" : "center" }); if (fmt) k.numFmt = fmt; });
  hojaNominas(wb, desde, hasta); hojaContratos(wb); if (typeof hojaVida === "function" && (S.sss?.per || []).length) hojaVida(wb); hojaIncidencias(wb); hojaConfig(wb);
  return wb;
}

function cargarExcelJS() {
  if (window.ExcelJS) return Promise.resolve();
  return new Promise((ok, ko) => { const s = document.createElement("script"); s.src = "lib/exceljs.min.js"; s.onload = ok; s.onerror = () => ko(new Error("no se pudo cargar la librería de Excel")); document.head.appendChild(s); });
}
async function exportarExcel(desde, hasta) {
  try { await cargarExcelJS(); } catch (e) { return toast("No se cargó la librería de Excel (¿sin conexión la primera vez?)", "err"); }
  if (!desde || !hasta || desde > hasta) return toast("Elige un rango de meses válido", "err");
  try {
    const wb = construirLibro(desde, hasta), buf = await wb.xlsx.writeBuffer();
    const a = MESES[+desde.slice(5, 7) - 1].slice(0, 3), b = MESES[+hasta.slice(5, 7) - 1].slice(0, 3);
    const nombre = `Control Laboral ${a}-${b} ${hasta.slice(0, 4)}.xlsx`;
    descargar(nombre, new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
    cerrarModal(); toast("Excel exportado ✓", "ok");
  } catch (e) { console.error(e); toast("No se pudo crear el Excel: " + e.message, "err"); }
}
function dialogoExcel() {
  const ms = mesesConDatos();
  const d = ms[0] || mesDe(hoyISO()), h = ms[ms.length - 1] || mesDe(hoyISO());
  modal("Exportar a Excel", `<div class="form"><p class="hint">Se genera un libro como tu «Control Laboral»: <b>RESUMEN GENERAL</b>, una hoja por mes (semanas y días, turnos, horas, importes), <b>NÓMINAS</b> repartidas por día, <b>CONTRATOS</b> (alta/baja SSS), <b>INCIDENCIAS</b> y <b>CONFIG</b>. Hotel y Servicio van en colores distintos y se filtran; lo que no cuadra sale resaltado en la columna «Incidencias», antes de «Observaciones».</p>
    <div class="g2"><label>Desde<input type="month" id="xl-d" value="${d}"></label><label>Hasta<input type="month" id="xl-h" value="${h}"></label></div>
    <div class="row end"><button class="btn" data-act="excel-go">Descargar .xlsx</button></div></div>`);
}

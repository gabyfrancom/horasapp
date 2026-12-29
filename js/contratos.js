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

/* contrato que cubre una jornada (misma ETT, fecha dentro, y centro si el contrato lo fija) */
function contratoDe(j) {
  const cs = (S.contratos || []).filter(c => c.ettId === j.ettId && cubre(c, j.fecha));
  return cs.find(c => c.hotelId && c.hotelId === j.hotelId) || cs.find(c => !c.hotelId) || null;
}
function datosContrato(c) {
  const js = S.jornadas.filter(j => j.ettId === c.ettId && cubre(c, j.fecha) && (!c.hotelId || c.hotelId === j.hotelId));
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
  const addJ = (j, nivel, txt, marca, gen) => { const a = pj.get(j.id) || pj.set(j.id, []).get(j.id); if (!a.some(x => x.txt === txt)) a.push({ nivel, txt, marca: !!marca, gen }); };
  const addC = (c, nivel, txt) => { const a = pc.get(c.id) || pc.set(c.id, []).get(c.id); a.push({ nivel, txt }); };
  const dmy = fechaDMY;

  /* ETT con jornadas pero sin ningún contrato registrado */
  [...new Set(S.jornadas.map(j => j.ettId))].forEach(id => {
    if (!cs.some(c => c.ettId === id)) glob.push({ nivel: "info", titulo: `${getEtt(id)?.nombre || "ETT"}: no hay contratos registrados`, detalle: "Añade el contrato (nº, fechas, alta y baja en la SSS) en Ajustes → Contratos para poder validar las jornadas.", accion: { t: "contrato-nuevo", ett: id } });
  });

  /* contratos */
  cs.forEach(c => {
    if (!c.desde) addC(c, "error", "Falta la fecha de inicio del contrato");
    if (c.desde && c.hasta && c.hasta < c.desde) addC(c, "error", "La fecha de fin es anterior al inicio");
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
    cs.forEach(o => { if (o.id > c.id && o.ettId === c.ettId && (!c.hotelId || !o.hotelId || c.hotelId === o.hotelId) && (!c.desde || !o.hasta || c.desde <= o.hasta) && (!o.desde || !c.hasta || o.desde <= c.hasta)) addC(c, "warn", `Se solapa con ${etiquetaContrato(o)}`); });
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
    if (!c) { addJ(j, "warn", `El contrato vigente (${etiquetaContrato(cub[0])}) es de otro centro de trabajo`); return; }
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
    if (Math.abs(Hp - Hr) > 0.01) (n.jornadaIds || []).map(getJornada).filter(Boolean).forEach(j => addJ(j, "warn", `Nómina ${per}: paga ${fmtH(Hp)} y hay ${fmtH(Hr)} registradas (${Hp - Hr > 0 ? "+" : ""}${fmtNum(Hp - Hr)} h)${n.estimada ? " · estimada" : ""}`, true));
    if (n.cuadra === false) (n.jornadaIds || []).map(getJornada).filter(Boolean).forEach(j => addJ(j, "warn", `Nómina ${per}: el desglose no cuadra con lo cobrado`, true));
    if (cs.some(c => c.ettId === n.ettId)) {
      const sin = []; for (let f = n.desde; f <= n.hasta; f = addDays(f, 1)) if (!cs.some(c => c.ettId === n.ettId && cubre(c, f))) sin.push(f);
      if (sin.length && (n.jornadaIds || []).length) glob.push({ nivel: "warn", titulo: `Nómina ${per} · ${getEtt(n.ettId)?.nombre || ""}: ${sin.length} día(s) fuera de cualquier contrato`, detalle: `Sin contrato: ${sin.slice(0, 8).map(dmy).join(", ")}${sin.length > 8 ? "…" : ""}`, accion: { t: "nomina", id: n.id } });
    }
  });
  ANALISIS_EXT.forEach(f => f({ pj, pc, glob, addJ, addC }));
  return { pj, pc, glob };
}

let _inc = null;
const incidencias = () => _inc || (_inc = analizar());
const invalidarInc = () => { _inc = null; };
const incDe = j => incidencias().pj.get(j.id) || [];
const nivelMax = l => l.some(x => x.nivel === "error") ? "error" : l.some(x => x.nivel === "warn") ? "warn" : l.length ? "info" : "";

/* ítems para la pestaña Revisión (agrupados para no repetir 80 líneas) */
function auditarContratos() {
  const out = [], A = incidencias();
  A.glob.forEach(g => out.push(g));
  (S.contratos || []).forEach(c => (A.pc.get(c.id) || []).forEach(x => out.push({ nivel: x.nivel, titulo: `${etiquetaContrato(c)} (${getEtt(c.ettId)?.nombre || "?"}): ${x.txt}`, detalle: c.desde ? `Contrato ${fechaDMY(c.desde)} – ${c.hasta ? fechaDMY(c.hasta) : "indefinido"}` : "", accion: { t: "contrato", id: c.id } })));
  const g = new Map();
  S.jornadas.slice().sort((a, b) => a.fecha.localeCompare(b.fecha)).forEach(j => (A.pj.get(j.id) || []).filter(x => !x.marca).forEach(x => { const t = x.gen || x.txt, k = x.nivel + "|" + t; const a = g.get(k) || g.set(k, { nivel: x.nivel, txt: t, js: [] }).get(k); a.js.push(j); }));
  g.forEach(a => out.push({ nivel: a.nivel, titulo: `${a.txt} · ${a.js.length} día${a.js.length > 1 ? "s" : ""}`, detalle: a.js.slice(0, 12).map(j => fechaCorta(j.fecha)).join(", ") + (a.js.length > 12 ? "…" : ""), accion: { t: "jornada", id: a.js[0].id } }));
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
   Editor de contratos (Ajustes)
   ------------------------------------------------------------ */
function listaContratosHTML() {
  const cs = [...(S.contratos || [])].sort((a, b) => (b.desde || "").localeCompare(a.desde || ""));
  if (!cs.length) return `<p class="hint">Aún no has registrado contratos. Anota el nº, la identificación, los días que abarca y el alta/baja en la Seguridad Social: la app avisará si algo no cuadra con lo trabajado.</p>`;
  const A = incidencias();
  return cs.map(c => {
    const d = datosContrato(c), lv = nivelMax(A.pc.get(c.id) || []), ico = { error: "⛔", warn: "⚠️", info: "ℹ️", "": "✅" }[lv];
    return `<div class="item"><span class="ico">${ico}</span><div><b>${esc(etiquetaContrato(c))}</b><small>${esc(getEtt(c.ettId)?.nombre || "")} · ${c.desde ? fechaDMY(c.desde) : "?"} → ${c.hasta ? fechaDMY(c.hasta) : "indefinido"}${d.dias ? ` (${d.dias} d)` : ""} · alta SSS ${c.altaSS ? fechaDMY(c.altaSS) : "—"} · baja ${c.bajaSS ? fechaDMY(c.bajaSS) : "—"} · ${d.jornadas} jornadas, ${fmtNum(d.horas)} h</small></div><button class="chip" data-act="contrato-ed" data-id="${c.id}">Editar</button></div>`;
  }).join("");
}
function editarContrato(id, pre) {
  const c = id ? getContrato(id) : null;
  ui.ec = c ? { ...c } : Object.assign({ id: null, ettId: S.etts[0]?.id || "", numero: "", ident: "", tipo: TIPOS_CONTRATO[0], hotelId: "", desde: "", hasta: "", horasSemana: "", altaSS: "", bajaSS: "", notas: "" }, pre || {});
  const w = ui.ec;
  modal(c ? "Contrato · " + esc(etiquetaContrato(c)) : "Nuevo contrato", `<div class="form" id="ec">
    <div class="g2"><label>Nº de contrato<input type="text" data-c="numero" value="${esc(w.numero)}" placeholder="p. ej. 2026/123456"></label>
    <label>ETT / empresa<select data-c="ettId">${S.etts.map(e => `<option value="${e.id}"${e.id === w.ettId ? " selected" : ""}>${esc(e.nombre)}</option>`).join("")}</select></label></div>
    <label>Identificación del contrato<input type="text" data-c="ident" value="${esc(w.ident)}" placeholder="Obra/servicio, referencia, centro… (como aparece en el contrato)"></label>
    <div class="g2"><label>Tipo<select data-c="tipo">${TIPOS_CONTRATO.map(t => `<option${t === w.tipo ? " selected" : ""}>${esc(t)}</option>`).join("")}</select></label>
    <label>Centro (opcional)<select data-c="hotelId"><option value="">Cualquiera</option>${S.hoteles.map(h => `<option value="${h.id}"${h.id === w.hotelId ? " selected" : ""}>${esc(h.nombre.trim())}${h.zona ? " (" + esc(h.zona.trim()) + ")" : ""}</option>`).join("")}</select></label></div>
    <div class="g2"><label>Inicio del contrato<input type="date" data-c="desde" value="${w.desde || ""}"></label><label>Fin (vacío = indefinido)<input type="date" data-c="hasta" value="${w.hasta || ""}"></label></div>
    <div class="g2"><label>Alta en la SSS<input type="date" data-c="altaSS" value="${w.altaSS || ""}"></label><label>Baja en la SSS<input type="date" data-c="bajaSS" value="${w.bajaSS || ""}"></label></div>
    <label>Horas semanales pactadas (opcional)<input type="number" min="0" step="0.5" data-c="horasSemana" value="${w.horasSemana ?? ""}" placeholder="40"></label>
    <label>Notas<input type="text" data-c="notas" value="${esc(w.notas || "")}"></label>
    <div id="ec-prev"></div>
    <div class="row end">${c ? `<button class="btn danger ghost" data-act="contrato-del">Eliminar</button>` : ""}<button class="btn" data-act="contrato-guardar">Guardar contrato</button></div></div>`);
  const prev = () => {
    leerContrato(); const t = ui.ec, copia = (S.contratos || []).filter(x => x.id !== t.id); const orig = S.contratos;
    S.contratos = [...copia, { ...t, id: t.id || "__tmp" }]; invalidarInc();
    let h = ""; try {
      const d = datosContrato(t), A = incidencias(), l = A.pc.get(t.id || "__tmp") || [];
      const jl = S.jornadas.filter(j => (A.pj.get(j.id) || []).some(x => !x.marca && x.nivel !== "info") && j.ettId === t.ettId && j.fecha >= (t.desde || "0") && (!t.hasta || j.fecha <= t.hasta)).length;
      h = `<div class="calc"><b>${d.dias ? d.dias + " días" : "Duración abierta"}</b> · ${d.jornadas} jornadas (${d.trabajados} días trabajados) · ${fmtNum(d.horas)} h${jl ? ` · <span class="bad">${jl} con incidencias</span>` : ""}</div>` + l.map(x => `<div class="rev ${x.nivel}"><span>${{ error: "⛔", warn: "⚠️", info: "ℹ️" }[x.nivel]}</span><div><b>${esc(x.txt)}</b></div></div>`).join("");
    } finally { S.contratos = orig; invalidarInc(); }
    $("#ec-prev").innerHTML = h;
  };
  ui.ec.prev = prev; $("#ec").addEventListener("input", prev); $("#ec").addEventListener("change", prev); prev();
}
function leerContrato() { const w = ui.ec; $$("[data-c]", $("#ec")).forEach(i => { const k = i.dataset.c; w[k] = k === "horasSemana" ? (i.value === "" ? "" : num(i.value)) : i.value; }); return w; }
Object.assign(ACT, {
  "contrato-ed"(a) { editarContrato(a.dataset.id || null); },
  "contrato-nuevo"() { editarContrato(null); },
  "contrato-guardar"() {
    const w = leerContrato(); if (!w.ettId) return toast("Elige la ETT", "err"); if (!w.desde) return toast("Indica el inicio del contrato", "err");
    const { prev, ...datos } = w; S.contratos = S.contratos || [];
    if (datos.id) { const i = S.contratos.findIndex(x => x.id === datos.id); S.contratos[i] = datos; } else { datos.id = uid(); S.contratos.push(datos); }
    guardar(); cerrarModal(); render(); toast("Contrato guardado", "ok"); setTimeout(() => { const { e, w: ww } = resumenIncidencias(); if (e || ww) toast(`⚠ Quedan ${e + ww} incidencia(s) en total: mira Revisión`, e ? "err" : ""); }, 400);
  },
  "contrato-del"() { const c = ui.ec; confirmar("¿Eliminar este contrato? Las jornadas no se borran.", () => { S.contratos = S.contratos.filter(x => x.id !== c.id); guardar(); cerrarModal(); render(); }, "Eliminar"); },
  "ver-inc"(a) {
    const j = getJornada(a.dataset.id); if (!j) return; const l = incDe(j);
    modal(`Incidencias · ${fechaDMY(j.fecha)}`, `${l.map(x => `<div class="rev ${x.nivel}"><span>${{ error: "⛔", warn: "⚠️", info: "ℹ️" }[x.nivel]}</span><div><b>${esc(x.txt)}</b></div></div>`).join("")}<div class="row end"><button class="btn ghost" data-act="ed-jornada" data-id="${j.id}">Abrir jornada</button></div>`);
  },
  "filtro-tipo"(a) { ui.filtroTipo = a.dataset.v || ""; render(); },
  "filtro-inc"() { ui.soloInc = !ui.soloInc; render(); }
});

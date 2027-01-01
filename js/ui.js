/* ============================================================
   HorasApp Pro v2 — interfaz: Registro por semanas y días,
   Nóminas por día, Resumen y Revisión.
   ============================================================ */
"use strict";

const ui = { tab: "registro", mes: mesDe(hoyISO()), modalBack: null };
const money = n => S.config.ocultarMontos ? "••••" : fmtEur(n);
const moneyN = n => S.config.ocultarMontos ? "••••" : fmtNum(n);

function guardar() { repartirMensuales(); S.nominas.forEach(n => { if (n.contratoId) resolverNomina(n); }); DB.save(S); if (S.config.syncAuto && typeof programarSync === "function") programarSync(); }
function toast(msg, tipo = "") {
  const t = document.createElement("div"); t.className = "toast " + tipo; t.textContent = msg; $("#toasts").appendChild(t);
  setTimeout(() => t.classList.add("out"), 2600); setTimeout(() => t.remove(), 3100);
}
function modal(titulo, html, back) {
  ui.modalBack = back || null;
  $("#modal").innerHTML = `<div class="sheet-bg" data-act="cerrar"><div class="sheet" role="dialog" aria-label="${esc(titulo)}"><div class="sheet-h"><b>${titulo}</b><button class="x" data-act="cerrar" aria-label="Cerrar">✕</button></div><div class="sheet-b">${html}</div></div></div>`;
  document.body.classList.add("noscroll");
}
function cerrarModal() { $("#modal").innerHTML = ""; document.body.classList.remove("noscroll"); ui.modalBack = null; }
function confirmar(msg, ok, textoOk = "Sí, continuar") {
  const prev = $("#modal").innerHTML;
  const c = document.createElement("div"); c.className = "sheet-bg conf"; c.innerHTML = `<div class="sheet small"><p>${msg}</p><div class="row end"><button class="btn ghost" data-act="conf-no">Cancelar</button><button class="btn danger" data-act="conf-si">${textoOk}</button></div></div>`;
  document.body.appendChild(c);
  c.addEventListener("click", e => { const a = e.target.closest("[data-act]"); if (!a) { if (e.target === c) c.remove(); return; } e.stopPropagation(); c.remove(); if (a.dataset.act === "conf-si") ok(); });
}

/* ---------- render principal ---------- */
function render() {
  if (typeof invalidarInc === "function") invalidarInc();
  document.documentElement.dataset.theme = S.config.tema === "claro" ? "light" : "dark";
  $$("nav.tabs button").forEach(b => b.classList.toggle("on", b.dataset.tab === ui.tab));
  const nRev = auditar().filter(a => a.nivel === "error" || a.nivel === "warn").length;
  $("#badge-rev").textContent = nRev || ""; $("#badge-rev").style.display = nRev ? "" : "none";
  $("#btn-priv").textContent = S.config.ocultarMontos ? "🙈" : "👁";
  const v = { registro: vistaRegistro, nominas: vistaNominas, resumen: vistaResumen, revision: vistaRevision, ajustes: vistaAjustes }[ui.tab];
  const y = window.scrollY; $("#view").innerHTML = v(); window.scrollTo(0, y);
}

/* ============================================================
   REGISTRO — semanas y días con desplegable de turnos
   ============================================================ */
function opcionesTurno(j) {
  const t = j ? turnoDeJornada(j) : null;
  const propio = j && !t && tramosDe(j).length;
  return `<option value=""${!j ? " selected" : ""}>— Libre —</option>` +
    `<optgroup label="Turnos">${S.turnos.map(x => `<option value="${x.id}"${t && t.id === x.id ? " selected" : ""}>${esc(turnoEtiqueta(x))}</option>`).join("")}</optgroup>` +
    (propio ? `<option value="__propio" selected>Propio ${tramosDe(j).map(([a, b]) => hCorta(a) + "-" + hCorta(b)).join(" / ")}</option>` : "") +
    (j && !tramosDe(j).length ? `<option value="__propio" selected>Sin horario (${fmtNum(j.horasTotales)} h)</option>` : "") +
    `<option value="__nuevo">＋ Crear turno nuevo…</option>`;
}
function filaDia(iso, j, multi) {
  const hoy = iso === hoyISO(), dow = parseISO(iso).getDay(), fin = dow === 0 || dow === 6;
  const e = j ? getEtt(j.ettId) : null, t = j ? turnoDeJornada(j) : null;
  const tp = j ? tipoDe(j) : "", tpi = TIPOS_TRABAJO[tp], inc = j ? incDe(j) : [], lv = nivelMax(inc);
  const sub = j ? `<span class="tp tp-${tp}">${tpi.ico} ${tp}</span> ${e ? `<i class="dot" style="background:${e.color || "#8a2be2"}"></i>${esc(e.nombre)} · ` : ""}${esc(nombreCentro(j))}${precioPropio(j) ? ` · <b>${fmtNum(precioPropio(j))} €/h</b>` : ""}` : "";
  return `<div class="dia${j ? " tpb-" + tp : " libre"}${hoy ? " hoy" : ""}${fin ? " fin" : ""}${lv ? " inc-" + lv : ""}" data-fecha="${iso}" ${j ? `data-jid="${j.id}"` : ""}>
    <button class="dia-f" data-act="${j ? "ed-jornada" : "nueva-dia"}" data-fecha="${iso}" ${j ? `data-id="${j.id}"` : ""}><b>${DIAS_C[dow]}</b><span>${iso.slice(8)}</span></button>
    <div class="dia-m"><select class="turno-sel${t ? " t-" + t.tipo : ""}" data-fecha="${iso}" ${j ? `data-jid="${j.id}"` : ""} aria-label="Turno del ${fechaDMY(iso)}">${opcionesTurno(j)}</select>
      ${!j && contratosLibres(iso).length ? `<small>🌴 Día libre · ${esc(contratosLibres(iso).map(c => getEtt(c.ettId)?.nombre || "").join(", "))}</small>` : ""}${sub ? `<small>${sub}${j && j.estadoCobro === "Cobrada" ? ' · <span class="ok">cobrada ✓</span>' : ""}</small>` : ""}</div>
    <div class="dia-n">${j ? `<b>${fmtNum(j.horasTotales)} h</b><span>${contratoMensualDe(j) ? (importePropio(j) ? "+ " + money(importePropio(j)) : "sueldo mes") : money(j.brutoEstimado)}</span>` : ""}${lv && lv !== "info" ? `<button class="incb ${lv}" data-act="ver-inc" data-id="${j.id}" title="${esc(inc.map(x => x.txt).join(" · "))}">${lv === "error" ? "⛔" : "⚠️"} ${inc.length}</button>` : ""}</div>
    ${j ? `<div class="dia-a"><button class="mini del" data-act="dia-borrar" data-id="${j.id}" title="Eliminar este turno del día" aria-label="Eliminar el turno del ${fechaDMY(iso)}">🗑</button>` : ""}${!multi && j ? `<button class="mini" data-act="nueva-dia" data-fecha="${iso}" title="Añadir otra jornada este día" aria-label="Añadir otra jornada">＋</button>` : ""}${j ? "</div>" : ""}
  </div>`;
}
/* quita una sola jornada; el turno guardado y las demás jornadas del día no se tocan */
function eliminarJornada(j) {
  S.jornadas = S.jornadas.filter(x => x.id !== j.id);
  const n = getNomina(j.nominaId); if (n) { n.jornadaIds = n.jornadaIds.filter(i => i !== j.id); resolverNomina(n); }
  guardar(); render();
}
function chipNominaSemana(js) {
  js = js.filter(j => j.nominaId || !contratoMensualDe(j));   // el sueldo mensual tiene su propia línea
  if (!js.length) return "";
  const ids = [...new Set(js.map(j => j.nominaId))];
  if (ids.length === 1 && ids[0]) { const n = getNomina(ids[0]); if (n) return `<button class="chip ${n.estado === "Cobrada" ? "ok" : "warn"}" data-act="ver-nomina" data-id="${n.id}">Nómina ${n.estado === "Cobrada" ? "✓" : "⏳"} ${money(n.liquidoReal ?? n.liquido)}</button>`; }
  if (ids.every(i => !i)) return `<button class="chip bad" data-act="nueva-nomina-sem" data-fecha="${js[0].fecha}" data-ett="${js[0].ettId}" data-ct="">Sin nómina · registrar</button>`;
  return `<span class="chip warn">Nómina parcial</span>`;
}
function vistaRegistro() {
  const ym = ui.mes, sem = semanasDelMes(ym);
  const { js: del, H, B, N, P: pend } = totalesMes(ym);
  const cobr = S.nominas.filter(n => mesDe(n.desde) === ym && n.estado === "Cobrada").reduce((a, n) => a + num(n.liquidoReal ?? n.liquido), 0);
  const multiEtt = S.etts.filter(e => e.activa !== false).length > 1;
  let h = `<div class="mes-nav"><button class="icon" data-act="mes" data-d="-1" aria-label="Mes anterior">‹</button><div><h2>${nombreMes(ym)}</h2></div><button class="icon" data-act="mes" data-d="1" aria-label="Mes siguiente">›</button><button class="chip" data-act="mes-hoy">Hoy</button></div>
  <div class="tiles"><div class="tile"><span>Horas</span><b>${fmtNum(H)}</b></div><div class="tile"><span>Bruto</span><b>${money(B)}</b></div><div class="tile"><span>Neto estimado</span><b>${money(N)}</b></div><div class="tile ok"><span>Cobrado (nóminas)</span><b>${money(cobr)}</b></div><div class="tile warn"><span>Pendiente</span><b>${money(pend)}</b></div></div>`;
  if (!S.servicios.length) h += `<div class="alert warn">Aún no tienes servicios. Ve a <b>Ajustes</b> para crear tu ETT/servicio, o importa tu backup.</div>`;
  const nInc = del.filter(j => nivelMax(incDe(j)) === "error" || nivelMax(incDe(j)) === "warn").length;
  const ft = ui.filtroTipo || "", filtrando = !!ft || !!ui.soloInc;
  h += `<div class="filtros"><button class="chip${!ft ? " sel" : ""}" data-act="filtro-tipo" data-v="">Todo</button>${Object.entries(TIPOS_TRABAJO).map(([k, v]) => `<button class="chip tpc tp-${k}${ft === k ? " sel" : ""}" data-act="filtro-tipo" data-v="${k}">${v.ico} ${k}</button>`).join("")}<button class="chip${ui.soloInc ? " sel bad" : ""}" data-act="filtro-inc">⚠ Con incidencias${nInc ? " (" + nInc + ")" : ""}</button></div>`;
  if (nInc) h += `<div class="alert warn">⚠ ${nInc} día${nInc > 1 ? "s" : ""} de este mes no cuadra${nInc > 1 ? "n" : ""} con el contrato, la SSS o las nóminas. Toca el aviso de cada día o ve a <b>Revisión</b>.</div>`;
  const pasa = j => (!ft || tipoDe(j) === ft) && (!ui.soloInc || ["error", "warn"].includes(nivelMax(incDe(j))));
  if (!filtrando) h += lineaSueldo(ym);
  sem.forEach(s => {
    const js = s.dias.flatMap(d => jornadasDia(d)).filter(pasa);
    if (filtrando && !js.length) return;
    const hs = js.reduce((a, j) => a + j.horasTotales, 0), bs = js.reduce((a, j) => a + importePropio(j), 0);
    h += `<section class="semana"><header><div><b>Semana ${s.n}</b><span>${rangoTxt(s.desde, s.hasta)}</span></div><div class="sem-t"><b>${fmtNum(hs)} h</b><span>${money(bs)}</span></div>${chipNominaSemana(js)}</header>`;
    s.dias.forEach(d => { const jd = jornadasDia(d).filter(pasa); if (!jd.length) { if (!filtrando) h += filaDia(d, null, false); } else jd.forEach((j, i) => h += filaDia(d, j, jd.length > 1 && i < jd.length - 1)); });
    h += `</section>`;
  });
  return h;
}

/* ---- acciones del desplegable ---- */
function jornadaNuevaDia(iso, turno) {
  const s = servicioDefecto();
  const j = nuevaJornada({ fecha: iso, ettId: s?.ettId || S.etts[0]?.id || null, hotelId: s?.hotelId || null, servicioId: s?.id || null });
  if (turno) aplicarTurno(j, turno);
  return recalcular(j);
}
function onTurnoSel(sel) {
  const iso = sel.dataset.fecha, jid = sel.dataset.jid, v = sel.value, j = jid ? getJornada(jid) : null;
  if (v === "__nuevo") { editarTurno(null, (t, precio) => { cambiarTurnoDia(iso, j, t, precio); }, () => render(), j || jornadaNuevaDia(iso)); return; }
  if (v === "__propio") { render(); return abrirEditor(j, iso); }
  if (v === "") {
    if (!j) return;
    const borrar = () => { S.jornadas = S.jornadas.filter(x => x.id !== j.id); const n = getNomina(j.nominaId); if (n) { n.jornadaIds = n.jornadaIds.filter(i => i !== j.id); resolverNomina(n); } guardar(); render(); toast("Día marcado como libre"); };
    if (j.nominaId) confirmar("Esta jornada pertenece a una nómina registrada. ¿Marcar el día como libre igualmente?", borrar, "Marcar libre"); else borrar();
    render(); return;
  }
  cambiarTurnoDia(iso, j, getTurno(v));
}
function cambiarTurnoDia(iso, j, t, precio) {
  if (!S.servicios.length) { toast("Primero crea un servicio en Ajustes", "err"); render(); return; }
  if (j) { aplicarTurno(j, t); if (precio !== undefined) j.precioHora = precio; recalcular(j); } else { const n = jornadaNuevaDia(iso, t); n.precioHora = precio ?? ""; S.jornadas.push(recalcular(n)); }
  guardar(); render(); toast(`${fechaCorta(iso)} → ${t.codigo}`, "ok"); const jj = (j || S.jornadas.find(x => x.fecha === iso)); if (jj) avisarJornada(jj);
}

/* ---- editor de jornada ---- */
/* si hay dos servicios con la misma ETT y nombre, se distinguen por centro, precio y jornadas */
function etiquetaServicio(s) {
  const k = x => x.ettId + "|" + (x.nombre || "").trim().toLowerCase(), base = `${getEtt(s.ettId)?.nombre || ""} · ${s.nombre}`;
  if (S.servicios.filter(x => k(x) === k(s)).length < 2) return base;
  const n = S.jornadas.filter(j => j.servicioId === s.id).length, h = getHotel(s.hotelId)?.nombre.trim();
  return `${base} (${[h, fmtNum(tarifaEfectiva(s, s.ettId, hoyISO()).n) + " €/h", n + (n === 1 ? " jornada" : " jornadas")].filter(Boolean).join(", ")})`;
}
/* crear servicio (o ETT + su servicio) desde la jornada: al guardar o cancelar se vuelve a la jornada con lo que ya estaba escrito */
function crearDesdeJornada(que) {
  leerEditor(); const { j, base } = ui.ed;
  const volver = s => abrirEditor(j, base.fecha, s ? { ...base, servicioId: s.id, ettId: s.ettId, hotelId: s.hotelId || null } : base);
  const servicio = ettId => editarServicio(null, { ettId, listo: volver, cancelar: () => volver() });
  if (que === "__ett") editarEtt(null, { listo: e => servicio(e.id), cancelar: () => volver() }); else servicio(base.ettId);
}
function abrirEditor(j, iso, preset) {
  const nueva = !j; const base = j ? { ...j } : jornadaNuevaDia(iso);
  if (preset) Object.assign(base, preset);
  const s = servicioDefecto();
  const optsServ = S.servicios.map(x => `<option value="${x.id}"${x.id === base.servicioId ? " selected" : ""}>${esc(etiquetaServicio(x))}</option>`).join("");
  const t = turnoDeJornada(base);
  modal(nueva ? `Nueva jornada · ${fechaDMY(base.fecha)}` : `Jornada · ${DIAS[parseISO(base.fecha).getDay()]} ${fechaDMY(base.fecha)}`, `
  <div class="form" id="ed">
    <label>Fecha<input type="date" data-f="fecha" value="${base.fecha}"></label>
    <label>Servicio / ETT<select data-f="servicioId">${getServ(base.servicioId) ? "" : `<option value="">Elige o crea uno</option>`}${optsServ}<optgroup label="Crear">${S.etts.length ? `<option value="__serv">＋ Nuevo servicio…</option>` : ""}<option value="__ett">＋ Nueva ETT y su servicio…</option></optgroup></select></label>
    <label>Contrato<select data-f="contratoId">${opcionesContratoJornada(base)}</select></label>
    <label>Turno<select data-f="turno"><option value="">Horario propio</option>${S.turnos.map(x => `<option value="${x.id}"${t && t.id === x.id ? " selected" : ""}>${esc(turnoEtiqueta(x))}</option>`).join("")}</select></label>
    <div class="g4"><label>Entrada 1<input type="time" data-f="horaEntrada" value="${base.horaEntrada || ""}"></label><label>Salida 1<input type="time" data-f="horaSalida" value="${base.horaSalida || ""}"></label>
    <label>Entrada 2<input type="time" data-f="horaEntrada2" value="${base.horaEntrada2 || ""}"></label><label>Salida 2<input type="time" data-f="horaSalida2" value="${base.horaSalida2 || ""}"></label></div>
    <div class="g3"><label>Descanso (min)<input type="number" min="0" step="5" data-f="descanso" value="${num(base.descanso)}"></label><label>Horas extra<input type="number" min="0" step="0.25" data-f="horasExtra" value="${num(base.horasExtra)}"></label><label>Horas nocturnas<input type="number" min="0" step="0.25" data-f="horasNocturnas" value="${num(base.horasNocturnas)}"></label></div>
    <label>Precio de la hora bruta (€)<input type="number" min="0" step="0.001" inputmode="decimal" data-f="precioHora" value="${base.precioHora ?? ""}"></label><p class="hint" id="ed-precio"></p>
    <label>Tipo de trabajo<select data-f="tipoTrabajo"><option value="">Según el servicio (${tipoDe(base)})</option>${Object.keys(TIPOS_TRABAJO).map(k => `<option value="${k}"${base.tipoTrabajo === k ? " selected" : ""}>${TIPOS_TRABAJO[k].ico} ${k}</option>`).join("")}</select></label>
    <label>Observaciones<input type="text" data-f="observaciones" value="${esc(base.observaciones || "")}" placeholder="Opcional"></label>
    <div class="calc" id="ed-calc"></div>
    <div class="row"><button class="btn ghost" data-act="ed-como-turno">Guardar horario como turno</button></div>
    <div class="row end">${nueva ? "" : `<button class="btn danger ghost" data-act="ed-borrar">Eliminar</button>`}<button class="btn" data-act="ed-guardar">Guardar</button></div>
  </div>`);
  ui.ed = { j, nueva, base };
  const calc = () => { leerEditor(); const p = recalcular({ ...ui.ed.base }), ip = $('[data-f="precioHora"]', $("#ed")), men = !!contratoMensualDe(p); ip.disabled = men; ip.placeholder = pistaPrecio(p); $("#ed-precio").textContent = men ? "Este día va con sueldo mensual: el importe se cambia en el contrato." : "Solo para esta jornada. Vacío = el precio del contrato o del servicio." + (p.nominaId ? " La nómina ya registrada no cambia sola: ábrela y pulsa Recalcular." : ""); $("#ed-calc").innerHTML = `<b>${fmtNum(p.horasTotales)} h</b> ${men ? ` · ${notaTarifa(p)}, que se ve al principio del mes` : ` · bruto ${money(p.brutoEstimado)} · deducciones ${money(p.deducciones)} · <b>neto ${money(p.netoEstimado)}</b> <small>(${notaTarifa(p)})</small>`}`; };
  ui.ed.calc = calc; calc();
}
function leerEditor() {
  const b = ui.ed.base, g = f => $(`[data-f="${f}"]`, $("#ed"));
  ["fecha", "horaEntrada", "horaSalida", "horaEntrada2", "horaSalida2", "observaciones"].forEach(f => b[f] = g(f).value); b.tipoTrabajo = g("tipoTrabajo").value || null;
  ["descanso", "horasExtra", "horasNocturnas"].forEach(f => b[f] = num(g(f).value));
  b.precioHora = num(g("precioHora").value) > 0 ? num(g("precioHora").value) : "";
  const sv = getServ(g("servicioId").value); if (sv) { b.servicioId = sv.id; b.ettId = sv.ettId; b.hotelId = sv.hotelId || null; }
  return b;
}

/* ============================================================
   NÓMINAS
   ============================================================ */
function vistaNominas() {
  const lista = [...S.nominas].sort((a, b) => b.desde.localeCompare(a.desde) || (b.createdAt || "").localeCompare(a.createdAt || ""));
  let h = `<div class="bar"><h2>Nóminas por día</h2><button class="btn" data-act="nueva-nomina">＋ Nueva nómina</button></div>
  <p class="hint">Cada nómina cubre un tramo de la semana (lunes–domingo, cortado a fin de mes) y se reparte por días según las horas registradas. La de un sueldo mensual cubre el mes entero.</p>`;
  const sin = pendientesNomina();
  if (sin.length) h += `<div class="alert info"><b>Períodos sin nómina</b>${sin.map(a => `<div class="row sp"><span>${rangoTxt(a.s.desde, a.s.hasta)} · ${esc(getEtt(a.ett)?.nombre || "")} · ${a.s.ct ? "sueldo mensual" : `${a.n} jornadas · ${fmtH(a.h)}`}</span><button class="chip" data-act="nueva-nomina-sem" data-ett="${a.ett}" data-fecha="${a.s.desde}" data-ct="${a.s.ct || ""}">Registrar</button></div>`).join("")}</div>`;
  if (!lista.length) h += `<div class="empty">Todavía no hay nóminas registradas.</div>`;
  let mes = "";
  lista.forEach(n => {
    const m = mesDe(n.desde); if (m !== mes) { mes = m; h += `<h3 class="mes-h">${nombreMes(m)}</h3>`; }
    const Hr = horasRegistradas(n), dif = +(n.horasPagadas - Hr).toFixed(2), e = getEtt(n.ettId);
    h += `<button class="card nom" data-act="ver-nomina" data-id="${n.id}"><div class="card-t"><b>${rangoTxt(n.desde, n.hasta)}</b><span class="dot-t"><i class="dot" style="background:${e?.color || "#8a2be2"}"></i>${esc(e?.nombre || "")}</span><strong>${money(n.liquidoReal ?? n.liquido)}</strong></div>
      <div class="card-s">${n.contratoId ? `<span>Sueldo mensual · ${fmtH(Hr)} registradas</span>` : `<span>${fmtH(n.horasPagadas)} pagadas · ${fmtH(Hr)} registradas</span>`}
      ${n.contratoId ? "" : Math.abs(dif) > 0.01 ? `<span class="chip warn">${dif > 0 ? "+" : ""}${fmtNum(dif)} h</span>` : `<span class="chip ok">horas OK</span>`}
      ${(n.adjuntos || []).length ? `<span class="chip">📎 ${n.adjuntos.length}</span>` : ""}${n.origen === "pdf" ? `<span class="chip ok">PDF ✓</span>` : n.estimada ? `<span class="chip">estimada</span>` : ""}${n.cuadra === false ? `<span class="chip bad">no cuadra</span>` : ""}
      <span class="chip ${n.estado === "Cobrada" ? "ok" : "warn"}">${n.estado}${n.fechaPago ? " " + fechaDMY(n.fechaPago).slice(0, 5) : ""}</span></div></button>`;
  });
  return h;
}
function pendientesNomina() {
  const m = new Map();
  S.jornadas.filter(tocaNomina).forEach(j => { const s = periodoNomina(j), k = j.ettId + "|" + s.desde + "|" + (s.ct || ""); const a = m.get(k) || { ett: j.ettId, s, h: 0, n: 0 }; a.h += j.horasTotales; a.n++; m.set(k, a); });
  return [...m.values(), ...sueldosSinNomina()].sort((a, b) => b.s.desde.localeCompare(a.s.desde)).slice(0, 12);
}
function verNomina(id) {
  const n = getNomina(id); if (!n) return;
  resolverNomina(n);
  const r = repartoDias(n), e = getEtt(n.ettId);
  const filas = r.filas.map(f => f.ajuste
    ? `<tr class="aj"><td colspan="2">${f.mensual ? "Sueldo del mes" : "Ajuste de nómina"}<br><small>${f.mensual ? "cantidad fija, no va por días" : f.horas > 0 ? "horas pagadas no registradas" : "horas registradas no pagadas en esta nómina"}</small></td><td>${fmtNum(f.horas)}</td><td>${moneyN(f.devengo)}</td><td>${moneyN(f.ss + f.irpf)}</td><td>${moneyN(f.liquido)}</td></tr>`
    : `<tr><td>${fechaCorta(f.fecha)}</td><td>${esc([...new Set(f.turnos)].join(" + "))}</td><td>${fmtNum(f.horas)}</td><td>${moneyN(f.devengo)}</td><td>${moneyN(f.ss + f.irpf)}</td><td><b>${moneyN(f.liquido)}</b></td></tr>`).join("");
  const T = r.filas.reduce((a, f) => ({ h: a.h + f.horas, d: a.d + f.devengo, x: a.x + f.ss + f.irpf, l: a.l + f.liquido }), { h: 0, d: 0, x: 0, l: 0 });
  modal(`Nómina ${rangoTxt(n.desde, n.hasta)}`, `
  <div class="nom-h"><span class="dot-t"><i class="dot" style="background:${e?.color || "#8a2be2"}"></i>${esc(e?.nombre || "")}</span><span class="chip ${n.estado === "Cobrada" ? "ok" : "warn"}">${n.estado}${n.fechaPago ? " · " + fechaDMY(n.fechaPago) : ""}</span>${n.origen === "pdf" ? `<span class="chip ok">verificada con PDF</span>` : n.estimada ? `<span class="chip">estimada del importe cobrado</span>` : ""}</div>
  <div class="tiles s">${n.contratoId ? "" : `<div class="tile"><span>Horas pagadas</span><b>${fmtNum(n.horasPagadas)}</b></div>`}<div class="tile"><span>Registradas</span><b>${fmtNum(r.Hr)}</b></div><div class="tile"><span>Bruto</span><b>${money(n.bruto)}</b></div><div class="tile"><span>Deducciones</span><b>${money(n.totalDed)}</b></div><div class="tile ok"><span>Líquido</span><b>${money(n.liquido)}</b></div></div>
  ${n.cuadra === false ? `<div class="alert warn">Calculado ${money(n.liquido)} · cobrado ${money(n.liquidoReal)}. Edita complementos/deducciones para que cuadre.</div>` : ""}
  <h4>Reparto por día</h4>
  <div class="tw"><table class="t"><thead><tr><th>Día</th><th>Turno</th><th>Horas</th><th>Devengo</th><th>Deduc.</th><th>Líquido</th></tr></thead><tbody>${filas}</tbody>
  <tfoot><tr><td colspan="2">Total</td><td>${fmtNum(T.h)}</td><td>${moneyN(T.d)}</td><td>${moneyN(T.x)}</td><td>${moneyN(T.l)}</td></tr></tfoot></table></div>
  <h4>Complementos (devengos)</h4>
  <div class="tw"><table class="t"><tbody>${n.lineas.map(l => `<tr><td>${esc(l.nombre)}</td><td>${moneyN(l.importe)}</td></tr>`).join("")}<tr class="tot"><td>Total devengado</td><td>${moneyN(n.bruto)}</td></tr></tbody></table></div>
  <h4>Deducciones</h4>
  <div class="tw"><table class="t"><tbody>${n.deds.map(d => `<tr><td>${esc(d.nombre)} <small>${fmtNum(d.pct)} %</small></td><td>${moneyN(d.imp)}</td></tr>`).join("")}<tr class="tot"><td>Total deducciones</td><td>${moneyN(n.totalDed)}</td></tr><tr class="tot"><td>Líquido a percibir</td><td>${moneyN(n.liquido)}</td></tr></tbody></table></div>
  ${n.notas ? `<p class="hint">${esc(n.notas)}</p>` : ""}
  ${typeof seccionRecibo === "function" ? seccionRecibo(n) : ""}
  <div class="row end"><button class="btn danger ghost" data-act="nom-borrar" data-id="${n.id}">Eliminar</button><button class="btn" data-act="nom-editar" data-id="${n.id}">Editar</button></div>`);
}

/* ---- formulario de nómina ---- */
function editarNomina(id, pre) {
  const ed = id ? JSON.parse(JSON.stringify(getNomina(id))) : null;
  const ettId = ed?.ettId || pre?.ettId || S.etts[0]?.id;
  const desde = ed?.desde || pre?.desde || hoyISO(), hasta = ed?.hasta || pre?.hasta || hoyISO();
  ui.nf = ed || { id: null, ettId, desde, hasta, estado: "Cobrada", fechaPago: hoyISO(), horasPagadas: 0, lineas: [], dedPct: dedEtt(ettId), liquidoReal: null, jornadaIds: [], origen: "manual" };
  if (!ed) {
    ui.nf.estado = "Cobrada"; const cm = getContrato(pre?.contratoId);
    if (cm) { ui.nf.contratoId = cm.id; Object.assign(ui.nf, { ettId: cm.ettId }, periodoMensual(cm, mesDe(desde))); }
    autoNomina(true);
  }
  pintarNomina();
}
function autoNomina(reset) {
  const nf = ui.nf; if (nf.contratoId) return autoNominaMensual(reset);
  nf.dedPct = reset ? dedEtt(nf.ettId) : nf.dedPct;
  const js = S.jornadas.filter(j => j.ettId === nf.ettId && j.fecha >= nf.desde && j.fecha <= nf.hasta && (!j.nominaId || j.nominaId === nf.id) && !contratoMensualDe(j));
  nf.jornadaIds = js.map(j => j.id);
  const Hr = +js.reduce((a, j) => a + j.horasTotales, 0).toFixed(2);
  if (reset || !nf.horasPagadas) nf.horasPagadas = Hr;
  const srv = getServ(js[0]?.servicioId) || servicioDefecto();
  nf.lineas = lineasPorPrecio(nf, js, srv);
  resolverNomina(nf);
}
function pintarNomina() {
  const nf = ui.nf, Hr = horasRegistradas(nf);
  modal(nf.id ? "Editar nómina" : "Nueva nómina", `<div class="form" id="nf">
    <label>ETT<select data-n="ettId">${S.etts.map(e => `<option value="${e.id}"${e.id === nf.ettId ? " selected" : ""}>${esc(e.nombre)}</option>`).join("")}</select></label>
    ${opcionesContratoNomina(nf)}
    <div class="g2"><label>Desde<input type="date" data-n="desde" value="${nf.desde}"></label><label>Hasta<input type="date" data-n="hasta" value="${nf.hasta}"></label></div>
    <div class="g2"><label>${nf.contratoId ? "Horas registradas" : "Horas pagadas"}<input type="number" step="0.25" min="0" data-n="horasPagadas" value="${nf.horasPagadas}"${nf.contratoId ? " disabled" : ""}></label><label>Líquido recibido (€)<input type="number" step="0.01" data-n="liquidoReal" value="${nf.liquidoReal ?? ""}" placeholder="p. ej. 414,71"></label></div>
    <div class="g2"><label>Estado<select data-n="estado"><option${nf.estado === "Cobrada" ? " selected" : ""}>Cobrada</option><option${nf.estado !== "Cobrada" ? " selected" : ""}>Pendiente de cobro</option></select></label><label>Fecha de pago<input type="date" data-n="fechaPago" value="${nf.fechaPago || ""}"></label></div>
    <p class="hint" id="nf-info"></p>
    <h4>Complementos <button class="chip" data-act="nf-recalc">Recalcular con ${nf.contratoId ? "el contrato" : "las horas"}</button></h4>
    <div id="nf-lineas">${nf.lineas.map((l, i) => `<div class="g-c"><input type="text" data-ln="${i}" value="${esc(l.nombre)}" aria-label="Concepto"><input type="number" step="0.01" data-l="${i}" value="${l.importe}" aria-label="Importe (€)"><label class="chk"><input type="checkbox" data-lc="${i}" ${l.cotiza !== false ? "checked" : ""}>cotiza</label><button class="mini" data-act="nf-del" data-i="${i}" aria-label="Quitar">✕</button></div>`).join("")}</div>
    <button class="btn ghost" data-act="nf-add">＋ Añadir complemento</button>
    <h4>Deducciones (%)</h4>
    <div class="g5">${DED_ITEMS.map(([k, nom]) => `<label>${nom}<input type="number" step="0.01" data-d="${k}" value="${nf.dedPct[k]}"></label>`).join("")}</div>
    <div class="calc" id="nf-sum"></div>
    <label>Notas<input type="text" data-n="notas" value="${esc(nf.notas || "")}"></label>
    <div class="row end"><button class="btn" data-act="nf-guardar">Guardar nómina</button></div></div>`);
  refrescarResumenNomina();
}
function refrescarResumenNomina() {
  const nf = ui.nf; resolverNomina(nf);
  const Hr = horasRegistradas(nf), dif = +(nf.horasPagadas - Hr).toFixed(2);
  $("#nf-info").innerHTML = `Jornadas incluidas: <b>${nf.jornadaIds.length}</b> · horas registradas <b>${fmtNum(Hr)}</b>${Math.abs(dif) > 0.01 ? ` · <span class="warn-t">diferencia ${dif > 0 ? "+" : ""}${fmtNum(dif)} h (aparecerá como “Ajuste”)</span>` : ""}`;
  $("#nf-sum").innerHTML = `Devengado <b>${money(nf.bruto)}</b> − deducciones <b>${money(nf.totalDed)}</b> = líquido <b>${money(nf.liquido)}</b>` +
    (nf.cuadra === null ? "" : nf.cuadra ? ` <span class="chip ok">cuadra ✓</span>` : ` <span class="chip bad">difiere ${money(nf.liquido - num(nf.liquidoReal))}</span>`);
}

/* ============================================================
   RESUMEN
   ============================================================ */
function vistaResumen() {
  const meses = mesesConDatos().reverse();
  let tH = 0, tB = 0, tN = 0, tC = 0, tP = 0;
  const filas = meses.map(m => {
    const { H, B, N, P } = totalesMes(m);
    const C = S.nominas.filter(n => mesDe(n.desde) === m && n.estado === "Cobrada").reduce((a, n) => a + num(n.liquidoReal ?? n.liquido), 0);
    tH += H; tB += B; tN += N; tC += C; tP += P;
    return `<tr data-act="ir-mes" data-mes="${m}"><td>${nombreMes(m)}</td><td>${fmtNum(H)}</td><td>${moneyN(B)}</td><td>${moneyN(N)}</td><td>${moneyN(C)}</td><td>${moneyN(P)}</td></tr>`;
  }).join("");
  return `<div class="bar"><h2>Resumen general</h2><button class="btn" data-act="exportar-excel">⬇ Exportar Excel</button></div>
  <div class="tw"><table class="t clic"><thead><tr><th>Mes</th><th>Horas</th><th>Bruto</th><th>Neto est.</th><th>Cobrado</th><th>Pendiente</th></tr></thead><tbody>${filas || `<tr><td colspan="6">Sin datos</td></tr>`}</tbody>
  <tfoot><tr><td>Total</td><td>${fmtNum(tH)}</td><td>${moneyN(tB)}</td><td>${moneyN(tN)}</td><td>${moneyN(tC)}</td><td>${moneyN(tP)}</td></tr></tfoot></table></div>
  <p class="hint">“Cobrado” suma el líquido de las nóminas cobradas del mes. “Pendiente” es el neto estimado de las jornadas y los sueldos mensuales que aún no tienen nómina.</p>
  <div class="row"><button class="btn ghost" data-act="backup-exp">Copia de seguridad (JSON)</button><button class="btn ghost" data-act="backup-imp">Importar backup</button><input type="file" id="file-imp" accept=".json,application/json" hidden></div>`;
}

/* ============================================================
   REVISIÓN
   ============================================================ */
function vistaRevision() {
  const a = auditar(), orden = { error: 0, warn: 1, info: 2, ok: 3 }, ico = { error: "⛔", warn: "⚠️", info: "ℹ️", ok: "✅" };
  a.sort((x, y) => orden[x.nivel] - orden[y.nivel]);
  const aplicables = a.filter(x => x.accion?.t === "aplicar-turno");
  const log = S.meta?.migracion?.log || [];
  let h = `<div class="bar"><h2>Revisión de datos</h2></div>
  <p class="hint">Validación automática de tus jornadas y nóminas.</p>`;
  if (log.length) h += `<details class="card" open><summary><b>Cambios aplicados al migrar tus datos (${log.length})</b></summary><ul class="log">${log.map(l => `<li>${esc(l)}</li>`).join("")}</ul></details>`;
  if (aplicables.length > 1) h += `<div class="row"><button class="btn ghost" data-act="aplicar-p-todos">Aplicar turno P a los ${aplicables.length} partidos</button></div>`;
  const anios = [...new Set(a.map(x => x.anio).filter(Boolean))].sort().reverse();
  if (anios.length) h += `<div class="row">${anios.map(y => `<button class="btn danger ghost" data-act="rev-borrar-anio" data-anio="${y}">🗑 Borrar todas las de ${y} (${a.filter(x => x.anio === y).length})</button>`).join("")}</div>`;
  if (!a.length) h += `<div class="empty">No queda nada por revisar.</div>`;
  h += a.map((x, i) => `<div class="rev ${x.nivel}"><span>${ico[x.nivel]}</span><div><b>${esc(x.titulo)}</b>${x.detalle ? `<small>${esc(x.detalle)}</small>` : ""}</div><div class="rev-a">${x.accion ? `<button class="chip" data-act="rev-accion" data-i="${i}">${{ nomina: "Ver", "nueva-nomina": "Registrar", "aplicar-turno": "Aplicar P", jornada: "Abrir", contrato: "Contrato", "contrato-nuevo": "Añadir", sss: "Vida laboral" }[x.accion.t]}</button>` : ""}<button class="chip bad" data-act="rev-borrar" data-i="${i}" aria-label="Borrar: ${esc(x.titulo)}">🗑 Borrar</button></div></div>`).join("");
  const b = auditar(true);
  if (b.length) h += `<details class="card"${ui.verBorradas ? " open" : ""}><summary><b>Incidencias borradas (${b.length})</b></summary><p class="hint">Ya no cuentan como avisos en ninguna pantalla ni en el Excel. Si cambian los datos de una, vuelve a aparecer.</p><div class="row"><button class="btn ghost" data-act="rev-restaurar-todas">Restaurar todas</button></div>${b.map((x, i) => `<div class="rev"><span>${ico[x.nivel]}</span><div><b>${esc(x.titulo)}</b>${x.detalle ? `<small>${esc(x.detalle)}</small>` : ""}</div><div class="rev-a"><button class="chip" data-act="rev-restaurar" data-i="${i}">Restaurar</button></div></div>`).join("")}</details>`;
  ui.verBorradas = false; ui.auditCache = a; ui.borradasCache = b;
  return h;
}

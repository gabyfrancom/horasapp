/* ============================================================
   HorasApp Pro v2.3 — Vida laboral / alta y baja en la SSS:
   adjuntar foto o PDF, leer los períodos de alta, cruzarlos con
   las jornadas y los contratos y marcar lo que no cuadra.
   Estado: S.sss = { adj: [archivos], per: [períodos], map: {empresa→ETT} }
   ============================================================ */
"use strict";

const MESES_ES = { ene: 1, feb: 2, mar: 3, abr: 4, may: 5, jun: 6, jul: 7, ago: 8, sep: 9, set: 9, oct: 10, nov: 11, dic: 12 };
const _reTxt = /(\d{1,2})\s+(ene|feb|mar|abr|may|jun|jul|ago|sep|set|oct|nov|dic)[a-z]*\.?\s+(\d{4})/gi;
const _reNum = /(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4})/g;
const _iso = (d, m, y) => `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
function fechasEn(s) {
  const r = []; let m;
  _reTxt.lastIndex = 0; while ((m = _reTxt.exec(s))) r.push({ i: m.index, len: m[0].length, f: _iso(+m[1], MESES_ES[m[2].toLowerCase().slice(0, 3)], m[3]) });
  _reNum.lastIndex = 0; while ((m = _reNum.exec(s))) if (+m[2] >= 1 && +m[2] <= 12 && +m[1] <= 31) r.push({ i: m.index, len: m[0].length, f: _iso(+m[1], +m[2], m[3]) });
  return r.sort((a, b) => a.i - b.i);
}
const sssEstado = () => S.sss = Object.assign({ adj: [], per: [], map: {} }, S.sss || {});

/* ---------- lectura del texto de la vida laboral ---------- */
function interpretarVida(lineas) {
  const out = [], RUIDO = /d[ií]as|p[aá]gina|filtrar|descargar|informar|siguiente|anterior|seg[uú]n los datos|vida laboral|tesorer|copyright|ayuda|contacto|mapa web|aviso legal|accesib|pol[ií]tica|herramientas|especial sobre|buscar|^\d+\s+de\s+\d+$|a[nñ]os?,|[aá]rea personal|salir|\bclave\b/i;
  let emp = "", prev = "", ctx = {}, last = null;
  for (const raw of lineas) {
    const l = String(raw).replace(/[⊕⊖⊞⊟●○]/g, " ").replace(/\s{2,}/g, " ").trim(); if (!l) continue;
    const dm = l.match(/^(\d+)\s*d[ií]as?\s*$/i);
    if (dm) { if (last && last.dias == null) last.dias = +dm[1]; continue; }
    if (/^[·•▪\-]\s*/.test(l)) {
      const k = l.replace(/^[·•▪\-]\s*/, ""); let m;
      if ((m = k.match(/^R[eé]gimen:\s*(.+)/i))) ctx.regimen = m[1].trim(); else if ((m = k.match(/^Contrato:\s*(.+)/i))) ctx.contrato = m[1].trim();
      continue;
    }
    const fs = fechasEn(l);
    if (fs.length >= 2) {
      let nombre = l.slice(0, fs[0].i).replace(/^(?:R[ÉE]GIMEN\s+)?(?:GENERAL|AUT[ÓO]NOMOS?|AGRARIO|HOGAR|MAR|MINER[IÍ]A)\b/i, " ").split(/\s+/).filter(t => /[A-Za-zÁÉÍÓÚÑáéíóúñ]{2,}/.test(t) || /^[.,&-]+$/.test(t)).join(" ").replace(/^[\s\-–.,]+|[\s\-–.,]+$/g, "");
      const resto = l.slice(fs[fs.length - 1].i + fs[fs.length - 1].len), dd = (l.match(/(\d+)\s*d[ií]as/i) || [])[1];
      const p = { emp: (nombre.length > 3 ? nombre : emp) || "Sin empresa", desde: fs[0].f, hasta: fs[1].f, dias: dd ? +dd : null, regimen: ctx.regimen || "", contrato: ctx.contrato || "", concepto: prev };
      if (p.hasta < p.desde) [p.desde, p.hasta] = [p.hasta, p.desde];
      void resto; out.push(p); last = p; ctx = {}; prev = ""; continue;
    }
    if (fs.length === 1 || RUIDO.test(l) || !/[A-Za-zÁÉÍÓÚÑ]{3,}/.test(l)) continue;
    if (/vacac|retr\s*\+?\s*cotiz|rrll|incapacidad|baja m[eé]dica/i.test(l)) { prev = l; continue; }
    emp = l; ctx = {};
  }
  return out;
}

/* ---------- empresa de la SSS ↔ ETT de la app ---------- */
function ettDeEmpresa(emp) {
  const n = normN(emp), m = sssEstado().map;
  if (n in m) return m[n] || null;
  return (S.etts || []).find(e => { const t = normN(e.nombre); return t.length >= 4 && n.includes(t); })?.id || null;
}
function autoMapear() {
  const E = sssEstado(), emps = [...new Set(E.per.map(p => normN(p.emp)))];
  const sin = emps.filter(n => !(n in E.map) && !(S.etts || []).some(e => { const t = normN(e.nombre); return t.length >= 4 && n.includes(t); }));
  const usadas = new Set([...emps.map(n => (S.etts || []).find(e => { const t = normN(e.nombre); return t.length >= 4 && n.includes(t); })?.id), ...Object.values(E.map)].filter(Boolean));
  const libres = (S.etts || []).filter(e => !usadas.has(e.id));
  if (sin.length === 1 && libres.length === 1) E.map[sin[0]] = libres[0].id;
}
function importarPeriodos(lista, adjId, origen) {
  const E = sssEstado(); let nuevos = 0, rep = 0;
  lista.forEach(p => {
    const ya = E.per.find(x => normN(x.emp) === normN(p.emp) && x.desde === p.desde && x.hasta === p.hasta);
    if (ya) { rep++; if (!ya.dias && p.dias) ya.dias = p.dias; return; }
    E.per.push({ id: uid(), ...p, origen, adjId: adjId || "" }); nuevos++;
  });
  E.per.sort((a, b) => b.desde.localeCompare(a.desde)); autoMapear(); if (typeof vincularSSS === "function") vincularSSS(); guardar(); invalidarInc();
  return { nuevos, rep };
}

/* ---------- archivos ---------- */
async function adjuntarSSS(file) {
  if (file.size > MAX_ADJ * 2) return toast("El archivo es demasiado grande (máx. 12 MB)", "err");
  const esPdf = file.type === "application/pdf" || /\.pdf$/i.test(file.name), esImg = file.type.startsWith("image/");
  if (!esPdf && !esImg) return toast("Sube una foto (JPG/PNG) o un PDF", "err");
  const blob = esImg ? await comprimirImagen(file) : file;
  if (blob.size > MAX_ADJ) return toast("El archivo supera 12 MB", "err");
  const id = uid(), a = { id, nombre: file.name || (esPdf ? "vida-laboral.pdf" : "vida-laboral.jpg"), tipo: esPdf ? "pdf" : "img", mime: blob.type || (esPdf ? "application/pdf" : "image/jpeg"), size: blob.size, fecha: new Date().toISOString(), nube: false };
  await IDB.put({ id, blob, nombre: a.nombre, mime: a.mime });
  sssEstado().adj.push(a); guardar();
  if (nubeClave()) { try { const r = await nubeFile("PUT", id, blob, a.nombre); if (r.ok) { a.nube = true; guardar(); } } catch (e) { } }
  return a;
}
async function leerAdjuntoSSS(a) {
  const b = await obtenerBlob(a); if (!b) { toast("No está en este dispositivo ni en la nube", "err"); return null; }
  try {
    const L = await textoPDF(b, 40), per = interpretarVida(L);
    if (!per.length) { modal("No encontré períodos en el PDF", `<p class="hint">El PDF no tiene texto reconocible (¿es una foto escaneada?). Puedes <b>pegar el texto</b> de la web de la Seguridad Social o <b>añadir los períodos a mano</b>.</p><div class="row end"><button class="btn ghost" data-act="sss-pegar">📋 Pegar texto</button><button class="btn" data-act="sss-manual">＋ A mano</button></div>`); return null; }
    return per;
  } catch (e) { toast("No pude leer el PDF: " + (e.message || e), "err"); return null; }
}

/* ---------- cruce ---------- */
const sssAltas = () => sssEstado().per.filter(p => !p.concepto);
const sssRango = () => { const P = sssAltas(); return P.length ? { min: P.reduce((a, p) => p.desde < a ? p.desde : a, "9999"), max: P.reduce((a, p) => p.hasta > a ? p.hasta : a, "0000") } : null; };
function estadoPeriodo(p) {
  const e = ettDeEmpresa(p.emp), js = S.jornadas.filter(j => j.fecha >= p.desde && j.fecha <= p.hasta && (!e || j.ettId === e));
  const dias = new Set(js.map(j => j.fecha)).size, horas = +js.reduce((a, j) => a + num(j.horasTotales), 0).toFixed(2), calc = diasEntre(p.desde, p.hasta) + 1, hoy = hoyISO();
  const avisos = [];
  if (p.concepto) return { e, dias, horas, calc, nivel: "info", avisos: [p.concepto] };
  if (p.dias && p.dias !== calc) { const sol = sssAltas().some(o => o !== p && o.desde <= p.hasta && o.hasta >= p.desde); avisos.push(`La SSS cuenta ${p.dias} días y las fechas son ${calc}${sol ? " (alta simultánea con otra empresa)" : ""}`); }
  if (p.hasta <= hoy && !dias) avisos.push("De alta en la SSS pero sin ninguna jornada registrada");
  const nivel = avisos.length ? "warn" : "";
  return { e, dias, horas, calc, nivel, avisos };
}
function trabajadosSinAlta() {
  const R = sssRango(), P = sssAltas(); if (!R) return [];
  return S.jornadas.filter(j => j.fecha >= R.min && j.fecha <= R.max && !P.some(p => p.desde <= j.fecha && p.hasta >= j.fecha && (!ettDeEmpresa(p.emp) || ettDeEmpresa(p.emp) === j.ettId)));
}
ANALISIS_EXT.push(({ glob, addJ, addC }) => {
  const P = sssAltas(), R = sssRango(), hoy = hoyISO(), dmy = fechaDMY; if (!R) return;
  S.jornadas.forEach(j => {
    if (j.fecha > R.max) { if (j.fecha <= hoy) addJ(j, "info", `Posterior al último período de la vida laboral cargada (hasta ${dmy(R.max)})`, false, "Posterior a la última vida laboral cargada"); return; }
    if (j.fecha < R.min) return;
    const cub = P.filter(p => p.desde <= j.fecha && p.hasta >= j.fecha);
    if (!cub.length) addJ(j, "error", "Trabajado sin alta en la SSS (vida laboral)");
    else if (!cub.some(p => { const e = ettDeEmpresa(p.emp); return !e || e === j.ettId; })) addJ(j, "warn", `La SSS tiene el alta de ese día en ${cub[0].emp}, no en ${getEtt(j.ettId)?.nombre || "esta ETT"}`);
  });
  P.forEach(p => { const st = estadoPeriodo(p); st.avisos.forEach(t => glob.push({ nivel: "warn", titulo: `Vida laboral ${rangoTxt(p.desde, p.hasta)} · ${p.emp}: ${t}`, detalle: t.startsWith("De alta") ? "Si trabajaste esos días falta anotarlos; si no, la ETT te dio de alta sin trabajo." : "", accion: { t: "sss" }, clave: `s|${p.emp}|${p.desde}|${p.hasta}|${t}`, fecha: p.desde })); });
  (S.contratos || []).forEach(c => {
    const mios = P.filter(p => { const e = ettDeEmpresa(p.emp); return !e || e === c.ettId; });
    if (c.altaSS && c.altaSS >= R.min && c.altaSS <= R.max && !mios.some(p => p.desde <= c.altaSS && p.hasta >= c.altaSS)) addC(c, "warn", `El alta SSS indicada (${dmy(c.altaSS)}) no figura en la vida laboral`);
    if (c.bajaSS && c.bajaSS >= R.min && c.bajaSS < R.max && mios.some(p => p.desde <= c.bajaSS && p.hasta > c.bajaSS)) addC(c, "warn", `La baja SSS indicada (${dmy(c.bajaSS)}) no coincide: en la vida laboral el alta continúa hasta ${dmy(mios.find(p => p.desde <= c.bajaSS && p.hasta > c.bajaSS).hasta)}`);
  });
});

/* ---------- pantallas ---------- */
function seccionSSS() {
  const E = sssEstado(), R = sssRango(), sin = trabajadosSinAlta().length, avisos = E.per.filter(p => estadoPeriodo(p).nivel).length;
  return `<div class="sec-sss"><h4>🗂️ Vida laboral (alta y baja en la SSS)</h4>
  <p class="hint">Sube la foto o el PDF de tu vida laboral (o pega el texto de la web de la Seguridad Social). La app lee los períodos de alta y marca lo que no cuadra con lo trabajado y los contratos.</p>
  ${E.adj.map(a => `<div class="item"><span class="ico">${a.tipo === "pdf" ? "📄" : "🖼️"}</span><div><b>${esc(a.nombre)}</b><small>${fmtNum(a.size / 1024, 0)} KB · ${fechaDMY(a.fecha.slice(0, 10))}${a.nube ? " · ☁️" : ""}</small></div><button class="chip" data-act="sss-ver" data-aid="${a.id}">Ver</button>${a.tipo === "pdf" ? `<button class="chip" data-act="sss-leer" data-aid="${a.id}">Leer</button>` : ""}<button class="chip" data-act="sss-del-adj" data-aid="${a.id}" aria-label="Quitar">✕</button></div>`).join("")}
  <div class="row"><button class="btn ghost" data-act="sss-add">＋ Foto o PDF</button><button class="btn ghost" data-act="sss-pegar">📋 Pegar texto</button><button class="btn ghost" data-act="sss-manual">＋ A mano</button></div>
  ${E.per.length ? `<div class="item"><span class="ico">${sin ? "⛔" : avisos ? "⚠️" : "✅"}</span><div><b>${E.per.length} períodos cargados${R ? ` (${fechaDMY(R.min)} → ${fechaDMY(R.max)})` : ""}</b><small>${sin ? `${sin} día(s) trabajado(s) sin alta en la SSS` : "Todo lo trabajado tiene alta"}${avisos ? ` · ${avisos} período(s) con aviso` : ""}</small></div><button class="chip" data-act="sss-cotejo">Ver cotejo</button></div>` : ""}
  <input type="file" id="file-sss" accept="application/pdf,image/*" hidden></div>`;
}
function verCotejoSSS() {
  const E = sssEstado(), P = E.per, sin = trabajadosSinAlta(), emps = [...new Map(P.map(p => [normN(p.emp), p.emp])).entries()];
  const filas = P.map(p => { const s = estadoPeriodo(p); return `<tr class="${s.nivel ? "mal" : ""}"><td>${esc(rangoTxt(p.desde, p.hasta))}<br><small>${esc(p.emp)}${p.concepto ? " · " + esc(p.concepto) : p.contrato ? " · " + esc(p.contrato) : ""}</small></td><td>${p.dias || s.calc}</td><td>${s.dias} d · ${fmtNum(s.horas)} h</td><td>${p.concepto ? "ℹ️" : s.nivel ? "⚠️" : "✓"}</td><td><button class="chip" data-act="sss-del-per" data-id="${p.id}" aria-label="Quitar">✕</button></td></tr>${s.avisos.length && !p.concepto ? `<tr class="mal"><td colspan="5"><small>${esc(s.avisos.join(" · "))}</small></td></tr>` : ""}`; }).join("");
  modal("Cotejo con la vida laboral", `
  ${emps.length ? `<div class="form">${emps.map(([n, nombre]) => `<label>${esc(nombre)} → ETT de la app<select data-sssmap="${n}"><option value="">— cualquiera —</option>${S.etts.map(e => `<option value="${e.id}"${ettDeEmpresa(nombre) === e.id ? " selected" : ""}>${esc(e.nombre)}</option>`).join("")}</select></label>`).join("")}</div>` : ""}
  ${sin.length ? `<div class="rev error"><span>⛔</span><div><b>${sin.length} día(s) trabajado(s) sin alta en la SSS de esa empresa</b><small>${sin.slice().sort((a, b) => a.fecha.localeCompare(b.fecha)).slice(0, 14).map(j => fechaCorta(j.fecha)).join(", ")}${sin.length > 14 ? "…" : ""}</small></div></div>` : `<div class="rev ok"><span>✅</span><div><b>Todo lo trabajado tiene alta en la SSS</b></div></div>`}
  <table class="cot"><thead><tr><th>Período de alta</th><th>SSS</th><th>Trabajado</th><th></th><th></th></tr></thead><tbody>${filas}</tbody></table>
  <p class="hint">Rojo/ámbar = no cuadra. Los días trabajados sin alta también salen marcados en Registro, Revisión y el Excel.</p>
  <div class="row end"><button class="btn ghost" data-act="sss-pegar">📋 Pegar más</button><button class="btn" data-act="cerrar">Cerrar</button></div>`);
}
function resultadoImport(r, extra) {
  toast(`Vida laboral: ${r.nuevos} período(s) nuevo(s)${r.rep ? `, ${r.rep} ya estaban` : ""}`, "ok"); render(); verCotejoSSS();
  const { e, w } = resumenIncidencias(); if (e) setTimeout(() => toast(`⛔ ${e} error(es) en total: mira Revisión`, "err"), 600); void extra; void w;
}

Object.assign(ACT, {
  "sss-add"() { const i = $("#file-sss"); i.value = ""; i.click(); },
  "sss-ver": async a => {
    const at = sssEstado().adj.find(x => x.id === a.dataset.aid); if (!at) return;
    const b = await obtenerBlob(at); if (!b) return toast("No está en este dispositivo ni en la nube", "err");
    const url = URL.createObjectURL(b.type ? b : new Blob([b], { type: at.mime })); const w = window.open(url, "_blank"); if (!w) { const l = document.createElement("a"); l.href = url; l.download = at.nombre; l.click(); } setTimeout(() => URL.revokeObjectURL(url), 60000);
  },
  "sss-leer": async a => { const at = sssEstado().adj.find(x => x.id === a.dataset.aid); if (!at) return; const per = await leerAdjuntoSSS(at); if (per) resultadoImport(importarPeriodos(per, at.id, "pdf")); },
  "sss-del-adj"(a) {
    const at = sssEstado().adj.find(x => x.id === a.dataset.aid); if (!at) return;
    confirmar(`¿Quitar «${esc(at.nombre)}»? Los períodos ya leídos se conservan.`, async () => { S.sss.adj = S.sss.adj.filter(x => x.id !== at.id); await IDB.del(at.id).catch(() => { }); if (nubeClave()) nubeFile("DELETE", at.id, null).catch(() => { }); guardar(); render(); }, "Quitar");
  },
  "sss-pegar"() {
    modal("Pegar la vida laboral", `<div class="form"><p class="hint">En la web de la Seguridad Social («Tu vida laboral») selecciona la lista, cópiala y pégala aquí. Si hay varias páginas, repite con cada una; los períodos repetidos se ignoran.</p><textarea id="sss-txt" rows="10" style="width:100%" placeholder="GADEL INTERMEDIACION ETT, S.A.&#10;· Régimen: GENERAL&#10;05 oct 2026 - 11 oct 2026&#10;7 días"></textarea><div class="row end"><button class="btn" data-act="sss-leer-txt">Leer períodos</button></div></div>`);
  },
  "sss-leer-txt"() {
    const t = $("#sss-txt")?.value || "", per = interpretarVida(t.split(/\r?\n/));
    if (!per.length) return toast("No encontré períodos (fechas «05 oct 2026 - 11 oct 2026»). Revisa el texto o usa «A mano».", "err");
    cerrarModal(); resultadoImport(importarPeriodos(per, "", "texto"));
  },
  "sss-manual"() {
    modal("Añadir período de alta", `<div class="form" id="sm"><label>Empresa<select data-s="ett">${S.etts.map(e => `<option value="${e.id}">${esc(e.nombre)}</option>`).join("")}</select></label>
    <div class="g2"><label>Alta (desde)<input type="date" data-s="desde"></label><label>Baja (hasta)<input type="date" data-s="hasta"></label></div>
    <label>Contrato (opcional)<input type="text" data-s="contrato" placeholder="Eventual, Fijo discontinuo…"></label>
    <div class="row end"><button class="btn" data-act="sss-manual-ok">Guardar período</button></div></div>`);
  },
  "sss-manual-ok"() {
    const v = k => $(`#sm [data-s="${k}"]`).value, e = getEtt(v("ett")); if (!v("desde") || !v("hasta")) return toast("Indica alta y baja", "err"); if (v("hasta") < v("desde")) return toast("La baja es anterior al alta", "err");
    const per = { emp: e?.nombre || "ETT", desde: v("desde"), hasta: v("hasta"), dias: null, regimen: "", contrato: v("contrato"), concepto: "" };
    const E = sssEstado(); E.map[normN(per.emp)] = e?.id || ""; cerrarModal(); resultadoImport(importarPeriodos([per], "", "manual"));
  },
  "sss-cotejo"() { verCotejoSSS(); },
  "sss-del-per"(a) { S.sss.per = S.sss.per.filter(x => x.id !== a.dataset.id); guardar(); invalidarInc(); render(); verCotejoSSS(); }
});
document.addEventListener("change", async e => {
  const t = e.target;
  if (t.dataset?.sssmap !== undefined) { sssEstado().map[t.dataset.sssmap] = t.value; guardar(); invalidarInc(); render(); verCotejoSSS(); return; }
  if (t.id !== "file-sss" || !t.files[0]) return;
  const file = t.files[0]; t.value = ""; const a = await adjuntarSSS(file); if (!a) return; render();
  if (a.tipo === "pdf") { toast("Vida laboral guardada 📎 · leyendo…", "ok"); const per = await leerAdjuntoSSS(a); if (per) resultadoImport(importarPeriodos(per, a.id, "pdf")); }
  else modal("Foto guardada 📎", `<p class="hint">La foto queda guardada. Para cotejarla con tus jornadas necesito los períodos: <b>pega el texto</b> de la web de la Seguridad Social o <b>añádelos a mano</b> viendo la foto.</p><div class="row end"><button class="btn ghost" data-act="sss-ver" data-aid="${a.id}">Ver foto</button><button class="btn ghost" data-act="sss-pegar">📋 Pegar texto</button><button class="btn" data-act="sss-manual">＋ A mano</button></div>`);
});

/* ---------- hoja de Excel ---------- */
function hojaVida(wb) {
  const ws = wb.addWorksheet("VIDA LABORAL", { pageSetup: { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0 }, properties: { tabColor: { argb: "FF2F6F8F" } }, views: [{ state: "frozen", ySplit: 4, showGridLines: false }] });
  const cols = [["Empresa (SSS)", 36], ["ETT en la app", 16], ["Alta", 12], ["Baja", 12], ["Días SSS", 10], ["Días trabajados", 14], ["Horas", 10], ["Contrato", 34], ["Incidencias", 52]];
  cols.forEach(([t, w], i) => ws.getColumn(i + 1).width = w);
  for (let c = cols.length + 1; c <= cols.length + 6; c++) ws.getColumn(c).style = { fill: xlFill(XL.bg) };
  for (let r = 1; r <= 3; r++) for (let c = 1; c <= cols.length; c++) ws.getCell(r, c).fill = xlFill(XL.bg);
  ws.getRow(1).height = 32;
  ws.getCell("A1").value = { richText: [{ text: "🗂️  ", font: { size: 20, color: { argb: XL.titulo2 } } }, { text: "VIDA LABORAL ", font: { name: "Arial", size: 20, bold: true, color: { argb: XL.titulo } } }, { text: "· Períodos de alta en la SSS", font: { name: "Arial", size: 17, bold: true, color: { argb: XL.titulo2 } } }] };
  ws.getCell("A2").value = "Cada período de alta cruzado con lo trabajado. Ámbar = aviso. Abajo: días trabajados sin alta en la SSS."; ws.getCell("A2").font = { name: "Arial", size: 10, italic: true, color: { argb: XL.nota } };
  cols.forEach(([t], i) => { const k = ws.getCell(4, i + 1); k.value = t; k.fill = xlFill(XL.head); k.font = { name: "Arial", size: 10, bold: true, color: { argb: XL.txt } }; k.alignment = { horizontal: "center", vertical: "middle", wrapText: true }; k.border = xlBorde(XL.borde); });
  let r = 5;
  [...S.sss.per].sort((a, b) => a.desde.localeCompare(b.desde)).forEach(p => {
    const s = estadoPeriodo(p), inc = s.avisos.map(t => ({ nivel: p.concepto ? "info" : "warn", txt: t })), e = getEtt(s.e);
    const vals = [p.emp, e ? e.nombre : "—", xlDate(p.desde), xlDate(p.hasta), p.dias || s.calc, s.dias, s.horas, p.concepto || p.contrato || "", incTxt(inc) || "✓ Cuadra"];
    vals.forEach((v, i) => { const k = ws.getCell(r, i + 1); k.value = v; estiloBase(k, { color: i === 8 ? XL.txt : XL.azul, h: [0, 7, 8].includes(i) ? "left" : "center", wrap: i === 8 }); if (i === 2 || i === 3) k.numFmt = "dd/mm/yyyy"; if (i === 6) k.numFmt = "0.00"; });
    pintaInc(ws.getCell(r, 9), inc); r++;
  });
  const sin = trabajadosSinAlta().sort((a, b) => a.fecha.localeCompare(b.fecha));
  if (sin.length) {
    r++; const k = ws.getCell(r, 1); k.value = `⛔ ${sin.length} día(s) trabajado(s) sin alta en la SSS de esa empresa`; k.font = { name: "Arial", size: 11, bold: true, color: { argb: XL.errTxt } }; r++;
    sin.forEach(j => { ws.getCell(r, 1).value = `${fechaDMY(j.fecha)} · ${getEtt(j.ettId)?.nombre || ""} · ${fmtNum(j.horasTotales)} h`; estiloBase(ws.getCell(r, 1), { fill: XL.err, color: XL.errTxt, h: "left" }); r++; });
  }
  ws.autoFilter = { from: { row: 4, column: 1 }, to: { row: 4 + S.sss.per.length, column: cols.length } };
  return ws;
}

/* ============================================================
   v2.3 — Órdenes de servicio / contratos: adjuntar el PDF, leerlo
   (empresa, fechas, horas semanales, €/h), crear el contrato y
   enlazarlo con el alta y la baja de la vida laboral.
   ============================================================ */
const fechaES = s => { const m = String(s || "").match(/(\d{1,2})\/(\d{1,2})\/(\d{2,4})/); return m ? _iso(+m[1], +m[2], m[3].length === 2 ? "20" + m[3] : m[3]) : ""; };
function interpretarOrden(lineas, nombre) {
  const T = lineas.join("\n"), sig = et => { const i = lineas.findIndex(l => new RegExp(et, "i").test(l)); return i >= 0 ? (lineas[i + 1] || "").trim() : ""; };
  const f = T.match(/Desde\s+(\d{1,2}\/\d{1,2}\/\d{2,4})\s+hasta\s+(\d{1,2}\/\d{1,2}\/\d{2,4})/i);
  if (!f) return null;
  const razon = (T.match(/Raz[oó]n Social\s+(.+)/i) || [])[1] || "", pr = (T.match(/(\d+[.,]\d+)\s*€\s*\/\s*h/i) || [])[1], hs = (T.match(/(\d+)\s*horas semanales/i) || [])[1];
  return { numero: (String(nombre || "").match(/OrdenServicio_(\d{8}-\d+)/i) || [])[1] || "", razon: razon.replace(/\s{2,}.*/, "").trim(), usuaria: sig("Identificaci[oó]n empresa Usuaria"), supuesto: sig("Supuesto de Celebraci[oó]n"), puesto: ((T.match(/^(CAMARER[OA]\/?A?|[A-ZÁÉÍÓÚ ]{4,}\/A)\s+\d+[,.]\d+\s*€/m) || [])[1] || "").trim(), cuenta: (T.match(/Cuenta de Cotizaci[oó]n\s+(\d+)/i) || [])[1] || "", desde: fechaES(f[1]), hasta: fechaES(f[2]), horasSemana: hs ? +hs : "", precio: pr ? numES(pr) : null };
}
async function subirArchivo(file, def) {
  if (file.size > MAX_ADJ * 2) { toast("«" + file.name + "» es demasiado grande (máx. 12 MB)", "err"); return null; }
  const esPdf = file.type === "application/pdf" || /\.pdf$/i.test(file.name), esImg = file.type.startsWith("image/");
  if (!esPdf && !esImg) { toast("Sube una foto (JPG/PNG) o un PDF", "err"); return null; }
  const blob = esImg ? await comprimirImagen(file) : file; if (blob.size > MAX_ADJ) { toast("El archivo supera 12 MB", "err"); return null; }
  const id = uid(), a = { id, nombre: file.name || def || "documento", tipo: esPdf ? "pdf" : "img", mime: blob.type || (esPdf ? "application/pdf" : "image/jpeg"), size: blob.size, fecha: new Date().toISOString(), nube: false };
  await IDB.put({ id, blob, nombre: a.nombre, mime: a.mime });
  if (nubeClave()) { try { const r = await nubeFile("PUT", id, blob, a.nombre); if (r.ok) a.nube = true; } catch (e) { } }
  return a;
}
function ettParaRazon(razon) {
  let e = ettDeEmpresa(razon); if (e) return e;
  const E = sssEstado(), nombres = [razon, ...E.per.map(p => p.emp)].map(normN), usadas = new Set(Object.values(E.map).filter(Boolean));
  const libres = (S.etts || []).filter(x => { const t = normN(x.nombre); return !usadas.has(x.id) && !(t.length >= 4 && nombres.some(n => n.includes(t))); });
  const otras = new Set(nombres.filter(n => !(n in E.map) && !(S.etts || []).some(x => { const t = normN(x.nombre); return t.length >= 4 && n.includes(t); })));
  if (libres.length === 1 && otras.size === 1) { E.map[normN(razon)] = libres[0].id; return libres[0].id; }
  return null;
}
/* rellena alta/baja SSS de los contratos con la vida laboral (solo si están vacías) */
function vincularSSS() {
  const P = sssAltas(); let n = 0; if (!P.length) return 0;
  (S.contratos || []).forEach(c => {
    if (!c.desde || !c.hasta || (c.altaSS && c.bajaSS)) return;
    const m = P.filter(p => { const e = ettDeEmpresa(p.emp); return (!e || e === c.ettId) && p.desde <= c.hasta && p.hasta >= c.desde; }).sort((a, b) => a.desde.localeCompare(b.desde));
    if (!m.length) return;
    if (!c.altaSS) { c.altaSS = m[0].desde; c.sssAuto = true; n++; }
    if (!c.bajaSS) { c.bajaSS = m[m.length - 1].hasta; c.sssAuto = true; }
  });
  if (n) guardar(); return n;
}
async function procesarOrdenes(files) {
  const res = { nuevos: 0, igual: 0, sinLeer: [], sinEtt: 0 };
  for (const file of files) {
    const a = await subirArchivo(file, "orden-de-servicio.pdf"); if (!a) continue;
    let o = null; if (a.tipo === "pdf") { try { o = interpretarOrden(await textoPDF(file, 3), file.name); } catch (e) { } }
    if (!o) { res.sinLeer.push(file.name); continue; }
    const ettId = ettParaRazon(o.razon) || ""; if (!ettId) res.sinEtt++;
    let c = S.contratos.find(x => x.ettId === ettId && x.desde === o.desde && x.hasta === o.hasta);
    if (!c) {
      c = { id: uid(), ettId, numero: o.numero, ident: `Orden de servicio${o.usuaria ? " · " + o.usuaria : ""}${o.puesto ? " · " + o.puesto : ""}`, tipo: /discontinuo/i.test(o.supuesto) ? "Fijo discontinuo" : /obra|servicio/i.test(o.supuesto) ? "Obra o servicio" : TIPOS_CONTRATO[0], hotelId: "", servicioId: "", modalidad: "horas", precioHora: o.precio ?? "", desde: o.desde, hasta: o.hasta, horasSemana: o.horasSemana, altaSS: "", bajaSS: "", notas: `${o.supuesto ? o.supuesto + " · " : ""}${o.precio ? fmtNum(o.precio) + " €/h · " : ""}${o.razon}${o.cuenta ? " · CCC " + o.cuenta : ""}`.trim(), adjuntos: [] };
      S.contratos.push(c); res.nuevos++;
    } else { res.igual++; if (!c.numero && o.numero) c.numero = o.numero; if (!esMensual(c) && !num(c.precioHora) && o.precio) c.precioHora = o.precio; }
    (c.adjuntos = c.adjuntos || []).push(a);
  }
  S.jornadas.forEach(recalcular); const v = vincularSSS(); guardar(); invalidarInc(); return { ...res, vinculados: v };
}
const docsContratoHTML = c => `<div class="sec-docs"><h4>📎 Orden de servicio / contrato</h4>${(c.adjuntos || []).map(a => `<div class="item"><span class="ico">${a.tipo === "pdf" ? "📄" : "🖼️"}</span><div><b>${esc(a.nombre)}</b><small>${fmtNum(a.size / 1024, 0)} KB${a.nube ? " · ☁️" : ""}</small></div><button class="chip" data-act="ct-ver" data-cid="${c.id}" data-aid="${a.id}">Ver</button><button class="chip" data-act="ct-del-adj" data-cid="${c.id}" data-aid="${a.id}" aria-label="Quitar">✕</button></div>`).join("") || `<p class="hint">Guarda aquí el PDF o la foto de la orden de servicio / contrato.</p>`}<div class="row"><button class="btn ghost" data-act="ct-add" data-cid="${c.id}">＋ Adjuntar PDF o foto</button></div></div>`;
const _editarContrato0 = editarContrato;
editarContrato = function (id, pre, vuelta) {
  const c = id ? getContrato(id) : null; if (c) c.adjuntos = c.adjuntos || [];
  _editarContrato0(id, pre, vuelta);
  if (c) { const f = $("#ec .row.end"); if (f) f.insertAdjacentHTML("beforebegin", docsContratoHTML(c)); }
};
const _lista0 = listaContratosHTML;
listaContratosHTML = function () {
  return _lista0() + `<div class="row"><button class="btn ghost" data-act="orden-add">＋ Órdenes de servicio (PDF)</button></div><input type="file" id="file-orden" accept="application/pdf,image/*" multiple hidden><input type="file" id="file-ct" accept="application/pdf,image/*" hidden>`;
};
Object.assign(ACT, {
  "orden-add"() { const i = $("#file-orden"); i.value = ""; i.click(); },
  "ct-add"(a) { ui.ctId = a.dataset.cid; const i = $("#file-ct") || document.body.appendChild(Object.assign(document.createElement("input"), { type: "file", id: "file-ct", hidden: true })); i.value = ""; i.click(); },
  "ct-ver": async a => {
    const c = getContrato(a.dataset.cid), at = c?.adjuntos?.find(x => x.id === a.dataset.aid); if (!at) return;
    const b = await obtenerBlob(at); if (!b) return toast("No está en este dispositivo ni en la nube", "err");
    const url = URL.createObjectURL(b.type ? b : new Blob([b], { type: at.mime })); const w = window.open(url, "_blank"); if (!w) { const l = document.createElement("a"); l.href = url; l.download = at.nombre; l.click(); } setTimeout(() => URL.revokeObjectURL(url), 60000);
  },
  "ct-del-adj"(a) {
    const c = getContrato(a.dataset.cid), at = c?.adjuntos?.find(x => x.id === a.dataset.aid); if (!at) return;
    confirmar(`¿Quitar «${esc(at.nombre)}»?`, async () => { c.adjuntos = c.adjuntos.filter(x => x.id !== at.id); await IDB.del(at.id).catch(() => { }); if (nubeClave()) nubeFile("DELETE", at.id, null).catch(() => { }); guardar(); render(); editarContrato(c.id); }, "Quitar");
  }
});
document.addEventListener("change", async e => {
  const t = e.target;
  if (t.id === "file-orden" && t.files.length) {
    const fs = [...t.files]; t.value = ""; toast(`Leyendo ${fs.length} orden(es) de servicio…`, "ok");
    const r = await procesarOrdenes(fs); render();
    const { e: er, w } = resumenIncidencias();
    modal("Órdenes de servicio cargadas", `<p><b>${r.nuevos}</b> contrato(s) nuevo(s)${r.igual ? `, ${r.igual} ya existían (se añadió el PDF)` : ""}${r.vinculados ? `, alta/baja SSS enlazada en ${r.vinculados}` : ""}.</p>${r.sinLeer.length ? `<div class="rev warn"><span>⚠️</span><div><b>No pude leer: ${esc(r.sinLeer.join(", "))}</b><small>Créalos a mano con «＋ Nuevo contrato».</small></div></div>` : ""}${r.sinEtt ? `<div class="rev warn"><span>⚠️</span><div><b>${r.sinEtt} contrato(s) sin ETT asignada</b><small>Ábrelos y elige la ETT.</small></div></div>` : ""}<p class="hint">${er || w ? `Quedan ${er} error(es) y ${w} aviso(s): mira la pestaña Revisión.` : "Todo cuadra."}</p><div class="row end"><button class="btn" data-act="cerrar">Cerrar</button></div>`);
  }
  if (t.id === "file-ct" && t.files[0]) {
    const file = t.files[0]; t.value = ""; const c = getContrato(ui.ctId); if (!c) return; const a = await subirArchivo(file, "contrato.pdf"); if (!a) return;
    (c.adjuntos = c.adjuntos || []).push(a); guardar(); render(); editarContrato(c.id); toast("Documento guardado 📎", "ok");
  }
});
/* contrato ↔ vida laboral */
ANALISIS_EXT.push(({ addC }) => {
  const R = sssRango(), P = sssAltas(), dmy = fechaDMY; if (!R) return;
  (S.contratos || []).forEach(c => {
    if (!c.desde || !c.hasta) return;
    const mios = P.filter(p => { const e = ettDeEmpresa(p.emp); return !e || e === c.ettId; });
    const sin = []; for (let f = c.desde < R.min ? R.min : c.desde; f <= c.hasta && f <= R.max; f = addDays(f, 1)) if (!mios.some(p => p.desde <= f && p.hasta >= f)) sin.push(f);
    if (sin.length) addC(c, "warn", `${sin.length} día(s) del contrato sin alta en la SSS (${sin.slice(0, 4).map(dmy).join(", ")}${sin.length > 4 ? "…" : ""})`);
    mios.filter(p => p.desde <= c.hasta && p.hasta >= c.desde && (p.desde < c.desde || p.hasta > c.hasta)).forEach(p => addC(c, "info", `Alta SSS ${rangoTxt(p.desde, p.hasta)} se sale del contrato (${rangoTxt(c.desde, c.hasta)})`));
  });
});

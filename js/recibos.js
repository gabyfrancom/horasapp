/* ============================================================
   HorasApp Pro v2.2 — recibos de nómina: adjuntar foto/PDF,
   leer el PDF, cotejar complementos y deducciones y ajustarlos.
   Los archivos viven en IndexedDB (este dispositivo) y, si has
   entrado en la nube, también en Cloudflare para otros dispositivos.
   ============================================================ */
"use strict";

/* ---------- almacenamiento de archivos (IndexedDB) ---------- */
const IDB = {
  _db: null,
  open() {
    if (this._db) return this._db;
    return this._db = new Promise((ok, ko) => { const r = indexedDB.open("horasapp_files", 1); r.onupgradeneeded = () => r.result.createObjectStore("f", { keyPath: "id" }); r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error); });
  },
  async put(rec) { const db = await this.open(); return new Promise((ok, ko) => { const t = db.transaction("f", "readwrite"); t.objectStore("f").put(rec); t.oncomplete = ok; t.onerror = () => ko(t.error); }); },
  async get(id) { const db = await this.open(); return new Promise((ok, ko) => { const r = db.transaction("f").objectStore("f").get(id); r.onsuccess = () => ok(r.result || null); r.onerror = () => ko(r.error); }); },
  async del(id) { const db = await this.open(); return new Promise((ok, ko) => { const t = db.transaction("f", "readwrite"); t.objectStore("f").delete(id); t.oncomplete = ok; t.onerror = () => ko(t.error); }); }
};
const MAX_ADJ = 12 * 1024 * 1024;

async function comprimirImagen(file) {
  try {
    const bm = await createImageBitmap(file), k = Math.min(1, 1800 / Math.max(bm.width, bm.height));
    const c = document.createElement("canvas"); c.width = Math.round(bm.width * k); c.height = Math.round(bm.height * k);
    c.getContext("2d").drawImage(bm, 0, 0, c.width, c.height);
    const b = await new Promise(ok => c.toBlob(ok, "image/jpeg", 0.82)); return b && b.size < file.size ? b : file;
  } catch (e) { return file; }
}
const nubeFile = (metodo, id, blob, nombre) => fetch("/api/file?id=" + encodeURIComponent(id), { method: metodo, headers: { "x-key": nubeClave(), "x-name": encodeURIComponent(nombre || ""), "content-type": blob?.type || "application/octet-stream" }, body: blob });

async function adjuntarRecibo(n, file) {
  if (file.size > MAX_ADJ * 2) return toast("El archivo es demasiado grande (máx. 12 MB)", "err");
  const esPdf = file.type === "application/pdf" || /\.pdf$/i.test(file.name), esImg = file.type.startsWith("image/");
  if (!esPdf && !esImg) return toast("Sube una foto (JPG/PNG) o un PDF", "err");
  const blob = esImg ? await comprimirImagen(file) : file;
  if (blob.size > MAX_ADJ) return toast("El archivo supera 12 MB", "err");
  const id = uid(), a = { id, nombre: file.name || (esPdf ? "recibo.pdf" : "recibo.jpg"), tipo: esPdf ? "pdf" : "img", mime: blob.type || (esPdf ? "application/pdf" : "image/jpeg"), size: blob.size, fecha: new Date().toISOString(), nube: false };
  await IDB.put({ id, blob, nombre: a.nombre, mime: a.mime });
  (n.adjuntos = n.adjuntos || []).push(a); guardar();
  if (nubeClave()) { try { const r = await nubeFile("PUT", id, blob, a.nombre); if (r.ok) { a.nube = true; guardar(); } } catch (e) { } }
  toast("Recibo guardado 📎", "ok"); return a;
}
async function obtenerBlob(a) {
  let rec = await IDB.get(a.id); if (rec) return rec.blob;
  if (nubeClave()) { try { const r = await fetch("/api/file?id=" + encodeURIComponent(a.id), { headers: { "x-key": nubeClave() } }); if (r.ok) { const b = await r.blob(); await IDB.put({ id: a.id, blob: b, nombre: a.nombre, mime: a.mime }); return b; } } catch (e) { } }
  return null;
}

/* ---------- lectura del PDF (pdf.js, solo si hace falta) ---------- */
const numES = s => parseFloat(String(s).replace(/\./g, "").replace(",", "."));
async function textoPDF(blob, maxPag = 3) {
  const pdfjs = await import("../lib/pdf.min.mjs");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("lib/pdf.worker.min.mjs", location.href).href;
  const doc = await pdfjs.getDocument({ data: await blob.arrayBuffer() }).promise, lineas = [];
  for (let p = 1; p <= Math.min(doc.numPages, maxPag); p++) {
    const tc = await (await doc.getPage(p)).getTextContent(), filas = [];
    tc.items.filter(i => i.str.trim()).forEach(i => { const y = i.transform[5], x = i.transform[4]; let f = filas.find(r => Math.abs(r.y - y) < 2.5); if (!f) filas.push(f = { y, it: [] }); f.it.push({ x, s: i.str.trim() }); });
    filas.sort((a, b) => b.y - a.y).forEach(f => lineas.push(f.it.sort((a, b) => a.x - b.x).map(i => i.s).join("  ")));
  }
  return lineas;
}
function interpretarRecibo(L) {
  const r = { lineas: [], deds: {}, periodo: null, devengo: null, ss: null, liquido: null };
  const N = "(\\d{1,3}(?:\\.\\d{3})*,\\d{2})", P = "(\\d{1,2},\\d{2})";
  let dentro = false;
  L.forEach(raw => {
    const l = raw.replace(/\s+/g, " ").trim(); let m;
    if ((m = l.match(/De (\d\d)\/(\d\d)\/(\d\d) a (\d\d)\/(\d\d)\/(\d\d)/))) r.periodo = { desde: `20${m[3]}-${m[2]}-${m[1]}`, hasta: `20${m[6]}-${m[5]}-${m[4]}` };
    if (/^CONCEPTOS\b/i.test(l)) { dentro = true; return; }
    if (/^TOTAL(ES)?\b/i.test(l) && dentro) { dentro = false; if ((m = l.match(new RegExp("TOTALES\\s+" + N)))) r.devengo = numES(m[1]); return; }
    if (dentro && (m = l.match(new RegExp("^(.+?)\\s+(\\d{1,3}(?:\\.\\d{3})*,\\d{3})\\s+" + N + "$")))) r.lineas.push({ nombre: m[1].trim(), unidades: numES(m[2]), importe: numES(m[3]) });
    const ded = (k, re) => { const mm = l.match(re); if (mm) r.deds[k] = { base: numES(mm[1]), pct: numES(mm[2]), imp: numES(mm[3]) }; };
    const tail = "\\s+" + N + "\\s+" + P + "\\s+" + N;
    ded("contingenciasComunes", new RegExp("Conting\\.?\\s*Generales" + tail)); ded("mei", new RegExp("^MEI[ .]*" + tail)); ded("desempleo", new RegExp("^Desempleo[ .]*" + tail));
    ded("formacion", new RegExp("^Formaci[oó]n[ .]*" + tail)); ded("irpf", new RegExp("Base Imponible I\\.?R\\.?P\\.?F\\.?" + tail));
    if ((m = l.match(new RegExp("TOTAL SEG\\.? SOCIAL\\s+" + N)))) r.ss = numES(m[1]);
    if ((m = l.match(new RegExp("L[IÍ]QUIDO A PERCIBIR\\s+" + N)))) r.liquido = numES(m[1]);
  });
  if (r.devengo == null && r.lineas.length) r.devengo = r2(r.lineas.reduce((a, x) => a + x.importe, 0));
  r.horas = r.lineas.length ? Math.max(...r.lineas.map(x => x.unidades)) : null;
  r.ok = r.lineas.length > 0 && r.liquido != null;
  return r;
}

/* ---------- cotejo recibo ↔ app ---------- */
const normN = s => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]/g, "");
function cotejarRecibo(n, R) {
  resolverNomina(n); const filas = []; const f = (concepto, rec, app, tipo) => filas.push({ concepto, rec, app, dif: rec != null && app != null ? r2(app - rec) : null, tipo });
  if (R.periodo) filas.push({ concepto: "Período", rec: `${fechaCorta(R.periodo.desde)} – ${fechaCorta(R.periodo.hasta)}`, app: `${fechaCorta(n.desde)} – ${fechaCorta(n.hasta)}`, dif: R.periodo.desde === n.desde && R.periodo.hasta === n.hasta ? 0 : 1, tipo: "txt" });
  if (!n.contratoId) f("Horas pagadas", R.horas, num(n.horasPagadas), "h");
  const usadas = new Set();
  R.lineas.forEach(x => { const k = normN(x.nombre), i = n.lineas.findIndex((l, ix) => !usadas.has(ix) && normN(l.nombre) === k); if (i >= 0) usadas.add(i); f(x.nombre, x.importe, i >= 0 ? num(n.lineas[i].importe) : null, "€"); });
  n.lineas.forEach((l, i) => { if (!usadas.has(i)) f(l.nombre + " (solo en la app)", 0, num(l.importe), "€"); });
  f("TOTAL DEVENGADO", R.devengo, n.bruto, "€");
  DED_ITEMS.forEach(([k, nom]) => { const d = n.deds.find(x => x.k === k), rd = R.deds[k]; if (rd || (d && d.imp)) { f(nom + " %", rd ? rd.pct : 0, d ? d.pct : 0, "%"); f(nom + " (€)", rd ? rd.imp : 0, d ? d.imp : 0, "€"); } });
  f("TOTAL SEG. SOCIAL", R.ss, n.totalSS, "€");
  f("LÍQUIDO A PERCIBIR", R.liquido, n.liquido, "€");
  return filas;
}
function tablaCotejo(filas) {
  const fm = (v, t) => v == null ? "—" : typeof v === "string" ? v : t === "%" ? fmtNum(v) + " %" : t === "h" ? fmtNum(v) + " h" : moneyN(v);
  return `<div class="tw"><table class="t cot"><thead><tr><th>Concepto</th><th>Recibo</th><th>App</th><th></th></tr></thead><tbody>${filas.map(x => { const mal = x.dif == null ? true : Math.abs(x.dif) > (x.tipo === "%" ? 0.004 : 0.011); return `<tr class="${mal ? "mal" : ""}"><td>${esc(x.concepto)}</td><td>${fm(x.rec, x.tipo)}</td><td>${fm(x.app, x.tipo)}</td><td>${mal ? "⚠️ " + (x.dif == null || x.tipo === "txt" ? "" : (x.dif > 0 ? "+" : "") + fmtNum(x.dif, x.tipo === "%" ? 2 : 2)) : "✓"}</td></tr>`; }).join("")}</tbody></table></div>`;
}

async function cotejarAdjunto(nid, aid) {
  const n = getNomina(nid), a = (n?.adjuntos || []).find(x => x.id === aid); if (!a) return;
  if (a.tipo !== "pdf") return toast("Las fotos no se leen automáticamente: edita la nómina con los importes del recibo, o envíamelo por el chat para cotejarlo.", "");
  toast("Leyendo el recibo…");
  const blob = await obtenerBlob(a); if (!blob) return toast("No se encuentra el archivo en este dispositivo", "err");
  let R; try { R = interpretarRecibo(await textoPDF(blob)); } catch (e) { console.error(e); return toast("No se pudo leer el PDF: " + (e.message || e), "err"); }
  if (!R.ok) return toast("No reconozco el formato de este recibo. Edita la nómina a mano con sus importes.", "err");
  ui.cot = { nid, aid, R }; const filas = cotejarRecibo(n, R), nMal = filas.filter(x => x.dif == null || Math.abs(x.dif) > (x.tipo === "%" ? 0.004 : 0.011)).length;
  modal(`Cotejo del recibo · ${rangoTxt(n.desde, n.hasta)}`, `
    <div class="alert ${nMal ? "warn" : "ok"}">${nMal ? `Hay <b>${nMal}</b> diferencia(s) entre el recibo y lo que calcula la app.` : "✅ El recibo coincide con la app al céntimo (complementos y deducciones)."}</div>
    ${tablaCotejo(filas)}
    ${nMal ? `<p class="hint">«Aplicar» pone en esta nómina los complementos, deducciones y líquido del recibo.${n.contratoId ? "</p>" : ` «Aplicar y actualizar la ETT» además recalcula los €/hora de los complementos y los % de deducciones de ${esc(getEtt(n.ettId)?.nombre || "la ETT")} para las próximas nóminas.</p>`}` : ""}
    <div class="row end"><button class="btn ghost" data-act="rec-volver" data-id="${nid}">Volver</button>${nMal ? `<button class="btn ghost" data-act="rec-aplicar" data-ett="0">Aplicar a esta nómina</button>${n.contratoId ? "" : `<button class="btn" data-act="rec-aplicar" data-ett="1">Aplicar y actualizar la ETT</button>`}` : `<button class="btn" data-act="rec-ok" data-id="${nid}">Marcar como verificada</button>`}</div>`);
}
function aplicarRecibo(conEtt) {
  const { nid, R } = ui.cot, n = getNomina(nid); if (!n) return;
  const orden = (getEtt(n.ettId)?.conceptos || []).map(c => normN(c.nombre)), pos = x => { const i = orden.indexOf(normN(x.nombre)); return i < 0 ? 99 : i; };
  R.lineas = [...R.lineas].sort((x, y) => pos(x) - pos(y));
  if (R.horas) n.horasPagadas = R.horas;
  n.lineas = R.lineas.map(x => ({ nombre: x.nombre, importe: x.importe, cotiza: true, unidades: x.unidades }));
  const dp = { ...n.dedPct }; Object.entries(R.deds).forEach(([k, d]) => dp[k] = d.pct); n.dedPct = dp;
  n.liquidoReal = R.liquido; n.origen = "pdf"; n.estimada = false;
  if (conEtt) {
    const e = getEtt(n.ettId); if (e && R.horas) {
      const antes = e.conceptos.map(c => `${c.nombre} ${fmtNum(c.valor, 3)}`).join(" · ");
      e.conceptos = R.lineas.map(x => ({ nombre: x.nombre, valor: +(x.importe / x.unidades).toFixed(3), cotiza: true }));
      e.deducciones = { ...(e.deducciones || {}), ...Object.fromEntries(Object.entries(R.deds).map(([k, d]) => [k, d.pct])) };
      S.jornadas.forEach(recalcular);
      toast(`Complementos de ${e.nombre} ajustados: ${fmtNum(sumaConceptos(e.id), 3)} €/h`, "ok");
    }
  }
  resolverNomina(n); n.notas = (n.notas ? n.notas + " · " : "") + "Cotejada con el recibo PDF.";
  if (!n.cuadra) toast(`Calculado ${fmtEur(n.liquido)} · recibo ${fmtEur(R.liquido)}: revisa el desglose`, "err");
  guardar(); render(); verNomina(nid);
}

/* ---------- sección dentro de la ficha de nómina ---------- */
function seccionRecibo(n) {
  const ad = n.adjuntos || [];
  return `<h4>📎 Recibo de nómina</h4>
  ${ad.length ? ad.map(a => `<div class="item"><span class="ico">${a.tipo === "pdf" ? "📄" : "🖼️"}</span><div><b>${esc(a.nombre)}</b><small>${fmtNum(a.size / 1024, 0)} KB · ${fechaDMY(a.fecha.slice(0, 10))}${a.nube ? " · ☁️ en la nube" : ""}</small></div>
      <button class="chip" data-act="rec-ver" data-nid="${n.id}" data-aid="${a.id}">Ver</button>${a.tipo === "pdf" ? `<button class="chip" data-act="rec-cotejar" data-nid="${n.id}" data-aid="${a.id}">Cotejar</button>` : ""}<button class="chip" data-act="rec-del" data-nid="${n.id}" data-aid="${a.id}" aria-label="Quitar">✕</button></div>`).join("") : `<p class="hint">Guarda aquí la foto o el PDF del recibo. Si es un PDF, la app lo lee y coteja complementos y deducciones.</p>`}
  <div class="row"><button class="btn ghost" data-act="rec-add" data-nid="${n.id}">＋ Añadir foto o PDF</button></div>
  <input type="file" id="file-rec" accept="application/pdf,image/*" hidden>`;
}

Object.assign(ACT, {
  "rec-add"(a) { ui.recN = a.dataset.nid; const i = $("#file-rec"); i.value = ""; i.click(); },
  "rec-ver": async a => {
    const n = getNomina(a.dataset.nid), at = n?.adjuntos?.find(x => x.id === a.dataset.aid); if (!at) return;
    const b = await obtenerBlob(at); if (!b) return toast("No está en este dispositivo ni en la nube", "err");
    const url = URL.createObjectURL(b.type ? b : new Blob([b], { type: at.mime })); const w = window.open(url, "_blank"); if (!w) { const l = document.createElement("a"); l.href = url; l.download = at.nombre; l.click(); } setTimeout(() => URL.revokeObjectURL(url), 60000);
  },
  "rec-cotejar"(a) { cotejarAdjunto(a.dataset.nid, a.dataset.aid); },
  "rec-del"(a) {
    const n = getNomina(a.dataset.nid); const at = n?.adjuntos?.find(x => x.id === a.dataset.aid); if (!at) return;
    confirmar(`¿Quitar «${esc(at.nombre)}»?`, async () => { n.adjuntos = n.adjuntos.filter(x => x.id !== at.id); await IDB.del(at.id).catch(() => { }); if (nubeClave()) nubeFile("DELETE", at.id, null).catch(() => { }); guardar(); render(); verNomina(n.id); }, "Quitar");
  },
  "rec-aplicar"(a) { aplicarRecibo(a.dataset.ett === "1"); },
  "rec-volver"(a) { verNomina(a.dataset.id); },
  "rec-ok"(a) { const n = getNomina(a.dataset.id); n.origen = "pdf"; n.estimada = false; n.liquidoReal = ui.cot.R.liquido; guardar(); render(); verNomina(n.id); toast("Nómina verificada con el recibo ✓", "ok"); }
});
document.addEventListener("change", async e => {
  const t = e.target; if (t.id !== "file-rec" || !t.files[0]) return;
  const n = getNomina(ui.recN); if (!n) return; const file = t.files[0]; t.value = "";
  const a = await adjuntarRecibo(n, file); if (!a) return; render(); verNomina(n.id);
  if (a.tipo === "pdf") setTimeout(() => cotejarAdjunto(n.id, a.id), 250);
});

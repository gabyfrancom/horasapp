/* ============================================================
   HorasApp Pro v2 — Ajustes, turnos, ETT/servicios, seguridad,
   nube (Supabase), copias, y arranque.
   ============================================================ */
"use strict";

/* ---------- AJUSTES (vista) ---------- */
function vistaAjustes() {
  const c = S.config;
  const cfg = (k, label, step = "0.01") => `<label>${label}<input type="number" step="${step}" data-cfg="${k}" value="${num(c[k])}"></label>`;
  return `<div class="bar"><h2>Ajustes</h2></div>
  <details class="acc" open><summary>💶 Valor de la hora y deducciones</summary><div class="acc-b form">
    <div class="g2">${cfg("valorHora", "Valor de la hora (€)")}<label>Puesto<input type="text" data-cfg="puesto" value="${esc(c.puesto || "")}"></label></div>
    <p class="hint">Deducciones globales (se usan cuando una ETT no define las suyas).</p>
    <div class="g5">${DED_ITEMS.map(([k, n]) => cfg(k, n)).join("")}</div></div></details>

  <details class="acc" open><summary>⏱ Turnos</summary><div class="acc-b">
    ${S.turnos.map(t => `<div class="item"><i class="dot" style="background:${t.color}"></i><div><b>${esc(t.codigo)}</b> · ${esc(t.nombre)}<small>${esc(turnoTexto(t))} · ${fmtNum(turnoHoras(t))} h · ${esc(t.tipo)}</small></div><button class="chip" data-act="turno-ed" data-id="${t.id}">Editar</button></div>`).join("")}
    <button class="btn ghost" data-act="turno-ed">＋ Nuevo turno</button></div></details>

  <details class="acc"><summary>🏢 ETT, centros y servicios</summary><div class="acc-b">
    <h4>ETT <small>(complementos y deducciones)</small></h4>
    ${S.etts.map(e => `<div class="item"><i class="dot" style="background:${e.color}"></i><div><b>${esc(e.nombre)}</b><small>${e.conceptos.length ? `${e.conceptos.length} complementos = ${fmtNum(e.conceptos.reduce((a, x) => a + num(x.valor), 0), 3)} €/h` : "sin complementos"} · ${e.deducciones ? "deducciones propias" : "deducciones globales"}</small></div><button class="chip" data-act="ett-ed" data-id="${e.id}">Editar</button></div>`).join("")}
    <button class="btn ghost" data-act="ett-ed">＋ Nueva ETT</button>
    <h4>Centros de trabajo</h4>
    ${S.hoteles.map(h => `<div class="item"><i class="dot" style="background:${h.color}"></i><div><b>${esc(h.nombre.trim())}</b><small>${esc((h.zona || "").trim())} · ${esc(getEtt(h.ettId)?.nombre || "")}</small></div><button class="chip" data-act="hotel-ed" data-id="${h.id}">Editar</button></div>`).join("")}
    <button class="btn ghost" data-act="hotel-ed">＋ Nuevo centro</button>
    <h4>Servicios</h4>
    ${S.servicios.map(s => `<div class="item"><i class="dot" style="background:${s.color}"></i><div><b>${esc(s.nombre)}</b><small>${TIPOS_TRABAJO[s.tipo || "Hotel"].ico} ${esc(s.tipo || "Hotel")} · ${esc(getEtt(s.ettId)?.nombre || "")} · ${fmtNum(tarifaEfectiva(s, s.ettId, hoyISO()).n, 3)} €/h${s.id === servicioDefecto()?.id ? " · por defecto" : ""}</small></div><button class="chip" data-act="serv-ed" data-id="${s.id}">Editar</button></div>`).join("")}
    <button class="btn ghost" data-act="serv-ed">＋ Nuevo servicio</button></div></details>

  <details class="acc" id="acc-contratos"><summary>📄 Contratos y alta/baja SSS</summary><div class="acc-b">
    ${listaContratosHTML()}
    ${seccionSSS()}
    <button class="btn ghost" data-act="contrato-nuevo">＋ Nuevo contrato</button></div></details>

  <details class="acc"><summary>🔒 Seguridad de importes</summary><div class="acc-b">
    <p class="hint">Al <b>revelar</b> los importes (ojo de arriba) te pide huella o PIN. Ocultarlos siempre es libre.</p>
    <div class="item"><div><b>PIN de 4 dígitos</b><small>${c.pinHash ? "Configurado ✓" : "Sin configurar"}</small></div><button class="chip" data-act="pin-cfg">${c.pinHash ? "Cambiar" : "Crear"}</button></div>
    <div class="item"><div><b>Huella / biometría</b><small>${c.bioCredId ? "Activada ✓" : "Usa el sensor del móvil (HTTPS)"}</small></div><button class="chip" data-act="${c.bioCredId ? "bio-off" : "bio-on"}">${c.bioCredId ? "Quitar" : "Activar"}</button></div></div></details>

  <details class="acc"><summary>☁️ Nube (Cloudflare)</summary><div class="acc-b form" id="nube">
    <div class="alert info" id="nube-estado">…</div>
    <label>Clave de sincronización (mín. 10 caracteres; la misma en todos tus dispositivos)<input type="password" id="nube-pass" autocomplete="off"></label>
    <div class="row"><button class="btn" data-act="nube-entrar">Entrar</button><button class="btn ghost" data-act="nube-subir">⬆ Subir</button><button class="btn ghost" data-act="nube-bajar">⬇ Bajar</button><button class="btn ghost danger" data-act="nube-salir">Salir</button></div>
    <label class="chk"><input type="checkbox" data-cfg="syncAuto" ${c.syncAuto ? "checked" : ""}> Sincronizar automáticamente al guardar</label></div></details>

  <details class="acc"><summary>⚙️ Datos y apariencia</summary><div class="acc-b form">
    <label class="chk"><input type="checkbox" data-cfg="tema" ${c.tema === "claro" ? "checked" : ""}> Tema claro</label>
    <div class="row"><button class="btn ghost" data-act="exportar-excel">⬇ Exportar Excel</button><button class="btn ghost" data-act="backup-exp">Copia (JSON)</button><button class="btn ghost" data-act="backup-imp">Importar backup</button><input type="file" id="file-imp" accept=".json,application/json" hidden></div>
    <p class="hint">Versión ${APP_VERSION} · datos guardados en este dispositivo${c.syncAuto ? " y en la nube si has entrado" : ""}.</p></div></details>`;
}

/* ---------- TURNOS ---------- */
function editarTurno(id, onSave, onCancel, jor) {   // jor: jornada a la que se aplicará (desde Registro), para poder darle precio
  const t = typeof id === "string" ? getTurno(id) : null, seed = t || (id && typeof id === "object" ? id : null);
  const w = seed ? JSON.parse(JSON.stringify(seed)) : { id: null, codigo: "", nombre: "", tipo: "Mañana", tramos: [["08:00", "16:00"]], descanso: 0, color: COLORES[S.turnos.length % COLORES.length] };
  ui.te = { w, onSave, onCancel, t, jor }; const conPrecio = jor && !contratoMensualDe(jor);
  const tr = w.tramos;
  modal(t ? `Editar turno ${esc(t.codigo)}` : "Nuevo turno", `<div class="form" id="te">
    <div class="g2"><label>Código<input type="text" data-t="codigo" maxlength="6" value="${esc(w.codigo)}" placeholder="M2, T2, N…"></label><label>Nombre<input type="text" data-t="nombre" value="${esc(w.nombre)}" placeholder="Mañana corta"></label></div>
    <div class="g2"><label>Tipo<select data-t="tipo">${["Mañana", "Tarde", "Partido", "Noche", "Otro"].map(x => `<option${x === w.tipo ? " selected" : ""}>${x}</option>`).join("")}</select></label><label>Color<input type="color" data-t="color" value="${w.color}"></label></div>
    <div class="g4"><label>Entrada 1<input type="time" data-t="a1" value="${tr[0]?.[0] || ""}"></label><label>Salida 1<input type="time" data-t="b1" value="${tr[0]?.[1] || ""}"></label><label>Entrada 2<input type="time" data-t="a2" value="${tr[1]?.[0] || ""}"></label><label>Salida 2<input type="time" data-t="b2" value="${tr[1]?.[1] || ""}"></label></div>
    <label>Descanso descontado (min)<input type="number" min="0" step="5" data-t="descanso" value="${num(w.descanso)}"></label>
    ${conPrecio ? `<label>Precio de la hora bruta el ${fechaDMY(jor.fecha)} (€)<input type="number" min="0" step="0.001" inputmode="decimal" data-t="precioHora" value="${jor.precioHora ?? ""}" placeholder="${pistaPrecio(jor)}"></label><p class="hint">Solo para ese día; el turno se guarda sin precio.</p>` : ""}
    <div class="calc" id="te-calc"></div>
    <div class="row end">${t && !t.sistema ? `<button class="btn danger ghost" data-act="turno-del">Eliminar</button>` : ""}<button class="btn" data-act="turno-guardar">Guardar turno</button></div></div>`, onCancel);
  const calc = () => { const x = leerTurno(); $("#te-calc").innerHTML = x.tramos.length ? `<b>${fmtNum(turnoHoras(x))} h</b> · ${esc(turnoTexto(x))}` : "Indica al menos un tramo"; };
  $("#te").addEventListener("input", calc); calc();
}
function leerTurno() {
  const g = f => $(`[data-t="${f}"]`, $("#te")).value, w = ui.te.w;
  w.codigo = g("codigo").trim(); w.nombre = g("nombre").trim() || w.codigo; w.tipo = g("tipo"); w.color = g("color"); w.descanso = num(g("descanso"));
  w.tramos = []; if (g("a1") && g("b1")) w.tramos.push([g("a1"), g("b1")]); if (g("a2") && g("b2")) w.tramos.push([g("a2"), g("b2")]);
  return w;
}

/* ---------- ETT ---------- */
function editarEtt(id, vuelta) {   // vuelta: { listo(ett), cancelar() } si se abre desde la jornada
  ui.vueltaEtt = vuelta || null;
  const e = id ? getEtt(id) : null;
  ui.ee = e ? JSON.parse(JSON.stringify(e)) : { id: null, nombre: "", contacto: "", color: COLORES[S.etts.length % COLORES.length], activa: true, puesto: S.config.puesto || "Camarero", conceptos: [], deducciones: null, modoLiquidacion: "semanal", cif: "", email: "", telefono: "", observaciones: "" };
  pintarEtt();
}
function pintarEtt() {
  const e = ui.ee, d = e.deducciones || {};
  modal(e.id ? `ETT · ${esc(e.nombre)}` : "Nueva ETT", `<div class="form" id="ee">
    <div class="g2"><label>Nombre<input type="text" data-e="nombre" value="${esc(e.nombre)}"></label><label>Contacto<input type="text" data-e="contacto" value="${esc(e.contacto || "")}"></label></div>
    <div class="g2"><label>Puesto<input type="text" data-e="puesto" value="${esc(e.puesto || "")}"></label><label>Color<input type="color" data-e="color" value="${e.color}"></label></div>
    <h4>Complementos (€ por hora) <small>${fmtNum(e.conceptos.reduce((a, c) => a + num(c.valor), 0), 3)} €/h en total</small></h4>
    <p class="hint">Cada hora se desglosa en estos conceptos, igual que en la nómina. La suma debe coincidir con el valor hora (${fmtNum(S.config.valorHora)} €).</p>
    ${e.conceptos.map((c, i) => `<div class="g-c"><input type="text" data-c="${i}:nombre" value="${esc(c.nombre)}"><input type="number" step="0.001" data-c="${i}:valor" value="${c.valor}"><label class="chk"><input type="checkbox" data-c="${i}:cotiza" ${c.cotiza !== false ? "checked" : ""}>cotiza</label><button class="mini" data-act="ee-del" data-i="${i}" aria-label="Quitar">✕</button></div>`).join("")}
    <button class="btn ghost" data-act="ee-add">＋ Añadir complemento</button>
    <h4>Deducciones del trabajador (%) <small>vacío = global</small></h4>
    <div class="g5">${DED_ITEMS.map(([k, n]) => `<label>${n}<input type="number" step="0.01" data-dd="${k}" value="${d[k] ?? ""}" placeholder="${fmtNum(S.config[k])}"></label>`).join("")}</div>
    <div class="row end"><button class="btn" data-act="ee-guardar">${ui.vueltaEtt ? "Guardar y crear su servicio" : "Guardar ETT"}</button></div></div>`, ui.vueltaEtt?.cancelar);
}
function leerEtt() {
  const e = ui.ee, r = $("#ee");
  $$("[data-e]", r).forEach(i => e[i.dataset.e] = i.value);
  e.conceptos.forEach((c, i) => { c.nombre = $(`[data-c="${i}:nombre"]`, r).value; c.valor = num($(`[data-c="${i}:valor"]`, r).value); c.cotiza = $(`[data-c="${i}:cotiza"]`, r).checked; });
  const dd = {}; let alguna = false; $$("[data-dd]", r).forEach(i => { if (i.value !== "") { dd[i.dataset.dd] = num(i.value); alguna = true; } });
  e.deducciones = alguna ? dd : null;
}

/* ---------- centros y servicios ---------- */
function editarHotel(id) {
  const h = id ? getHotel(id) : null, w = h || { nombre: "", zona: "", ettId: S.etts[0]?.id, color: COLORES[S.hoteles.length % COLORES.length] };
  modal(h ? "Centro de trabajo" : "Nuevo centro", `<div class="form" id="eh"><label>Nombre<input type="text" data-h="nombre" value="${esc(w.nombre)}"></label><label>Zona / localidad<input type="text" data-h="zona" value="${esc(w.zona || "")}"></label>
    <label>ETT<select data-h="ettId">${S.etts.map(e => `<option value="${e.id}"${e.id === w.ettId ? " selected" : ""}>${esc(e.nombre)}</option>`).join("")}</select></label><label>Color<input type="color" data-h="color" value="${w.color}"></label>
    <div class="row end"><button class="btn" data-act="hotel-guardar" data-id="${id || ""}">Guardar</button></div></div>`);
}
function editarServicio(id, vuelta) {   // vuelta: { ettId, listo(servicio), cancelar() } si se abre desde la jornada
  ui.vueltaServ = vuelta || null;
  const s = id ? getServ(id) : null, w = s || { nombre: "", ettId: vuelta?.ettId || S.etts[0]?.id, hotelId: null, color: COLORES[S.servicios.length % COLORES.length] };
  const tar = s ? tarifaEfectiva(s, s.ettId, hoyISO()).n : num(S.config.valorHora);
  modal(s ? "Servicio" : "Nuevo servicio", `<div class="form" id="es"><label>Nombre<input type="text" data-s="nombre" value="${esc(w.nombre)}"></label>
    <label>ETT<select data-s="ettId">${S.etts.map(e => `<option value="${e.id}"${e.id === w.ettId ? " selected" : ""}>${esc(e.nombre)}</option>`).join("")}</select></label>
    <label>Centro de trabajo<select data-s="hotelId"><option value="">—</option>${S.hoteles.map(h => `<option value="${h.id}"${h.id === w.hotelId ? " selected" : ""}>${esc(h.nombre.trim())}${h.zona ? " (" + esc(h.zona.trim()) + ")" : ""}</option>`).join("")}</select></label>
    <label>Tipo de trabajo<select data-s="tipo">${Object.keys(TIPOS_TRABAJO).map(k => `<option value="${k}"${(w.tipo || (w.hotelId ? "Hotel" : "Servicio")) === k ? " selected" : ""}>${TIPOS_TRABAJO[k].ico} ${k}</option>`).join("")}</select></label>
    <label>Tarifa normal (€/hora)<input type="number" step="0.001" data-s="tarifa" value="${tar}"></label>
    <p class="hint">Si cambias la tarifa se guarda como una subida desde hoy; las jornadas anteriores conservan la suya.</p>
    <label class="chk"><input type="checkbox" data-s="defecto" ${s && s.id === servicioDefecto()?.id ? "checked" : ""}> Servicio por defecto al elegir un turno</label>
    <div class="row end"><button class="btn" data-act="serv-guardar" data-id="${id || ""}">Guardar</button></div></div>`, vuelta?.cancelar);
}

/* ---------- seguridad: PIN + huella (compatible con la v1) ---------- */
const _b64u = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const _unb64u = str => { str = str.replace(/-/g, "+").replace(/_/g, "/"); const b = atob(str), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u.buffer; };
async function hashPin(pin, salt) { return _b64u(await crypto.subtle.digest("SHA-256", new TextEncoder().encode((salt || "") + ":" + pin))); }
const bioOK = () => !!(window.PublicKeyCredential && navigator.credentials && location.protocol === "https:");
async function registrarHuella() {
  if (!bioOK()) throw new Error("Este dispositivo/navegador no admite huella (requiere HTTPS)");
  const cred = await navigator.credentials.create({ publicKey: { challenge: crypto.getRandomValues(new Uint8Array(32)), rp: { name: "HorasApp Pro", id: location.hostname }, user: { id: crypto.getRandomValues(new Uint8Array(16)), name: "horasapp", displayName: "HorasApp Pro" }, pubKeyCredParams: [{ type: "public-key", alg: -7 }, { type: "public-key", alg: -257 }], authenticatorSelection: { authenticatorAttachment: "platform", userVerification: "required", residentKey: "preferred" }, timeout: 60000, attestation: "none" } });
  S.config.bioCredId = _b64u(cred.rawId); guardar();
}
async function pedirHuella() {
  if (!bioOK() || !S.config.bioCredId) return false;
  await navigator.credentials.get({ publicKey: { challenge: crypto.getRandomValues(new Uint8Array(32)), timeout: 60000, userVerification: "required", allowCredentials: [{ type: "public-key", id: _unb64u(S.config.bioCredId) }] } });
  return true;
}
function abrirDesbloqueo(onOk) {
  if (!S.config.pinHash && !S.config.bioCredId) return onOk();
  const bio = S.config.bioCredId && bioOK();
  modal("Desbloquear importes", `<div id="dsbk"><div id="dsbk-bio" class="${bio ? "" : "hide"}" style="text-align:center"><button class="bio-btn" data-act="dsbk-huella">👆</button><div class="hint" id="dsbk-msg">Toca para usar tu huella</div>${S.config.pinHash ? `<button class="btn ghost" data-act="dsbk-pin">Usar PIN</button>` : ""}</div>
    <div id="dsbk-pin" class="${bio ? "hide" : ""}"><div class="hint" style="text-align:center">Introduce tu PIN</div><div class="pin-dots" id="pin-dots"><i></i><i></i><i></i><i></i></div>
    <div class="pin-pad">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => `<button data-k="${n}">${n}</button>`).join("")}<button class="ghost" data-act="dsbk-bio">${bio ? "👆" : ""}</button><button data-k="0">0</button><button class="ghost" data-act="pin-del">⌫</button></div></div></div>`);
  ui.pin = { v: "", ok: onOk };
  if (bio) setTimeout(intentarHuella, 300);
}
async function intentarHuella() {
  const m = $("#dsbk-msg"); if (m) m.textContent = "Verificando…";
  try { if (await pedirHuella()) { const f = ui.pin?.ok; cerrarModal(); f && f(); } }
  catch (e) { if (m) m.textContent = "No se reconoció. Usa el PIN."; if (S.config.pinHash) { $("#dsbk-bio")?.classList.add("hide"); $("#dsbk-pin")?.classList.remove("hide"); } }
}
async function digitoPin(n) {
  const p = ui.pin; if (!p || p.v.length >= 4) return; p.v += n;
  $$("#pin-dots i").forEach((x, i) => x.classList.toggle("on", i < p.v.length));
  if (p.v.length === 4) {
    if (await hashPin(p.v, S.config.pinSalt) === S.config.pinHash) { const f = p.ok; cerrarModal(); f && f(); }
    else { const d = $("#pin-dots"); d?.classList.add("shake"); setTimeout(() => { d?.classList.remove("shake"); p.v = ""; $$("#pin-dots i").forEach(x => x.classList.remove("on")); }, 360); }
  }
}
function configPin() {
  modal("PIN de seguridad", `<div class="form"><p class="hint">Elige un PIN de 4 dígitos. Te lo pedirá al revelar tus importes.</p><label>PIN nuevo<input id="pin-n" type="password" inputmode="numeric" maxlength="4"></label><label>Repite el PIN<input id="pin-r" type="password" inputmode="numeric" maxlength="4"></label>
    <div class="row end">${S.config.pinHash ? `<button class="btn danger ghost" data-act="pin-quitar">Quitar PIN</button>` : ""}<button class="btn" data-act="pin-guardar">Guardar PIN</button></div></div>`);
}
function togglePrivacidad() {
  if (S.config.ocultarMontos) {
    if (S.config.protegerImportes && (S.config.pinHash || S.config.bioCredId)) return abrirDesbloqueo(() => { S.config.ocultarMontos = false; guardar(); render(); toast("Importes visibles"); });
    S.config.ocultarMontos = false;
  } else S.config.ocultarMontos = true;
  guardar(); render();
}

/* ---------- nube (Cloudflare) ---------- */
let _syncT = null;
function programarSync() { clearTimeout(_syncT); _syncT = setTimeout(() => nubeSubir(true).catch(() => { }), 1500); }
const CLAVE_LS = "horasapp_sync_key";
const nubeClave = () => { try { return localStorage.getItem(CLAVE_LS) || ""; } catch (e) { return ""; } };
async function nubeApi(metodo, cuerpo, meta) {
  const r = await fetch("/api/sync" + (meta ? "?meta=1" : ""), { method: metodo, headers: { "x-key": nubeClave(), "content-type": "application/json" }, body: cuerpo ? JSON.stringify(cuerpo) : undefined });
  const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || ("HTTP " + r.status)); return j;
}
async function nubeEntrar(_mail, clave) {
  if (!clave || clave.length < 10) return toast("La clave debe tener al menos 10 caracteres", "err");
  try { localStorage.setItem(CLAVE_LS, clave); const m = await nubeApi("GET", null, true); toast(m.updated_at ? "Conectada ✓ (ya hay datos en la nube: usa ⬇ Bajar)" : "Conectada ✓ (nube vacía: usa ⬆ Subir)", "ok"); estadoNube(); }
  catch (e) { try { localStorage.removeItem(CLAVE_LS); } catch (_) { } toast("Error: " + (e.message || e), "err"); }
}
async function nubeSubir(silencioso) {
  if (!nubeClave()) { if (!silencioso) toast("Primero introduce tu clave de sincronización", "err"); return; }
  try { await nubeApi("PUT", { data: S }); if (!silencioso) toast("Datos subidos ⬆", "ok"); }
  catch (e) { if (!silencioso) toast("Error al subir: " + e.message, "err"); }
}
function aplicarEstado(d) {
  const cfg = S.config; localStorage.setItem(BACKUP_PRE_V2 + "_sync", JSON.stringify(S));
  const nuevo = Object.assign({}, d); nuevo.config = Object.assign(configDefault(), d.config || {}, { syncAuto: cfg.syncAuto });
  delete nuevo.config.supabaseUrl; delete nuevo.config.supabaseKey;
  S = nuevo; S.meta = S.meta || {}; migrar(S); DB.save(S); render(); setTimeout(() => avisoCarga("Datos de la nube"), 600);
}
async function nubeBajar() {
  if (!nubeClave()) return toast("Primero introduce tu clave de sincronización", "err");
  try {
    const r = await nubeApi("GET");
    if (!r.data) return toast("La nube está vacía: sube tus datos primero", "err");
    confirmar("¿Reemplazar los datos de este dispositivo con los de la nube? (se guarda una copia local por si acaso)", () => { aplicarEstado(r.data); toast("Datos de la nube cargados ✓", "ok"); });
  } catch (e) { toast("Error al bajar: " + e.message, "err"); }
}
async function sincronizarInicio(guardadoLocal) {
  try {
    if (!nubeClave()) return;
    const m = await nubeApi("GET", null, true);
    const nube = m.updated_at ? Date.parse(m.updated_at) : 0, local = guardadoLocal ? Date.parse(guardadoLocal) : 0;
    if (nube > local + 1000) { const f = await nubeApi("GET"); if (f.data) { aplicarEstado(f.data); toast("Datos al día desde la nube ☁️", "ok"); } }
    else await nubeSubir(true);
  } catch (e) { /* sin conexión */ }
}
async function estadoNube() {
  const el = $("#nube-estado"); if (!el) return;
  if (!nubeClave()) { el.className = "alert warn"; el.textContent = "Sin clave. Introduce tu clave de sincronización."; return; }
  try { const m = await nubeApi("GET", null, true); el.className = "alert ok"; el.innerHTML = "Conectada a Cloudflare. " + (m.updated_at ? "Última copia: " + esc(new Date(m.updated_at).toLocaleString("es-ES")) : "Nube vacía."); }
  catch (e) { el.className = "alert bad"; el.textContent = "No se pudo conectar: " + (e.message || e); }
}

/* ---------- copias ---------- */
function descargar(nombre, contenido, tipo) {
  const blob = contenido instanceof Blob ? contenido : new Blob([contenido], { type: tipo || "text/plain" });
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = nombre; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}
function importarArchivo(file) {
  const rd = new FileReader();
  rd.onload = () => {
    try {
      const d = JSON.parse(rd.result);
      if (!d || !Array.isArray(d.jornadas)) throw new Error("No parece un backup de HorasApp");
      confirmar(`Importar ${d.jornadas.length} jornadas y ${(d.pagos || d.nominas || []).length} nóminas? Reemplaza los datos de este dispositivo (se guarda una copia).`, () => {
        try { localStorage.setItem(BACKUP_PRE_V2 + "_import", JSON.stringify(S)); } catch (e) { }
        d.config = Object.assign(configDefault(), d.config || {}); delete d.config.supabaseUrl; delete d.config.supabaseKey;
        S = d; const log = migrar(S); if (log.length) S.meta.migracion = { fecha: new Date().toISOString(), log };
        DB.save(S); ui.mes = mesDe(hoyISO()); render(); toast("Backup importado ✓", "ok"); setTimeout(() => avisoCarga("Backup importado"), 600);
      }, "Importar");
    } catch (e) { toast("Archivo no válido: " + e.message, "err"); }
  };
  rd.readAsText(file);
}

/* ============================================================
   ACCIONES (delegación de eventos)
   ============================================================ */
const ACT = {
  cerrar(a, e) { if (a.classList.contains("sheet-bg") && e.target.closest(".sheet")) return; const b = ui.modalBack; cerrarModal(); b && b(); },
  mes(a) { ui.mes = addMeses(ui.mes, +a.dataset.d); render(); },
  "mes-hoy"() { ui.mes = mesDe(hoyISO()); render(); },
  "ir-mes"(a) { ui.mes = a.dataset.mes; ui.tab = "registro"; render(); },
  "ed-jornada"(a) { abrirEditor(getJornada(a.dataset.id)); },
  "nueva-dia"(a) { abrirEditor(null, a.dataset.fecha); },
  "ed-guardar"() {
    const { j, nueva, base } = ui.ed; leerEditor();
    if (!base.servicioId) return toast("Elige un servicio", "err");
    if (!tramosDe(base).length) return toast("Indica la entrada y la salida", "err");
    if (!contratoFijado(base)) base.contratoId = "";
    const tt = getTurno($(`[data-f="turno"]`, $("#ed")).value); const t = tt && tramosKey(tt.tramos) === tramosKey(tramosDe(base)) ? tt.id : ""; base.turnoId = t || null;
    const real = j || base; Object.assign(real, base); if (!t) real.turnoId = turnoDeJornada(real)?.id || null; recalcular(real);
    if (nueva) S.jornadas.push(real);
    guardar(); cerrarModal(); render(); toast("Jornada guardada", "ok"); avisarJornada(real);
  },
  "ed-borrar"() { const j = ui.ed.j; confirmar("¿Eliminar esta jornada?", () => { cerrarModal(); eliminarJornada(j); }, "Eliminar"); },
  "dia-borrar"(a) {
    const j = getJornada(a.dataset.id); if (!j) return;
    const t = turnoDeJornada(j), que = t ? turnoEtiqueta(t) : tramosDe(j).map(([x, y]) => hCorta(x) + "-" + hCorta(y)).join(" / ") || fmtNum(j.horasTotales) + " h", otros = jornadasDia(j.fecha).length - 1;
    confirmar(`¿Eliminar <b>${esc(que)}</b> del ${DIAS[parseISO(j.fecha).getDay()].toLowerCase()} ${fechaDMY(j.fecha)}?<br><small>${esc(getEtt(j.ettId)?.nombre || "")} · ${esc(nombreCentro(j))}.${otros ? ` ${otros === 1 ? "El otro turno" : "Los otros turnos"} de ese día no se toca${otros === 1 ? "" : "n"}.` : ""}${j.nominaId ? " Está en una nómina registrada: el importe de la nómina no cambia." : ""}</small>`,
      () => { eliminarJornada(j); toast("Turno eliminado", "ok"); }, "Eliminar");
  },
  "ed-como-turno"() {
    leerEditor(); const b = ui.ed.base, tr = tramosDe(b); if (!tr.length) return toast("Indica primero el horario", "err");
    const ed = ui.ed;
    editarTurno({ id: null, codigo: "", nombre: "", tipo: tr.length > 1 ? "Partido" : "Mañana", tramos: tr, descanso: num(b.descanso), color: COLORES[S.turnos.length % COLORES.length] },
      t => { abrirEditor(ed.j, ed.base.fecha, { ...ed.base, turnoId: t.id }); }, () => abrirEditor(ed.j, ed.base.fecha, ed.base));
  },
  "ver-nomina"(a) { verNomina(a.dataset.id); },
  "nueva-nomina"() { editarNomina(null, {}); },
  "nueva-nomina-sem"(a) { if (a.dataset.ct) return editarNomina(null, { contratoId: a.dataset.ct, desde: a.dataset.fecha }); const s = semanaDe(a.dataset.fecha); editarNomina(null, { ettId: a.dataset.ett, desde: s.desde, hasta: s.hasta }); },
  "nom-editar"(a) { editarNomina(a.dataset.id); },
  "nom-borrar"(a) { confirmar("¿Eliminar esta nómina? Las jornadas volverán a quedar sin nómina.", () => { borrarNomina(a.dataset.id); guardar(); cerrarModal(); render(); }, "Eliminar"); },
  "nf-recalc"() { leerNominaForm(); autoNomina(!!ui.nf.contratoId); pintarNomina(); },
  "nf-add"() { leerNominaForm(); ui.nf.lineas.push({ nombre: "Nuevo complemento", importe: 0, cotiza: true }); pintarNomina(); },
  "nf-del"(a) { leerNominaForm(); ui.nf.lineas.splice(+a.dataset.i, 1); pintarNomina(); },
  "nf-guardar"() {
    leerNominaForm(); const nf = ui.nf;
    if (nf.hasta < nf.desde) return toast("La fecha final es anterior a la inicial", "err");
    if (nf.contratoId) { if (S.nominas.some(n => n.id !== nf.id && n.contratoId === nf.contratoId && mesDe(n.desde) === mesDe(nf.desde))) return toast("Ya hay una nómina de este contrato en ese mes: edítala", "err"); }
    else if (!nf.jornadaIds.length) return toast("No hay jornadas por horas sin nómina en ese período", "err");
    resolverNomina(nf);
    if (nf.id) { const i = S.nominas.findIndex(n => n.id === nf.id); S.jornadas.forEach(j => { if (j.nominaId === nf.id) { j.nominaId = null; j.pagoId = null; } }); S.nominas[i] = nf; }
    else { nf.id = uid(); nf.createdAt = new Date().toISOString(); S.nominas.push(nf); }
    nf.estimada = false; vincularNomina(nf); guardar(); cerrarModal(); ui.tab = "nominas"; render(); verNomina(nf.id); toast("Nómina guardada", "ok");
  },
  "exportar-excel"() { dialogoExcel(); },
  "excel-go"() { exportarExcel($("#xl-d").value, $("#xl-h").value); },
  "backup-exp"() { descargar(`horasapp-backup-${hoyISO()}.json`, JSON.stringify(S, null, 2), "application/json"); toast("Copia descargada", "ok"); },
  "backup-imp"() { $("#file-imp").click(); },
  "turno-ed"(a) { editarTurno(a.dataset.id || null, () => { ui.tab = "ajustes"; render(); }, () => { }); },
  "turno-guardar"() {
    const { w, t, onSave } = ui.te; leerTurno();
    if (!w.codigo) return toast("Pon un código al turno (p. ej. M2)", "err"); if (!w.tramos.length) return toast("Indica al menos un tramo horario", "err");
    if (S.turnos.some(x => x.codigo.toLowerCase() === w.codigo.toLowerCase() && x.id !== (t?.id))) return toast("Ya existe un turno con ese código", "err");
    let real; if (t) { Object.assign(t, w); real = t; } else { real = { ...w, id: "t_" + uid(), sistema: false }; S.turnos.push(real); }
    const ip = $('[data-t="precioHora"]', $("#te")), precio = ip ? (num(ip.value) > 0 ? num(ip.value) : "") : undefined;
    guardar(); cerrarModal(); render(); onSave && onSave(real, precio); toast(`Turno ${real.codigo} guardado`, "ok");
  },
  "turno-del"() { const t = ui.te.t; confirmar(`¿Eliminar el turno ${t.codigo}? Las jornadas ya registradas conservan su horario.`, () => { S.turnos = S.turnos.filter(x => x.id !== t.id); S.jornadas.forEach(j => { if (j.turnoId === t.id) j.turnoId = null; }); guardar(); cerrarModal(); render(); }, "Eliminar"); },
  "ett-ed"(a) { editarEtt(a.dataset.id || null); },
  "ee-add"() { leerEtt(); ui.ee.conceptos.push({ nombre: "Nuevo complemento", valor: 0, cotiza: true }); pintarEtt(); },
  "ee-del"(a) { leerEtt(); ui.ee.conceptos.splice(+a.dataset.i, 1); pintarEtt(); },
  "ee-guardar"() {
    leerEtt(); const e = ui.ee; if (!e.nombre.trim()) return toast("Pon un nombre", "err");
    if (e.id) { const i = S.etts.findIndex(x => x.id === e.id); S.etts[i] = e; } else { e.id = uid(); S.etts.push(e); }
    S.jornadas.forEach(recalcular); const v = ui.vueltaEtt; ui.vueltaEtt = null; guardar(); cerrarModal(); render(); toast("ETT guardada", "ok"); v && v.listo(e);
  },
  "hotel-ed"(a) { editarHotel(a.dataset.id || null); },
  "hotel-guardar"(a) {
    const g = f => $(`[data-h="${f}"]`, $("#eh")).value; if (!g("nombre").trim()) return toast("Pon un nombre", "err");
    const d = { nombre: g("nombre").trim(), zona: g("zona").trim(), ettId: g("ettId"), color: g("color") };
    const h = a.dataset.id ? getHotel(a.dataset.id) : null; if (h) Object.assign(h, d); else S.hoteles.push({ id: uid(), activo: true, contacto: "", direccion: "", observaciones: "", ...d });
    guardar(); cerrarModal(); render();
  },
  "serv-ed"(a) { editarServicio(a.dataset.id || null); },
  "serv-guardar"(a) {
    const r = $("#es"), g = f => $(`[data-s="${f}"]`, r); if (!g("nombre").value.trim()) return toast("Pon un nombre", "err");
    const tarifa = num(g("tarifa").value); let s = a.dataset.id ? getServ(a.dataset.id) : null;
    const d = { nombre: g("nombre").value.trim(), ettId: g("ettId").value, hotelId: g("hotelId").value || null, tipo: g("tipo").value };
    if (s) {
      Object.assign(s, d);
      if (Math.abs(tarifa - tarifaEfectiva(s, s.ettId, hoyISO()).n) > 0.0005) { s.historialTarifas = s.historialTarifas || []; s.historialTarifas.push({ desde: hoyISO(), tarifaNormal: tarifa, tarifaNocturna: 0, tarifaFestiva: 0, tarifaExtra: 0, plusTransporte: 0, plusDesplazamiento: 0, tarifasPorEtt: {} }); s.tarifaNormal = tarifa; }
    } else {
      const n = { id: uid(), color: COLORES[S.servicios.length % COLORES.length], activo: true, responsable: "", tarifaNormal: tarifa, tarifaNocturna: 0, tarifaFestiva: 0, tarifaExtra: 0, plusTransporte: 0, plusDesplazamiento: 0, tarifasPorEtt: {}, computaNomina: true, requiereValidacion: false, historialTarifas: [{ desde: "2000-01-01", tarifaNormal: tarifa, tarifaNocturna: 0, tarifaFestiva: 0, tarifaExtra: 0, plusTransporte: 0, plusDesplazamiento: 0, tarifasPorEtt: {} }], ...d };
      S.servicios.push(n); s = n;
    }
    if (g("defecto").checked) S.config.servicioDefectoId = s.id;
    const v = ui.vueltaServ; ui.vueltaServ = null;
    S.jornadas.forEach(recalcular); guardar(); cerrarModal(); render(); if (v) { toast("Servicio guardado: ya está elegido en la jornada", "ok"); v.listo(s); }
  },
  "rev-accion"(a) {
    const x = ui.auditCache[+a.dataset.i]?.accion; if (!x) return;
    if (x.t === "nomina") verNomina(x.id); else if (x.t === "jornada") abrirEditor(getJornada(x.id));
    else if (x.t === "nueva-nomina") editarNomina(null, { ettId: x.ett, contratoId: x.ct, desde: x.desde, hasta: x.hasta });
    else if (x.t === "contrato") editarContrato(x.id); else if (x.t === "contrato-nuevo") editarContrato(null, { ettId: x.ett }); else if (x.t === "sss") verCotejoSSS();
    else if (x.t === "aplicar-turno") { const j = getJornada(x.id); aplicarTurno(j, getTurno(x.turno)); recalcular(j); guardar(); render(); toast("Turno P aplicado", "ok"); }
  },
  "rev-borrar"(a) { const x = ui.auditCache[+a.dataset.i]; if (!x) return; borrarIncidencias([x]); guardar(); render(); toast("Incidencia borrada", "ok"); },
  "rev-borrar-anio"(a) {
    const y = a.dataset.anio, l = ui.auditCache.filter(x => x.anio === y); if (!l.length) return;
    confirmar(`¿Borrar las ${l.length} incidencias de ${y}? Tus jornadas, contratos y nóminas no se tocan, y puedes restaurarlas al final de Revisión.`, () => { borrarIncidencias(l); guardar(); render(); window.scrollTo(0, 0); toast(`Incidencias de ${y} borradas`, "ok"); }, "Borrar todas");
  },
  "rev-restaurar"(a) { const x = ui.borradasCache[+a.dataset.i]; if (!x) return; restaurarIncidencias([x]); ui.verBorradas = true; guardar(); render(); toast("Incidencia restaurada", "ok"); },
  "rev-restaurar-todas"() { restaurarIncidencias(ui.borradasCache); guardar(); render(); toast("Incidencias restauradas", "ok"); },
  "aplicar-p-todos"() { const P = S.turnos.find(t => t.id === "t_p" || t.codigo === "P"); confirmar(`Se cambiará el horario de todos los partidos al turno P (${turnoTexto(P)}). Las horas no cambian.`, () => { let n = 0; auditar().filter(x => x.accion?.t === "aplicar-turno").forEach(x => { const j = getJornada(x.accion.id); aplicarTurno(j, P); recalcular(j); n++; }); guardar(); render(); toast(`${n} jornadas ajustadas`, "ok"); }, "Aplicar"); },
  "pin-cfg"() { configPin(); },
  "pin-guardar": async () => {
    const a = $("#pin-n").value, b = $("#pin-r").value; if (!/^\d{4}$/.test(a)) return toast("El PIN debe tener 4 dígitos", "err"); if (a !== b) return toast("Los PIN no coinciden", "err");
    const salt = _b64u(crypto.getRandomValues(new Uint8Array(16))); S.config.pinSalt = salt; S.config.pinHash = await hashPin(a, salt); S.config.protegerImportes = true; guardar(); cerrarModal(); render(); toast("PIN guardado 🔒", "ok");
  },
  "pin-quitar"() { S.config.pinHash = null; S.config.pinSalt = null; if (!S.config.bioCredId) S.config.protegerImportes = false; guardar(); cerrarModal(); render(); },
  "bio-on": async () => { try { await registrarHuella(); S.config.protegerImportes = true; guardar(); render(); toast("Huella activada", "ok"); } catch (e) { toast("No se pudo activar: " + (e.message || e), "err"); } },
  "bio-off"() { S.config.bioCredId = null; if (!S.config.pinHash) S.config.protegerImportes = false; guardar(); render(); },
  "dsbk-huella": () => intentarHuella(),
  "dsbk-pin"() { $("#dsbk-bio").classList.add("hide"); $("#dsbk-pin").classList.remove("hide"); },
  "dsbk-bio"() { if (S.config.bioCredId && bioOK()) { $("#dsbk-pin").classList.add("hide"); $("#dsbk-bio").classList.remove("hide"); } },
  "pin-del"() { if (ui.pin) { ui.pin.v = ui.pin.v.slice(0, -1); $$("#pin-dots i").forEach((x, i) => x.classList.toggle("on", i < ui.pin.v.length)); } },
  "nube-entrar"() { nubeEntrar("", $("#nube-pass").value); },
  "nube-subir"() { nubeSubir(false); }, "nube-bajar"() { nubeBajar(); },
  "nube-salir"() { try { localStorage.removeItem(CLAVE_LS); } catch (e) { } toast("Sesión cerrada"); estadoNube(); }
};
function leerNominaForm() {
  const nf = ui.nf, r = $("#nf"); if (!r) return;
  $$("[data-n]", r).forEach(i => { const k = i.dataset.n; nf[k] = ["horasPagadas"].includes(k) ? num(i.value) : k === "liquidoReal" ? (i.value === "" ? null : num(i.value)) : i.value; });
  nf.lineas.forEach((l, i) => { l.importe = num($(`[data-l="${i}"]`, r)?.value); l.nombre = $(`[data-ln="${i}"]`, r)?.value.trim() || l.nombre; l.cotiza = $(`[data-lc="${i}"]`, r)?.checked !== false; });
  nf.dedPct = {}; $$("[data-d]", r).forEach(i => nf.dedPct[i.dataset.d] = num(i.value));
}

function iniciarEventos() {
  document.addEventListener("click", e => {
    const k = e.target.closest(".pin-pad button[data-k]"); if (k) return digitoPin(k.dataset.k);
    const a = e.target.closest("[data-act]"); if (!a) return;
    if (a.tagName === "SELECT") return;
    const f = ACT[a.dataset.act]; if (f) f(a, e);
  });
  document.addEventListener("change", e => {
    const t = e.target;
    if (t.classList.contains("turno-sel")) return onTurnoSel(t);
    if (t.dataset.cfg) {
      const k = t.dataset.cfg; if (k === "syncAuto") S.config.syncAuto = t.checked; else if (k === "tema") S.config.tema = t.checked ? "claro" : "oscuro"; else if (k === "puesto") S.config.puesto = t.value; else S.config[k] = num(t.value);
      S.jornadas.forEach(recalcular); guardar(); render(); return;
    }
    if (t.closest("#nf")) { // cambios en el formulario de nómina
      const nf = ui.nf; const antes = { e: nf.ettId, d: nf.desde, h: nf.hasta, hp: nf.horasPagadas };
      leerNominaForm();
      if (t.dataset.n === "contratoId" || (nf.contratoId && ["ettId", "desde", "hasta"].includes(t.dataset.n))) { cambioNominaMensual(t.dataset.n); pintarNomina(); return; }
      if (t.dataset.n === "ettId" || t.dataset.n === "desde" || t.dataset.n === "hasta") { if (!nf.id) { autoNomina(true); } else autoNomina(false); pintarNomina(); return; }
      if (t.dataset.n === "horasPagadas" && nf.horasPagadas !== antes.hp) { autoNomina(false); pintarNomina(); return; }
      refrescarResumenNomina(); return;
    }
    if (t.id === "file-imp" && t.files[0]) { importarArchivo(t.files[0]); t.value = ""; }
    if (t.closest("#ed")) {
      if (t.dataset.f === "servicioId" && t.value.startsWith("__")) return crearDesdeJornada(t.value);
      if (t.dataset.f === "contratoId") return elegirContratoJornada(t.value);
      if (t.dataset.f === "servicioId" || t.dataset.f === "fecha") { leerEditor(); $('[data-f="contratoId"]', $("#ed")).innerHTML = opcionesContratoJornada(ui.ed.base); }
      if (t.dataset.f === "turno") { const tt = getTurno(t.value); if (tt) { const b = ui.ed.base; aplicarTurno(b, tt); [["horaEntrada", b.horaEntrada], ["horaSalida", b.horaSalida], ["horaEntrada2", b.horaEntrada2], ["horaSalida2", b.horaSalida2], ["descanso", b.descanso]].forEach(([f, v]) => { $(`[data-f="${f}"]`, $("#ed")).value = v || (f === "descanso" ? 0 : ""); }); } }
      ui.ed.calc();
    }
  });
  document.addEventListener("input", e => { const t = e.target; if (t.closest("#nf") && (t.dataset.l !== undefined || t.dataset.d || t.dataset.n === "liquidoReal")) { leerNominaForm(); refrescarResumenNomina(); } if (t.closest("#ed")) { ui.ed.calc(); } });
  $("nav.tabs").addEventListener("click", e => { const b = e.target.closest("button[data-tab]"); if (!b) return; ui.tab = b.dataset.tab; render(); window.scrollTo(0, 0); if (ui.tab === "ajustes") setTimeout(estadoNube, 50); });
  $("#btn-priv").addEventListener("click", togglePrivacidad);
  document.addEventListener("toggle", e => { if (e.target.id !== "nube" && e.target.matches?.("details.acc") && e.target.open && e.target.querySelector("#nube")) estadoNube(); }, true);
}

/* ============================================================
   ARRANQUE
   ============================================================ */
function arrancar() {
  let st = DB.load(), primera = false, guardadoLocal = null;
  if (!st) { st = { etts: [], hoteles: [], servicios: [], jornadas: [], pagos: [], nominas: [], turnos: turnosDefault(), config: configDefault(), meta: { schema: SCHEMA } }; primera = true; }
  else {
    guardadoLocal = st.meta?.savedAt;
    if ((st.meta?.schema || 1) < 2) { try { localStorage.setItem(BACKUP_PRE_V2, JSON.stringify(st)); } catch (e) { } }
  }
  S = st; const log = migrar(S);
  if (log.length) S.meta.migracion = { fecha: new Date().toISOString(), log };
  DB.save(S);
  iniciarEventos(); render();
  if (log.length) toast("Datos migrados a la versión 2 · revisa la pestaña Revisión", "ok");
  if (primera) toast("Importa tu backup en Resumen para empezar", "ok");
  if (S.config.ocultarMontos && S.config.protegerImportes) { /* sigue oculto hasta desbloquear */ }
  sincronizarInicio(guardadoLocal); setTimeout(() => avisoCarga("Al abrir"), 900);
  if ("serviceWorker" in navigator && location.protocol.startsWith("http")) navigator.serviceWorker.register("sw.js").catch(() => { });
  window.__listo = true;
}
document.addEventListener("DOMContentLoaded", arrancar);

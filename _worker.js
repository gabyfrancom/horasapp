// HorasApp · sincronización en Cloudflare (Pages advanced mode + KV binding HORAS_KV)
// La clave de sincronización nunca se guarda: se usa su hash SHA-256 como nombre del registro.
const J = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { "content-type": "application/json", "cache-control": "no-store" } });
async function sha(t) { const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("horasapp:" + t)); return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, "0")).join(""); }
export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (url.pathname === "/api/file") return archivo(req, env, url);
    if (url.pathname !== "/api/sync") return env.ASSETS.fetch(req);
    if (!env.HORAS_KV) return J({ error: "KV no enlazado" }, 500);
    const clave = (req.headers.get("x-key") || "").trim();
    if (clave.length < 10) return J({ error: "Clave inválida (mín. 10 caracteres)" }, 401);
    const k = "u:" + await sha(clave);
    if (req.method === "GET") {
      const v = await env.HORAS_KV.get(k, "json");
      if (!v) return J({ updated_at: null, data: null });
      return J(url.searchParams.get("meta") ? { updated_at: v.updated_at } : v);
    }
    if (req.method === "PUT") {
      const body = await req.text();
      if (body.length > 20e6) return J({ error: "Demasiado grande" }, 413);
      let d; try { d = JSON.parse(body); } catch { return J({ error: "JSON inválido" }, 400); }
      if (!d || typeof d.data !== "object") return J({ error: "Formato inválido" }, 400);
      const rec = { updated_at: new Date().toISOString(), data: d.data };
      await env.HORAS_KV.put(k, JSON.stringify(rec));
      return J({ updated_at: rec.updated_at });
    }
    return J({ error: "Método no permitido" }, 405);
  }
};

/* Recibos (fotos/PDF): KV con metadatos; mismo esquema de clave (hash) que /api/sync */
async function archivo(req, env, url) {
  if (!env.HORAS_KV) return J({ error: "KV no enlazado" }, 500);
  const clave = (req.headers.get("x-key") || "").trim(); if (clave.length < 10) return J({ error: "Clave inválida" }, 401);
  const id = (url.searchParams.get("id") || "").replace(/[^a-z0-9]/gi, ""); if (!id) return J({ error: "Falta id" }, 400);
  const k = "f:" + await sha(clave) + ":" + id;
  if (req.method === "GET") { const r = await env.HORAS_KV.getWithMetadata(k, "arrayBuffer"); if (!r.value) return J({ error: "No existe" }, 404); return new Response(r.value, { headers: { "content-type": r.metadata?.mime || "application/octet-stream", "cache-control": "private, no-store" } }); }
  if (req.method === "PUT") { const buf = await req.arrayBuffer(); if (buf.byteLength > 15e6) return J({ error: "Demasiado grande" }, 413); await env.HORAS_KV.put(k, buf, { metadata: { mime: req.headers.get("content-type") || "application/octet-stream", nombre: decodeURIComponent(req.headers.get("x-name") || "") } }); return J({ ok: true }); }
  if (req.method === "DELETE") { await env.HORAS_KV.delete(k); return J({ ok: true }); }
  return J({ error: "Método no permitido" }, 405);
}

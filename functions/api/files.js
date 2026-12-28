export async function onRequestGet({ env }) {
  const out = [];
  let cursor;
  do {
    const p = await env.FILES.list({ prefix: 'l:', cursor });
    out.push(...p.keys.map(k => ({ key: k.name, ...k.metadata })));
    cursor = p.list_complete ? null : p.cursor;
  } while (cursor);
  return Response.json(out, { headers: { 'Cache-Control': 'no-store' } });
}

// كل رابط بمفتاح لحاله
export async function onRequestPost({ request, env }) {
  if (!env.ADMIN_KEY || request.headers.get('Authorization') !== 'Bearer ' + env.ADMIN_KEY)
    return new Response('wrong key', { status: 401 });
  const m = await request.json().catch(() => null);
  if (!m || !Number.isInteger(m.c) || m.c < 0 || m.c > 10 || !/^[a-f0-9]{40}$/.test(m.id) || !/^https?:\/\//.test(m.url))
    return new Response('bad data', { status: 400 });
  const cut = x => String(x || '').slice(0, 100);
  const meta = { c: m.c, t: cut(m.t), name: cut(m.name), order: +m.order || 0, at: Date.now(), size: +m.size || 0 };
  const key = `l:${m.c}:${m.id}`, old = await env.FILES.getWithMetadata(key), was = old.metadata || {};
  const same = old.value === m.url;
  // الرابط المباشر بينحفظ مع القائمة إذا بيوسع، عشان الفتح يكون أسرع
  const fits = new TextEncoder().encode(JSON.stringify({ ...meta, u: m.url })).length <= 800;
  if (same && was.t === meta.t && was.order === meta.order && (was.size || 0) === meta.size && (was.u || !fits)) return new Response('same');
  const added = !same;
  if (fits) meta.u = m.url;
  if (same) meta.at = was.at;
  if (was.t === meta.t && was.ar !== undefined) meta.ar = was.ar;
  await env.FILES.put(key, m.url, { metadata: meta });
  // لو كان محطوط بالنظري وصار عملي (أو العكس) بينحذف من التاني
  const twin = { 3: 4, 4: 3, 5: 6, 6: 5 }[m.c];
  if (twin && !old.value) await env.FILES.delete(`l:${twin}:${m.id}`);
  return new Response(added ? 'saved' : 'same');
}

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
  const meta = { c: m.c, t: cut(m.t), name: cut(m.name), order: +m.order || 0, at: Date.now() };
  await env.FILES.put(`l:${m.c}:${m.id}`, m.url, { metadata: meta });
  return new Response('saved');
}

// بيترجم أسماء الملفات دفعة دفعة (20 بطلب واحد)
export async function onRequestPost({ request, env }) {
  if (!env.ADMIN_KEY || request.headers.get('Authorization') !== 'Bearer ' + env.ADMIN_KEY)
    return new Response('wrong key', { status: 401 });
  const all = [];
  let cursor;
  do {
    const p = await env.FILES.list({ prefix: 'l:', cursor });
    all.push(...p.keys);
    cursor = p.list_complete ? null : p.cursor;
  } while (cursor);
  const todo = all.filter(k => k.metadata.ar === undefined), batch = todo.slice(0, 20);
  if (!batch.length) return Response.json({ done: 0, left: 0 });
  const r = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + env.GROQ_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: 'openai/gpt-oss-20b', temperature: 0, reasoning_effort: 'low', messages: [
      { role: 'system', content: 'These are file titles from a first-year medical school. For each, write a short Arabic name. If a literal translation would be meaningless, write a short Arabic explanation of the topic instead. If the title says nothing about the topic, use "". Reply only with a JSON array of strings, same length and order.' },
      { role: 'user', content: JSON.stringify(batch.map(k => k.metadata.t || k.metadata.name)) }] }),
  });
  if (!r.ok) return new Response('groq', { status: r.status });
  let ar;
  try { ar = JSON.parse((await r.json()).choices[0].message.content.match(/\[[\s\S]*\]/)[0]); } catch {}
  if (!Array.isArray(ar) || ar.length !== batch.length) return new Response('bad reply', { status: 502 });
  for (const [i, k] of batch.entries())
    await env.FILES.put(k.name, await env.FILES.get(k.name), { metadata: { ...k.metadata, ar: String(ar[i]).slice(0, 100) } });
  return Response.json({ done: batch.length, left: todo.length - batch.length });
}

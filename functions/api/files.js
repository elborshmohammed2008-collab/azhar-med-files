// 0 شباتر، 1 أسئلة، 2 ملخصات، 3 عملي، 4 واجبات، 5 خطة وإعلانات، 6 أخرى
const RULES = [[1, /question|exam|quiz|mcq|test ?bank|past|اسئل|أسئل|امتحان|اختبار|سنوات/i], [2, /summary|ملخص|تلخيص/i],
  [4, /assignment|homework|واجب|تكليف/i], [5, /syllabus|schedule|outline|خطة|جدول|اعلان|إعلان/i],
  [3, /\blab\b|practical|عملي|مختبر/i], [0, /chapter|lecture|\bch ?\d|\blec ?\d|شابتر|محاضرة|الفصل|الوحدة/i]];

async function classify(env, m) {
  const text = `${m.t} | ${m.name} | ${m.s}`;
  const hit = RULES.find(([, re]) => re.test(text)); // الواضح من اسمه
  if (hit) return hit[0];
  if (!env.GROQ_KEY) return 6;
  try { // الباقي للذكاء الاصطناعي
    const r = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + env.GROQ_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: 'openai/gpt-oss-20b', temperature: 0, reasoning_effort: 'low', messages: [
        { role: 'system', content: 'Classify a medical course file by its title, filename and section. Reply with one digit only: 0 lecture/chapter/slides, 1 questions/exams, 2 summary, 3 lab, 4 assignment, 5 syllabus/announcement, 6 other.' },
        { role: 'user', content: text }] }),
    });
    if (r.status === 429) return null; // بينفرز بتشغيل تاني
    const n = (await r.json()).choices[0].message.content.match(/[0-6]/);
    return n ? +n[0] : 6;
  } catch { return 6; }
}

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
  const meta = { c: m.c, t: cut(m.t), name: cut(m.name), s: cut(m.s), order: +m.order || 0 };
  meta.k = await classify(env, meta);
  const later = meta.k === null; // Groq وصل حده: ينضاف تحت "أخرى" بدون انتظار
  if (later) meta.k = 6;
  delete meta.s;
  await env.FILES.put(`l:${m.c}:${m.id}`, m.url, { metadata: meta });
  return new Response(later ? 'later' : 'saved', { status: later ? 202 : 200 });
}

// بيحوّل على الرابط الأصلي
export async function onRequestGet({ request, env }) {
  const key = new URL(request.url).searchParams.get('key') || '';
  const url = /^l:\d+:[a-f0-9]{40}$/.test(key) && await env.FILES.get(key);
  return url ? Response.redirect(new URL(url).href, 302) : new Response('not found', { status: 404 });
}

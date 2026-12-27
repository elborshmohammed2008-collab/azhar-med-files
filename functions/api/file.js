// بيحوّل على الرابط الأصلي
export async function onRequestGet({ request, env }) {
  const key = new URL(request.url).searchParams.get('key') || '';
  const url = /^l:\d+:[a-f0-9]{40}$/.test(key) && await env.FILES.get(key);
  if (!url) return new Response('not found', { status: 404 });
  const to = new URL(url);
  if (new URL(request.url).searchParams.has('dl') && to.pathname.includes('pluginfile.php')) to.searchParams.set('forcedownload', '1');
  return Response.redirect(to.href, 302);
}

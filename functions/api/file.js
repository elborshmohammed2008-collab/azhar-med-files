export async function onRequestGet({ request, env }) {
  const key = new URL(request.url).searchParams.get('key') || '';
  if (!/^f:\d+:[a-f0-9]{40}$/.test(key)) return new Response('bad key', { status: 400 });
  const { value, metadata } = await env.FILES.getWithMetadata(key, 'stream');
  if (!value) return new Response('not found', { status: 404 });
  const pdf = /\.pdf$/i.test(metadata.name);
  return new Response(value, { headers: {
    'Content-Type': pdf ? 'application/pdf' : 'application/octet-stream',
    'Content-Disposition': `${pdf ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(metadata.name).replace(/'/g, '%27')}`,
    'X-Content-Type-Options': 'nosniff' } });
}

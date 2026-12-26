// كل الموقع بكلمة سر: VIEW_KEY للطلاب، وADMIN_KEY للرفع من السكربت
export async function onRequest({ request, env, next }) {
  const auth = request.headers.get('Authorization') || '';
  if (env.ADMIN_KEY && auth === 'Bearer ' + env.ADMIN_KEY) return next();
  let pass = '';
  try { pass = atob(auth.replace('Basic ', '')).split(':').slice(1).join(':'); } catch {}
  if (env.VIEW_KEY && pass === env.VIEW_KEY) return next();
  return new Response('Password required', { status: 401, headers: { 'WWW-Authenticate': 'Basic realm="files"' } });
}

// ==UserScript==
// @name         رفع ملفات مودل - دفعة 2008
// @version      1.0
// @match        https://moodle.alazhar.edu.ps/*
// @noframes
// @grant        GM_xmlhttpRequest
// @grant        GM_getValue
// @grant        GM_setValue
// @connect      azhar-med-files.pages.dev
// ==/UserScript==
(() => {
  const SITE = 'https://azhar-med-files.pages.dev/api/files';
  const sesskey = document.documentElement.innerHTML.match(/"sesskey":"(\w+)"/)?.[1];
  if (!sesskey || !document.querySelector('.usermenu')) return;
  const btn = document.createElement('button');
  btn.style.cssText = 'position:fixed;bottom:120px;left:20px;z-index:99999;padding:12px 18px;border:0;border-radius:10px;background:#1b4f8a;color:#fff;font-size:16px;cursor:pointer';
  btn.textContent = 'رفع الملفات';
  document.body.append(btn);

  const siteIndex = name => {
    const n = name.replace(/[أإآ]/g, 'ا'), has = w => n.includes(w);
    if (has('مصطلحات')) return 0;
    if (has('فلسطين الارض')) return 1;
    if (has('فيزياء')) return 2;
    if (has('كيمياء')) return has('عضوي') ? (has('عملي') ? 6 : 5) : (has('عملي') ? 4 : 3);
    if (has('اتصال')) return 7;
    if (has('اسعاف')) return 8;
    if (has('احياء')) return has('عملي') ? 10 : 9;
    return -1;
  };
  const get = async (url, method = 'GET') => {
    const r = await fetch(url, { method, credentials: 'include' });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return r;
  };
  const doc = async url => new DOMParser().parseFromString(await (await get(url)).text(), 'text/html');
  const main = d => d.querySelector('[role="main"]') || d.body;
  const FILE = /pluginfile\.php\/\d+\/(mod_resource|mod_folder|mod_assign|mod_page|course\/section)\//;
  const links = d => [...main(d).querySelectorAll('a[href], iframe[src], object[data]')]
    .map(e => e.href || e.src || e.data).filter(u => FILE.test(u));
  const sha = async s => [...new Uint8Array(await crypto.subtle.digest('SHA-1', new TextEncoder().encode(s)))]
    .map(b => b.toString(16).padStart(2, '0')).join('');
  const send = (blob, meta, pass) => new Promise((ok, fail) => GM_xmlhttpRequest({
    method: 'POST', url: SITE, data: blob,
    headers: { Authorization: 'Bearer ' + pass, 'X-Meta': encodeURIComponent(JSON.stringify(meta)) },
    onload: r => r.status === 200 ? ok() : fail(new Error(String(r.status))),
    onerror: () => fail(new Error('network')),
  }));

  async function courses() {
    const method = 'core_course_get_enrolled_courses_by_timeline_classification';
    const r = await fetch(`/lib/ajax/service.php?sesskey=${sesskey}&info=${method}`, {
      method: 'POST', credentials: 'include',
      body: JSON.stringify([{ index: 0, methodname: method, args: { offset: 0, limit: 0, classification: 'inprogress', sort: 'fullname' } }]),
    });
    const [out] = await r.json();
    if (out.error) throw new Error(out.exception?.message);
    return out.data.courses;
  }

  let busy = false;
  async function run() {
    if (busy) return;
    const pass = GM_getValue('pass', '') || prompt('ADMIN_KEY:')?.trim();
    if (!pass) return;
    GM_setValue('pass', pass);
    GM_setValue('checked', Date.now());
    busy = true;
    const sent = GM_getValue('sent', {}), problems = [];
    let count = 0;
    try {
      for (const course of await courses()) {
        const c = siteIndex(course.fullname);
        if (c < 0) { problems.push('مساق غير معروف: ' + course.fullname); continue; }
        btn.textContent = `${course.fullname} (رفع ${count})`;
        try {
          const first = await doc('/course/view.php?id=' + course.id);
          const docs = [first];
          const sections = new Set([...first.querySelectorAll('a[href*="/course/section.php"]')].map(a => a.href.split('#')[0]));
          for (const s of sections) docs.push(await doc(s));
          const items = new Map(); // رابط => عنوان وقسم، بترتيب ظهورها بالمساق
          for (const d of docs) {
            for (const el of main(d).querySelectorAll('a[href*="/mod/resource/view.php"], a[href*="/mod/folder/view.php"], a[href*="/mod/assign/view.php"], a[href*="pluginfile.php"]')) {
              if (items.has(el.href)) continue;
              const t = el.closest('[data-activityname]')?.dataset.activityname || el.textContent.replace(/\s+/g, ' ').trim();
              const s = el.closest('.section')?.querySelector('h3, .sectionname')?.textContent.trim() || '';
              items.set(el.href, { t, s });
            }
          }
          let order = 0;
          for (const [href, info] of items) {
            try {
              let urls = [href];
              if (/\/mod\/(folder|assign)\//.test(href)) urls = links(await doc(href));
              else if (href.includes('/mod/resource/')) {
                const link = href + '&redirect=1';
                const head = await get(link, 'HEAD');
                urls = FILE.test(head.url) ? [head.url] : links(await doc(link));
              }
              for (const url of new Set(urls.filter(u => FILE.test(u)))) {
                order++;
                const clean = url.split('?')[0];
                if (sent[clean]) continue;
                const name = decodeURIComponent(clean.split('/').pop());
                const res = await get(url);
                const blob = await res.blob();
                if (blob.size > 25 * 1024 * 1024) { problems.push('أكبر من 25MB: ' + name); continue; }
                // نفس الملف لو تبدّل بينكتب فوق القديم
                const id = await sha(clean.replace(/\/content\/\d+\//, '/content/'));
                const time = Date.parse(res.headers.get('last-modified')) || Date.now();
                await send(blob, { c, id, name, t: urls.length > 1 ? name : info.t, s: info.s, time, order }, pass);
                sent[clean] = 1;
                GM_setValue('sent', sent);
                count++;
              }
            } catch (e) {
              if (e.message === '401') throw e;
              problems.push(info.t + ': ' + e.message);
            }
          }
        } catch (e) {
          if (e.message === '401') throw e;
          problems.push(course.fullname + ': ' + e.message);
        }
      }
      btn.textContent = `انرفع ${count}، مشاكل ${problems.length}`;
    } catch (e) {
      if (e.message === '401') GM_setValue('pass', '');
      btn.textContent = e.message === '401' ? 'كلمة السر غلط' : 'ما زبط: ' + e.message;
    }
    btn.title = problems.join('\n');
    if (problems.length) alert(problems.slice(0, 15).join('\n'));
    busy = false;
  }
  btn.onclick = run;
})();

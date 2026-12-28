// ==UserScript==
// @name         رفع ملفات مودل - دفعة 2008
// @version      3.1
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
  btn.textContent = 'تحديث الملفات';
  document.body.append(btn);

  const siteIndex = name => {
    const n = name.replace(/[أإآ]/g, 'ا'), has = w => n.includes(w);
    if (has('مصطلحات')) return 0;
    if (has('فلسطين الارض')) return 1;
    if (has('فيزياء')) return 2;
    if (has('كيمياء')) return has('عضوي') ? 5 : 3; // العملي بينفصل لكل ملف لحاله
    if (has('اتصال')) return 7;
    if (has('اسعاف')) return 8;
    if (has('احياء')) return has('عملي') ? 10 : 9;
    return -1;
  };
  const get = async (url, method = 'GET') => {
    const r = await fetch(url, { method, credentials: 'include', signal: AbortSignal.timeout(30000) });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return r;
  };
  const doc = async url => new DOMParser().parseFromString(await (await get(url)).text(), 'text/html');
  const main = d => d.querySelector('[role="main"]') || d.body;
  const FILE = /pluginfile\.php\/\d+\/(mod_(resource|folder|assign|page|label|forum|book|url)|course)\//;
  // بدون فيديو وزوم واختبارات
  const SKIP = /youtube|youtu\.be|vimeo|zoom\.us|whatsapp|\/mod\/(quiz|zoom)\/|moodle\.org|\.(mp4|mkv|webm|mov|avi)(\?|$)/i;
  const wanted = u => /^https?:/.test(u) && !SKIP.test(u) && (FILE.test(u) || new URL(u).origin !== location.origin);
  const links = root => [...root.querySelectorAll('a[href], iframe[src], object[data]')]
    .map(e => ({ url: e.href || e.src || e.data, text: e.textContent.replace(/\s+/g, ' ').trim() }))
    .filter(x => wanted(x.url));
  const sha = async s => [...new Uint8Array(await crypto.subtle.digest('SHA-1', new TextEncoder().encode(s)))]
    .map(b => b.toString(16).padStart(2, '0')).join('');
  const post = (item, pass) => new Promise((ok, fail) => GM_xmlhttpRequest({
    method: 'POST', url: SITE, data: JSON.stringify(item),
    headers: { Authorization: 'Bearer ' + pass, 'Content-Type': 'application/json' },
    onload: r => r.status === 200 || r.status === 202 ? ok(r.responseText) : fail(new Error(String(r.status))),
    onerror: () => fail(new Error('network')),
    timeout: 60000, ontimeout: () => fail(new Error('الموقع تأخر')),
  }));
  const fileName = u => { try { return decodeURIComponent(new URL(u).pathname.split('/').pop()); } catch { return ''; } };

  // روابط نشاط واحد حسب نوعه
  async function collect(href) {
    const type = href.match(/\/mod\/(\w+)\//)[1];
    if (type === 'resource') {
      const link = href + '&redirect=1';
      const head = await get(link, 'HEAD'); // بدون تنزيل
      return FILE.test(head.url) ? [{ url: head.url }] : links(main(await doc(link)));
    }
    const d = await doc(type === 'url' ? href + '&forceview=1' : href);
    if (type === 'forum') {
      const out = [], posts = new Set([...main(d).querySelectorAll('a[href*="/mod/forum/discuss.php"]')].map(a => a.href.split('#')[0].split('&')[0]));
      for (const p of posts) out.push(...links(main(await doc(p))));
      return out;
    }
    if (type === 'book') return [{ url: href }, ...links(main(d))];
    return links(main(d));
  }

  const LAB = /report ?sheet|(^|[^a-z])lab(?![a-z])|laboratory|practical|experiment|عملي|مختبر|تجربة/i;
  const placeOf = (c, x, file) => (c === 3 || c === 5) && LAB.test(`${x.s} ${x.t} ${file}`) ? c + 1 : c;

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
    const problems = [];
    let count = 0;
    try {
      for (const course of await courses()) {
        const c = siteIndex(course.fullname);
        if (c < 0) { problems.push('مساق غير معروف: ' + course.fullname); continue; }
        btn.textContent = `${course.fullname} (${count})`;
        try {
          const first = await doc('/course/view.php?id=' + course.id);
          const docs = [first];
          const sections = new Set([...first.querySelectorAll('a[href*="/course/section.php"]')].map(a => a.href.split('#')[0]));
          for (const s of sections) {
            try { docs.push(await doc(s)); } catch (e) { problems.push(course.fullname + ' (قسم): ' + e.message); }
          }
          const acts = new Map(), found = [];
          for (const d of docs) {
            const nameOf = el => el.closest('[data-activityname]')?.dataset.activityname;
            const sectionOf = el => el.closest('[data-sectionname]')?.dataset.sectionname
              || el.closest('.section')?.querySelector('h3, .sectionname')?.textContent.trim() || '';
            // رقم النشاط على مودل بيزيد مع الوقت، فهو ترتيب النزول
            const idOf = el => +(el.closest('[id^="module-"]')?.id.split('-')[1] || 0);
            for (const a of main(d).querySelectorAll('a[href*="/view.php?id="]')) {
              if (!/\/mod\/(resource|folder|assign|page|url|book|forum)\//.test(a.href) || acts.has(a.href)) continue;
              const t = nameOf(a) || a.textContent.replace(/\s+/g, ' ').trim();
              acts.set(a.href, { t, s: sectionOf(a), order: +new URL(a.href).searchParams.get('id') });
            }
            // روابط مكتوبة مباشرة على صفحة المساق
            for (const el of main(d).querySelectorAll('a[href], iframe[src]')) {
              const url = el.href || el.src;
              if (wanted(url)) found.push({ url, t: el.textContent.trim() || nameOf(el) || fileName(url), s: sectionOf(el), order: idOf(el) });
            }
          }
          let done = 0;
          for (const [href, info] of acts) {
            btn.textContent = `${course.fullname}: بفحص ${++done} من ${acts.size} (انضاف ${count})`;
            try {
              const list = await collect(href);
              list.forEach((x, i) => found.push({ url: x.url, s: info.s, order: info.order + i / 1000,
                t: list.length > 1 ? x.text || fileName(x.url) || info.t : info.t }));
            } catch (e) { problems.push(info.t + ': ' + e.message); }
          }
          // التاريخ: وقت رفع الملف على مودل. الرابط اللي بلا تاريخ بياخد تاريخ اللي قبله
          found.sort((x, y) => x.order - y.order);
          let last = 1;
          for (const x of found) {
            if (FILE.test(x.url)) {
              try {
                const h = (await get(x.url.replace(/[?&]forcedownload=1/, ''), 'HEAD')).headers;
                x.time = Date.parse(h.get('last-modified'));
                x.size = +h.get('content-length') || 0;
              } catch {}
            }
            last = x.time = x.time || last + 1;
          }
          const seen = new Set();
          for (const x of found) {
            const u = new URL(x.url);
            u.searchParams.delete('forcedownload');
            const stable = u.href.replace(/\/content\/\d+\//, '/content/');
            const place = placeOf(c, x, fileName(u.href));
            if (seen.has(stable)) continue;
            seen.add(stable);
            btn.textContent = `${course.fullname}: ${seen.size} من ${found.length}`;
            try {
              const reply = await post({ c: place, id: await sha(stable), url: u.href, name: fileName(u.href), t: x.t, s: x.s, order: x.time, size: x.size }, pass);
              if (reply === 'saved') count++;
            } catch (e) {
              if (e.message === '401') throw e;
              problems.push(x.t + ': ' + e.message);
            }
          }
        } catch (e) {
          if (e.message === '401') throw e;
          problems.push(course.fullname + ': ' + e.message);
        }
      }
      // الأسماء العربية
      for (let i = 0; i < 40; i++) {
        btn.textContent = 'بترجم الأسماء...';
        const r = await new Promise(ok => GM_xmlhttpRequest({ method: 'POST', url: SITE.replace(/files$/, 'translate'),
          headers: { Authorization: 'Bearer ' + pass }, timeout: 90000, onload: ok, onerror: () => ok({ status: 0 }), ontimeout: () => ok({ status: 0 }) }));
        if (r.status !== 200) { problems.push(`الترجمة وقفت (${r.status})، اضغط الزر بعدين`); break; }
        if (!JSON.parse(r.responseText).left) break;
        await new Promise(ok => setTimeout(ok, 25000));
      }
      btn.textContent = `انضاف ${count} رابط، مشاكل ${problems.length}`;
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

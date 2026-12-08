/* 插班生 AI 智能测评 · 离线缓存 v6
   关键原则：宁可留旧缓存，绝不把最后一层可用的缓存删掉。
   1. 新版本只在「缓存写成功」时才接管；写失败就原地待命，旧版继续服务。
   2. 激活时只有确认新缓存有页面内容，才清理旧缓存。
   3. 请求走「网络优先 + 2.5 秒超时」，没网或有网但慢，都瞬间回退缓存。 */

const CACHE = 'cts-demo-v7';
const CORE = ['./', './index.html'];

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    try {
      await c.addAll(CORE);
      const ok = (await c.match('./index.html')) || (await c.match('./'));
      if (ok) await self.skipWaiting();     // 确认写进去了才接管
    } catch (err) {
      // 缓存写失败：保持旧版本继续服务，不清任何东西
    }
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    const cur = await caches.open(CACHE);
    const hit = (await cur.match('./index.html')) || (await cur.match('./'));
    if (hit) {
      const keys = await caches.keys();
      await Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)));
    }
    await self.clients.claim();
  })());
});

async function fromCache(cache, req) {
  return (await cache.match(req, { ignoreSearch: true }))
      || (await cache.match('./index.html'))
      || (await cache.match('./'))
      || null;
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  if (new URL(req.url).origin !== location.origin) return;

  e.respondWith((async () => {
    const cache = await caches.open(CACHE);

    // 网络优先，但最多等 2.5 秒
    try {
      const res = await Promise.race([
        fetch(req),
        new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 2500))
      ]);
      if (res && res.status === 200) {
        cache.put(req, res.clone()).catch(() => {});
      }
      return res;
    } catch (err) {
      const hit = await fromCache(cache, req);
      if (hit) return hit;
      return new Response(
        '当前没有网络，本地也还没存下页面。\n请连一次网打开本页，等两三秒后再试离线。',
        { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } }
      );
    }
  })());
});

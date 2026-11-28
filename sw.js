'use strict';

importScripts('./unlock-core.js?release=5c0ea54d70a216d693c0aca3', './unlock-config.js?release=5c0ea54d70a216d693c0aca3', './course-assets.js?release=5c0ea54d70a216d693c0aca3');

const scope = new URL(self.registration.scope);
const readerDirectory = new URL('reader/', scope).pathname;
const storeName = 'session';
const databaseName = 'yuandian-course-open-page:' + scope.pathname;
const cacheHeaders = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' };
let openingDatabase;

function database() {
  if (!openingDatabase) {
    openingDatabase = new Promise((resolve, reject) => {
      const request = indexedDB.open(databaseName, 1);
      request.onupgradeneeded = () => request.result.createObjectStore(storeName);
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => {
          db.close();
          openingDatabase = undefined;
        };
        resolve(db);
      };
      request.onerror = () => {
        openingDatabase = undefined;
        reject(request.error);
      };
    });
  }
  return openingDatabase;
}

async function useSession(mode, operation) {
  const db = await database();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(storeName, mode);
    const request = operation(transaction.objectStore(storeName));
    transaction.oncomplete = () => resolve(request.result);
    transaction.onabort = () => reject(transaction.error || request.error);
    transaction.onerror = () => reject(transaction.error || request.error);
  });
}

async function currentSession(clientId) {
  if (!clientId) return null;
  const session = await useSession('readonly', store => store.get(clientId));
  return courseCrypto.activeSession(courseUnlock, session) ? session : null;
}

function textResponse(message, status) {
  return new Response(message, {
    status,
    headers: { ...cacheHeaders, 'Content-Type': 'text/plain; charset=utf-8' },
  });
}

function loginRedirect() {
  return new Response(null, { status: 303, headers: { ...cacheHeaders, Location: scope.href } });
}

self.addEventListener('install', event => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', event => {
  indexedDB.deleteDatabase('yuandian-course-login:' + scope.pathname);
  event.waitUntil(self.clients.claim());
});

self.addEventListener('message', event => {
  if (!event.source?.id || !event.source.url) return;
  const { id: clientId } = event.source;
  const sender = new URL(event.source.url);
  if (sender.origin !== scope.origin || !sender.pathname.startsWith(scope.pathname)) return;
  const message = event.data;
  if (message?.type === 'lock') {
    event.waitUntil(useSession('readwrite', store => store.delete(clientId)).catch(() => {}));
    return;
  }
  const port = event.ports[0];
  if (!port || ![scope.pathname, scope.pathname + 'index.html'].includes(sender.pathname)) return;

  event.waitUntil((async () => {
    try {
      if (message?.type !== 'unlock' || typeof message.account !== 'string' || typeof message.password !== 'string') {
        return;
      }
      const result = await courseCrypto.unlock(courseUnlock, message.account, message.password);
      if (result.error) {
        port.postMessage({ error: result.error });
        return;
      }
      await useSession('readwrite', store => store.put(result.session, clientId));
      port.postMessage({ active: true });
    } catch {
      port.postMessage({ error: 'storage' });
    } finally {
      port.close();
    }
  })());
});

async function readerResponse(request, url, clientId) {
  let file;
  try {
    file = decodeURIComponent(url.pathname.slice(readerDirectory.length)) || 'index.html';
  } catch {
    return textResponse('找不到此资料。', 404);
  }

  if (file === 'logout' && request.method === 'POST') {
    const origin = request.headers.get('Origin');
    if (request.headers.get('Sec-Fetch-Site') === 'cross-site' || (origin && origin !== scope.origin)) {
      return textResponse('请求来源无效。', 403);
    }
    if (clientId) await useSession('readwrite', store => store.delete(clientId));
    return loginRedirect();
  }

  if (request.method !== 'GET' && request.method !== 'HEAD') return textResponse('请求方法不受支持。', 405);
  if (file === 'index.html' && request.mode === 'navigate') return loginRedirect();
  const session = await currentSession(clientId);
  if (!session) return request.mode === 'navigate' ? loginRedirect() : textResponse('请先登录。', 401);
  if (!Object.hasOwn(courseAssets, file)) return textResponse('找不到此资料。', 404);
  const { path, type } = courseAssets[file];
  if (request.method === 'HEAD') return new Response(null, { headers: { ...cacheHeaders, 'Content-Type': type } });

  const encrypted = await fetch(new URL(path, scope), { credentials: 'omit' });
  if (!encrypted.ok) return textResponse('课程资料加载失败，请刷新重试。', 503);
  const contents = await courseCrypto.openAsset(courseUnlock, session, file, await encrypted.text());
  return new Response(contents, { headers: { ...cacheHeaders, 'Content-Type': type } });
}

self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (url.origin !== scope.origin || !url.pathname.startsWith(readerDirectory)) return;
  event.respondWith(readerResponse(event.request, url, event.clientId).catch(() => textResponse('课程资料加载失败，请刷新重试。', 503)));
});

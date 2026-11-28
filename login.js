'use strict';

const base = new URL('./', location.href);
const form = document.getElementById('login-form');
const account = document.getElementById('account');
const password = document.getElementById('password');
const remember = document.getElementById('remember');
const submit = form.querySelector('button[type="submit"]');
const errorBox = document.getElementById('login-error');
const errors = {
  empty: '账号或密码不能为空',
  unknown: '用户不存在',
  password: '密码错误',
  storage: '浏览器暂时无法完成登录，请允许本站使用浏览器存储后刷新。',
};

function showError(message, fields = []) {
  errorBox.textContent = message;
  errorBox.hidden = !message;
  for (const input of [account, password]) {
    input.removeAttribute('aria-invalid');
    input.removeAttribute('aria-describedby');
  }
  for (const input of fields) {
    input.setAttribute('aria-invalid', 'true');
    input.setAttribute('aria-describedby', 'login-error');
  }
  fields[0]?.focus();
}

async function openCourse() {
  const destination = new URL('reader/', base);
  const response = await fetch(new URL('index.html', destination), { cache: 'no-store' });
  if (!response.ok) throw new Error('Course could not be loaded.');
  const documentHtml = await response.text();
  if (location.hash.startsWith('#/')) destination.hash = location.hash;
  // Keep the same service worker client while opening the protected document.
  history.replaceState(null, '', destination);
  document.open();
  document.write(documentHtml);
  document.close();
}

async function controlPage() {
  const service = navigator.serviceWorker;
  const release = form.dataset.release;
  const target = new URL('sw.js', base);
  target.searchParams.set('release', release);
  await service.register(target, { updateViaCache: 'none' });
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      service.removeEventListener('controllerchange', check);
      reject(new Error('Course worker is unavailable.'));
    }, 20000);
    function check() {
      const controller = service.controller;
      if (!controller || new URL(controller.scriptURL).searchParams.get('release') !== release) return;
      clearTimeout(timer);
      service.removeEventListener('controllerchange', check);
      resolve(controller);
    }
    service.addEventListener('controllerchange', check);
    check();
  });
}

function requestWorker(worker, message) {
  return new Promise((resolve, reject) => {
    const channel = new MessageChannel();
    const timer = setTimeout(() => {
      channel.port1.close();
      reject(new Error('Service worker did not respond'));
    }, 20000);
    channel.port1.onmessage = event => {
      clearTimeout(timer);
      channel.port1.close();
      resolve(event.data);
    };
    worker.postMessage(message, [channel.port2]);
  });
}

async function initialize() {
  if (new URLSearchParams(location.search).get('export') === '1') {
    location.replace(new URL('export.html', base));
    return;
  }
  if (!navigator.serviceWorker || !globalThis.crypto?.subtle || !globalThis.indexedDB) {
    showError('请用支持网站存储的浏览器打开学习站。');
    return;
  }

  let worker;
  try {
    worker = await controlPage();
  } catch {
    showError('登录组件加载失败，请刷新页面重试。');
    return;
  }

  try {
    const saved = await requestWorker(worker, { type: 'resume' });
    if (saved.active) {
      await openCourse();
      return;
    }
    if (saved.error) showError(errors[saved.error] || '登录组件加载失败，请刷新页面重试。');
  } catch {
    showError('暂时无法恢复登录，请手动登录。');
  }

  submit.disabled = false;
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (submit.disabled) return;

    const missing = [account, password].filter(input => !input.value.trim());
    if (missing.length) {
      showError(errors.empty, missing);
      return;
    }

    showError('');
    submit.disabled = true;
    submit.textContent = '正在登录…';
    try {
      const result = await requestWorker(worker, {
        type: 'unlock',
        account: account.value,
        password: password.value,
        remember: remember.checked,
      });
      if (result.active) {
        password.value = '';
        await openCourse();
        return;
      }
      const invalid = { unknown: [account], password: [password] }[result.error];
      if (result.error === 'password') password.value = '';
      showError(errors[result.error] || '登录失败，请刷新重试。', invalid);
    } catch {
      showError('课程加载失败，请刷新页面后重新登录。');
    } finally {
      submit.disabled = false;
      submit.textContent = '登录';
    }
  });
}

initialize();

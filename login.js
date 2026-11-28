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
  storage: '浏览器暂时无法保存登录状态，请允许本站使用浏览器存储后刷新。',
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

function openCourse() {
  const destination = new URL('reader/', base);
  if (location.hash.startsWith('#/')) destination.hash = location.hash;
  location.replace(destination);
}

function requestWorker(registration, message) {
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
    registration.active.postMessage(message, [channel.port2]);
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

  let registration;
  try {
    await navigator.serviceWorker.register(new URL('sw.js', base), { updateViaCache: 'none' });
    registration = await Promise.race([
      navigator.serviceWorker.ready,
      new Promise((_, reject) => setTimeout(() => reject(new Error('Login initialization timed out')), 20000)),
    ]);
    const status = await requestWorker(registration, { type: 'status' });
    if (status.active) {
      openCourse();
      return;
    }
    if (status.error) {
      showError(errors[status.error]);
      return;
    }
  } catch {
    showError('登录组件加载失败，请刷新页面重试。');
    return;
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
      const result = await requestWorker(registration, {
        type: 'unlock',
        account: account.value,
        password: password.value,
        remember: remember.checked,
      });
      if (result.active) {
        password.value = '';
        openCourse();
        return;
      }
      const invalid = { unknown: [account], password: [password] }[result.error];
      if (result.error === 'password') password.value = '';
      showError(errors[result.error] || '登录失败，请刷新重试。', invalid);
    } catch {
      showError('登录失败，请刷新重试。');
    } finally {
      submit.disabled = false;
      submit.textContent = '登录';
    }
  });
}

initialize();

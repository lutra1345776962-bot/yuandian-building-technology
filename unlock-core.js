'use strict';

(() => {
  const encoder = new TextEncoder();
  const hours = 60 * 60 * 1000;
  const basicLifetime = 8 * hours;
  const rememberedLifetime = 7 * 24 * hours;


  function fromBase64(value) {
    return Uint8Array.from(atob(value), character => character.charCodeAt(0));
  }

  async function decrypt(key, sealed, context) {
    const bytes = fromBase64(sealed);
    return crypto.subtle.decrypt({
      name: 'AES-GCM',
      iv: bytes.subarray(0, 12),
      additionalData: encoder.encode(context),
    }, key, bytes.subarray(12));
  }

  async function unlock(config, account, password, remember = false, now = Date.now()) {
    if (!account.trim() || !password.trim()) return { error: 'empty' };
    if (account.trim() !== config.account) return { error: 'unknown' };
    if (password.length > 128) return { error: 'password' };

    const input = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveKey']);
    const wrappingKey = await crypto.subtle.deriveKey({
      name: 'PBKDF2',
      salt: fromBase64(config.salt),
      iterations: config.iterations,
      hash: 'SHA-256',
    }, input, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);

    let rawKey;
    try {
      rawKey = await decrypt(wrappingKey, config.wrappedKey, 'course-key:' + config.id);
    } catch (error) {
      if (error.name !== 'OperationError') throw error;
      return { error: 'password' };
    }
    const key = await crypto.subtle.importKey('raw', rawKey, 'AES-GCM', false, ['decrypt']);
    new Uint8Array(rawKey).fill(0);
    return {
      session: {
        release: config.id,
        expiresAt: now + (remember ? rememberedLifetime : basicLifetime),
        key,
      },
    };
  }

  function activeSession(config, session, now = Date.now()) {
    return session?.release === config.id && session.expiresAt > now && !!session.key;
  }

  function openAsset(config, session, file, sealed) {
    return decrypt(session.key, sealed, 'course-file:' + config.id + ':' + file);
  }

  globalThis.courseCrypto = Object.freeze({ unlock, activeSession, openAsset });
})();

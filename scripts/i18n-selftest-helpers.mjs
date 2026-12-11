import assert from 'node:assert/strict';
import { register } from 'node:module';

register(new URL('./ts-selftest-loader.mjs', import.meta.url), {
  parentURL: import.meta.url,
});

const { messages, translate } = await import('../src/i18n/messages.ts');

/**
 * Copy that moved into the catalogs: the screen must render it through `t()`
 * and the key must resolve to the expected English plus a real Arabic string.
 */
export function assertCopy(source, key, english, { via = 't' } = {}) {
  const quoted = `'${key}'`;
  const rendered = via === 't' ? source.includes(`t(${quoted}`) : source.includes(quoted);
  assert.ok(rendered, `${key} is rendered from the catalog`);
  assert.equal(translate('en', key), english, `${key} English copy`);
  const arabic = messages.ar[key];
  assert.equal(typeof arabic, 'string', `${key} has Arabic copy`);
  assert.ok(arabic.trim().length > 0 && arabic !== english, `${key} Arabic is translated`);
  assert.match(arabic, /[\u0600-\u06FF]/, `${key} Arabic uses Arabic script`);
}

export function englishFor(key) {
  return translate('en', key);
}

export { messages, translate };

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { parseCookies } from './cookies';

describe('parseCookies', () => {
  it('parses raw cookie header', () => {
    const { cookies, count } = parseCookies(
      'sessionid=abc123; csrftoken=xyz; geo=US',
      'raw',
      'adobe.com',
    );
    assert.equal(count, 3);
    const names = cookies.map((c) => c.name).sort();
    assert.deepEqual(names, ['csrftoken', 'geo', 'sessionid']);
    for (const c of cookies) {
      assert.equal(c.domain, '.adobe.com');
      assert.equal(c.path, '/');
    }
  });

  it('parses JSON cookie export', () => {
    const json = JSON.stringify([
      { name: 'a', value: '1', domain: '.adobe.com', path: '/', sameSite: 'lax' },
      { name: 'b', value: '2', domain: 'stock.adobe.com', path: '/', sameSite: 'Strict', secure: true, httpOnly: true },
    ]);
    const { cookies, count } = parseCookies(json, 'json', 'adobe.com');
    assert.equal(count, 2);
    assert.equal(cookies[0].domain, '.adobe.com');
    assert.equal(cookies[1].domain, '.stock.adobe.com');
    assert.equal(cookies[1].sameSite, 'Strict');
    assert.equal(cookies[1].httpOnly, true);
  });

  it('rejects invalid JSON', () => {
    assert.throws(() => parseCookies('not-json', 'json'));
  });

  it('skips malformed raw pairs', () => {
    const { count } = parseCookies('garbage; =empty; name=value', 'raw');
    assert.equal(count, 1);
  });

  it('returns zero for empty input', () => {
    assert.deepEqual(parseCookies('   ', 'raw'), { cookies: [], count: 0 });
  });
});

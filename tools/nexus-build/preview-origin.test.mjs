import assert from 'node:assert/strict';
const base = 'https://intelligent-ai-router.lovable.app';
const relative = '/api/public/preview/3a621438-246b-4bb2-bdae-63b25f625f10/8aae39bc620b7cf0ade9d4c4/';
const resolved = new URL(relative, base);
assert.equal(resolved.origin, base);
assert.equal(resolved.pathname, relative);
assert.equal(new URL('https://example.com/preview', base).href, 'https://example.com/preview');
console.log('preview canonical origin: OK');

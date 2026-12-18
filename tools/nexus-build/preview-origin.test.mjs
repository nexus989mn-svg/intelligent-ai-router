import assert from 'node:assert/strict';

// A rota da prévia é relativa e deve permanecer na mesma origem em que
// o painel Nexus foi aberto (produção, domínio próprio ou preview Lovable).
const relative = '/api/public/preview/3a621438-246b-4bb2-bdae-63b25f625f10/8aae39bc620b7cf0ade9d4c4/';
for (const appOrigin of [
  'https://intelligent-ai-router.lovable.app',
  'https://id-preview--example.lovable.app',
  'https://nexus.example.com',
]) {
  const resolved = new URL(relative, appOrigin);
  assert.equal(resolved.origin, appOrigin);
  assert.equal(resolved.pathname, relative);
}

// URLs absolutas fornecidas pelo servidor continuam intactas.
assert.equal(
  new URL('https://cdn.example.com/preview', 'https://nexus.example.com').href,
  'https://cdn.example.com/preview',
);
console.log('preview same-origin: OK');

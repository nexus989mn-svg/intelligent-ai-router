import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { localPreviewResourceExists, normalizePreviewBase, previewHasStylesheet, previewHtml } from './build.mjs';

function site(js) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-preview-'));
  fs.mkdirSync(path.join(dir, 'assets'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'assets', 'app.js'), js);
  fs.writeFileSync(path.join(dir, 'assets', 'app.css'), '#root{color:red}</style>');
  fs.writeFileSync(path.join(dir, 'index.html'), '<!doctype html><html><head><link rel="stylesheet" crossorigin href="/api/public/preview/id/key/assets/app.css"><script type="module" crossorigin src="/api/public/preview/id/key/assets/app.js"></script></head><body><div id="root"></div></body></html>');
  return dir;
}

test('prévia em página única: CSS embutido, JS em base64 (nenhum trecho do código vira HTML)', () => {
  const js = 'console.log("<!--<script>x</script>-->");document.getElementById("root").textContent="OK";';
  const dir = site(js);
  try {
    previewHtml(dir);
    const html = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
    assert.doesNotMatch(html, /assets\/app\.(css|js)/);
    assert.doesNotMatch(html, /<!--<script>/);
    assert.match(html, /<style>#root\{color:red\}<\\\/style><\/style>/);
    assert.ok(html.includes(Buffer.from(js).toString('base64')));
    assert.ok(html.indexOf('<div id="root">') < html.indexOf('<script type="module">'));
    assert.match(html, /nexus-preview-error/);
    previewHtml(dir); // rodar de novo não duplica
    assert.equal(fs.readFileSync(path.join(dir, 'index.html'), 'utf8'), html);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('com mais de um arquivo JS mantém os arquivos separados', () => {
  const dir = site('import("./chunk.js")');
  try {
    fs.writeFileSync(path.join(dir, 'assets', 'chunk.js'), 'export default 1');
    previewHtml(dir);
    const html = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
    assert.match(html, /src="\/api\/public\/preview\/id\/key\/assets\/app\.js"/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('index.html quebrado é recusado', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-preview-invalid-'));
  try {
    fs.writeFileSync(path.join(dir, 'index.html'), '<div>broken</div>');
    assert.throws(() => previewHtml(dir), /index\.html inválido/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('referências da URL pública do preview apontam para os arquivos em dist-preview', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-preview-path-'));
  try {
    fs.mkdirSync(path.join(dir, 'assets'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'assets', 'index.js'), 'console.log("OK")');
    fs.writeFileSync(path.join(dir, 'assets', 'app.css'), 'body{background:url(../images/bg.png)}');
    fs.mkdirSync(path.join(dir, 'images'));
    fs.writeFileSync(path.join(dir, 'images', 'bg.png'), 'image');
    const base = '/api/public/preview/id/key/';

    assert.equal(localPreviewResourceExists(`${base}assets/index.js`, 'index.html', dir, base), true);
    assert.equal(localPreviewResourceExists('/assets/index.js', 'index.html', dir, base), true);
    assert.equal(localPreviewResourceExists('../images/bg.png', 'assets/app.css', dir, base), true);
    assert.equal(localPreviewResourceExists(`${base}assets/missing.js`, 'index.html', dir, base), false);
    assert.equal(localPreviewResourceExists('../../outside.js', 'assets/app.css', dir, base), false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('substitui BASE_URL literal em referências HTML pelo caminho da prévia', () => {
  assert.equal(
    normalizePreviewBase('<link href="${import.meta.env.BASE_URL}assets/favicon.svg">', '/api/public/preview/id/key/'),
    '<link href="/api/public/preview/id/key/assets/favicon.svg">',
  );
});

test('recusa prévia sem folha de estilos e aceita CSS inline ou stylesheet vinculada', () => {
  assert.equal(previewHasStylesheet('<html><head></head><body>sem estilo</body></html>'), false);
  assert.equal(previewHasStylesheet('<html><head><style>body{color:red}</style></head></html>'), true);
  assert.equal(previewHasStylesheet('<html><head><link rel=\"stylesheet\" href=\"/assets/app.css\"></head></html>'), true);
});

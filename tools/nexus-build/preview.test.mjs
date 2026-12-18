import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { previewHtml } from './build.mjs';

test('previewHtml preserves Vite JS/CSS asset references and injects diagnostics', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-preview-'));
  try {
    fs.mkdirSync(path.join(dir, 'assets'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'assets', 'app.js'), 'document.getElementById("root").textContent="OK";');
    fs.writeFileSync(path.join(dir, 'assets', 'app.css'), '#root{color:red}');
    const original = '<!doctype html><html><head><link rel="stylesheet" crossorigin href="/api/public/preview/id/key/assets/app.css"><script type="module" crossorigin src="/api/public/preview/id/key/assets/app.js"></script></head><body><div id="root"></div></body></html>';
    fs.writeFileSync(path.join(dir, 'index.html'), original);
    previewHtml(dir);
    const result = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
    assert.match(result, /href="\/api\/public\/preview\/id\/key\/assets\/app\.css"/);
    assert.match(result, /src="\/api\/public\/preview\/id\/key\/assets\/app\.js"/);
    assert.match(result, /nexus-preview-error/);
    assert.match(result, /memoryStorage/);
    assert.equal(fs.readFileSync(path.join(dir, 'assets', 'app.js'), 'utf8'), 'document.getElementById("root").textContent="OK";');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('previewHtml rejects missing or malformed index.html', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-preview-invalid-'));
  try {
    fs.writeFileSync(path.join(dir, 'index.html'), '<div>broken</div>');
    assert.throws(() => previewHtml(dir), /estrutura HTML incompleta/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

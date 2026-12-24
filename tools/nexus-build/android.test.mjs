import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import { appIcon, setVersion, webDirOf, writeIcons } from "./android.mjs";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "apk-"));

test("V59.8: acha a pasta pronta do projeto e gera o ícone com a inicial quando não tem", async () => {
  fs.mkdirSync(path.join(dir, "dist"), { recursive: true });
  fs.writeFileSync(path.join(dir, "dist", "index.html"), "<html><head></head><body></body></html>");
  assert.equal(webDirOf(dir), path.join(dir, "dist"));
  const icon = await appIcon(path.join(dir, "dist"), "Oficina", "#0ea5e9");
  const m = await sharp(icon).metadata();
  assert.equal(m.width, 1024);
});

test("V59.8: ícone em todos os tamanhos e versão que sobe", async () => {
  const and = path.join(dir, "android");
  fs.mkdirSync(path.join(and, "app", "src", "main", "res", "mipmap-anydpi-v26"), { recursive: true });
  fs.writeFileSync(path.join(and, "app", "build.gradle"), 'android {\n defaultConfig {\n  versionCode 1\n  versionName "1.0"\n }\n}');
  await writeIcons(and, await appIcon(path.join(dir, "dist"), "X"));
  assert.ok(!fs.existsSync(path.join(and, "app", "src", "main", "res", "mipmap-anydpi-v26")));
  assert.equal((await sharp(path.join(and, "app", "src", "main", "res", "mipmap-xxxhdpi", "ic_launcher.png")).metadata()).width, 192);
  setVersion(and, 4);
  assert.match(fs.readFileSync(path.join(and, "app", "build.gradle"), "utf8"), /versionCode 4[\s\S]*versionName "1.3"/);
});

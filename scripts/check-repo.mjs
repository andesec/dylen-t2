#!/usr/bin/env node
/**
 * Zero-dependency static repository verifier for Dylen T2.
 * Run locally via `node scripts/check-repo.mjs` (or `make check`) and in CI.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
process.chdir(repoRoot);

const errors = [];
const fail = (msg) => errors.push(msg);

function walkFiles(dir, predicate = () => true, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    if (entry.name === '.DS_Store' || entry.name === 'node_modules') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkFiles(full, predicate, out);
    else if (predicate(full)) out.push(full.split(path.sep).join('/'));
  }
  return out;
}

function stripQueryHash(raw) {
  return raw.split(/[?#]/)[0];
}

function isExternalOrDynamic(raw) {
  return /^(?:https?:|data:|blob:|mailto:|tel:|#|javascript:|\$\{)/i.test(raw);
}

function checkJsSyntax(filePath, isModule) {
  try {
    if (isModule) {
      execFileSync(process.execPath, ['--input-type=module', '--check'], {
        input: fs.readFileSync(filePath),
        stdio: ['pipe', 'pipe', 'pipe'],
      });
    } else {
      execFileSync(process.execPath, ['--check', filePath], {
        stdio: ['pipe', 'pipe', 'pipe'],
      });
    }
  } catch (err) {
    fail(`Syntax error in ${filePath}: ${err.stderr?.toString().trim() || err.message}`);
  }
}

// 1. JS/CJS/MJS syntax checks across src/, vscode/, scripts/, and vendor/pdfjs/pdf.worker.min.js
const codeFiles = [
  ...walkFiles('src', (f) => /\.(?:js|cjs|mjs)$/.test(f)),
  ...walkFiles('vscode', (f) => /\.(?:js|cjs|mjs)$/.test(f)),
  ...walkFiles('scripts', (f) => /\.(?:js|cjs|mjs)$/.test(f)),
];

const moduleHintRe = /^\s*(?:import|export)\s/m;
let jsChecked = 0;
for (const file of codeFiles) {
  const content = fs.readFileSync(file, 'utf8');
  const isModule = file.endsWith('.mjs') || (!file.endsWith('.cjs') && moduleHintRe.test(content));
  checkJsSyntax(file, isModule);
  jsChecked++;
}
if (fs.existsSync('vendor/pdfjs/pdf.worker.min.js')) {
  checkJsSyntax('vendor/pdfjs/pdf.worker.min.js', true);
  jsChecked++;
}

// 2. HTML asset path checks + inline script syntax check
const htmlFiles = fs.readdirSync('.').filter((f) => f.endsWith('.html')).sort();
const htmlAssetRefs = new Map();
let inlineScriptsChecked = 0;
let assetRefsChecked = 0;

for (const htmlFile of htmlFiles) {
  const html = fs.readFileSync(htmlFile, 'utf8');
  const refs = new Set();

  for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    const attrs = m[1];
    const body = m[2];
    const srcMatch = attrs.match(/\bsrc\s*=\s*["']([^"']+)["']/i);
    if (srcMatch) {
      const raw = srcMatch[1].trim();
      if (!isExternalOrDynamic(raw)) {
        const clean = stripQueryHash(raw);
        refs.add(clean);
        assetRefsChecked++;
        if (!fs.existsSync(clean)) fail(`Missing <script src> in ${htmlFile}: ${raw}`);
      }
      continue;
    }
    if (!body.trim() || /type\s*=\s*["']application\/ld\+json["']/i.test(attrs)) continue;
    const isMod = /type\s*=\s*["']module["']/i.test(attrs);
    try {
      execFileSync(process.execPath, isMod ? ['--input-type=module', '--check'] : ['--check'], {
        input: body,
        stdio: ['pipe', 'pipe', 'pipe'],
      });
      inlineScriptsChecked++;
    } catch (err) {
      fail(`Inline script syntax error in ${htmlFile}: ${err.stderr?.toString().trim() || err.message}`);
    }
  }

  for (const m of html.matchAll(/<(?:link|img)\b[^>]*\b(?:href|src)\s*=\s*["']([^"']+)["']/gi)) {
    const raw = m[1].trim();
    if (isExternalOrDynamic(raw)) continue;
    const clean = stripQueryHash(raw);
    if (!clean) continue;
    refs.add(clean);
    assetRefsChecked++;
    if (!fs.existsSync(clean)) fail(`Missing local asset in ${htmlFile}: ${raw}`);
  }

  htmlAssetRefs.set(htmlFile, refs);
}

// 3. Relative ES module imports & dynamic asset loaders in src/
const jsAssetRefs = new Map();
for (const file of walkFiles('src', (f) => /\.(?:js|mjs)$/.test(f))) {
  const text = fs.readFileSync(file, 'utf8');
  const dir = path.dirname(file);
  const refs = new Set();

  for (const m of text.matchAll(/\b(?:import|export)\s+(?:[\s\S]*?\s+from\s+)?['"](\.{1,2}\/[^'"]+)['"]/g)) {
    const resolved = path.normalize(path.join(dir, stripQueryHash(m[1]))).split(path.sep).join('/');
    refs.add(resolved);
    assetRefsChecked++;
    if (!fs.existsSync(resolved)) fail(`Missing static import in ${file}: ${m[1]} -> ${resolved}`);
  }

  for (const m of text.matchAll(/\bimport\(\s*['"](\.{1,2}\/[^'"]+)['"]\s*\)/g)) {
    const resolved = path.normalize(path.join(dir, stripQueryHash(m[1]))).split(path.sep).join('/');
    refs.add(resolved);
    assetRefsChecked++;
    if (!fs.existsSync(resolved)) fail(`Missing dynamic import in ${file}: ${m[1]} -> ${resolved}`);
  }

  for (const m of text.matchAll(/new URL\(\s*['"]([^'"]+)['"]\s*,\s*import\.meta\.url\s*\)/g)) {
    const raw = m[1];
    if (isExternalOrDynamic(raw)) continue;
    const resolved = path.normalize(path.join(dir, stripQueryHash(raw))).split(path.sep).join('/');
    refs.add(resolved);
    assetRefsChecked++;
    if (!fs.existsSync(resolved)) fail(`Missing import.meta.url asset in ${file}: ${raw} -> ${resolved}`);
  }

  for (const m of text.matchAll(/new URL\(\s*['"]([^'"]+)['"]\s*,\s*document\.baseURI\s*\)/g)) {
    const raw = m[1];
    if (isExternalOrDynamic(raw)) continue;
    const clean = stripQueryHash(raw);
    refs.add(clean);
    assetRefsChecked++;
    if (!fs.existsSync(clean)) fail(`Missing document.baseURI asset in ${file}: ${raw}`);
  }

  for (const m of text.matchAll(/\.src\s*=\s*['"](vendor\/[^'"]+)['"]/g)) {
    const clean = stripQueryHash(m[1]);
    refs.add(clean);
    assetRefsChecked++;
    if (!fs.existsSync(clean)) fail(`Missing lazy script asset in ${file}: ${m[1]}`);
  }

  jsAssetRefs.set(file, refs);
}

// 4. KaTeX CSS font URLs
const katexCssPath = 'vendor/katex/katex.min.css';
if (!fs.existsSync(katexCssPath)) {
  fail(`Missing ${katexCssPath}`);
} else {
  const katexCss = fs.readFileSync(katexCssPath, 'utf8');
  for (const m of katexCss.matchAll(/url\(([^)]+)\)/g)) {
    const clean = path.join('vendor/katex', stripQueryHash(m[1].replace(/["']/g, '').trim())).split(path.sep).join('/');
    assetRefsChecked++;
    if (!fs.existsSync(clean)) fail(`Missing KaTeX font referenced by katex.min.css: ${clean}`);
  }
}

// 5. Version parity: src/shared/footer.js APP_VERSION vs vscode/package.json version
const vscodePkg = JSON.parse(fs.readFileSync('vscode/package.json', 'utf8'));
const footerSrc = fs.readFileSync('src/shared/footer.js', 'utf8');
const footerMatch = footerSrc.match(/const\s+APP_VERSION\s*=\s*['"]([^'"]+)['"]/);
if (!footerMatch) {
  fail('Could not read APP_VERSION from src/shared/footer.js');
} else if (footerMatch[1] !== vscodePkg.version) {
  fail(`Version mismatch: src/shared/footer.js APP_VERSION='${footerMatch[1]}' vs vscode/package.json version='${vscodePkg.version}'`);
}

// Verify vscode/package.json icon exists inside app/ mapping
const iconAppRel = vscodePkg.icon?.startsWith('app/') ? vscodePkg.icon.slice(4) : null;
if (!iconAppRel || !fs.existsSync(iconAppRel)) {
  fail(`vscode/package.json icon missing on disk: ${vscodePkg.icon}`);
}

// 6. vscode/assets.manifest.json existence & MDV/JSV coverage
const vsManifest = JSON.parse(fs.readFileSync('vscode/assets.manifest.json', 'utf8'));
const packagedAppFiles = new Set(vsManifest.appFiles);
const packagedAppDirs = vsManifest.appDirs;

for (const rel of vsManifest.rootFiles) {
  if (!fs.existsSync(rel)) fail(`Missing vscode/assets.manifest.json rootFile: ${rel}`);
  const base = path.basename(rel);
  if (base !== 'package.json' && base !== 'README.md' && !(vscodePkg.files || []).includes(base)) {
    fail(`vscode/assets.manifest.json rootFile '${rel}' is missing from vscode/package.json "files"`);
  }
}
for (const rel of vsManifest.appFiles) {
  if (!fs.existsSync(rel)) fail(`Missing vscode/assets.manifest.json appFile: ${rel}`);
}
for (const rel of vsManifest.appDirs) {
  if (!fs.existsSync(rel) || !fs.statSync(rel).isDirectory()) {
    fail(`Missing vscode/assets.manifest.json appDir: ${rel}`);
  }
}

function isPackaged(rel) {
  const norm = rel.split(path.sep).join('/');
  if (packagedAppFiles.has(norm)) return true;
  return packagedAppDirs.some((d) => norm === d || norm.startsWith(d.replace(/\/$/, '') + '/'));
}

const vsixRequiredRefs = new Set([
  'mdv.html',
  'jsv.html',
  iconAppRel,
  ...(htmlAssetRefs.get('mdv.html') || []),
  ...(htmlAssetRefs.get('jsv.html') || []),
]);
for (const [srcFile, refs] of jsAssetRefs.entries()) {
  if (srcFile.startsWith('src/tools/mdv/') || srcFile.startsWith('src/tools/jsv/')) {
    for (const r of refs) vsixRequiredRefs.add(r);
  }
}
for (const rel of vsixRequiredRefs) {
  if (rel && !isPackaged(rel)) {
    fail(`Asset required by MDV/JSV missing from vscode/assets.manifest.json: ${rel}`);
  }
}

// 7. vendor/MANIFEST.json integrity & full coverage
const vendorManifest = JSON.parse(fs.readFileSync('vendor/MANIFEST.json', 'utf8'));
const manifestListedFiles = new Set();
let vendorHashed = 0;

for (const lib of vendorManifest.libraries) {
  for (const [rel, expectedSha] of Object.entries(lib.files)) {
    manifestListedFiles.add(rel);
    if (!fs.existsSync(rel)) {
      fail(`Missing vendor file in MANIFEST.json: ${rel}`);
      continue;
    }
    const actualSha = crypto.createHash('sha256').update(fs.readFileSync(rel)).digest('hex');
    if (actualSha !== expectedSha) {
      fail(`SHA-256 mismatch for ${rel}: expected ${expectedSha}, got ${actualSha}`);
    }
    vendorHashed++;
  }
  const licList = lib.licenseFiles || (lib.licenseFile ? [lib.licenseFile] : []);
  for (const lic of licList) {
    if (!fs.existsSync(lic)) fail(`Missing license file in vendor/MANIFEST.json: ${lic}`);
  }
}

const vendorOnDisk = walkFiles('vendor', (f) => {
  const norm = f.split(path.sep).join('/');
  return norm !== 'vendor/MANIFEST.json' && !norm.startsWith('vendor/licenses/') && norm !== 'vendor/mdv-yaml.LICENSE';
});
for (const rel of vendorOnDisk) {
  if (!manifestListedFiles.has(rel)) {
    fail(`Unlisted file in vendor/ (missing from vendor/MANIFEST.json): ${rel}`);
  }
}

// 8. Shell & Python syntax checks
try {
  execFileSync('sh', ['-n', 'vscode/package.sh'], { stdio: ['pipe', 'pipe', 'pipe'] });
} catch (err) {
  fail(`sh -n vscode/package.sh failed: ${err.stderr?.toString().trim() || err.message}`);
}
try {
  execFileSync(
    'python3',
    ['-B', '-c', "import ast, pathlib; ast.parse(pathlib.Path('scripts/dev-server.py').read_text(encoding='utf-8'), filename='scripts/dev-server.py')"],
    { stdio: ['pipe', 'pipe', 'pipe'] }
  );
} catch (err) {
  fail(`Python syntax check for scripts/dev-server.py failed: ${err.stderr?.toString().trim() || err.message}`);
}

if (errors.length > 0) {
  console.error(`Repository check failed with ${errors.length} error(s):`);
  for (const e of errors) console.error(`  - ${e}`);
  process.exit(1);
}

console.log(
  `check-repo PASSED: ${jsChecked} JS/CJS/MJS files, ${inlineScriptsChecked} inline scripts, ` +
  `${assetRefsChecked} local asset refs, ${packagedAppFiles.size} VSIX appFiles + ${packagedAppDirs.length} appDirs, ` +
  `${vendorHashed} vendor SHA-256 hashes, version ${vscodePkg.version}, package.sh & dev-server.py syntax OK.`
);

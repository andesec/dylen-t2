#!/bin/sh
set -eu

if [ "$#" -ne 1 ]; then
  printf 'Usage: sh vscode/package.sh /absolute/path/dylen-t2.vsix\n' >&2
  exit 2
fi

case "$1" in
  /*) output=$1 ;;
  *) output="$(pwd)/$1" ;;
esac

repo=$(CDPATH='' cd -- "$(dirname -- "$0")/.." && pwd)
stage=$(mktemp -d)
trap 'rm -rf "$stage"' EXIT
mkdir "$stage/app"

node - "$repo" "$stage" <<'EOF'
const fs = require('fs');
const path = require('path');

const [repo, stage] = process.argv.slice(2);
const manifest = JSON.parse(fs.readFileSync(path.join(repo, 'vscode', 'assets.manifest.json'), 'utf8'));

function copyFilePreserving(srcRel, dstBase, flatten) {
  const src = path.join(repo, srcRel);
  if (!fs.existsSync(src)) {
    throw new Error(`Missing manifest file: ${srcRel}`);
  }
  const dst = flatten ? path.join(dstBase, path.basename(srcRel)) : path.join(dstBase, srcRel);
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  fs.copyFileSync(src, dst);
}

function copyDirPreserving(srcRel, dstBase) {
  const src = path.join(repo, srcRel);
  if (!fs.existsSync(src)) {
    throw new Error(`Missing manifest directory: ${srcRel}`);
  }
  const dst = path.join(dstBase, srcRel);
  fs.cpSync(src, dst, {
    recursive: true,
    filter: (entry) => path.basename(entry) !== '.DS_Store',
  });
}

for (const rel of manifest.rootFiles) copyFilePreserving(rel, stage, true);
for (const rel of manifest.appFiles) copyFilePreserving(rel, path.join(stage, 'app'), false);
for (const rel of manifest.appDirs) copyDirPreserving(rel, path.join(stage, 'app'));
EOF

cd "$stage"
npx --yes --package @vscode/vsce@4.1.1 -- vsce package --no-dependencies --out "$output"

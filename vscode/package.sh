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
cp "$repo"/vscode/package.json "$repo"/vscode/extension.cjs "$repo"/vscode/editor-host.js "$stage"
cp "$repo/vscode/README.md" "$repo/vscode/CHANGELOG.md" "$repo/LICENSE" "$stage"

cd "$repo"
cp mdv.html jsv.html theme.css mdv-comments.css jsv.css favicon.ico favicon.png apple-touch-icon.png logo.png \
  footer.js json-repair.js json-to-markdown.js json-tree.js \
  mdv-assets.js mdv-comments.js mdv-print.js theme.js tts-engine.js THIRD_PARTY_NOTICES.md "$stage/app"
mkdir "$stage/app/vendor"
cp vendor/cm-js-bundle.js vendor/cm-md-bundle.js vendor/jsonrepair.min.js \
  vendor/jszip.min.js vendor/marked.min.js vendor/mermaid.min.js vendor/prism*.js \
  vendor/prism-tomorrow.min.css vendor/purify.min.js vendor/tailwind.min.css \
  vendor/mdv-yaml.min.js vendor/mdv-yaml.LICENSE vendor/MANIFEST.json "$stage/app/vendor"
cp -R vendor/katex vendor/licenses "$stage/app/vendor"

cd "$stage"
npx --yes --package @vscode/vsce@4.1.1 -- vsce package --no-dependencies --out "$output"

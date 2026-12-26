#!/bin/sh
# Vercel Ignored Build Step: production deploys only when the version changes.
# Exit 1 = build, exit 0 = skip.

if [ "$VERCEL_ENV" != "production" ]; then
  echo "Not a production deployment; building."
  exit 1
fi

if ! git cat-file -e "${VERCEL_GIT_PREVIOUS_SHA:-missing}:vscode/package.json" 2>/dev/null; then
  echo "Last deployed commit is not available in this clone; building."
  exit 1
fi

version_of() {
  git show "$1:vscode/package.json" | node -p "JSON.parse(require('fs').readFileSync(0, 'utf8')).version"
}

previous=$(version_of "$VERCEL_GIT_PREVIOUS_SHA")
current=$(version_of HEAD)

if [ "$previous" = "$current" ]; then
  echo "Version unchanged ($current); skipping deploy."
  exit 0
fi

echo "Version changed ($previous -> $current); building."
exit 1

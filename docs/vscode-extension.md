# VS Code Extension Packaging & Publishing

Maintainer guide for building and publishing the **Dylen T2 — MD & JSON Explorer** extension from this repository.

## Build From Source

From the repository root:

```sh
sh vscode/package.sh /absolute/path/dylen-t2.vsix
# or: make package-vscode
```

`vscode/package.sh` reads [`vscode/assets.manifest.json`](../vscode/assets.manifest.json), stages the required web viewer assets under `app/`, and builds a self-contained `.vsix` package.

Install locally via **Extensions: Install from VSIX…** in VS Code, Cursor, Windsurf, or Antigravity.

## Keeping Assets in Sync

Whenever you add, rename, or remove an asset used by `mdv.html` or `jsv.html`, update [`vscode/assets.manifest.json`](../vscode/assets.manifest.json) and verify everything with:

```sh
node scripts/check-repo.mjs
```

## Publish a Release

Pushing a version bump in [`vscode/package.json`](../vscode/package.json) (kept in sync with `APP_VERSION` in [`src/shared/footer.js`](../src/shared/footer.js)) to `main` triggers [`.github/workflows/publish-vscode.yml`](../.github/workflows/publish-vscode.yml), which checks for an existing `v<version>` tag, builds one `.vsix`, publishes it to both registries, and creates the GitHub Release using the matching version section in [`vscode/CHANGELOG.md`](../vscode/CHANGELOG.md). It can also be triggered manually via `workflow_dispatch`.

Configure publishing once:

- [Visual Studio Marketplace](https://code.visualstudio.com/api/working-with-extensions/publishing-extension) — **Trusted Publishing** policy for `andesec/dylen-t2` workflow `publish-vscode.yml` (OIDC, no PAT required)
- `OVSX_PAT` repository secret — access token for [Open VSX Registry](https://github.com/eclipse-openvsx/openvsx/wiki/Publishing-Extensions)

Manual publishing of the same `.vsix` artifact also remains available using an authorized `dylen` publisher account (`vsce publish` or Marketplace Upload UI, and `ovsx publish`).

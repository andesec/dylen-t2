# Dylen T2

Open a file directly in its Dylen editor tab.

| File | Editor |
| --- | --- |
| `.md`, `.markdown` | MD Explorer |
| `.json` | JSON Viewer with a navigable tree |

Changes use your IDE's normal save and undo controls. To switch to the source editor for a file, use **Reopen Editor With… → Text Editor**.

Use **Extensions: Install from VSIX…** to install a local package in a compatible IDE. The package includes the viewers from the same source as the website. Markdown voice playback downloads its runtime and models when needed.

## Build from source

From the repository root, run `sh vscode/package.sh /absolute/path/dylen-t2.vsix` with Node.js, npm, and access to the npm registry. To update the IDE viewers with a website release, bump the extension version and build the VSIX from the same revision.

## Publish a release

Publish the same VSIX to the [Visual Studio Marketplace](https://code.visualstudio.com/api/working-with-extensions/publishing-extension) and [Open VSX Registry](https://github.com/eclipse-openvsx/openvsx/wiki/Publishing-Extensions). Use an authorized `andesec` publisher account on each registry. Use the Marketplace **Upload extension** page for the VSIX or its authenticated CLI, and use the Open VSX CLI to publish the same artifact. An Open VSX account must accept its Publisher Agreement before publishing.

# Security & DOM Clobbering Fixture

## Sidebar

Above heading must get prefixed id `mdv-h-sidebar` instead of hijacking `#sidebar`.

<div id="mermaid-modal">Clobber modal attempt</div>
<a id="DOMPurify" name="MdvComments">Clobber global attempt</a>
<form action="https://example.invalid"><input type="text" value="should be stripped"><button>Click</button></form>
<img src="x" onerror="window.__xss_mdv=1" alt="broken">

Click **Run** on the block below — it tries to hijack the parent `mdv.html` editor and must be **ignored**:

```html
<button onclick="parent.postMessage({type:'loadContent',filename:'HIJACKED.md',text:'# HIJACKED'}, '*')">Attempt Hijack</button>
<p>Expected: parent document remains unchanged.</p>
```

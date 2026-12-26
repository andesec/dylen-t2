---
title: Dylen T2 Rich Smoke Test
author: QA Agent
version: 1.4.0
---

# 1. Overview

This document exercises Markdown rendering, KaTeX math, Mermaid diagrams, tables, task lists, runnable blocks, comments, and embedded assets. See (§2) for math and diagrams.

- [x] Disabled checked task item
- [ ] Disabled unchecked task item

| Feature | Expected | Status |
| :--- | :--- | :--- |
| DOMPurify 3.5.2 | Safe HTML | Active |
| Mermaid 13.0.0 | Scoped `nodes` render | Active |
| Comments | Validated IDs | Active |

## 2. Math & Mermaid

Inline math: $E = mc^2$ and block math:

$$
\sum_{i=1}^{n} i = \frac{n(n+1)}{2}
$$

```mermaid
flowchart LR
  A[Markdown] --> B[DOMPurify]
  B --> C[Preview]
```

## 3. Runnable HTML & Fenced Markdown

```html
<div style="font-family:sans-serif;padding:12px;">
  <p>Sandboxed runnable preview works.</p>
</div>
```

```markdown
### Editable Inner Markdown
Nested **preview** block inside `mdv.html`.
```

```
Bare fenced code block (editing must NOT emit undefined language tag).
```

## 4. Inline Image vs Fenced Image URL

![Tiny Green Dot](data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIyNCIgaGVpZ2h0PSIyNCI+PGNpcmNsZSBjeD0iMTIiIGN5PSIxMiIgcj0iMTAiIGZpbGw9IiMxMGI5ODEiLz48L3N2Zz4=)

```md
![Should Be Ignored](https://example.invalid/do-not-fetch.png)
```

<!-- mdv-comments:start -->
[
  {
    "id": "c_valid_01",
    "quote": "Markdown rendering",
    "text": "Valid embedded comment should render cleanly.",
    "createdAt": "2026-12-26T12:00:00.000Z"
  },
  {
    "id": "bad"][onclick=alert(1)]",
    "quote": "KaTeX math",
    "text": "Malformed id must be dropped by validator.",
    "createdAt": "2026-12-26T12:00:00.000Z"
  }
]
<!-- mdv-comments:end -->

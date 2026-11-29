---
'@derweili/payload-visual-editing': patch
'@derweili/payload-visual-editing-overlay': patch
---

Fix `Module not found: Can't resolve './VisualEditingAdmin.jsx'` (and `./VisualEditing.jsx`) when importing `@derweili/payload-visual-editing/client` or `@derweili/payload-visual-editing-overlay/react` from npm. The published `index.js` of both entries pointed at a `.jsx` file that wasn't in the package.

---
'@derweili/payload-visual-editing': minor
'@derweili/payload-visual-editing-core': minor
---

Encode the fields of custom blocks and inline blocks inside Lexical rich text (`BlocksFeature`). Their paths name the block by its id (`body.@<id>.title`), and each block node gets a source tag (`sourceOf(node)`) for its wrapper. In the admin, a click on a value inside a block focuses the rich text field for now. Core adds `nodeSegment` and `isNodeSegment`; `stripIndices` also drops block ids, so include/exclude patterns match `body.title`. See ADR 0002.

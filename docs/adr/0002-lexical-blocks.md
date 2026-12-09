---
status: accepted
date: 2026-12-09
---

# Lexical blocks: refs point at the field inside the block

Extends ADR 0001 §6. Checked against Payload 3.94.1 and `@payloadcms/richtext-lexical` 3.94.1.

## Context

Lexical's `BlocksFeature` lets editors insert custom blocks (`block`) and inline blocks
(`inlineBlock`) into rich text, e.g. a callout. Their data sits in `node.fields`, next to the
`children` that hold the text. Until now the encoder only visited text nodes, so nothing inside a
block was clickable in the preview.

Sanity, our reference for the editorial experience, points every value inside a Portable Text
block at the exact field (`body[_key=="a1"].title`) and addresses the block by its stable `_key`,
not by its position. A click opens that block in the Studio and focuses the field.

## Decision

### 1. The block id is a path segment: `body.@<id>.title`

Lexical gives every block and inline block a stable id (`fields.id`, an ObjectId string) when the
editor creates it. A value inside a block gets the path of the rich text field, then `@` and the
block id, then its path inside the block:

```
body.@65f1c0ffee0000000000abcd.title
body.@65f1c0ffee0000000000abcd.items.0.label
body.@65f1c0ffee0000000000abcd.text.@65f1c0ffee0000000000beef.title   (nested rich text)
```

The `@` keeps the segment apart from field names and from array indices (a segment of digits only
is an index; an id could be digits only). Core has `nodeSegment(id)` and `isNodeSegment(segment)`.
An id that isn't a plain word (letters, digits, `_`, `-`) gets no segment.

Rejected:
- **A separate `node` key in the ref.** It would change the wire format, the overlay's
  `data-pve-*` attributes and the `?field=` deep link. A path segment travels through all of them
  unchanged, the same way Sanity puts the key into the path.
- **The node position** (`root.children.3`). It changes as soon as an editor adds a paragraph
  above the block, and it doesn't say which block is meant.
- **The ref of the rich text field for everything in the block** (the ADR 0001 §6 rule). Simpler,
  but every later step would need new refs anyway. The admin falls back to that behaviour instead
  (section 5).

### 2. Block fields are walked like the fields of a `blocks` field

The fields of a block come from Lexical itself: the sanitized editor config of the rich text field
has a map `features.getSubFields` from node type to a function that returns the block's fields.
Lexical's own `afterRead` uses the same map. The encoder flattens those fields and reuses the walk
for groups, arrays and blocks, so text, nested rich text, source tags and locales work the same as
everywhere else. The lookup lives in `hooks.ts` and is passed to the walk like `resolveBlock`, so
the walk itself stays free of Lexical internals.

`id`, `blockType` and `blockName` are never encoded (ADR 0001 §5): `id` by name, the other two
because they aren't fields of the block.

A block without a usable id (e.g. Lexical JSON written through the API without ids) is left as it
is: no path can point at it.

### 3. The block node gets a source tag

Each block node is replaced by a tagged copy (`withSource`) with the path of the block
(`body.@<id>`). A JSX converter can put it on the block's wrapper,
`<aside {...fieldAttrs(sourceOf(node))}>`, so the whole block is clickable. The overlay picks the
innermost target, so a click on the block's title still focuses the title.

### 4. Include and exclude

Node segments are dropped before matching, like array indices: `body.@<id>.title` is matched as
`body.title`. The text of the rich text field itself is matched as `body`, as before; the fields of
its blocks are matched by their own paths, as the fields of a group are. To skip a rich text field
and everything in its blocks, exclude `body.**`.

### 5. Admin: focus the rich text field for now

Until the admin can open a block, a path with a node segment focuses the rich text field: the path
is cut at the first node segment (`body.@<id>.title` → `body`). That is the behaviour of ADR 0001
§6, so nothing gets worse. Opening the block (or the inline block's drawer) and focusing the field
inside it is the next step and needs the Lexical admin markup.

## Out of scope

- Focusing a paragraph or other text node: Lexical stores no ids for them, and positions aren't
  stable (see the rejected option above).
- The `fields` of link and upload nodes.
- Changing content from the preview (reorder, insert, remove), as Sanity's overlays can.

## Consequences

- Refs inside blocks are about 26 characters longer, so their hidden suffix grows accordingly.
- The encoder depends on `editorConfig.features.getSubFields` of `@payloadcms/richtext-lexical`.
  The integration test runs a real Lexical editor with `BlocksFeature`, so a change there fails a
  test.

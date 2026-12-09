/**
 * Walks a document alongside its `flattenedFields` and appends a stega ref to every text value.
 * Fields that can't carry stega text (uploads, relationships, numbers, dates, selects, …, and text
 * left unencoded: excluded or URL/date-like) get a source tag instead (core `source.ts`): populated
 * documents are replaced by a tagged copy, other values are recorded on their parent.
 *
 * `flattenedFields` already drops unnamed tabs, rows and collapsibles (they don't nest data);
 * named tabs appear as `type: 'tab'`. So the walk only follows data nesting: groups, named tabs,
 * arrays, blocks and the blocks inside Lexical rich text (ADR 0002). Mutates `data` in place, like
 * Payload's own afterRead hooks.
 */
import {
  appendPath,
  encodeRef,
  hasStega,
  nodeSegment,
  setFieldSource,
  stegaEncode,
  withSource,
  type SourceLocation,
} from '@derweili/payload-visual-editing-core'
import type { FlattenedBlock, FlattenedField } from 'payload'

export type EncodeTarget = { collection: string; id: string | number } | { global: string }

export interface EncodeDocumentArgs {
  fields: FlattenedField[]
  data: Record<string, unknown>
  target: EncodeTarget
  /** `req.locale`: a locale code, "all", or undefined without localization. */
  locale: string | undefined
  /** Locale codes of the config, or null without localization. */
  locales: string[] | null
  skip: 'auto' | boolean
  /** Whether a data path should get a ref (include/exclude). */
  shouldEncodePath: (path: string) => boolean
  /** Resolves blocks referenced by slug (`config.blocks`). */
  resolveBlock: (slug: string) => FlattenedBlock | undefined
  /** The fields of a Lexical block node inside the rich text `field` (BlocksFeature). */
  resolveLexicalBlock: (field: FlattenedField, node: Record<string, unknown>) => FlattenedField[] | undefined
}

type Walk = Omit<EncodeDocumentArgs, 'fields' | 'data'>

const isRecord = (value: unknown): value is Record<string, any> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const isLocalized = (field: FlattenedField) => 'localized' in field && field.localized === true

export function encodeDocument({ fields, data, ...walk }: EncodeDocumentArgs): void {
  encodeFields(walk, fields, data, '', undefined)
}

function encodeFields(
  walk: Walk,
  fields: FlattenedField[],
  data: Record<string, any>,
  basePath: string,
  /** Set once the value is known to belong to one locale. */
  valueLocale: string | undefined,
): void {
  for (const field of fields) {
    // IDs (document, array row, block) are identifiers, never content
    if (field.name === 'id') continue
    if ('virtual' in field && field.virtual) continue
    if (!(field.name in data)) continue

    const path = appendPath(basePath, field.name)
    const value = data[field.name]

    // locale "all": the outermost localized field holds { de: …, en: … }
    if (walk.locale === 'all' && valueLocale === undefined && isLocalized(field)) {
      if (isRecord(value) && walk.locales) {
        for (const code of walk.locales) {
          if (code in value) value[code] = encodeValue(walk, field, value[code], path, code)
        }
      }
      continue
    }

    const locale =
      valueLocale ?? (isLocalized(field) && walk.locale !== 'all' ? walk.locale : undefined)
    const encoded = encodeValue(walk, field, value, path, locale)
    data[field.name] = encoded
    tagSource(walk, field, data, encoded, path, locale)
  }
}

/** Data-nesting fields: their content is tagged or encoded field by field. */
const CONTAINERS = new Set(['group', 'tab', 'array', 'blocks'])

/** Gives a value without stega text a source tag (see the module comment). */
function tagSource(
  walk: Walk,
  field: FlattenedField,
  parent: Record<string, any>,
  value: unknown,
  path: string,
  locale: string | undefined,
): void {
  if (value === null || value === undefined || CONTAINERS.has(field.type) || field.type === 'richText') return
  if (typeof value === 'string' && hasStega(value)) return
  const source = location(walk, path, locale)
  if (field.type === 'upload' || field.type === 'relationship') {
    // Populated documents (objects) carry the tag themselves, so it survives mapping them
    if (Array.isArray(value)) {
      parent[field.name] = value.map((item) => (isRecord(item) ? withSource(item, source) : item))
    } else if (isRecord(value)) {
      parent[field.name] = withSource(value, source)
    }
  }
  setFieldSource(parent, field.name, source)
}

function encodeValue(
  walk: Walk,
  field: FlattenedField,
  value: unknown,
  path: string,
  locale: string | undefined,
): unknown {
  if (value === null || value === undefined) return value

  switch (field.type) {
    case 'text':
    case 'textarea': {
      if (typeof value !== 'string' || !walk.shouldEncodePath(path)) return value
      return stegaEncode(value, ref(walk, path, locale), { skip: walk.skip })
    }
    case 'richText': {
      if (isRecord(value) && isRecord(value.root)) encodeLexical(walk, field, value.root, path, locale)
      return value
    }
    case 'group':
    case 'tab': {
      if (isRecord(value)) encodeFields(walk, field.flattenedFields, value, path, locale)
      return value
    }
    case 'array': {
      if (Array.isArray(value)) {
        value.forEach((row, index) => {
          if (isRecord(row)) encodeFields(walk, field.flattenedFields, row, appendPath(path, index), locale)
        })
      }
      return value
    }
    case 'blocks': {
      if (Array.isArray(value)) {
        value.forEach((row, index) => {
          if (!isRecord(row) || typeof row.blockType !== 'string') return
          const block = findBlock(walk, field.blockReferences ?? field.blocks, row.blockType)
          if (block) encodeFields(walk, block.flattenedFields, row, appendPath(path, index), locale)
        })
      }
      return value
    }
    default:
      // relationship/upload: a populated document is encoded by its own collection's hook.
      // number, date, select, email, json, code, point, checkbox, join: not text content.
      return value
  }
}

function findBlock(walk: Walk, blocks: (FlattenedBlock | string)[], slug: string) {
  for (const block of blocks) {
    if (typeof block === 'string') {
      if (block === slug) return walk.resolveBlock(slug)
    } else if (block.slug === slug) {
      return block
    }
  }
  return undefined
}

function location(walk: Walk, path: string, locale: string | undefined): SourceLocation {
  return { ...walk.target, path, ...(locale ? { locale } : {}) } as SourceLocation
}

function ref(walk: Walk, path: string, locale: string | undefined) {
  return encodeRef(location(walk, path, locale))
}

/** Lexical nodes whose `fields` hold the data of a block (BlocksFeature). */
const BLOCK_NODES = new Set(['block', 'inlineBlock'])

/**
 * Encodes a Lexical node tree (ADR 0001 §6, ADR 0002):
 * - text nodes get the ref of the rich text field itself (`body`)
 * - block and inline block nodes: their fields are walked with the block id in the path
 *   (`body.@<id>.title`), and the node is replaced by a copy tagged with the block's path
 * The fields of link and upload nodes stay as they are.
 */
function encodeLexical(
  walk: Walk,
  field: FlattenedField,
  node: Record<string, any>,
  path: string,
  locale: string | undefined,
): void {
  if (node.type === 'text' && typeof node.text === 'string' && walk.shouldEncodePath(path)) {
    node.text = stegaEncode(node.text, ref(walk, path, locale), { skip: walk.skip })
  }
  if (!Array.isArray(node.children)) return
  node.children = node.children.map((child: unknown) => {
    if (!isRecord(child)) return child
    if (BLOCK_NODES.has(child.type)) return encodeLexicalBlock(walk, field, child, path, locale)
    encodeLexical(walk, field, child, path, locale)
    return child
  })
}

function encodeLexicalBlock(
  walk: Walk,
  field: FlattenedField,
  node: Record<string, any>,
  path: string,
  locale: string | undefined,
): Record<string, any> {
  const segment = isRecord(node.fields) ? nodeSegment(node.fields.id) : null
  const blockFields = segment ? walk.resolveLexicalBlock(field, node) : undefined
  // Without an id no path can point at the block (e.g. JSON written without ids)
  if (!segment || !blockFields) return node
  const blockPath = appendPath(path, segment)
  encodeFields(walk, blockFields, node.fields, blockPath, locale)
  return withSource(node, location(walk, blockPath, locale))
}

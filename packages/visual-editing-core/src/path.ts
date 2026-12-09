/**
 * Data paths: dot-separated field names with numeric array indices, e.g. "team.2.name".
 *
 * Named tabs and groups appear in the path; unnamed tabs, collapsibles and rows don't
 * (they don't nest data). A segment made only of digits is always an array index.
 *
 * Inside a Lexical rich text field, `@<id>` names a block node by its id (ADR 0002):
 * "body.@65f1c0ffee0000000000abcd.title".
 */

export type PathSegment = string | number

const INDEX_PATTERN = /^(0|[1-9]\d*)$/

function assertSegment(segment: PathSegment): void {
  if (typeof segment === 'number') {
    if (!Number.isSafeInteger(segment) || segment < 0) {
      throw new TypeError(`Invalid array index in path: ${segment}`)
    }
    return
  }
  if (segment.length === 0 || segment.includes('.')) {
    throw new TypeError(`Invalid path segment: "${segment}"`)
  }
}

/** "team.2.name" → ["team", 2, "name"]. Throws on empty segments. An empty path is []. */
export function parsePath(path: string): PathSegment[] {
  if (path === '') return []
  return path.split('.').map((segment) => {
    if (segment === '') throw new TypeError(`Invalid path: "${path}"`)
    return INDEX_PATTERN.test(segment) ? Number(segment) : segment
  })
}

/** ["team", 2, "name"] → "team.2.name". */
export function formatPath(segments: readonly PathSegment[]): string {
  segments.forEach(assertSegment)
  return segments.join('.')
}

/** Appends segments to a path: appendPath("team", 2, "name") → "team.2.name". */
export function appendPath(base: string, ...segments: PathSegment[]): string {
  return formatPath([...parsePath(base), ...segments])
}

/**
 * Drops array indices and Lexical node segments: "team.2.name" → "team.name",
 * "body.@65f1….title" → "body.title" (the schema-level path).
 */
export function stripIndices(path: string): string {
  return parsePath(path)
    .filter((segment) => typeof segment === 'string' && !isNodeSegment(segment))
    .join('.')
}

/** True when the segment is an array index. */
export function isIndexSegment(segment: PathSegment): segment is number {
  return typeof segment === 'number'
}

const NODE_PREFIX = '@'
const NODE_ID_PATTERN = /^[\w-]+$/

/** The path segment of a Lexical block node: "@65f1…". null for ids that can't be one. */
export function nodeSegment(id: unknown): string | null {
  return typeof id === 'string' && NODE_ID_PATTERN.test(id) ? NODE_PREFIX + id : null
}

/** True when the segment names a Lexical block node ("@65f1…"). */
export function isNodeSegment(segment: PathSegment): boolean {
  return typeof segment === 'string' && segment.startsWith(NODE_PREFIX)
}

/**
 * Checks what npm would ship: builds and packs the three packages, installs the tarballs into an
 * empty project, then, for each package as installed (its `publishConfig` applied):
 * - every file that `exports` (and `main`/`types`) points at is in the package,
 * - every relative import in every shipped .js and .d.ts file resolves to a shipped file,
 * - every package import in them is a `dependency` or `peerDependency` (or a Node built-in),
 * - every entry point imports in Node, unless it needs a peer this project doesn't install
 *   (`/client` needs Next and the Payload admin), and passes a few behaviour checks,
 * - every entry point type-checks with `nodenext`.
 * Entry points come from `exports`, so a new one is checked without changes here.
 * Catches missing files, wrong `publishConfig` exports, unresolved `workspace:` versions, imports of
 * dev-only packages and ESM import paths that don't match the emitted files (no extension, or `.jsx`
 * from a `.tsx` source: SWC rewrites `./x.tsx` to `./x.jsx` but emits `x.js`).
 * Run: `pnpm pack:check` (in this package).
 */
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { builtinModules } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const packages = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const names = ['visual-editing-core', 'payload-visual-editing', 'visual-editing-overlay']
// Peers installed into the consumer; the others (payload, next, @payloadcms/ui) are left out
const installedPeers = ['react@19']
const work = mkdtempSync(join(tmpdir(), 'pve-pack-'))
const tarballs = join(work, 'tgz')
const consumer = join(work, 'consumer')
const run = (cmd, args, cwd) => execFileSync(cmd, args, { cwd, stdio: 'inherit' })
const readJson = (file) => JSON.parse(readFileSync(file, 'utf8'))

/** `@scope/name/sub` → `@scope/name`, `name/sub` → `name` */
const packageOf = (specifier) => specifier.split('/').slice(0, specifier.startsWith('@') ? 2 : 1).join('/')

/** All file paths an `exports` value points at (a string or nested condition objects). */
const targetsOf = (value) =>
  typeof value === 'string' ? [value] : Object.values(value ?? {}).flatMap((inner) => targetsOf(inner))

/** Every import specifier in the package's shipped .js and .d.ts files, with the file it's in. */
function importsIn(root) {
  const found = []
  for (const file of readdirSync(root, { recursive: true })) {
    if (file.startsWith('node_modules') || !/\.(js|d\.ts)$/.test(file)) continue
    const source = readFileSync(join(root, file), 'utf8')
    for (const [, specifier] of source.matchAll(/(?:from|import)\s*\(?\s*['"]([^'"\s]+)['"]/g)) {
      found.push({ file, specifier })
    }
  }
  return found
}

/** Problems with one installed package: missing entry files, unresolved or undeclared imports. */
function checkPackage(root) {
  const manifest = readJson(join(root, 'package.json'))
  const errors = []

  const entryFiles = [manifest.main, manifest.types, manifest.module, ...targetsOf(manifest.exports)].filter(Boolean)
  for (const target of new Set(entryFiles)) {
    if (!existsSync(join(root, target))) errors.push(`package.json points at missing ${target}`)
  }

  const declared = new Set([manifest.name, ...Object.keys(manifest.dependencies ?? {}), ...Object.keys(manifest.peerDependencies ?? {})])
  for (const { file, specifier } of importsIn(root)) {
    const isDeclaration = file.endsWith('.d.ts')
    if (specifier.startsWith('.')) {
      // A .js file must name the .js file itself (Node and bundlers resolve it as written); a .d.ts
      // file may write `./x.ts` or `./x.js`, TypeScript reads `./x.d.ts` for both
      const target = isDeclaration ? specifier.replace(/\.(ts|js)$/, '.d.ts') : specifier
      const ok = (isDeclaration ? target.endsWith('.d.ts') : target.endsWith('.js')) && existsSync(join(root, dirname(file), target))
      if (!ok) errors.push(`${file}: '${specifier}' doesn't resolve to a shipped file`)
    } else if (!specifier.startsWith('node:') && !builtinModules.includes(specifier)) {
      if (!declared.has(packageOf(specifier))) errors.push(`${file}: '${specifier}' is not in dependencies or peerDependencies`)
    }
  }
  return { manifest, errors }
}

try {
  for (const name of names) {
    run('pnpm', ['run', 'build'], join(packages, name))
    run('pnpm', ['pack', '--pack-destination', tarballs], join(packages, name))
  }

  run('mkdir', ['-p', consumer])
  writeFileSync(join(consumer, 'package.json'), JSON.stringify({ name: 'consumer', private: true, type: 'module' }))
  const files = readdirSync(tarballs).map((file) => join(tarballs, file))
  run('npm', ['install', '--no-audit', '--no-fund', '--legacy-peer-deps', ...installedPeers, ...files], consumer)

  const checked = names.map((name) => {
    const packageName = readJson(join(packages, name, 'package.json')).name
    return checkPackage(join(consumer, 'node_modules', packageName))
  })
  const errors = checked.flatMap(({ manifest, errors }) => errors.map((error) => `${manifest.name}: ${error}`))
  if (errors.length > 0) throw new Error(`pack check:\n${errors.join('\n')}`)
  console.log('pack check: entry files, relative imports and dependencies ok')

  // `@derweili/payload-visual-editing/client` etc., with the peers its package declares
  const entries = checked.flatMap(({ manifest }) =>
    Object.keys(manifest.exports ?? { '.': manifest.main }).map((key) => ({
      specifier: key === '.' ? manifest.name : `${manifest.name}${key.slice(1)}`,
      peers: Object.keys(manifest.peerDependencies ?? {}),
    })),
  )
  const installed = installedPeers.map((peer) => peer.replace(/(?<=.)@.*$/, ''))

  writeFileSync(
    join(consumer, 'check.mjs'),
    `
const entries = ${JSON.stringify(entries)}
const installed = ${JSON.stringify(installed)}
const loaded = {}
for (const { specifier, peers } of entries) {
  try {
    loaded[specifier] = await import(specifier)
  } catch (error) {
    // Only a declared peer that this project doesn't install may stop an entry from loading
    const missing = error.code === 'ERR_MODULE_NOT_FOUND' && /Cannot find package '([^']+)'/.exec(error.message)?.[1]
    if (!missing || !peers.includes(missing) || installed.includes(missing)) throw error
    console.log('pack check: ' + specifier + ' not imported, needs the peer ' + missing)
  }
}

const core = loaded['@derweili/payload-visual-editing-core']
const vanilla = loaded['@derweili/payload-visual-editing-overlay/vanilla']
const react = loaded['@derweili/payload-visual-editing-overlay/react']
const server = loaded['@derweili/payload-visual-editing/server']
const encoded = core.stegaEncode('Hallo', core.encodeRef({ collection: 'pages', id: 1, path: 'title' }))
if (core.decodeRef(core.stegaDecode(encoded))?.path !== 'title') throw new Error('stega roundtrip failed')
if (vanilla.stegaClean(encoded) !== 'Hallo') throw new Error('stegaClean failed')
if (typeof server.visualEditingPlugin !== 'function') throw new Error('server entry incomplete')
if (typeof react.VisualEditing !== 'function') throw new Error('react entry incomplete')
console.log('pack check: imports ok')
`,
  )
  run('node', ['check.mjs'], consumer)

  writeFileSync(
    join(consumer, 'tsconfig.json'),
    JSON.stringify({
      compilerOptions: { module: 'nodenext', moduleResolution: 'nodenext', strict: true, noEmit: true, lib: ['ES2022', 'DOM'], types: [] },
      files: ['check.ts'],
    }),
  )
  writeFileSync(
    join(consumer, 'check.ts'),
    `
${entries.map(({ specifier }, index) => `import type * as entry${index} from '${specifier}'`).join('\n')}
export type Entries = [${entries.map((_, index) => `typeof entry${index}`).join(', ')}]

import { encodeRef, stegaEncode, type SourceLocation } from '@derweili/payload-visual-editing-core'
import { fieldAttrs, stegaClean } from '@derweili/payload-visual-editing-overlay/vanilla'
import { type VisualEditingProps } from '@derweili/payload-visual-editing-overlay/react'
const source: SourceLocation = { collection: 'pages', id: 1, path: 'title' }
export const text: string = stegaClean(stegaEncode('Hallo', encodeRef(source)))
export const attrs: Record<string, string> = fieldAttrs(source)
export const props: VisualEditingProps = { label: 'Edit' }
`,
  )
  // Declarations may name peers this project doesn't install (`payload`); only those errors pass
  const missingPeers = new Set(entries.flatMap(({ peers }) => peers).filter((peer) => !installed.includes(peer)))
  let output = ''
  try {
    execFileSync('pnpm', ['exec', 'tsc', '-p', consumer], { cwd: resolve(packages, 'visual-editing-dev'), encoding: 'utf8', stdio: 'pipe' })
  } catch (error) {
    output = `${error.stdout ?? ''}${error.stderr ?? ''}` || String(error)
  }
  const errorLines = output.split('\n').filter((line) => /error TS\d+/.test(line))
  const typeErrors = errorLines.filter((line) => {
    const missing = /error TS2307: Cannot find module '([^']+)'/.exec(line)?.[1]
    return !(missing && missingPeers.has(packageOf(missing)))
  })
  // tsc failed without reporting type errors (crash, bad config): fail with its output
  if (output && errorLines.length === 0) throw new Error(`pack check: tsc failed:\n${output}`)
  if (typeErrors.length > 0) throw new Error(`pack check: type errors:\n${typeErrors.join('\n')}`)
  console.log('pack check: types ok')
} finally {
  rmSync(work, { recursive: true, force: true })
}

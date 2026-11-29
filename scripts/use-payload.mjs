#!/usr/bin/env node
// Points the workspace at another Payload release, to test the packages against an upcoming major
// (Payload 4) with the same test app and tests. See docs/adr/0002-testing-payload-majors.md.
//
//   node scripts/use-payload.mjs beta            # npm dist-tag: beta, canary, latest, ...
//   node scripts/use-payload.mjs 4.0.0-beta.12   # or an exact version
//   node scripts/use-payload.mjs beta --no-install
//   node scripts/use-payload.mjs beta --with-apps # also apps/* (the demo, which isn't migrated to 4)
//   node scripts/use-payload.mjs --restore         # back to the committed versions
//
// Rewrites the dependency/devDependency pins of `payload` and `@payloadcms/*` (and React, when
// @payloadcms/ui needs a newer one) in packages/*, then runs `pnpm install --no-frozen-lockfile` and
// regenerates the test app's import map. Peer ranges are left alone.
//
// The demo (apps/demo) stays on its pinned Payload unless --with-apps is passed. It then no longer
// type-checks against the plugin's source (two Payload majors in one program): run `pnpm typecheck`
// without it, `--filter '!@derweili/payload-visual-editing-demo'`.
//
// In GitHub Actions, the resolved versions go to the step outputs (`payload-version`,
// `react-version`) and the job summary.
//
// Never commit the result. `--restore` checks out the files the swap writes (the lockfile, the
// package.json files under packages/ and apps/, the test app's import map) and reinstalls. So that
// it can't throw away your own edits, the swap refuses to start while those files have uncommitted
// changes.
import { execFileSync } from 'node:child_process'
import { appendFileSync, existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'

const root = new URL('..', import.meta.url).pathname
const run = (cmd, args) => execFileSync(cmd, args, { cwd: root, stdio: 'inherit' })
const workspaceDirs = (parents) =>
  parents.flatMap((parent) => readdirSync(join(root, parent)).map((dir) => join(root, parent, dir)))

/** Every file the swap may write, relative to the root. */
const swapFiles = [
  'pnpm-lock.yaml',
  ...workspaceDirs(['packages', 'apps'])
    .map((dir) => join(dir, 'package.json'))
    .filter((file) => existsSync(file))
    .map((file) => relative(root, file)),
  'packages/visual-editing-dev/src/app/(payload)/admin/importMap.js',
]

const args = process.argv.slice(2)
const flags = args.filter((arg) => arg.startsWith('--'))
const [target] = args.filter((arg) => !arg.startsWith('--'))

if (flags.includes('--restore')) {
  run('git', ['checkout', '--', ...swapFiles])
  run('pnpm', ['install', '--frozen-lockfile'])
  process.exit(0)
}

if (!target) {
  console.error('usage: node scripts/use-payload.mjs <dist-tag|version> [--no-install] [--with-apps]')
  console.error('       node scripts/use-payload.mjs --restore')
  process.exit(1)
}

const dirty = execFileSync('git', ['status', '--porcelain', '--', ...swapFiles], { cwd: root, encoding: 'utf8' }).trim()
if (dirty) {
  console.error(
    `These files have uncommitted changes, which --restore would throw away:\n${dirty}\n` +
      'Commit or stash them first (a previous swap is undone with --restore).',
  )
  process.exit(1)
}

const npmView = (spec, field) => {
  const out = execFileSync('npm', ['view', spec, field, '--json'], { encoding: 'utf8' }).trim()
  return out ? JSON.parse(out) : null
}
/** `npm view` returns an array when a range matches several versions: take the newest. */
const newest = (value) => (Array.isArray(value) ? value.at(-1) : value)

const payloadVersion = newest(npmView(`payload@${target}`, 'version'))
if (!payloadVersion) {
  console.error(`payload@${target} is not published`)
  process.exit(1)
}
console.log(`payload@${target} -> ${payloadVersion}`)

// React: @payloadcms/ui's peer range decides whether React has to move too
const uiPeers = npmView(`@payloadcms/ui@${payloadVersion}`, 'peerDependencies') ?? {}
const reactRange = uiPeers.react
const reactVersion = reactRange ? newest(npmView(`react@${reactRange}`, 'version')) : null
console.log(`@payloadcms/ui needs react ${reactRange ?? '(any)'} -> ${reactVersion ?? 'unchanged'}`)

const versionCache = new Map()
const resolveScoped = (name) => {
  if (!versionCache.has(name)) {
    let version = null
    try {
      version = newest(npmView(`${name}@${payloadVersion}`, 'version'))
    } catch {
      // Not published for this release (a package that was renamed or dropped)
    }
    versionCache.set(name, version)
  }
  return versionCache.get(name)
}

const packageDirs = workspaceDirs(flags.includes('--with-apps') ? ['packages', 'apps'] : ['packages'])
const missing = []
for (const dir of packageDirs) {
  const file = join(dir, 'package.json')
  if (!existsSync(file)) continue
  const pkg = JSON.parse(readFileSync(file, 'utf8'))
  const changes = []
  for (const field of ['dependencies', 'devDependencies']) {
    const deps = pkg[field]
    if (!deps) continue
    for (const [name, current] of Object.entries(deps)) {
      let next = null
      if (name === 'payload') next = payloadVersion
      else if (name.startsWith('@payloadcms/')) {
        next = resolveScoped(name)
        if (!next) {
          missing.push(name)
          console.warn(`  ! ${name}@${payloadVersion} is not published; left at ${current}`)
          continue
        }
      } else if ((name === 'react' || name === 'react-dom') && reactVersion) next = reactVersion
      if (next && next !== current) {
        deps[name] = next
        changes.push(`${name} ${current} -> ${next}`)
      }
    }
  }
  if (changes.length) {
    writeFileSync(file, `${JSON.stringify(pkg, null, 2)}\n`)
    console.log(`${pkg.name}:\n  ${changes.join('\n  ')}`)
  }
}

if (process.env.GITHUB_OUTPUT) {
  appendFileSync(process.env.GITHUB_OUTPUT, `payload-version=${payloadVersion}\nreact-version=${reactVersion ?? ''}\n`)
}
if (process.env.GITHUB_STEP_SUMMARY) {
  const lines = [
    `### Payload \`${target}\` → \`${payloadVersion}\``,
    '',
    `- React: ${reactVersion ? `\`${reactVersion}\` (@payloadcms/ui needs \`${reactRange}\`)` : 'unchanged'}`,
    ...(missing.length ? [`- Not published for this release, left as pinned: ${missing.map((m) => `\`${m}\``).join(', ')}`] : []),
    '',
  ]
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${lines.join('\n')}\n`)
}

if (!flags.includes('--no-install')) {
  run('pnpm', ['install', '--no-frozen-lockfile'])
  // The test app's import map lists Payload's own admin components, whose paths change between
  // releases (`@payloadcms/next/rsc#CollectionCards` in 3 is `@payloadcms/ui/rsc#…` in 4)
  run('pnpm', ['--filter', '@derweili/payload-visual-editing-dev', 'generate:importmap'])
}

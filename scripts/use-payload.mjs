#!/usr/bin/env node
// Points the published packages and the test app at another Payload release, to test compatibility
// with an upcoming major (Payload 4) without forking the test app.
//
//   node scripts/use-payload.mjs beta            # npm dist-tag: beta, canary, latest, ...
//   node scripts/use-payload.mjs 4.0.0-beta.12   # or an exact version
//   node scripts/use-payload.mjs beta --no-install
//
// Rewrites the devDependency/dependency pins of `payload` and `@payloadcms/*` (and React, when the
// target needs a newer one) in packages/* and apps/*, then runs `pnpm install --no-frozen-lockfile`.
// The demo app is included: it type-checks against the plugin's source, so it can't stay on another
// major than the plugin's dev dependencies. Peer ranges are left alone.
// The changes are meant for a throwaway checkout or a CI job: revert with `git checkout -- .`.
import { execFileSync } from 'node:child_process'
import { readdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'

const [target, ...flags] = process.argv.slice(2)
if (!target) {
  console.error('usage: node scripts/use-payload.mjs <dist-tag|version> [--no-install]')
  process.exit(1)
}

const npmView = (spec, field) =>
  JSON.parse(execFileSync('npm', ['view', spec, field, '--json'], { encoding: 'utf8' }) || 'null')

const root = new URL('..', import.meta.url).pathname
const payloadVersion = npmView(`payload@${target}`, 'version')
console.log(`payload@${target} -> ${payloadVersion}`)

// React: @payloadcms/ui's peer range decides whether React has to move too.
const uiPeers = npmView(`@payloadcms/ui@${payloadVersion}`, 'peerDependencies') ?? {}
const reactRange = uiPeers.react
const reactVersion = reactRange ? npmView(`react@${reactRange}`, 'version') : null
const latestReact = Array.isArray(reactVersion) ? reactVersion.at(-1) : reactVersion
console.log(`@payloadcms/ui needs react ${reactRange ?? '(any)'} -> ${latestReact ?? 'unchanged'}`)

const versionCache = new Map()
const resolveScoped = (name) => {
  if (!versionCache.has(name)) {
    let version = null
    try {
      version = npmView(`${name}@${payloadVersion}`, 'version')
    } catch {
      // Not published for this release (a package that was renamed or dropped)
    }
    versionCache.set(name, version)
  }
  return versionCache.get(name)
}

const packageDirs = ['packages', 'apps'].flatMap((parent) =>
  readdirSync(join(root, parent)).map((dir) => join(root, parent, dir)),
)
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
          console.warn(`  ! ${name}@${payloadVersion} is not published; left at ${current}`)
          continue
        }
      } else if ((name === 'react' || name === 'react-dom') && latestReact) next = latestReact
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

if (!flags.includes('--no-install')) {
  execFileSync('pnpm', ['install', '--no-frozen-lockfile'], { cwd: root, stdio: 'inherit' })
  // The test app's import map lists Payload's own admin components, whose paths change between
  // releases (`@payloadcms/next/rsc#CollectionCards` in 3 is `@payloadcms/ui/rsc#…` in 4)
  execFileSync('pnpm', ['--filter', '@derweili/payload-visual-editing-dev', 'generate:importmap'], {
    cwd: root,
    stdio: 'inherit',
  })
}

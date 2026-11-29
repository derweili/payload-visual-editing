# @derweili/payload-visual-editing-dev

A small Next + Payload site for developing the visual editing packages and running their e2e tests.
Private; it is never published.

- **Schema** (`src/payload.config.ts`): every field shape the plugin supports. That covers named and
  unnamed tabs, nested arrays, groups, collapsible + row, blocks, localized fields, Lexical, an
  upload, a number, a relationship and a localized global. Live Preview is on for the page and the
  global.
- **Database:** an in-memory D1 from Miniflare (`src/db.ts`). Every start begins empty and is seeded
  in `onInit` (`src/seed.ts`, which also holds the test login).
- **Page** (`src/app/(frontend)/page.tsx`): renders every field. In Draft Mode the text is encoded,
  images and numbers carry source tags, and the overlay is mounted.

## Use

```sh
pnpm --filter @derweili/payload-visual-editing-dev dev       # http://localhost:3100
pnpm --filter @derweili/payload-visual-editing-dev test:e2e  # starts the app, or reuses a running one
pnpm test:e2e                                                 # the same, from the repo root
pnpm --filter @derweili/payload-visual-editing-dev pack:check # build, pack, install, import, type-check
```

Log in at `/admin` with the user from `src/seed.ts`. Open `/next/preview?path=/` for the page in
Draft Mode. Run `generate:importmap` after changing admin components.

## e2e tests (`e2e/`)

- Published HTML has no encoded characters and no `data-pve-` attributes. A counter-check shows
  that the Draft Mode HTML does have them, so this test can actually fail.
- Standalone: the edit button opens the field in a new tab. Covered: a text field, a field in an
  unnamed tab, a field in a named tab, a nested array row, a nested group, a collapsible + row, a
  block, Lexical, a number, an upload, an English value, the global, and a populated relationship
  (opens the related document).
- Live Preview: the same tab focuses the field. Covered: an array row, a tab switch, an upload,
  another document, and the global.

## Pack check (`scripts/pack-check.mjs`)

Checks what npm would ship. It builds and packs the three packages, installs the tarballs into an
empty project, imports every entry point in Node, and type-checks them with `nodenext`. This
catches missing files, wrong `publishConfig` exports, `workspace:` versions that weren't replaced,
and import paths without extensions.

CI (`.github/workflows/ci.yml`) runs the tests, the pack check and the e2e tests on every pull
request.

## Testing against Payload 4

The same app and tests run against Payload 4. Only the installed versions change. The reasoning
behind this setup is in [ADR 0002](../../docs/adr/0002-testing-payload-majors.md).

```sh
# Payload 4 needs Node ^24.22.3 || >=26.13.1
pnpm payload:use beta          # or canary, or an exact version such as 4.0.0-beta.12
pnpm -r --filter '!@derweili/payload-visual-editing-demo' typecheck
pnpm test
pnpm pack:check
pnpm test:e2e

pnpm payload:use --restore     # back to the pinned Payload 3
```

`payload:use` (`scripts/use-payload.mjs`) rewrites the `payload` and `@payloadcms/*` pins in
`packages/*` and bumps React if `@payloadcms/ui` needs it. It then reinstalls and regenerates this
app's import map, whose paths differ between the majors. Don't commit the result. The swap
refuses to start while the files it writes have uncommitted changes, so `--restore` can't discard
your own edits.

The demo (`apps/demo`) stays on Payload 3, so leave it out of the type check (`--filter` above). It
can't type-check against the plugin's source while that resolves Payload 4.

In CI, `.github/workflows/payload-4.yml` runs these steps on every pull request (`beta`) and nightly
(`beta` and `canary`). The job summary names the exact version tested. The workflow isn't a
required check, so a red run doesn't block a merge. It usually means a new Payload pre-release
changed something.

### Code for one major

Tag code that only one Payload major needs with a comment, so it can be found later:

- `[payload-3]`: only for Payload 3. Delete it when Payload 3 support is dropped.
- `[payload-4]`: needed because of Payload 4. It stays.

```sh
grep -rn '\[payload-3\]' --exclude-dir=node_modules .
```

Prefer one code path that works on both majors: read whichever property exists, or set both config
keys when each major ignores the other's. Avoid branching on the installed version. The admin
markup contract test (`packages/payload-visual-editing/test/payload-markup.test.ts`) accepts both
majors' file layouts. When a Payload release moves a component, extend it the same way.

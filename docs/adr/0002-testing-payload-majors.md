---
status: accepted
date: 2026-11-29
---

# Testing against Payload 4 (and later majors)

How the packages are tested against an upcoming Payload major while the current one stays the
default, how code that only one major needs is marked, and when support for a major is declared.
Checked against Payload 3.94.1, 4.0.0-beta.12 and 4.0.0-canary.20261128.

## 1. One test app and one set of tests, with the Payload version swapped in

`scripts/use-payload.mjs <dist-tag|version>` rewrites the `payload` and `@payloadcms/*` pins in
`packages/*` (and React, when `@payloadcms/ui` needs a newer one). It then reinstalls without the
frozen lockfile and regenerates the test app's import map. The type check, the unit and integration
tests, the pack check and the e2e tests then run unchanged.

We rejected a second test app (`visual-editing-dev-v4`) with its own e2e tests. The two would test
the same behaviour, and their schemas, seeds and tests would drift apart. A version difference
would then show up as a difference between the two apps instead of in one test. Where the majors
need different code, the shared code handles both (section 3).

A separate app only makes sense if a major changes the app shell so much that one app can't
serve both. That means the admin routes, the import map or `withPayload`. Payload 4 doesn't. Even
then, the e2e tests and the seed would stay shared.

The lockfile stays on the current major. The swap is for CI and local checks and is never
committed. `pnpm payload:use --restore` undoes it: it checks out the files the swap writes and
reinstalls. So that this can't discard other edits, the swap refuses to start while those files
have uncommitted changes.

## 2. CI: a separate, non-required workflow

`.github/workflows/payload-4.yml` runs the swap and then every check from `ci.yml`:

| Trigger | Payload release |
| --- | --- |
| Pull requests and pushes to `main` (not docs-only) | `beta` |
| Nightly (04:23 UTC) | `beta` and `canary` |
| By hand (Actions → Payload 4 → Run workflow) | any dist-tag or exact version |

It is **not a required check** while Payload 4 is a pre-release. A red run usually means a new
Payload pre-release broke something, not the pull request. Every check runs even when an earlier
one failed, so one run shows everything that broke. The job summary names the exact version tested
and which checks passed. The nightly `canary` run finds a breaking change before it ships in a
beta.

The demo (`apps/demo`) is left out because it isn't migrated (section 6). With the plugin's
dev dependencies on Payload 4 and the demo on 3, the demo can't type-check against the plugin's
source, so the workflow runs `pnpm -r --filter '!@derweili/payload-visual-editing-demo' typecheck`.

## 3. Code for one major: `[payload-3]` and `[payload-4]`

Code that exists for only one major carries a tag in a comment next to it:

- **`[payload-3]`**: only needed for Payload 3. **Delete it when Payload 3 support is dropped.**
- **`[payload-4]`**: needed because of Payload 4. It stays when Payload 3 support is dropped, and
  often explains why the code looks the way it does.

```sh
grep -rn '\[payload-3\]' --exclude-dir=node_modules .   # everything to remove with Payload 3
```

Prefer code that works on both majors without branching on a version number. Read whichever
property exists, or set both config keys when each major ignores the other's. That keeps a single
code path that the tests exercise on both majors. Check the installed version only when that
isn't possible, and mark that check as well.

## 4. Differences between Payload 3 and 4 found so far

Found by running everything against 4.0.0-beta.12. Only the first two affect the published
packages.

| Payload 4 change | Effect | Handling |
| --- | --- | --- |
| Globals read edit view components from `admin.components.edit`, as collections do, not from `elements` | The focus component was missing from global edit views. Clicks on a global's fields opened the global but focused nothing (the e2e "global" tests fail). | The plugin sets both keys (`src/server/plugin.ts`) |
| Blocks referenced by slug are in `blocks` (`blockReferences` is gone) | Type error | `blocksOf()` reads both (`src/server/encode-document.ts`) |
| The Local API checks access by default: `overrideAccess` defaults to `false` in all operations (`true` in 3) | Seeds and test reads failed with "Forbidden". The plugin makes no Local API calls. | Explicit `overrideAccess: true` in the seeds, the tests and the test page. Users need it too (see the [Payload 4 guide](../guide/payload-4)). |
| Publishing applies to the given locale only | A test that restores a published page dropped the other locales | `publishAllLocales: true` there |
| Admin components moved into shared helpers: `generateFieldID()`, `TabButton`, `fields/Number/Input.js`. The canary builds the Text field's id inline again. | The markup contract test (`test/payload-markup.test.ts`) failed. The rendered ids and classes are unchanged. | The test accepts each layout and still checks the formats |
| Import map paths changed (`@payloadcms/next/rsc` → `@payloadcms/ui/rsc`, new default components) | The test app didn't compile | The swap regenerates the import map |
| Node `^24.22.3 \|\| >=26.13.1`, React `^19.3.1` | — | CI uses Node 24 (`.nvmrc`). The swap bumps React. |

## 5. Declaring support

The peer ranges and the docs declare a major only once it is **stable** and the Payload 4 workflow
is green on it. Until then the docs say that Payload 4 is tested against pre-releases but not
supported.

A range like `^4.0.0` wouldn't help before then anyway, because semver ranges don't match
pre-releases (`4.0.0-beta.12`). Declaring a range that includes the betas would promise
compatibility with APIs that are still changing.

When Payload 4 is stable:

1. Widen the peer ranges of `@derweili/payload-visual-editing` to `payload` and `@payloadcms/ui`
   `^3.94.1 || ^4.0.0`, with a changeset.
2. Update the requirements in `README.md`, `docs/guide/what-is-it.md`, `docs/guide/getting-started.md`,
   `docs/guide/payload-4.md`, `packages/payload-visual-editing/README.md` and the setup skill
   (`skills/payload-visual-editing-setup`). The skill currently stops on anything but Payload 3.
3. Make the Payload 4 workflow a required check and switch it from `beta` to `latest`.
4. Later, move the lockfile to Payload 4 and turn the workflow around, so it tests Payload 3.

## 6. Dropping Payload 3

1. Delete everything tagged `[payload-3]` (section 3) and simplify the code around it (for example
   `GlobalAdmin` in `plugin.ts` becomes `GlobalConfig['admin']`).
2. Raise the peer ranges to `^4.0.0` in a breaking release.
3. Migrate the demo. It uses `slugField()`, which Payload 4 replaces with a `type: 'slug'` field. It
   also needs new `@payloadcms/ui` `Button` props, the new storage adapter API and its database
   migrations.
4. Remove the Payload 3 workflow.

## 7. Follow-up: tracking which pre-releases pass

The nightly run and its job summary show the result for one day. They keep no history of which
betas and canaries passed. Options, smallest first:

- Read the history from the workflow's run list. Each run's summary names the exact version.
- Have the nightly run update one GitHub issue (or a JSON file on a branch) with the version and
  result, and open an issue when a release that passed before now fails. This needs
  `issues: write` (or `contents: write`).
- Run it when a new pre-release is published, instead of on a schedule. That needs polling of the
  npm registry, or a webhook.

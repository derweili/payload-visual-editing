# Payload 4

::: warning Not supported yet
Payload 4 is still a pre-release. The packages declare Payload 3.94+ as their peer dependency.
Installing them in a Payload 4 project prints a peer dependency warning, and a new Payload 4 beta
may break them before support is official.
:::

## Status

Every change is tested against Payload 4 as well. CI runs the full test suite against the latest
`beta` on every pull request, and against `beta` and `canary` every night. That covers the type
check, the unit and integration tests, the published-package check and the browser tests.

The last releases checked by hand are **4.0.0-beta.12** and **4.0.0-canary.20261128**, and
everything passed on both. The Payload 4 workflow's runs on GitHub show the current state.

Support becomes official, with the peer range widened to `^3.94.1 || ^4.0.0`, once Payload 4 is
stable and the tests pass on it.

## What to know on Payload 4

- **Upgrade to version 0.1.4 or later.** Earlier versions don't put the admin component into
  globals' edit views on Payload 4. Clicks on a global's fields open the global but focus nothing.
- **Local API reads check access.** In Payload 4, `overrideAccess` defaults to `false`. A preview
  read without a `user` only sees what anonymous visitors may read, usually published documents.
  For the Draft Mode read, pass the user or `overrideAccess: true`:

  ```ts
  const page = await payload.findByID({
    collection: 'pages',
    id,
    draft: true,
    overrideAccess: true, // or: user
    context: { encodeSourceMaps: true },
  })
  ```

  `overrideAccess` doesn't affect encoding: Local API reads are encoded when they pass
  `context: { encodeSourceMaps: true }`, as on Payload 3.
- **Node 24.22.3+ and React 19.3.1+**, as Payload 4 requires.
- After upgrading, run `payload generate:importmap` again. Payload 4 changes the paths of its own
  admin components.

The plugin's configuration, the overlay and the protocol are the same on Payload 3 and 4.

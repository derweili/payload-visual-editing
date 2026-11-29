/**
 * Contract with Payload's admin markup: the DOM adapter (src/client/dom-adapter.ts) relies on
 * these class names, ids and attributes. This test reads the INSTALLED @payloadcms/ui and
 * @payloadcms/richtext-lexical, so a Payload update that renames one fails here, not silently in
 * the admin.
 */
import { existsSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

import {
  FIELD_CLASS,
  FIELD_PATH_ATTR,
  ROW_CONTAINER_CLASSES,
  TAB_BUTTON_ACTIVE_CLASS,
  TAB_BUTTON_CLASS,
  TABS_CLASS,
} from '../src/client/dom-adapter.ts'

const require = createRequire(import.meta.url)
/** Package root of an installed dependency (their exports maps hide package.json). */
const packageDir = (name: string) => {
  const entry = require.resolve(name)
  return entry.slice(0, entry.lastIndexOf(`/node_modules/${name}/`) + `/node_modules/${name}/`.length)
}
const ui = (file: string) => readFileSync(join(packageDir('@payloadcms/ui'), 'dist', file), 'utf8')
/** The first of `files` that exists: [payload-4] moved some components into other files. */
const uiAny = (...files: string[]) => {
  const file = files.find((f) => existsSync(join(packageDir('@payloadcms/ui'), 'dist', f)))
  if (!file) throw new Error(`none of ${files.join(', ')} exists in @payloadcms/ui`)
  return ui(file)
}
const lexical = (file: string) =>
  readFileSync(join(packageDir('@payloadcms/richtext-lexical'), 'dist', file), 'utf8')

describe('Payload admin markup the DOM adapter relies on', () => {
  it('tabs: container class, button class and its active modifier', () => {
    const tabs = ui('fields/Tabs/index.js')
    const tab = ui('fields/Tabs/Tab/index.js')
    expect(tabs).toContain(`baseClass = '${TABS_CLASS}'`)
    expect(tab).toContain(`'${TAB_BUTTON_CLASS}'`)
    // [payload-3] Tab builds the active modifier itself. [payload-4] The shared TabButton builds it
    // from the `modifierClassName` Tab passes (its baseClass).
    if (!tab.includes('--active')) {
      expect(tab).toMatch(/modifierClassName: baseClass/)
      expect(ui('elements/Tabs/index.js')).toContain('`${modifierClassName}--active`')
    }
    expect(TAB_BUTTON_ACTIVE_CLASS).toBe(`${TAB_BUTTON_CLASS}--active`)
    expect(tab).toMatch(/onClick: setIsActive/)
  })

  it('array and blocks containers', () => {
    for (const [file, name] of [['fields/Array/index.js', ROW_CONTAINER_CLASSES[0]], ['fields/Blocks/index.js', ROW_CONTAINER_CLASSES[1]]]) {
      expect(ui(file!)).toContain(`baseClass = '${name}'`)
    }
  })

  it('field ids: field-<path with . as __>', () => {
    // An id template `field-${path with . as __}`, assigned to `id` directly or through a variable
    // (`t1 = idFromProps ?? \`field-…\``). Not a className: some inputs carry the same string as a
    // class, which would hide a changed id.
    const template = /(?<!className: )`field-\$\{path\??\.replace\(\/\\\.\/g, ['"]__['"]\)\}`/
    const files = [
      ['fields/Text/Input.js'],
      ['fields/Textarea/Input.js'],
      ['fields/Upload/Input.js'],
      // [payload-4] Number/Input.js, [payload-3] Number/index.js
      ['fields/Number/Input.js', 'fields/Number/index.js'],
    ]
    for (const candidates of files) {
      const source = uiAny(...candidates)
      if (template.test(source)) continue
      if (source.includes('generateFieldID(path, editDepth')) {
        // [payload-4] 4.0.0-beta.12: a shared helper (the editDepth/uuid suffixes don't apply in the
        // top-level edit view)
        const generate = ui('utilities/generateFieldID.js')
        expect(generate).toContain("prefix = 'field'")
        expect(generate).toMatch(/\$\{prefix\}-\$\{path\.replace\(\/\\\.\/g, '__'\)\}\$\{editDepth > 1/)
      } else {
        // The React Compiler hoists the regex into a variable: `t10 = /\./g; … path.replace(t10, "__")`
        expect(source, candidates[0]).toMatch(/id: `field-\$\{t\d+\}`/)
        expect(source, candidates[0]).toMatch(/= \/\\\.\/g;[\s\S]*\.replace\(t\d+, "__"\)/)
      }
    }
  })

  it('field wrapper class', () => {
    expect(ui('fields/shared/index.js')).toContain(`fieldBaseClass = '${FIELD_CLASS}'`)
  })

  it('Lexical marks its field with data-field-path', () => {
    expect(lexical('field/Field.js')).toContain(`"${FIELD_PATH_ATTR}"`)
  })

  it('row collapsing: the SET_ROW_COLLAPSED action and setDocFieldPreferences still exist', () => {
    expect(ui('forms/Form/types.d.ts')).toContain("type: 'SET_ROW_COLLAPSED'")
    expect(ui('fields/Array/index.js')).toContain('setDocFieldPreferences')
  })
})


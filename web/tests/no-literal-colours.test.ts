/**
 * No component may hard-code a colour.
 *
 * Themes only work if every surface reads a token. A literal hex, rgb() or
 * hsl() in a component silently survives a theme swap and is exactly the kind
 * of thing that is invisible until someone switches to the OLED theme.
 */

import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

const ROOT = join(import.meta.dirname, '..', 'app')

const SEARCHED_DIRS = ['components', 'pages', 'layouts', 'composables', 'stores']

const HEX = /#[0-9a-fA-F]{3,8}\b/g
const FUNCTIONAL = /\b(?:rgba?|hsla?|oklch|lab)\(\s*[\d.]/g

function walk(dir: string): string[] {
  let found: string[] = []
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry)
    if (statSync(full).isDirectory()) found = found.concat(walk(full))
    else if (/\.(vue|ts)$/.test(entry)) found.push(full)
  }
  return found
}

const files = SEARCHED_DIRS.flatMap((dir) => {
  try {
    return walk(join(ROOT, dir))
  } catch {
    return []
  }
})

describe('colour literals', () => {
  it('finds the component tree', () => {
    expect(files.length).toBeGreaterThan(10)
  })

  it.each(files.map((file) => [file.replace(ROOT, 'app'), file] as const))(
    '%s uses tokens only',
    (_label, file) => {
      const source = readFileSync(file, 'utf8')
      expect(source.match(HEX) ?? []).toEqual([])
      expect(source.match(FUNCTIONAL) ?? []).toEqual([])
    }
  )
})

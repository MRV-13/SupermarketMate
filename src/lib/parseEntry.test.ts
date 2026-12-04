import { describe, expect, it } from 'vitest'
import { normalizeName, parseEntry } from './parseEntry.ts'

describe('parseEntry', () => {
  it.each([
    ['Milch', 'Milch', null],
    ['2 Milch', 'Milch', '2'],
    ['500 g Hackfleisch', 'Hackfleisch', '500 g'],
    ['500g Hackfleisch', 'Hackfleisch', '500 g'],
    ['1,5 l Wasser', 'Wasser', '1,5 l'],
    ['3x Joghurt', 'Joghurt', '3 x'],
    ['Eier 10', 'Eier', '10'],
    ['Mehl 1 kg', 'Mehl', '1 kg'],
    ['  rote   Paprika  ', 'rote Paprika', null],
    ['7up', '7up', null],
  ])('„%s“ → %s / %s', (input, name, quantity) => {
    expect(parseEntry(input)).toEqual({ name, quantity })
  })
})

describe('normalizeName', () => {
  it('ignoriert Groß-/Kleinschreibung und Leerzeichen am Rand', () => {
    expect(normalizeName('  Milch ')).toBe('milch')
  })
})

const UNIT = String.raw`(?:x|×|g|gr|kg|ml|l|liter|stk\.?|stück|pck\.?|packung(?:en)?|dosen?|flaschen?|bund|becher)`

const LEADING = new RegExp(String.raw`^(\d+(?:[.,]\d+)?)\s*(${UNIT})?\s+(.+)$`, 'i')
const TRAILING = new RegExp(String.raw`^(.+?)\s+(\d+(?:[.,]\d+)?)\s*(${UNIT})?$`, 'i')

/** Zerlegt eine Eingabe wie „2 Milch“, „500 g Hackfleisch“ oder „Eier 10“ in Artikelname und Menge. */
export function parseEntry(input: string): { name: string; quantity: string | null } {
  const text = input.trim().replace(/\s+/g, ' ')
  const leading = LEADING.exec(text)
  if (leading) return { name: leading[3], quantity: [leading[1], leading[2]].filter(Boolean).join(' ') }
  const trailing = TRAILING.exec(text)
  if (trailing) return { name: trailing[1], quantity: [trailing[2], trailing[3]].filter(Boolean).join(' ') }
  return { name: text, quantity: null }
}

/** Vergleichsschlüssel wie in der Datenbank (items.name_normalized). */
export function normalizeName(name: string): string {
  return name.trim().toLowerCase()
}

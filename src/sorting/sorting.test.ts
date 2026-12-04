import { describe, expect, it } from 'vitest'
import { learnableOrder, type TripEvent } from './events.ts'
import { isotonic } from './isotonic.ts'
import {
  categoryPositions,
  createEstimator,
  learnFromOrder,
  MANUAL,
  moveItem,
  sortItems,
  type ItemId,
  type Position,
  type SortContext,
  type StoreInfo,
} from './model.ts'

const categoryOrder = ['obst_gemuese', 'backwaren', 'kuehlregal', 'grundnahrung', 'getraenke', 'sonstiges']

const itemCategory = new Map<ItemId, string>([
  ['apfel', 'obst_gemuese'],
  ['banane', 'obst_gemuese'],
  ['brot', 'backwaren'],
  ['milch', 'kuehlregal'],
  ['butter', 'kuehlregal'],
  ['nudeln', 'grundnahrung'],
  ['wasser', 'getraenke'],
  ['unbekannt', 'sonstiges'],
])

const aldi1: StoreInfo = { id: 'aldi-1', chain: 'Aldi Süd' }
const aldi2: StoreInfo = { id: 'aldi-2', chain: 'aldi süd ' }
const rewe: StoreInfo = { id: 'rewe-1', chain: 'Rewe' }

function context(
  store: StoreInfo,
  positions: Record<string, Record<ItemId, Position>> = {},
): SortContext {
  return {
    store,
    stores: [aldi1, aldi2, rewe],
    positions: new Map(Object.entries(positions).map(([id, p]) => [id, new Map(Object.entries(p))])),
    itemCategory,
    categoryOrder,
  }
}

const at = (position: number, weight = 5): Position => ({ position, weight })

describe('isotonic', () => {
  it('lässt eine aufsteigende Folge unverändert', () => {
    expect(isotonic([0.1, 0.2, 0.3], [1, 1, 1])).toEqual([0.1, 0.2, 0.3])
  })

  it('mittelt Verstöße gewichtet', () => {
    const [a, b] = isotonic([0.6, 0.2], [3, 1])
    expect(a).toBeCloseTo(0.5)
    expect(b).toBeCloseTo(0.5)
  })

  it('ergibt immer eine nicht fallende Folge', () => {
    const result = isotonic([0.9, 0.1, 0.5, 0.3, 0.8, 0.2], [1, 2, 1, 3, 1, 1])
    for (let i = 1; i < result.length; i++) expect(result[i]).toBeGreaterThanOrEqual(result[i - 1] - 1e-12)
  })
})

describe('Schätzung und Sortierung', () => {
  it('nutzt ohne Wissen die generische Kategoriereihenfolge, Unbekanntes ans Ende', () => {
    expect(sortItems(['unbekannt', 'wasser', 'milch', 'apfel', 'brot'], context(aldi1))).toEqual([
      'apfel',
      'brot',
      'milch',
      'wasser',
      'unbekannt',
    ])
  })

  it('bevorzugt die gelernte Artikelposition', () => {
    const ctx = context(aldi1, { 'aldi-1': { wasser: at(0.05) } })
    expect(sortItems(['milch', 'wasser'], ctx)).toEqual(['wasser', 'milch'])
    expect(createEstimator(ctx)('wasser').source).toBe('item')
  })

  it('platziert einen neuen Artikel über die Kategorie im selben Markt', () => {
    // Im Markt liegt das Kühlregal ganz vorn; Butter ist neu, Milch bekannt.
    const ctx = context(aldi1, { 'aldi-1': { milch: at(0.1), apfel: at(0.5) } })
    const estimate = createEstimator(ctx)('butter')
    expect(estimate).toMatchObject({ source: 'category', weight: 0 })
    expect(estimate.position).toBeCloseTo(0.1)
    expect(sortItems(['apfel', 'butter'], ctx)).toEqual(['butter', 'apfel'])
  })

  it('übernimmt für einen neuen Markt die Kettenvorlage (Kettenname ohne Groß-/Kleinschreibung)', () => {
    const ctx = context(aldi2, {
      'aldi-1': { wasser: at(0.1), apfel: at(0.9), milch: at(0.5) },
      'rewe-1': { wasser: at(0.95), apfel: at(0.05) },
    })
    const estimate = createEstimator(ctx)
    expect(estimate('wasser').source).toBe('chain-item')
    expect(estimate('butter').source).toBe('chain-category')
    expect(sortItems(['apfel', 'butter', 'wasser'], ctx)).toEqual(['wasser', 'butter', 'apfel'])
  })

  it('nutzt keine Vorlage aus fremden Ketten', () => {
    const ctx = context(rewe, { 'aldi-1': { wasser: at(0.01) } })
    expect(createEstimator(ctx)('wasser').source).toBe('default')
  })

  it('berechnet Kategoriepositionen als gewichtetes Mittel', () => {
    const result = categoryPositions(new Map([['milch', at(0.2, 3)], ['butter', at(0.6, 1)]]), itemCategory)
    expect(result.get('kuehlregal')?.position).toBeCloseTo(0.3)
    expect(result.get('kuehlregal')?.weight).toBe(4)
  })
})

describe('learnFromOrder', () => {
  it('übernimmt bei neuen Artikeln die beobachtete Reihenfolge vollständig', () => {
    const ctx = context(aldi1)
    const learned = learnFromOrder(['wasser', 'apfel', 'milch'], ctx)
    const next = context(aldi1, { 'aldi-1': Object.fromEntries(learned) })
    expect(sortItems(['apfel', 'milch', 'wasser'], next)).toEqual(['wasser', 'apfel', 'milch'])
    expect(learned.get('wasser')?.weight).toBe(1)
  })

  it('löst Gleichstände innerhalb einer Kategorie in Beobachtungsreihenfolge auf', () => {
    const learned = learnFromOrder(['butter', 'milch'], context(aldi1))
    expect(learned.get('butter')!.position).toBeLessThan(learned.get('milch')!.position)
  })

  it('bewegt sichere Positionen weniger als unsichere', () => {
    const ctx = context(aldi1, { 'aldi-1': { apfel: at(0.8, 10), brot: at(0.2, 1) } })
    const learned = learnFromOrder(['apfel', 'brot'], ctx)
    const apfelMove = Math.abs(learned.get('apfel')!.position - 0.8)
    const brotMove = Math.abs(learned.get('brot')!.position - 0.2)
    expect(apfelMove).toBeLessThan(brotMove)
  })

  it('lässt den Maßstab unverändert, wenn die Reihenfolge schon stimmt', () => {
    const ctx = context(aldi1, { 'aldi-1': { apfel: at(0.1), milch: at(0.5), wasser: at(0.9) } })
    const learned = learnFromOrder(['apfel', 'milch', 'wasser'], ctx)
    expect(learned.get('apfel')!.position).toBeCloseTo(0.1)
    expect(learned.get('milch')!.position).toBeCloseTo(0.5)
    expect(learned.get('wasser')!.position).toBeCloseTo(0.9)
  })

  it('hält alle Positionen im Bereich 0 bis 1', () => {
    const ctx = context(aldi1, { 'aldi-1': { apfel: at(1), banane: at(1), brot: at(1) } })
    for (const p of learnFromOrder(['apfel', 'banane', 'brot'], ctx).values()) {
      expect(p.position).toBeGreaterThanOrEqual(0)
      expect(p.position).toBeLessThanOrEqual(1)
    }
  })

  it('verändert mit strength 0 oder weniger als zwei Artikeln nichts', () => {
    const ctx = context(aldi1, { 'aldi-1': { apfel: at(0.3) } })
    expect(learnFromOrder(['wasser', 'apfel'], ctx, 0)).toEqual(ctx.positions.get('aldi-1'))
    expect(learnFromOrder(['wasser'], ctx)).toEqual(ctx.positions.get('aldi-1'))
  })

  it('lässt die Eingabe unverändert und deckelt die Konfidenz', () => {
    const ctx = context(aldi1, { 'aldi-1': { apfel: at(0.3, 10), milch: at(0.6, 10) } })
    const learned = learnFromOrder(['apfel', 'milch'], ctx)
    expect(ctx.positions.get('aldi-1')!.get('apfel')).toEqual(at(0.3, 10))
    expect(learned.get('apfel')!.weight).toBe(10)
  })
})

describe('learnableOrder', () => {
  const ev = (itemId: string, seconds: number, kind: TripEvent['kind'] = 'checked'): TripEvent => ({
    itemId,
    kind,
    at: seconds * 1000,
  })

  it('ordnet Häkchen nach Zeit', () => {
    expect(learnableOrder([ev('milch', 60), ev('apfel', 10), ev('brot', 30)])).toEqual(['apfel', 'brot', 'milch'])
  })

  it('verwirft eine schnelle Serie (Abhaken an der Kasse), behält aber kurze Paare', () => {
    const events = [
      ev('apfel', 0),
      ev('banane', 2), // Paar im selben Regal: bleibt
      ev('brot', 60),
      ev('milch', 200),
      ev('butter', 201),
      ev('nudeln', 202),
      ev('wasser', 203),
    ]
    expect(learnableOrder(events)).toEqual(['apfel', 'banane', 'brot'])
  })

  it('ignoriert wieder entfernte und nicht gefundene Artikel, zählt erneutes Abhaken mit neuer Zeit', () => {
    const events = [
      ev('apfel', 10),
      ev('apfel', 20, 'unchecked'),
      ev('milch', 30),
      ev('brot', 40, 'not_found'),
      ev('wasser', 50),
      ev('milch', 70, 'unchecked'),
      ev('milch', 90),
    ]
    expect(learnableOrder(events)).toEqual(['wasser', 'milch'])
  })
})

describe('Simulation: Lernen eines Marktes', () => {
  // Pseudozufall mit festem Startwert, damit der Test reproduzierbar ist.
  function random(seed: number) {
    return () => {
      seed = (seed * 1664525 + 1013904223) % 2 ** 32
      return seed / 2 ** 32
    }
  }

  it('findet nach wenigen Einkäufen mit Teillisten die echte Laufreihenfolge', () => {
    // Echter Weg durch den Markt weicht stark von der generischen Reihenfolge ab.
    const route = ['wasser', 'nudeln', 'milch', 'butter', 'brot', 'banane', 'apfel', 'unbekannt']
    const rand = random(42)
    let positions = new Map<ItemId, Position>()

    for (let trip = 0; trip < 8; trip++) {
      const list = route.filter(() => rand() < 0.6)
      positions = learnFromOrder(list, context(aldi1, { 'aldi-1': Object.fromEntries(positions) }))
    }

    const shuffled = [...route].sort(() => rand() - 0.5)
    expect(sortItems(shuffled, context(aldi1, { 'aldi-1': Object.fromEntries(positions) }))).toEqual(route)
  })

  it('bleibt bei einem einzelnen Ausreißer (Artikel vergessen und am Ende geholt) stabil', () => {
    const route = ['apfel', 'brot', 'milch', 'nudeln', 'wasser']
    let positions = new Map<ItemId, Position>()
    const learn = (order: string[]) =>
      (positions = learnFromOrder(order, context(aldi1, { 'aldi-1': Object.fromEntries(positions) })))

    for (let i = 0; i < 10; i++) learn(route)
    learn(['apfel', 'milch', 'nudeln', 'wasser', 'brot'])

    expect(sortItems([...route].reverse(), context(aldi1, { 'aldi-1': Object.fromEntries(positions) }))).toEqual(route)
  })

  it('lernt einen Umbau nach', () => {
    const before = ['apfel', 'brot', 'milch', 'wasser']
    const after = ['milch', 'wasser', 'apfel', 'brot']
    let positions = new Map<ItemId, Position>()
    const learn = (order: string[]) =>
      (positions = learnFromOrder(order, context(aldi1, { 'aldi-1': Object.fromEntries(positions) })))

    for (let i = 0; i < 10; i++) learn(before)
    for (let i = 0; i < 5; i++) learn(after)

    expect(sortItems(before, context(aldi1, { 'aldi-1': Object.fromEntries(positions) }))).toEqual(after)
  })
})

describe('moveItem (manuelles Umsortieren)', () => {
  const withMap = (ctx: SortContext, map: Map<ItemId, Position>): SortContext => ({
    ...ctx,
    positions: new Map([...ctx.positions, [ctx.store.id, map]]),
  })

  it('setzt einen Artikel ohne Lernstand sofort an die neue Stelle, der Rest bleibt', () => {
    const ctx = context(aldi1)
    const order = ['wasser', 'apfel', 'brot', 'milch', 'nudeln'] // Wasser von hinten nach vorn
    const learned = withMap(ctx, moveItem(order, 'wasser', ctx))
    expect(sortItems(['apfel', 'brot', 'milch', 'nudeln', 'wasser'], learned)).toEqual(order)
    expect(learned.positions.get('aldi-1')!.get('wasser')!.weight).toBe(MANUAL.weight)
  })

  it('wirkt auch gegen sichere Positionen sofort', () => {
    const sure = { weight: 10 }
    const ctx = context(aldi1, {
      'aldi-1': { apfel: { position: 0.1, ...sure }, brot: { position: 0.3, ...sure }, milch: { position: 0.6, ...sure } },
    })
    const order = ['apfel', 'milch', 'brot'] // Milch vor Brot gezogen
    const learned = withMap(ctx, moveItem(order, 'milch', ctx))
    expect(sortItems(['apfel', 'brot', 'milch'], learned)).toEqual(order)
    expect(learned.positions.get('aldi-1')!.get('milch')!.weight).toBe(10)
  })

  it('ans Ende oder an den Anfang, auch wenn dort schon 0 bzw. 1 steht', () => {
    const ctx = context(aldi1, { 'aldi-1': { apfel: { position: 0, weight: 5 }, wasser: { position: 1, weight: 5 } } })
    for (const order of [
      ['brot', 'apfel', 'wasser'],
      ['apfel', 'wasser', 'brot'],
    ]) {
      const map = moveItem(order, 'brot', ctx)
      expect(sortItems(['wasser', 'apfel', 'brot'], withMap(ctx, map))).toEqual(order)
      for (const p of map.values()) expect(p.position).toBeGreaterThanOrEqual(0)
      for (const p of map.values()) expect(p.position).toBeLessThanOrEqual(1)
    }
  })
})

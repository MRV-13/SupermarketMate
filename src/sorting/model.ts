import { isotonic } from './isotonic.ts'

export type ItemId = string
export type StoreId = string
export type CategoryId = string

/** Geschätzte Lage im Markt: 0 = Eingang … 1 = Kasse; weight = Konfidenz (Anzahl Beobachtungen, gedeckelt). */
export interface Position {
  position: number
  weight: number
}

export interface StoreInfo {
  id: StoreId
  chain: string | null
}

export interface SortContext {
  /** Der Markt, für den sortiert wird. */
  store: StoreInfo
  /** Alle Märkte des Haushalts (für Kettenvorlagen). */
  stores: readonly StoreInfo[]
  /** Gelernte Artikelpositionen je Markt. */
  positions: ReadonlyMap<StoreId, ReadonlyMap<ItemId, Position>>
  itemCategory: ReadonlyMap<ItemId, CategoryId>
  /** Kategorien in generischer Laufreihenfolge (nach default_rank). */
  categoryOrder: readonly CategoryId[]
}

/** Woher eine Schätzung stammt, in absteigender Verlässlichkeit. */
export type EstimateSource = 'item' | 'category' | 'chain-item' | 'chain-category' | 'default'

export interface Estimate extends Position {
  source: EstimateSource
}

export const LEARNING = {
  /** Mindestanteil, mit dem eine Beobachtung eine sichere Position verschiebt. */
  alphaMin: 0.1,
  /** Obergrenze der Konfidenz. */
  weightMax: 10,
  /** Mindestabstand zwischen beobachtet aufeinanderfolgenden Artikeln. */
  spacing: 0.002,
}

function weightedMean(entries: Iterable<Position>): Position | undefined {
  let sum = 0
  let weight = 0
  for (const p of entries) {
    const w = Math.max(p.weight, 1e-6)
    sum += p.position * w
    weight += w
  }
  return weight > 0 ? { position: sum / weight, weight } : undefined
}

/** Kategorieposition je Markt als gewichtetes Mittel seiner Artikel (auch für die Tabelle category_positions). */
export function categoryPositions(
  positions: ReadonlyMap<ItemId, Position>,
  itemCategory: ReadonlyMap<ItemId, CategoryId>,
): Map<CategoryId, Position> {
  const grouped = new Map<CategoryId, Position[]>()
  for (const [itemId, p] of positions) {
    const category = itemCategory.get(itemId)
    if (category === undefined) continue
    grouped.set(category, [...(grouped.get(category) ?? []), p])
  }
  const result = new Map<CategoryId, Position>()
  for (const [category, list] of grouped) result.set(category, weightedMean(list)!)
  return result
}

/** Kettenvorlage: gewichtetes Mittel der Artikelpositionen aller anderen Filialen derselben Kette. */
function chainPositions(ctx: SortContext): Map<ItemId, Position> {
  const chain = ctx.store.chain?.trim().toLowerCase()
  const merged = new Map<ItemId, Position[]>()
  if (!chain) return new Map()
  for (const other of ctx.stores) {
    if (other.id === ctx.store.id || other.chain?.trim().toLowerCase() !== chain) continue
    for (const [itemId, p] of ctx.positions.get(other.id) ?? []) {
      merged.set(itemId, [...(merged.get(itemId) ?? []), p])
    }
  }
  const result = new Map<ItemId, Position>()
  for (const [itemId, list] of merged) result.set(itemId, weightedMean(list)!)
  return result
}

/**
 * Liefert eine Schätzfunktion für den Markt aus `ctx`.
 * Reihenfolge: Artikel im Markt → Kategorie im Markt → Artikel in der Kette → Kategorie in der Kette → generisch.
 * Nur die Artikelposition im Markt selbst trägt Konfidenz; alle Ersatzwerte haben weight 0.
 */
export function createEstimator(ctx: SortContext): (itemId: ItemId) => Estimate {
  const own = ctx.positions.get(ctx.store.id) ?? new Map<ItemId, Position>()
  const ownCategories = categoryPositions(own, ctx.itemCategory)
  const chain = chainPositions(ctx)
  const chainCategories = categoryPositions(chain, ctx.itemCategory)
  const last = Math.max(ctx.categoryOrder.length - 1, 1)

  return (itemId) => {
    const category = ctx.itemCategory.get(itemId)
    const item = own.get(itemId)
    if (item) return { ...item, source: 'item' }
    const fallback = (p: Position | undefined, source: EstimateSource): Estimate | undefined =>
      p && { position: p.position, weight: 0, source }
    const rank = category === undefined ? -1 : ctx.categoryOrder.indexOf(category)
    return (
      fallback(category === undefined ? undefined : ownCategories.get(category), 'category') ??
      fallback(chain.get(itemId), 'chain-item') ??
      fallback(category === undefined ? undefined : chainCategories.get(category), 'chain-category') ?? {
        position: rank < 0 ? 1 : rank / last,
        weight: 0,
        source: 'default',
      }
    )
  }
}

/** Sortiert Artikel nach geschätzter Lage im Markt; bei Gleichstand bleibt die Eingabereihenfolge. */
export function sortItems(itemIds: readonly ItemId[], ctx: SortContext): ItemId[] {
  const estimate = createEstimator(ctx)
  return itemIds
    .map((id, index) => ({ id, index, position: estimate(id).position }))
    .sort((a, b) => a.position - b.position || a.index - b.index)
    .map((e) => e.id)
}

/**
 * Lernt aus einer beobachteten Reihenfolge (Abhaken beim Einkauf oder manuelles Umsortieren).
 *
 * 1. Bekannte Artikel (mit Position in diesem Markt) tauschen ihre bisherigen Positionswerte
 *    untereinander so, dass sie der Beobachtung folgen, und bewegen sich anteilig dorthin.
 *    Der Maßstab (Eingang … Kasse) bleibt dadurch erhalten. Sichere Positionen bewegen sich
 *    weniger; ein Widerspruch halbiert die Konfidenz. Ein einzelner Ausreißer bewirkt so wenig,
 *    wiederholte Widersprüche (Umbau im Markt) setzen sich nach wenigen Einkäufen durch.
 * 2. Neue Artikel werden mit ihrer Ersatzschätzung zwischen ihre bekannten Nachbarn eingeordnet
 *    (gewichtete isotone Regression, bekannte Artikel als feste Anker).
 *
 * @param strength 0…1, z. B. niedriger, wenn der Standort nicht zum Markt passt; 1 = volle Wirkung.
 * @returns die neue Positionstabelle des Markts (Eingabe bleibt unverändert).
 */
export function learnFromOrder(
  order: readonly ItemId[],
  ctx: SortContext,
  strength = 1,
): Map<ItemId, Position> {
  const updated = new Map(ctx.positions.get(ctx.store.id) ?? [])
  const unique = [...new Set(order)]
  if (unique.length < 2 || strength <= 0) return updated

  const estimate = createEstimator(ctx)
  const current = unique.map(estimate)
  const known = current.filter((e) => e.source === 'item')

  // 1. Bekannte Artikel: Positionswerte in Beobachtungsreihenfolge neu verteilen.
  const slots = known.map((e) => e.position).sort((a, b) => a - b)
  const knownIds = unique.filter((_, i) => current[i].source === 'item')
  knownIds.forEach((itemId, k) => {
    const { position, weight } = known[k]
    const contradicted = Math.abs(slots[k] - position) > 1e-9
    const effective = contradicted ? weight * (1 - strength / 2) : weight
    const alpha = Math.min(1, Math.max(1 / (effective + 1), LEARNING.alphaMin) * strength)
    updated.set(itemId, {
      position: position + alpha * (slots[k] - position),
      weight: contradicted ? effective : Math.min(weight + strength, LEARNING.weightMax),
    })
  })

  // 2. Neue Artikel zwischen die (aktualisierten) bekannten Nachbarn einordnen.
  const anchors = unique.map((id, i) => (current[i].source === 'item' ? updated.get(id)!.position : current[i].position))
  const target = isotonic(
    anchors,
    current.map((e) => (e.source === 'item' ? 1e6 : 1)),
  )
  // Gleichstände in Beobachtungsreihenfolge auflösen, ohne den Bereich 0…1 zu verlassen.
  for (let i = 1; i < target.length; i++) target[i] = Math.max(target[i], target[i - 1] + LEARNING.spacing)
  target[target.length - 1] = Math.min(target[target.length - 1], 1)
  for (let i = target.length - 2; i >= 0; i--) target[i] = Math.min(target[i], target[i + 1] - LEARNING.spacing)
  for (let i = 0; i < target.length; i++) target[i] = Math.max(target[i], 0)

  unique.forEach((itemId, i) => {
    if (current[i].source !== 'item') updated.set(itemId, { position: target[i], weight: strength })
  })
  return updated
}

/** Konfidenz eines von Hand verschobenen Artikels: wirkt sofort, spätere Einkäufe können ihn noch korrigieren. */
export const MANUAL = { weight: 3, contextStrength: 0.2 }

/**
 * Manuelles Umsortieren: `itemId` steht in `order` (der ganzen angezeigten Liste) an seiner neuen Stelle.
 * Die übrigen Artikel gelten als schwach bestätigt (damit die Liste um ihn herum stabil bleibt);
 * der verschobene Artikel landet sofort zwischen seinen neuen Nachbarn.
 */
export function moveItem(order: readonly ItemId[], itemId: ItemId, ctx: SortContext): Map<ItemId, Position> {
  const updated = learnFromOrder(order, ctx, MANUAL.contextStrength)
  const index = order.indexOf(itemId)
  const before = updated.get(order[index - 1])?.position
  const after = updated.get(order[index + 1])?.position
  const position =
    before === undefined ? Math.max((after ?? 0.5) - LEARNING.spacing, 0)
    : after === undefined ? Math.min(before + LEARNING.spacing, 1)
    : (before + after) / 2
  const weight = Math.max(ctx.positions.get(ctx.store.id)?.get(itemId)?.weight ?? 0, MANUAL.weight)
  updated.set(itemId, { position, weight })

  // Die angezeigte Reihenfolge ist gewollt: streng aufsteigend machen (z. B. wenn oben schon 0 steht).
  const positions = order.map((id) => updated.get(id)!.position)
  for (let i = 1; i < positions.length; i++) positions[i] = Math.max(positions[i], positions[i - 1] + LEARNING.spacing)
  positions[positions.length - 1] = Math.min(positions[positions.length - 1], 1)
  for (let i = positions.length - 2; i >= 0; i--) positions[i] = Math.min(positions[i], positions[i + 1] - LEARNING.spacing)
  order.forEach((id, i) => updated.set(id, { ...updated.get(id)!, position: Math.max(positions[i], 0) }))
  return updated
}

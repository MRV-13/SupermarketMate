import type { ItemId } from './model.ts'

export type TripEventKind = 'checked' | 'unchecked' | 'not_found'

export interface TripEvent {
  itemId: ItemId
  kind: TripEventKind
  /** Zeitpunkt in Millisekunden. */
  at: number
}

export const FILTER = {
  /** Häkchen mit weniger Abstand zum vorigen gelten als Teil einer Serie. */
  burstGapMs: 3000,
  /** Ab so vielen Artikeln ist eine Serie nachträgliches Abhaken (z. B. an der Kasse) und zählt nicht. */
  minBurstSize: 4,
}

/**
 * Macht aus den Ereignissen eines Einkaufs die Reihenfolge, aus der gelernt werden darf.
 * - Maßgeblich ist der letzte Zustand je Artikel: wieder abgehakt-entfernt oder „nicht gefunden“ zählt nicht.
 * - Zeitpunkt ist das letzte „checked“.
 * - Serien von schnell hintereinander abgehakten Artikeln (≥ minBurstSize) werden verworfen.
 */
export function learnableOrder(events: readonly TripEvent[]): ItemId[] {
  const lastEvent = new Map<ItemId, TripEvent>()
  for (const e of [...events].sort((a, b) => a.at - b.at)) lastEvent.set(e.itemId, e)

  const checks = [...lastEvent.values()].filter((e) => e.kind === 'checked').sort((a, b) => a.at - b.at)

  const groups: TripEvent[][] = []
  for (const e of checks) {
    const group = groups[groups.length - 1]
    const previous = group?.[group.length - 1]
    if (previous && e.at - previous.at < FILTER.burstGapMs) group.push(e)
    else groups.push([e])
  }

  return groups.filter((g) => g.length < FILTER.minBurstSize).flat().map((e) => e.itemId)
}

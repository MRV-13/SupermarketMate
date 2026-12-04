import { learnableOrder } from '../sorting/events.ts'
import { learnFromOrder, type Position, type SortContext } from '../sorting/model.ts'
import { supabase } from './supabase.ts'

/** Nach so langer Pause beginnt ein neuer Einkauf. */
const TRIP_GAP_MS = 3 * 60 * 60 * 1000

interface ActiveTrip {
  id: string
  storeId: string
  lastAt: number
}

const key = (householdId: string) => `trip:${householdId}`

function readTrip(householdId: string): ActiveTrip | null {
  try {
    return JSON.parse(localStorage.getItem(key(householdId)) ?? 'null') as ActiveTrip | null
  } catch {
    return null
  }
}

/**
 * Abhaken im gewählten Markt als Einkaufsereignis speichern.
 * Ein Einkauf gehört zu einem Gerät; Marktwechsel oder lange Pause schließen ihn ab (und lernen daraus).
 */
export async function recordEvent(
  householdId: string,
  ctx: SortContext,
  itemId: string,
  kind: 'checked' | 'unchecked',
): Promise<void> {
  const now = Date.now()
  let trip = readTrip(householdId)
  if (trip && (trip.storeId !== ctx.store.id || now - trip.lastAt > TRIP_GAP_MS)) {
    await finishTrip(householdId, ctx)
    trip = null
  }
  if (!trip) {
    // Ein Zurücknehmen ohne laufenden Einkauf ist nichts, woraus sich lernen ließe.
    if (kind === 'unchecked') return
    const { data, error } = await supabase
      .from('trips')
      .insert({ household_id: householdId, store_id: ctx.store.id })
      .select('id')
      .single()
    if (error) throw error
    trip = { id: data.id, storeId: ctx.store.id, lastAt: now }
  }
  localStorage.setItem(key(householdId), JSON.stringify({ ...trip, lastAt: now }))
  const { error } = await supabase
    .from('trip_events')
    .insert({ household_id: householdId, trip_id: trip.id, item_id: itemId, kind, at: new Date(now).toISOString() })
  if (error) throw error
}

/** Laufenden Einkauf abschließen und die Laufreihenfolge des Markts daraus lernen. */
export async function finishTrip(householdId: string, ctx: SortContext): Promise<void> {
  const trip = readTrip(householdId)
  if (!trip) return
  localStorage.removeItem(key(householdId))

  const store = ctx.stores.find((s) => s.id === trip.storeId)
  const [ended, events] = await Promise.all([
    supabase.from('trips').update({ ended_at: new Date().toISOString() }).eq('id', trip.id),
    supabase.from('trip_events').select('item_id, kind, at').eq('trip_id', trip.id),
  ])
  if (ended.error) throw ended.error
  if (events.error) throw events.error
  if (!store) return // Markt inzwischen gelöscht

  const order = learnableOrder(
    events.data.map((e) => ({ itemId: e.item_id, kind: e.kind, at: Date.parse(e.at) })),
  )
  await savePositions(householdId, store.id, learnFromOrder(order, { ...ctx, store }))
}

/** Sortiermodell eines Markts speichern (gelernt oder von Hand umsortiert). */
export async function savePositions(householdId: string, storeId: string, positions: ReadonlyMap<string, Position>) {
  const rows = [...positions].map(([itemId, p]) => ({
    household_id: householdId,
    store_id: storeId,
    item_id: itemId,
    position: p.position,
    weight: p.weight,
    updated_at: new Date().toISOString(),
  }))
  if (rows.length === 0) return
  const { error } = await supabase.from('item_positions').upsert(rows, { onConflict: 'store_id,item_id' })
  if (error) throw error
}

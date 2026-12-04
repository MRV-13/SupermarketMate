import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type PointerEvent } from 'react'
import type { Tables } from '../lib/database.types.ts'
import { getPosition, nearestStore } from '../lib/geo.ts'
import { normalizeName, parseEntry } from '../lib/parseEntry.ts'
import { describeError, supabase } from '../lib/supabase.ts'
import { finishTrip, recordEvent, savePositions } from '../lib/trips.ts'
import { moveItem, sortItems, type Position, type SortContext } from '../sorting/model.ts'
import { StorePicker } from './StorePicker.tsx'

type Category = Tables<'categories'>
type Item = Tables<'items'>
type Entry = Tables<'list_entries'>
type Store = Tables<'stores'>
type ItemPosition = Tables<'item_positions'>

/** Ohne gewählten Markt wird nach der generischen Kategoriereihenfolge sortiert. */
const NO_STORE = { id: '', chain: null }

export function ShoppingList({ householdId, userId }: { householdId: string; userId: string }) {
  const [householdName, setHouseholdName] = useState('')
  const [categories, setCategories] = useState<Category[]>([])
  const [items, setItems] = useState<Map<string, Item>>(new Map())
  const [entries, setEntries] = useState<Entry[]>([])
  const [input, setInput] = useState('')
  const [invite, setInvite] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [stores, setStores] = useState<Store[]>([])
  const [itemPositions, setItemPositions] = useState<ItemPosition[]>([])
  const lastStoreKey = `store:${householdId}`
  const [storeId, setStoreId] = useState(() => localStorage.getItem(lastStoreKey) ?? '')
  const [picking, setPicking] = useState(false)
  const [shopping, setShopping] = useState(false)
  /**
   * Laufendes Umsortieren. Die Zeile wird nur per transform verschoben; die DOM-Reihenfolge bleibt bis zum
   * Loslassen gleich, denn iOS bricht die Berührung ab, sobald das berührte Element im DOM umgehängt wird.
   */
  const [drag, setDrag] = useState<{
    itemId: string
    startY: number
    startScroll: number
    offset: number
    index: number
  } | null>(null)
  /** Zuletzt abgehakter/zurückgenommener Eintrag, solange „Rückgängig“ angeboten wird. */
  const [undo, setUndo] = useState<{ entryId: string; name: string; checked: boolean } | null>(null)
  const autoSelected = useRef(false)

  const load = useCallback(async () => {
    const [household, cats, its, ents, sts, pos] = await Promise.all([
      supabase.from('households').select('name').eq('id', householdId).single(),
      supabase.from('categories').select().order('default_rank'),
      supabase.from('items').select().eq('household_id', householdId),
      supabase.from('list_entries').select().eq('household_id', householdId).in('status', ['open', 'in_cart']),
      supabase.from('stores').select().eq('household_id', householdId).order('name'),
      supabase.from('item_positions').select().eq('household_id', householdId),
    ])
    const failed = [household, cats, its, ents, sts, pos].find((r) => r.error)
    if (failed) return setError(describeError(failed.error))
    setError(null)
    setHouseholdName(household.data!.name)
    setCategories(cats.data!)
    setItems(new Map(its.data!.map((i) => [i.id, i])))
    setEntries(ents.data!)
    setStores(sts.data!)
    setItemPositions(pos.data!)
  }, [householdId])

  // Erstes Laden und Live-Abgleich: Änderungen anderer Haushaltsmitglieder lösen ein Neuladen aus.
  useEffect(() => {
    // Abgleich mit dem Server; der State wird erst nach der Antwort gesetzt.
    // oxlint-disable-next-line react/set-state-in-effect
    void load()
    const filter = `household_id=eq.${householdId}`
    const channel = supabase
      .channel(`household-${householdId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'list_entries', filter }, () => void load())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'items', filter }, () => void load())
      // Löschungen lassen sich bei Supabase Realtime nicht filtern; sie liefern nur die ID.
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'list_entries' }, () => void load())
      .subscribe()
    const onVisible = () => document.visibilityState === 'visible' && void load()
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      void supabase.removeChannel(channel)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [householdId, load])

  const selectStore = useCallback(
    (id: string) => {
      setStoreId(id)
      localStorage.setItem(lastStoreKey, id)
    },
    [lastStoreKey],
  )

  // Beim Öffnen: liegt ein bekannter Markt in der Nähe (~150 m), wird er gewählt; sonst bleibt der zuletzt genutzte.
  useEffect(() => {
    if (autoSelected.current || !stores.some((s) => s.lat !== null)) return
    autoSelected.current = true
    getPosition()
      .then((here) => {
        const store = nearestStore(stores, here)
        if (store) selectStore(store.id)
      })
      .catch(() => {}) // ohne Standort bleibt der zuletzt genutzte Markt
  }, [stores, selectStore])

  // Einkaufsmodus: Bildschirm bleibt an. iOS gibt die Sperre beim Wechsel in den Hintergrund frei, daher neu anfordern.
  useEffect(() => {
    if (!shopping || !('wakeLock' in navigator)) return
    let lock: WakeLockSentinel | null = null
    let active = true
    const acquire = () => {
      if (document.visibilityState !== 'visible') return
      navigator.wakeLock
        .request('screen')
        .then((l) => (active ? (lock = l) : void l.release()))
        .catch(() => {}) // z. B. Energiesparmodus: dann eben ohne
    }
    acquire()
    document.addEventListener('visibilitychange', acquire)
    return () => {
      active = false
      document.removeEventListener('visibilitychange', acquire)
      void lock?.release()
    }
  }, [shopping])

  useEffect(() => {
    if (!undo) return
    const timer = setTimeout(() => setUndo(null), 5000)
    return () => clearTimeout(timer)
  }, [undo])

  const store = stores.find((s) => s.id === storeId)

  const sortContext: SortContext = useMemo(() => {
    const positions = new Map<string, Map<string, Position>>()
    for (const p of itemPositions) {
      if (!positions.has(p.store_id)) positions.set(p.store_id, new Map())
      positions.get(p.store_id)!.set(p.item_id, { position: p.position, weight: p.weight })
    }
    return {
      store: store ?? NO_STORE,
      stores,
      positions,
      itemCategory: new Map([...items.values()].map((i) => [i.id, i.category_id])),
      categoryOrder: categories.map((c) => c.id),
    }
  }, [store, stores, itemPositions, items, categories])

  const open = useMemo(() => {
    const byItem = new Map(entries.filter((e) => e.status === 'open').map((e) => [e.item_id, e]))
    return sortItems([...byItem.keys()], sortContext).map((id) => byItem.get(id)!)
  }, [entries, sortContext])

  const inCart = useMemo(
    () => entries.filter((e) => e.status === 'in_cart').sort((a, b) => (b.checked_at ?? '').localeCompare(a.checked_at ?? '')),
    [entries],
  )

  async function report(request: PromiseLike<{ error: { message: string } | null }>) {
    const { error } = await request
    if (error) setError(describeError(error))
    await load()
  }

  async function add(event: FormEvent) {
    event.preventDefault()
    const { name, quantity } = parseEntry(input)
    if (!name) return
    setInput('')

    let item = [...items.values()].find((i) => i.name_normalized === normalizeName(name))
    if (!item) {
      const created = await supabase.from('items').insert({ household_id: householdId, name }).select().single()
      if (created.error?.code === '23505') {
        // Gleichzeitig von jemand anderem angelegt: vorhandenen Artikel nehmen.
        const existing = await supabase
          .from('items')
          .select()
          .eq('household_id', householdId)
          .eq('name_normalized', normalizeName(name))
          .single()
        item = existing.data ?? undefined
      } else {
        item = created.data ?? undefined
      }
      if (!item) return report(Promise.resolve({ error: created.error }))
    }

    const existingEntry = entries.find((e) => e.item_id === item.id && e.status === 'open')
    await report(
      existingEntry
        ? supabase.from('list_entries').update({ quantity: quantity ?? existingEntry.quantity }).eq('id', existingEntry.id)
        : supabase.from('list_entries').insert({ household_id: householdId, item_id: item.id, quantity }),
    )
  }

  async function toggle(entry: Entry) {
    const checking = entry.status === 'open'
    const update = checking
      ? { status: 'in_cart' as const, checked_at: new Date().toISOString(), checked_by: userId }
      : { status: 'open' as const, checked_at: null, checked_by: null }
    setEntries((list) => list.map((e) => (e.id === entry.id ? { ...e, ...update } : e)))
    setUndo({ entryId: entry.id, name: items.get(entry.item_id)?.name ?? '', checked: checking })
    if (store)
      recordEvent(householdId, sortContext, entry.item_id, checking ? 'checked' : 'unchecked').catch((e: Error) =>
        setError(describeError(e)),
      )
    await report(supabase.from('list_entries').update(update).eq('id', entry.id))
  }

  function startDrag(event: PointerEvent<HTMLElement>, entry: Entry) {
    event.preventDefault()
    event.currentTarget.setPointerCapture(event.pointerId)
    setDrag({
      itemId: entry.item_id,
      startY: event.clientY,
      startScroll: window.scrollY,
      offset: 0,
      index: open.indexOf(entry),
    })
  }

  function moveDrag(event: PointerEvent<HTMLElement>) {
    if (!drag) return
    const y = event.clientY
    // shortcut: einfaches Mitscrollen am Bildschirmrand; ruckelt bei sehr langen Listen etwas.
    if (y < 80) window.scrollBy(0, -12)
    else if (y > window.innerHeight - 80) window.scrollBy(0, 12)
    const rows = [...(event.currentTarget.closest('ul')?.querySelectorAll<HTMLElement>('li.entry') ?? [])]
    const index = rows
      .filter((row) => row.dataset.item !== drag.itemId)
      .filter((row) => {
        const r = row.getBoundingClientRect()
        return r.top + r.height / 2 < y
      }).length
    setDrag({ ...drag, index, offset: y - drag.startY + window.scrollY - drag.startScroll })
  }

  async function endDrag() {
    if (!drag) return
    const rest = open.map((e) => e.item_id).filter((id) => id !== drag.itemId)
    const order = [...rest.slice(0, drag.index), drag.itemId, ...rest.slice(drag.index)]
    setDrag(null)
    if (!store || order.join() === open.map((e) => e.item_id).join()) return
    const positions = moveItem(order, drag.itemId, sortContext)
    const now = new Date().toISOString()
    setItemPositions((rows) => [
      ...rows.filter((r) => r.store_id !== store.id),
      ...[...positions].map(([itemId, p]) => ({
        household_id: householdId,
        store_id: store.id,
        item_id: itemId,
        position: p.position,
        weight: p.weight,
        updated_at: now,
      })),
    ])
    await savePositions(householdId, store.id, positions).catch((e: Error) => setError(describeError(e)))
  }

  function undoToggle() {
    const entry = entries.find((e) => e.id === undo?.entryId)
    if (entry) void toggle(entry)
    setUndo(null)
  }

  async function remove(entry: Entry) {
    setEntries((list) => list.filter((e) => e.id !== entry.id))
    await report(supabase.from('list_entries').delete().eq('id', entry.id))
  }

  async function clearCart() {
    setEntries((list) => list.filter((e) => e.status !== 'in_cart'))
    // Einkauf abschließen und aus der Abhak-Reihenfolge lernen.
    await finishTrip(householdId, sortContext).catch((e: Error) => setError(describeError(e)))
    await report(supabase.from('list_entries').delete().eq('household_id', householdId).eq('status', 'in_cart'))
  }

  async function setCategory(item: Item, categoryId: string) {
    setItems((map) => new Map(map).set(item.id, { ...item, category_id: categoryId }))
    await report(supabase.from('items').update({ category_id: categoryId }).eq('id', item.id))
  }

  async function createInvite() {
    const { data, error } = await supabase.from('household_invites').insert({ household_id: householdId }).select().single()
    if (error) return setError(describeError(error))
    setInvite(data.code)
  }

  const categoryName = (id: string) => categories.find((c) => c.id === id)?.name ?? id

  function renderEntry(entry: Entry, showCategory: boolean, marker?: string) {
    const item = items.get(entry.item_id)
    if (!item) return null
    return (
      <li
        key={entry.id}
        data-item={entry.item_id}
        className={['entry', entry.status === 'in_cart' && 'done', drag?.itemId === entry.item_id && 'dragging', marker]
          .filter(Boolean)
          .join(' ')}
        style={drag?.itemId === entry.item_id ? { transform: `translateY(${drag.offset}px)` } : undefined}
      >
        <button className="check" onClick={() => void toggle(entry)} aria-pressed={entry.status === 'in_cart'}>
          <span className="box" aria-hidden />
          <span className="name">{item.name}</span>
          {entry.quantity && <span className="quantity">{entry.quantity}</span>}
        </button>
        {showCategory && (
          <select
            aria-label={`Kategorie von ${item.name}`}
            value={item.category_id}
            onChange={(e) => void setCategory(item, e.target.value)}
          >
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        )}
        <button className="remove" onClick={() => void remove(entry)} aria-label={`${item.name} entfernen`}>
          ×
        </button>
        {store && entry.status === 'open' && (
          <span
            className="handle"
            aria-hidden
            onPointerDown={(e) => startDrag(e, entry)}
            onPointerMove={moveDrag}
            onPointerUp={() => void endDrag()}
            onPointerCancel={() => setDrag(null)}
          >
            ≡
          </span>
        )}
      </li>
    )
  }

  // Kategorie-Überschriften zwischen die (bereits sortierten) offenen Einträge. Eine flache Liste,
  // damit ein gezogener Eintrag beim Wechsel der Kategorie nicht neu erzeugt wird und der Finger ihn behält.
  const others = drag ? open.filter((e) => e.item_id !== drag.itemId) : []
  const dropBefore = drag && others[drag.index]?.id
  const dropAfter = drag && drag.index >= others.length ? others[others.length - 1]?.id : undefined
  const rows: ({ heading: string; key: string } | Entry)[] = []
  let previous: string | undefined
  for (const entry of open) {
    const category = items.get(entry.item_id)?.category_id ?? 'sonstiges'
    if (category !== previous) rows.push({ heading: category, key: `h-${rows.length}-${category}` })
    rows.push(entry)
    previous = category
  }

  return (
    <main className={shopping ? 'shopping' : undefined}>
      <header className="bar">
        <h1>{householdName || 'Einkaufsliste'}</h1>
        <button className="link" onClick={() => setPicking((p) => !p)} aria-expanded={picking}>
          {store?.name ?? 'Markt wählen'}
        </button>
        {!shopping && (
          <>
            <button className="link" onClick={() => void createInvite()}>
              Einladen
            </button>
            <button className="link" onClick={() => void supabase.auth.signOut()}>
              Abmelden
            </button>
          </>
        )}
        <button className="mode" onClick={() => setShopping((s) => !s)} aria-pressed={shopping}>
          {shopping ? 'Fertig' : 'Einkaufen'}
        </button>
      </header>

      {picking && (
        <StorePicker
          householdId={householdId}
          stores={stores}
          selectedId={store?.id ?? ''}
          onSelect={(id) => {
            selectStore(id)
            setPicking(false)
          }}
          onCreated={(created) => {
            setStores((list) => [...list, created])
            selectStore(created.id)
            setPicking(false)
          }}
          onClose={() => setPicking(false)}
        />
      )}

      {invite && (
        <p className="card">
          Einladungscode (7 Tage gültig): <strong className="code">{invite}</strong>
          <button className="link" onClick={() => setInvite(null)}>
            Schließen
          </button>
        </p>
      )}

      <form onSubmit={add} className="add">
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="z. B. 2 Milch"
          aria-label="Artikel hinzufügen"
          enterKeyHint="done"
        />
        <button type="submit" disabled={!input.trim()}>
          +
        </button>
      </form>

      {error && <p className="error">{error}</p>}

      {open.length === 0 && <p className="hint">Die Liste ist leer.</p>}
      <ul>
        {rows.map((row) =>
          'heading' in row ? (
            <li key={row.key} className="heading">
              <h2>{categoryName(row.heading)}</h2>
            </li>
          ) : (
            renderEntry(row, !shopping, row.id === dropBefore ? 'drop-before' : row.id === dropAfter ? 'drop-after' : undefined)
          ),
        )}
      </ul>

      {inCart.length > 0 && (
        <section>
          <h2>
            Im Wagen
            <button className="link" onClick={() => void clearCart()}>
              Leeren
            </button>
          </h2>
          <ul>{inCart.map((e) => renderEntry(e, false))}</ul>
        </section>
      )}
      <p className="hint version">Version {__BUILD__}</p>

      {undo && (
        <div className="undo" role="status">
          <span>
            {undo.name} {undo.checked ? 'abgehakt' : 'zurück auf die Liste'}
          </span>
          <button className="link" onClick={undoToggle}>
            Rückgängig
          </button>
        </div>
      )}
    </main>
  )
}

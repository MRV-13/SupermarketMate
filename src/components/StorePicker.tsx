import { useState, type FormEvent } from 'react'
import type { Tables } from '../lib/database.types.ts'
import { distanceMeters, getPosition, searchSupermarkets, type LatLon, type OsmSupermarket } from '../lib/geo.ts'
import { describeError, supabase } from '../lib/supabase.ts'

type Store = Tables<'stores'>

interface Props {
  householdId: string
  stores: Store[]
  selectedId: string
  onSelect: (storeId: string) => void
  onCreated: (store: Store) => void
  onClose: () => void
}

const meters = (here: LatLon, s: LatLon) => `${Math.round(distanceMeters(here, s) / 10) * 10} m`

export function StorePicker({ householdId, stores, selectedId, onSelect, onCreated, onClose }: Props) {
  const [here, setHere] = useState<LatLon | null>(null)
  const [nearby, setNearby] = useState<OsmSupermarket[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [name, setName] = useState('')
  const [error, setError] = useState<string | null>(null)

  async function search() {
    setBusy(true)
    setError(null)
    try {
      const position = await getPosition()
      if (!position) return setError('Standort nicht verfügbar. Bitte den Standortzugriff erlauben.')
      setHere(position)
      setNearby(await searchSupermarkets(position))
    } catch (e) {
      setError(describeError(e as Error))
    } finally {
      setBusy(false)
    }
  }

  async function create(store: Omit<Tables<'stores'>, 'id' | 'created_at' | 'household_id'>) {
    const { data, error } = await supabase
      .from('stores')
      .insert({ ...store, household_id: householdId })
      .select()
      .single()
    if (error) return setError(describeError(error))
    onCreated(data)
  }

  function addManual(event: FormEvent) {
    event.preventDefault()
    if (name.trim()) void create({ name: name.trim(), chain: null, osm_id: null, lat: null, lon: null })
  }

  const known = new Set(stores.map((s) => s.osm_id))
  const fresh = nearby?.filter((m) => !known.has(m.osmId)).slice(0, 15) ?? []
  const byDistance = here
    ? [...stores].sort((a, b) => distanceOrLast(here, a) - distanceOrLast(here, b))
    : stores

  return (
    <div className="card stores">
      <h2>
        Markt wählen
        <button className="link" onClick={onClose}>
          Schließen
        </button>
      </h2>
      <ul>
        <li>
          <button className="option" aria-pressed={selectedId === ''} onClick={() => onSelect('')}>
            Ohne Markt <small>Standard-Reihenfolge</small>
          </button>
        </li>
        {byDistance.map((s) => (
          <li key={s.id}>
            <button className="option" aria-pressed={selectedId === s.id} onClick={() => onSelect(s.id)}>
              {s.name}
              <small>
                {[s.chain !== s.name && s.chain, here && s.lat !== null && s.lon !== null && meters(here, { lat: s.lat, lon: s.lon })]
                  .filter(Boolean)
                  .join(' · ')}
              </small>
            </button>
          </li>
        ))}
      </ul>

      <button onClick={() => void search()} disabled={busy}>
        {busy ? 'Suche …' : 'In der Nähe suchen'}
      </button>
      {nearby && fresh.length === 0 && <p className="hint">Keine weiteren Supermärkte im Umkreis von 1,5 km.</p>}
      {fresh.length > 0 && (
        <ul>
          {fresh.map((m) => (
            <li key={m.osmId}>
              <button
                className="option"
                onClick={() =>
                  void create({ name: m.name, chain: m.chain, osm_id: m.osmId, lat: m.lat, lon: m.lon })
                }
              >
                + {m.name}
                <small>{[m.address, here && meters(here, m)].filter(Boolean).join(' · ')}</small>
              </button>
            </li>
          ))}
        </ul>
      )}

      <form onSubmit={addManual} className="add">
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Markt von Hand anlegen" aria-label="Marktname" />
        <button type="submit" disabled={!name.trim()}>
          +
        </button>
      </form>
      {error && <p className="error">{error}</p>}
      <p className="hint">Die Suche schickt den ungefähren Standort (auf ca. 100 m gerundet) an OpenStreetMap.</p>
    </div>
  )
}

/** Märkte ohne Koordinaten ans Ende. */
function distanceOrLast(here: LatLon, s: Store) {
  return s.lat === null || s.lon === null ? Number.MAX_VALUE : distanceMeters(here, { lat: s.lat, lon: s.lon })
}

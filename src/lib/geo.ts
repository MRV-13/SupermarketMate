export interface LatLon {
  lat: number
  lon: number
}

/** Luftlinie in Metern (Haversine). */
export function distanceMeters(a: LatLon, b: LatLon): number {
  const rad = Math.PI / 180
  const dLat = (b.lat - a.lat) * rad
  const dLon = (b.lon - a.lon) * rad
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2
  return 2 * 6371000 * Math.asin(Math.sqrt(h))
}

const LOCATION_ERRORS: Record<number, string> = {
  1: 'Standortzugriff ist nicht erlaubt. iPhone: Einstellungen › Datenschutz & Sicherheit › Ortungsdienste › Safari-Websites › „Beim Verwenden der App“.',
  2: 'Standort konnte nicht bestimmt werden. Sind die Ortungsdienste an?',
  3: 'Standortbestimmung dauert zu lange. Bitte noch einmal versuchen.',
}

function locate(options: PositionOptions): Promise<LatLon> {
  return new Promise((resolve, reject) =>
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lon: p.coords.longitude }),
      (e) => reject(new Error(LOCATION_ERRORS[e.code] ?? e.message)),
      options,
    ),
  )
}

/** Aktueller Standort. Erst genau (GPS); klappt das nicht, ungenauer per WLAN/Mobilfunk. Wirft Fehler mit deutscher Meldung. */
export async function getPosition(): Promise<LatLon> {
  if (!('geolocation' in navigator)) throw new Error('Dieser Browser kann den Standort nicht bestimmen.')
  try {
    return await locate({ enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 })
  } catch (e) {
    if ((e as Error).message === LOCATION_ERRORS[1]) throw e
    return locate({ enableHighAccuracy: false, timeout: 15000, maximumAge: 300000 })
  }
}

/** Nächster Markt mit Koordinaten innerhalb von maxMeters, sonst undefined. */
export function nearestStore<T extends { lat: number | null; lon: number | null }>(
  stores: readonly T[],
  here: LatLon,
  maxMeters = 150,
): T | undefined {
  let best: T | undefined
  let bestDistance = maxMeters
  for (const s of stores) {
    if (s.lat === null || s.lon === null) continue
    const d = distanceMeters(here, { lat: s.lat, lon: s.lon })
    if (d <= bestDistance) [best, bestDistance] = [s, d]
  }
  return best
}

export interface OsmSupermarket extends LatLon {
  osmId: string
  name: string
  chain: string | null
  address: string | null
}

/** Ketten anhand ihrer Wikidata-ID (Nominatim liefert `brand:wikidata`, aber nicht `brand`). */
const CHAINS: Record<string, string> = {
  Q41171672: 'Aldi Süd',
  Q41171373: 'Aldi Nord',
  Q151954: 'Lidl',
  Q16968817: 'Rewe',
  Q284688: 'Penny',
  Q701755: 'Edeka',
  Q879858: 'Netto',
  Q685967: 'Kaufland',
}

interface NominatimPlace {
  osm_type: string
  osm_id: number
  lat: string
  lon: string
  name?: string
  extratags?: Record<string, string> | null
  address?: Record<string, string>
}

/** Antwort von Nominatim in Supermärkte umwandeln, nach Entfernung sortiert. */
export function parseNominatim(places: NominatimPlace[], here: LatLon): OsmSupermarket[] {
  const markets = places.map((p) => {
    const tags = p.extratags ?? {}
    const street = [p.address?.road, p.address?.house_number].filter(Boolean).join(' ')
    // shortcut: unbekannte Ketten bleiben ohne Kette (keine Kettenvorlage); bei Bedarf die Tabelle CHAINS ergänzen.
    const chain = tags.brand ?? CHAINS[tags['brand:wikidata']] ?? null
    return {
      osmId: `${p.osm_type}/${p.osm_id}`,
      name: p.name || chain || 'Supermarkt',
      chain,
      address: street || null,
      lat: Number(p.lat),
      lon: Number(p.lon),
    }
  })
  return markets.sort((a, b) => distanceMeters(here, a) - distanceMeters(here, b))
}

/**
 * Supermärkte im Umkreis aus OpenStreetMap (Nominatim).
 * Der Standort geht auf ca. 100 m gerundet an nominatim.openstreetmap.org (Drittanbieter).
 */
export async function searchSupermarkets(here: LatLon, radiusMeters = 1500): Promise<OsmSupermarket[]> {
  const dLat = radiusMeters / 111320
  const dLon = dLat / Math.cos((here.lat * Math.PI) / 180)
  const box = [here.lon - dLon, here.lat + dLat, here.lon + dLon, here.lat - dLat].map((v) => v.toFixed(3)).join(',')
  const params = new URLSearchParams({
    q: '[supermarket]',
    format: 'jsonv2',
    viewbox: box,
    bounded: '1',
    limit: '40',
    extratags: '1',
    addressdetails: '1',
  })
  const response = await fetch(`https://nominatim.openstreetmap.org/search?${params}`, {
    signal: AbortSignal.timeout(15000),
  }).catch(() => null)
  if (!response?.ok)
    throw new Error(`Marktsuche fehlgeschlagen (${response?.status ?? 'keine Verbindung'}). Bitte gleich noch einmal versuchen.`)
  return parseNominatim(await response.json(), here)
}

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

interface OverpassElement {
  type: string
  id: number
  lat?: number
  lon?: number
  center?: LatLon
  tags?: Record<string, string>
}

/** Antwort der Overpass-API in Supermärkte umwandeln, nach Entfernung sortiert. */
export function parseOverpass(json: { elements?: OverpassElement[] }, here: LatLon): OsmSupermarket[] {
  const markets: OsmSupermarket[] = []
  for (const e of json.elements ?? []) {
    const lat = e.lat ?? e.center?.lat
    const lon = e.lon ?? e.center?.lon
    if (lat === undefined || lon === undefined) continue
    const tags = e.tags ?? {}
    const street = [tags['addr:street'], tags['addr:housenumber']].filter(Boolean).join(' ')
    markets.push({
      osmId: `${e.type}/${e.id}`,
      name: tags.name ?? tags.brand ?? 'Supermarkt',
      chain: tags.brand ?? null,
      address: street || null,
      lat,
      lon,
    })
  }
  return markets.sort((a, b) => distanceMeters(here, a) - distanceMeters(here, b))
}

/**
 * Supermärkte im Umkreis aus OpenStreetMap.
 * Der Standort geht auf ca. 100 m gerundet an overpass-api.de (Drittanbieter).
 */
export async function searchSupermarkets(here: LatLon, radiusMeters = 1500): Promise<OsmSupermarket[]> {
  const lat = here.lat.toFixed(3)
  const lon = here.lon.toFixed(3)
  const query = `[out:json][timeout:15];nwr["shop"="supermarket"](around:${radiusMeters},${lat},${lon});out center tags;`
  // Der öffentliche Server ist öfter kurz überlastet (502/504): einmal nach kurzer Pause wiederholen.
  let status = 0
  for (const pause of [0, 2000]) {
    await new Promise((resolve) => setTimeout(resolve, pause))
    const response = await fetch('https://overpass-api.de/api/interpreter', {
      method: 'POST',
      body: new URLSearchParams({ data: query }),
      signal: AbortSignal.timeout(20000),
    }).catch(() => null)
    if (response?.ok) return parseOverpass(await response.json(), here)
    status = response?.status ?? 0
  }
  throw new Error(`Marktsuche fehlgeschlagen (${status || 'keine Verbindung'}). Bitte gleich noch einmal versuchen.`)
}

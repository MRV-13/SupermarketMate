import { describe, expect, it } from 'vitest'
import { distanceMeters, nearestStore, parseOverpass } from './geo.ts'

const here = { lat: 50.0, lon: 8.0 }

describe('distanceMeters', () => {
  it('misst 0,001° Breite als ca. 111 m', () => {
    expect(distanceMeters(here, { lat: 50.001, lon: 8.0 })).toBeCloseTo(111.2, 0)
  })
})

describe('nearestStore', () => {
  const stores = [
    { id: 'fern', lat: 50.01, lon: 8.0 },
    { id: 'ohne', lat: null, lon: null },
    { id: 'nah', lat: 50.0009, lon: 8.0 },
    { id: 'näher', lat: 50.0005, lon: 8.0 },
  ]
  it('wählt den nächsten Markt im Umkreis', () => {
    expect(nearestStore(stores, here)?.id).toBe('näher')
  })
  it('liefert nichts außerhalb des Umkreises', () => {
    expect(nearestStore(stores, here, 50)).toBeUndefined()
  })
})

describe('parseOverpass', () => {
  it('liest Knoten und Flächen, Kette aus brand, sortiert nach Entfernung', () => {
    const markets = parseOverpass(
      {
        elements: [
          { type: 'way', id: 2, center: { lat: 50.002, lon: 8.0 }, tags: { brand: 'Rewe', name: 'REWE City' } },
          {
            type: 'node',
            id: 1,
            lat: 50.001,
            lon: 8.0,
            tags: { brand: 'Aldi Süd', 'addr:street': 'Hauptstr.', 'addr:housenumber': '5' },
          },
          { type: 'node', id: 3, lat: 50.003, lon: 8.0 },
          { type: 'relation', id: 4 },
        ],
      },
      here,
    )
    expect(markets).toEqual([
      { osmId: 'node/1', name: 'Aldi Süd', chain: 'Aldi Süd', address: 'Hauptstr. 5', lat: 50.001, lon: 8.0 },
      { osmId: 'way/2', name: 'REWE City', chain: 'Rewe', address: null, lat: 50.002, lon: 8.0 },
      { osmId: 'node/3', name: 'Supermarkt', chain: null, address: null, lat: 50.003, lon: 8.0 },
    ])
  })
})

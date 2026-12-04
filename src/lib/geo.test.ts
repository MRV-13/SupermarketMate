import { describe, expect, it } from 'vitest'
import { distanceMeters, nearestStore, parseNominatim } from './geo.ts'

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

describe('parseNominatim', () => {
  it('liest Kette aus brand:wikidata, Adresse, sortiert nach Entfernung', () => {
    const markets = parseNominatim(
      [
        { osm_type: 'way', osm_id: 2, lat: '50.002', lon: '8.0', name: 'REWE City', extratags: { 'brand:wikidata': 'Q16968817' } },
        {
          osm_type: 'node',
          osm_id: 1,
          lat: '50.001',
          lon: '8.0',
          name: '',
          extratags: { 'brand:wikidata': 'Q41171672' },
          address: { road: 'Hauptstr.', house_number: '5' },
        },
        { osm_type: 'node', osm_id: 3, lat: '50.003', lon: '8.0', extratags: null },
      ],
      here,
    )
    expect(markets).toEqual([
      { osmId: 'node/1', name: 'Aldi Süd', chain: 'Aldi Süd', address: 'Hauptstr. 5', lat: 50.001, lon: 8.0 },
      { osmId: 'way/2', name: 'REWE City', chain: 'Rewe', address: null, lat: 50.002, lon: 8.0 },
      { osmId: 'node/3', name: 'Supermarkt', chain: null, address: null, lat: 50.003, lon: 8.0 },
    ])
  })
})

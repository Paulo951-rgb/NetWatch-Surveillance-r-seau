import { describe, expect, it } from 'vitest'
import { createPinnedLookup } from '../src/main/services/net/http'

describe('épinglage DNS du client HTTP', () => {
  const addresses = [
    { address: '93.184.216.34', family: 4 as const },
    { address: '2606:2800:220:1:248:1893:25c8:1946', family: 6 as const }
  ]

  it('renvoie une adresse unique quand Node ne demande pas toutes les familles', () => {
    let received: unknown[] = []
    createPinnedLookup(addresses)('example.com', {}, (...args) => {
      received = args
    })
    expect(received).toEqual([null, '93.184.216.34', 4])
  })

  it('renvoie un tableau quand Node demande all: true', () => {
    let received: unknown[] = []
    createPinnedLookup(addresses)('example.com', { all: true }, (...args) => {
      received = args
    })
    expect(received[0]).toBeNull()
    expect(received[1]).toEqual([
      { address: '93.184.216.34', family: 4 },
      { address: '2606:2800:220:1:248:1893:25c8:1946', family: 6 }
    ])
  })
})

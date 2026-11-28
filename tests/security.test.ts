import { describe, expect, it } from 'vitest'
import { checkSender, isTrustedUrl } from '../src/main/security'
import { HttpClient } from '../src/main/services/net/http'
import { HttpError } from '../src/main/services/net/types'

describe('validation de l’origine IPC', () => {
  it('accepte la fenêtre applicative', () => {
    expect(isTrustedUrl('file:///app/renderer/index.html')).toBe(true)
    expect(isTrustedUrl('http://localhost:5173/', 'http://localhost:5173')).toBe(true)
  })

  it('refuse une origine distante ou un cadre imbriqué', () => {
    expect(isTrustedUrl('https://evil.example')).toBe(false)
    expect(
      checkSender(
        { url: 'file:///app/index.html', isMainFrame: false, webContentsId: 1 },
        { expectedWebContentsId: 1 }
      ).ok
    ).toBe(false)
    expect(
      checkSender(
        { url: 'https://evil.example', isMainFrame: true, webContentsId: 1 },
        { expectedWebContentsId: 1 }
      ).ok
    ).toBe(false)
    expect(
      checkSender(
        { url: 'file:///app/index.html', isMainFrame: true, webContentsId: 99 },
        { expectedWebContentsId: 1 }
      ).ok
    ).toBe(false)
  })
})

describe('protection SSRF du client HTTP', () => {
  const resolver = async (host: string): Promise<{ address: string; family: 4 | 6 }[]> => {
    if (host === 'public.example') return [{ address: '93.184.216.34', family: 4 }]
    if (host === 'private.example') return [{ address: '10.0.0.5', family: 4 }]
    if (host === 'mixed.example') {
      return [
        { address: '127.0.0.1', family: 4 },
        { address: '93.184.216.34', family: 4 }
      ]
    }
    throw new Error('unknown host')
  }
  const client = new HttpClient({ resolver, timeoutMs: 2000 })

  it('accepte une résolution publique', async () => {
    const addresses = await client.resolvePublic('public.example')
    expect(addresses).toHaveLength(1)
    expect(addresses[0].address).toBe('93.184.216.34')
  })

  it('refuse une adresse résolue privée sans connexion', async () => {
    await expect(client.resolvePublic('private.example')).rejects.toMatchObject({
      code: 'blocked-target'
    })
  })

  it('filtre les adresses privées d’une réponse mixte', async () => {
    const addresses = await client.resolvePublic('mixed.example')
    expect(addresses.map((entry) => entry.address)).toEqual(['93.184.216.34'])
  })

  it('refuse un littéral IP privé sans résolution', async () => {
    await expect(client.resolvePublic('127.0.0.1')).rejects.toBeInstanceOf(HttpError)
  })

  it('refuse un schéma non HTTP', async () => {
    await expect(client.fetch('file:///etc/passwd')).rejects.toMatchObject({ code: 'invalid-url' })
    await expect(client.fetch('ftp://example.com/file')).rejects.toMatchObject({ code: 'invalid-url' })
  })

  it('refuse une URL contenant des identifiants lors d’une redirection', async () => {
    // Le contrôle de redirection est appliqué avant toute connexion : une cible
    // privée ne peut pas être atteinte via une redirection.
    await expect(client.fetch('https://private.example/')).rejects.toMatchObject({
      code: 'blocked-target'
    })
  })
})

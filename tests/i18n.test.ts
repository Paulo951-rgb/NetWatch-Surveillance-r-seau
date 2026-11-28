import { describe, expect, it } from 'vitest'
import { fr } from '../src/renderer/src/i18n/fr'
import { en } from '../src/renderer/src/i18n/en'
import { translate } from '../src/renderer/src/i18n'

describe('dictionnaires i18n', () => {
  it('les deux langues exposent exactement les mêmes clés', () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(fr).sort())
  })

  it('aucune traduction n’est vide', () => {
    for (const dictionary of [fr, en]) {
      for (const [key, value] of Object.entries(dictionary)) {
        expect(value.trim(), key).not.toBe('')
      }
    }
  })

  it('les libellés essentiels sont réellement traduits', () => {
    expect(translate('fr', 'nav.dashboard')).toBe('Tableau de bord')
    expect(translate('en', 'nav.dashboard')).toBe('Dashboard')
    expect(translate('en', 'results.findings')).toBe('Findings')
    expect(translate('en', 'settings.data')).not.toBe(fr['settings.data'])
  })

  it('interpole les variables', () => {
    expect(translate('fr', 'monitoring.intervalLabel', { hours: 24 })).toBe('Toutes les 24 h')
    expect(translate('en', 'monitoring.intervalLabel', { hours: 12 })).toBe('Every 12 h')
    expect(translate('fr', 'tls.days', { count: 3 })).toContain('3')
  })

  it('retombe proprement sur la clé inconnue', () => {
    expect(translate('fr', 'cle.inexistante' as never)).toBe('cle.inexistante')
  })

  it('couvre les états et gravités', () => {
    for (const key of ['severity.info', 'severity.low', 'severity.medium', 'severity.high'] as const) {
      expect(translate('fr', key)).not.toBe('')
      expect(translate('en', key)).not.toBe('')
    }
  })
})

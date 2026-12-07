import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  CLE_BROUILLON_CONSTAT_DDE, DUREE_CONSTAT_DDE_JOURS, PREFIXE_CLES_CONSTAT_DDE, effacerConstatDde, enregistrerBrouillonConstatDde,
  lireBrouillonConstatDde, purgerConstatDdePerime,
} from '@/lib/vitfixsignal/constat-dde/stockage'

// Enregistrement local des réponses du constat (relecture du 07/12/2026) : clé hors du miroir « fixit_ », effacement
// automatique à 30 jours sans modification, bouton d'effacement qui ne laisse aucune clé de l'outil.

const JETON = 'a'.repeat(32)
const AUTRE = 'b'.repeat(32)
const JOUR = 24 * 60 * 60 * 1000
const T0 = Date.UTC(2026, 11, 7, 10)
const VALEURS = { adresse: '12 rue des Tilleuls', A_qual: 'loc', nat: ['canal'] }

const clesOutil = (): string[] =>
  [localStorage, sessionStorage].flatMap((s) => Array.from({ length: s.length }, (_, i) => s.key(i) ?? '')).filter((c) => c.startsWith(PREFIXE_CLES_CONSTAT_DDE))

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
})

describe('constat dégât des eaux : enregistrement local', () => {
  it('la clé n’est jamais préfixée « fixit_ » (miroir vers le serveur)', () => {
    expect(PREFIXE_CLES_CONSTAT_DDE.startsWith('fixit_')).toBe(false)
    expect(CLE_BROUILLON_CONSTAT_DDE.startsWith(PREFIXE_CLES_CONSTAT_DDE)).toBe(true)
    expect(enregistrerBrouillonConstatDde({ jeton: JETON, etape: 2, valeurs: VALEURS }, T0)).toBe(true)
    const toutes = Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i) ?? '')
    expect(toutes).toEqual([CLE_BROUILLON_CONSTAT_DDE])
    expect(toutes.some((c) => c.startsWith('fixit_'))).toBe(false)
  })

  it('enregistre puis relit les réponses et l’étape', () => {
    enregistrerBrouillonConstatDde({ jeton: JETON, etape: 4, valeurs: VALEURS }, T0)
    expect(lireBrouillonConstatDde(JETON, T0 + JOUR)).toEqual({ jeton: JETON, etape: 4, modifieLe: T0, valeurs: VALEURS })
  })

  it('un constat commencé depuis un autre QR code n’est pas repris, et n’est pas effacé', () => {
    enregistrerBrouillonConstatDde({ jeton: JETON, etape: 1, valeurs: VALEURS }, T0)
    expect(lireBrouillonConstatDde(AUTRE, T0)).toBeNull()
    expect(lireBrouillonConstatDde(JETON, T0)).not.toBeNull()
  })

  it(`effacement automatique après ${DUREE_CONSTAT_DDE_JOURS} jours sans modification`, () => {
    expect(DUREE_CONSTAT_DDE_JOURS).toBe(30)
    enregistrerBrouillonConstatDde({ jeton: JETON, etape: 1, valeurs: VALEURS }, T0)
    expect(purgerConstatDdePerime(T0 + 30 * JOUR)).toBe(true)
    expect(clesOutil()).toHaveLength(1)
    expect(purgerConstatDdePerime(T0 + 30 * JOUR + 1)).toBe(false)
    expect(clesOutil()).toEqual([])
    expect(lireBrouillonConstatDde(JETON, T0 + 31 * JOUR)).toBeNull()
  })

  it('une modification repousse l’effacement', () => {
    enregistrerBrouillonConstatDde({ jeton: JETON, etape: 1, valeurs: VALEURS }, T0)
    enregistrerBrouillonConstatDde({ jeton: JETON, etape: 2, valeurs: VALEURS }, T0 + 20 * JOUR)
    expect(lireBrouillonConstatDde(JETON, T0 + 45 * JOUR)?.etape).toBe(2)
  })

  it('« Effacer mes réponses » : plus aucune clé de l’outil, les autres clés restent', () => {
    enregistrerBrouillonConstatDde({ jeton: JETON, etape: 1, valeurs: VALEURS }, T0)
    localStorage.setItem(`${PREFIXE_CLES_CONSTAT_DDE}autre`, '1')
    sessionStorage.setItem(`${PREFIXE_CLES_CONSTAT_DDE}session`, '1')
    localStorage.setItem('fixit_devis', 'conserve')
    localStorage.setItem('autre', 'conserve')
    expect(clesOutil()).toHaveLength(3)
    expect(effacerConstatDde()).toBe(true)
    expect(clesOutil()).toEqual([])
    expect(localStorage.getItem('fixit_devis')).toBe('conserve')
    expect(localStorage.getItem('autre')).toBe('conserve')
    expect(lireBrouillonConstatDde(JETON, T0)).toBeNull()
  })

  it('contenu illisible ou incomplet : écarté et effacé, sans erreur ni trace dans la console', () => {
    const erreur = vi.spyOn(console, 'error').mockImplementation(() => {})
    const avertissement = vi.spyOn(console, 'warn').mockImplementation(() => {})
    for (const contenu of ['{pas du json', '"texte"', '{"jeton":"x"}', JSON.stringify({ jeton: JETON, modifieLe: 'hier', valeurs: {} })]) {
      localStorage.setItem(CLE_BROUILLON_CONSTAT_DDE, contenu)
      expect(lireBrouillonConstatDde(JETON, T0)).toBeNull()
      expect(clesOutil()).toEqual([])
    }
    expect(erreur).not.toHaveBeenCalled()
    expect(avertissement).not.toHaveBeenCalled()
    erreur.mockRestore()
    avertissement.mockRestore()
  })

  it('réponses relues nettoyées : une clé inconnue glissée dans le stockage n’entre pas dans l’outil', () => {
    localStorage.setItem(CLE_BROUILLON_CONSTAT_DDE, JSON.stringify({ jeton: JETON, etape: -3, modifieLe: T0, valeurs: { adresse: 'a', pirate: 'b', A_qual: 'x' } }))
    expect(lireBrouillonConstatDde(JETON, T0)).toEqual({ jeton: JETON, etape: 0, modifieLe: T0, valeurs: { adresse: 'a' } })
  })

  it('stockage refusé par le navigateur : faux, sans exception', () => {
    const pose = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('plein', 'QuotaExceededError') })
    expect(enregistrerBrouillonConstatDde({ jeton: JETON, etape: 0, valeurs: VALEURS }, T0)).toBe(false)
    pose.mockRestore()
  })
})

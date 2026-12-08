import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  DUREE_CONSTAT_DDE_JOURS, NB_MAX_CONSTATS_DDE, PREFIXE_CLES_CONSTAT_DDE, cleBrouillonConstatDde, effacerConstatDde,
  enregistrerBrouillonConstatDde, enregistrerEtapeConstatDde, lireBrouillonConstatDde, purgerConstatDdePerime,
} from '@/lib/vitfixsignal/constat-dde/stockage'

// Enregistrement local des réponses du constat (relecture du 07/12/2026, corrections du 08/12/2026) : clés hors du miroir
// « fixit_ » ; un constat par QR code (trois au plus sur l'appareil) ; chacun gardé 30 jours au plus après la dernière
// MODIFICATION d'une réponse (changer d'étape ou reprendre ne repousse rien) ; l'effacement ne touche que le constat du
// QR code ouvert.

const JETON = 'a'.repeat(32)
const AUTRE = 'b'.repeat(32)
const JOUR = 24 * 60 * 60 * 1000
const T0 = Date.UTC(2026, 11, 7, 10)
const VALEURS = { adresse: '12 rue des Tilleuls', A_qual: 'loc', nat: ['canal'] }

const clesOutil = (): string[] =>
  [localStorage, sessionStorage].flatMap((s) => Array.from({ length: s.length }, (_, i) => s.key(i) ?? '')).filter((c) => c.startsWith(PREFIXE_CLES_CONSTAT_DDE))
  .sort((a, b) => a.localeCompare(b))

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
})

describe('constat dégât des eaux : enregistrement local', () => {
  it('la clé n’est jamais préfixée « fixit_ » (miroir vers le serveur) ; une clé par QR code', () => {
    expect(PREFIXE_CLES_CONSTAT_DDE.startsWith('fixit_')).toBe(false)
    expect(cleBrouillonConstatDde(JETON).startsWith(PREFIXE_CLES_CONSTAT_DDE)).toBe(true)
    expect(cleBrouillonConstatDde(JETON)).not.toBe(cleBrouillonConstatDde(AUTRE))
    expect(enregistrerBrouillonConstatDde({ jeton: JETON, etape: 2, valeurs: VALEURS }, T0)).toBe(true)
    const toutes = Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i) ?? '')
    expect(toutes).toEqual([cleBrouillonConstatDde(JETON)])
    expect(toutes.some((c) => c.startsWith('fixit_'))).toBe(false)
  })

  it('enregistre puis relit les réponses et l’étape', () => {
    enregistrerBrouillonConstatDde({ jeton: JETON, etape: 4, valeurs: VALEURS }, T0)
    expect(lireBrouillonConstatDde(JETON, T0 + JOUR)).toEqual({ jeton: JETON, etape: 4, modifieLe: T0, valeurs: VALEURS })
  })

  it('deux immeubles, deux constats : aucun n’écrase l’autre, chacun se relit par son QR code', () => {
    enregistrerBrouillonConstatDde({ jeton: JETON, etape: 1, valeurs: { adresse: 'Immeuble A' } }, T0)
    enregistrerBrouillonConstatDde({ jeton: AUTRE, etape: 3, valeurs: { adresse: 'Immeuble B' } }, T0 + JOUR)
    enregistrerBrouillonConstatDde({ jeton: JETON, etape: 2, valeurs: { adresse: 'Immeuble A', faita: 'Paris' } }, T0 + 2 * JOUR)
    expect(lireBrouillonConstatDde(JETON, T0 + 3 * JOUR)).toEqual({ jeton: JETON, etape: 2, modifieLe: T0 + 2 * JOUR, valeurs: { adresse: 'Immeuble A', faita: 'Paris' } })
    expect(lireBrouillonConstatDde(AUTRE, T0 + 3 * JOUR)).toEqual({ jeton: AUTRE, etape: 3, modifieLe: T0 + JOUR, valeurs: { adresse: 'Immeuble B' } })
    expect(clesOutil()).toEqual([cleBrouillonConstatDde(JETON), cleBrouillonConstatDde(AUTRE)])
  })

  it(`${NB_MAX_CONSTATS_DDE} constats au plus : un constat de plus remplace le plus ancien, jamais celui qu’on modifie`, () => {
    expect(NB_MAX_CONSTATS_DDE).toBe(3)
    const jetons = ['c', 'd', 'e', 'f'].map((l) => l.repeat(32))
    enregistrerBrouillonConstatDde({ jeton: jetons[0], etape: 0, valeurs: VALEURS }, T0 + 2 * JOUR)
    enregistrerBrouillonConstatDde({ jeton: jetons[1], etape: 0, valeurs: VALEURS }, T0)
    enregistrerBrouillonConstatDde({ jeton: jetons[2], etape: 0, valeurs: VALEURS }, T0 + JOUR)
    // Modifier un constat existant n'évince personne.
    enregistrerBrouillonConstatDde({ jeton: jetons[2], etape: 1, valeurs: VALEURS }, T0 + 3 * JOUR)
    expect(clesOutil()).toHaveLength(3)
    expect(enregistrerBrouillonConstatDde({ jeton: jetons[3], etape: 0, valeurs: VALEURS }, T0 + 4 * JOUR)).toBe(true)
    expect(clesOutil()).toEqual([jetons[0], jetons[2], jetons[3]].map(cleBrouillonConstatDde))
    expect(lireBrouillonConstatDde(jetons[1], T0 + 4 * JOUR)).toBeNull()
  })

  it(`gardé ${DUREE_CONSTAT_DDE_JOURS} jours au plus après la dernière modification ; chaque constat a son propre délai`, () => {
    expect(DUREE_CONSTAT_DDE_JOURS).toBe(30)
    enregistrerBrouillonConstatDde({ jeton: JETON, etape: 1, valeurs: VALEURS }, T0)
    enregistrerBrouillonConstatDde({ jeton: AUTRE, etape: 1, valeurs: VALEURS }, T0 + 10 * JOUR)
    expect(purgerConstatDdePerime(T0 + 30 * JOUR)).toBe(true)
    expect(clesOutil()).toHaveLength(2)
    expect(purgerConstatDdePerime(T0 + 30 * JOUR + 1)).toBe(true)
    expect(clesOutil()).toEqual([cleBrouillonConstatDde(AUTRE)])
    expect(purgerConstatDdePerime(T0 + 41 * JOUR)).toBe(false)
    expect(clesOutil()).toEqual([])
    expect(lireBrouillonConstatDde(JETON, T0 + 31 * JOUR)).toBeNull()
  })

  it('une modification d’une réponse repousse l’effacement', () => {
    enregistrerBrouillonConstatDde({ jeton: JETON, etape: 1, valeurs: VALEURS }, T0)
    enregistrerBrouillonConstatDde({ jeton: JETON, etape: 2, valeurs: { ...VALEURS, faita: 'Paris' } }, T0 + 20 * JOUR)
    expect(lireBrouillonConstatDde(JETON, T0 + 45 * JOUR)?.etape).toBe(2)
  })

  it('changer d’étape ne repousse pas l’effacement : l’étape est gardée, la date de modification reste', () => {
    enregistrerBrouillonConstatDde({ jeton: JETON, etape: 1, valeurs: VALEURS }, T0)
    expect(enregistrerEtapeConstatDde(JETON, 5, T0 + 20 * JOUR)).toBe(true)
    expect(lireBrouillonConstatDde(JETON, T0 + 20 * JOUR)).toEqual({ jeton: JETON, etape: 5, modifieLe: T0, valeurs: VALEURS })
    expect(lireBrouillonConstatDde(JETON, T0 + 30 * JOUR + 1)).toBeNull()
  })

  it('changer d’étape sans constat enregistré (aucune réponse modifiée) : rien n’est créé', () => {
    expect(enregistrerEtapeConstatDde(JETON, 3, T0)).toBe(true)
    expect(clesOutil()).toEqual([])
    // Constat périmé : l'étape ne le ranime pas.
    enregistrerBrouillonConstatDde({ jeton: JETON, etape: 1, valeurs: VALEURS }, T0)
    expect(enregistrerEtapeConstatDde(JETON, 3, T0 + 31 * JOUR)).toBe(true)
    expect(clesOutil()).toEqual([])
  })

  it('« Effacer mes réponses » : le constat du QR code ouvert seulement ; les autres constats et les autres clés restent', () => {
    enregistrerBrouillonConstatDde({ jeton: JETON, etape: 1, valeurs: VALEURS }, T0)
    enregistrerBrouillonConstatDde({ jeton: AUTRE, etape: 1, valeurs: VALEURS }, T0)
    sessionStorage.setItem(cleBrouillonConstatDde(JETON), '1')
    localStorage.setItem('fixit_devis', 'conserve')
    localStorage.setItem('autre', 'conserve')
    expect(effacerConstatDde(JETON)).toBe(true)
    expect(clesOutil()).toEqual([cleBrouillonConstatDde(AUTRE)])
    expect(localStorage.getItem('fixit_devis')).toBe('conserve')
    expect(localStorage.getItem('autre')).toBe('conserve')
    expect(lireBrouillonConstatDde(JETON, T0)).toBeNull()
    expect(lireBrouillonConstatDde(AUTRE, T0)).not.toBeNull()
  })

  it('appareil qui refuse l’effacement : faux, sans exception', () => {
    enregistrerBrouillonConstatDde({ jeton: JETON, etape: 1, valeurs: VALEURS }, T0)
    const retrait = vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => { throw new DOMException('refus', 'SecurityError') })
    expect(effacerConstatDde(JETON)).toBe(false)
    retrait.mockRestore()
  })

  it('contenu illisible, incomplet ou rangé sous la clé d’un autre QR code : écarté et effacé, sans erreur ni trace dans la console', () => {
    const erreur = vi.spyOn(console, 'error').mockImplementation(() => {})
    const avertissement = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const contenus = [
      '{pas du json', '"texte"', '{"jeton":"x"}', JSON.stringify({ jeton: JETON, modifieLe: 'hier', valeurs: {} }),
      JSON.stringify({ jeton: AUTRE, etape: 1, modifieLe: T0, valeurs: {} }),
    ]
    for (const contenu of contenus) {
      localStorage.setItem(cleBrouillonConstatDde(JETON), contenu)
      expect(lireBrouillonConstatDde(JETON, T0)).toBeNull()
      expect(clesOutil()).toEqual([])
    }
    expect(erreur).not.toHaveBeenCalled()
    expect(avertissement).not.toHaveBeenCalled()
    erreur.mockRestore()
    avertissement.mockRestore()
  })

  it('purge : toute clé de l’outil qui n’est pas un constat lisible est retirée (ancienne forme, session), le reste du stockage reste', () => {
    enregistrerBrouillonConstatDde({ jeton: JETON, etape: 1, valeurs: VALEURS }, T0)
    localStorage.setItem(`${PREFIXE_CLES_CONSTAT_DDE}v1`, JSON.stringify({ jeton: AUTRE, etape: 1, modifieLe: T0, valeurs: {} }))
    localStorage.setItem(cleBrouillonConstatDde(AUTRE), '{pas du json')
    sessionStorage.setItem(`${PREFIXE_CLES_CONSTAT_DDE}session`, '1')
    localStorage.setItem('fixit_devis', 'conserve')
    expect(purgerConstatDdePerime(T0 + JOUR)).toBe(true)
    expect(clesOutil()).toEqual([cleBrouillonConstatDde(JETON)])
    expect(localStorage.getItem('fixit_devis')).toBe('conserve')
  })

  it('réponses relues nettoyées : une clé inconnue glissée dans le stockage n’entre pas dans l’outil', () => {
    localStorage.setItem(cleBrouillonConstatDde(JETON), JSON.stringify({ jeton: JETON, etape: -3, modifieLe: T0, valeurs: { adresse: 'a', pirate: 'b', A_qual: 'x' } }))
    expect(lireBrouillonConstatDde(JETON, T0)).toEqual({ jeton: JETON, etape: 0, modifieLe: T0, valeurs: { adresse: 'a' } })
  })

  it('stockage refusé par le navigateur : faux, sans exception', () => {
    enregistrerBrouillonConstatDde({ jeton: JETON, etape: 0, valeurs: VALEURS }, T0)
    const pose = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('plein', 'QuotaExceededError') })
    expect(enregistrerBrouillonConstatDde({ jeton: JETON, etape: 0, valeurs: VALEURS }, T0)).toBe(false)
    expect(enregistrerEtapeConstatDde(JETON, 2, T0)).toBe(false)
    pose.mockRestore()
  })
})

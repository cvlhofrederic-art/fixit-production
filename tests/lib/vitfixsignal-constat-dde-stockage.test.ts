import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  DUREE_CONSTAT_DDE_JOURS, NB_MAX_CONSTATS_DDE, PREFIXE_CLES_CONSTAT_DDE, cleBrouillonConstatDde, constatDdeCommence,
  effacerConstatDde, enregistrerBrouillonConstatDde, enregistrerEtapeConstatDde, enregistrerLienConstatDde, garderPreuveConstatDde, oublierLienConstatDde,
  lireBrouillonConstatDde, purgerConstatDdePerime,
} from '@/lib/vitfixsignal/constat-dde/stockage'

// Enregistrement local des réponses du constat (relecture du 07/12/2026, corrections du 08/12/2026) : clés hors du miroir
// « fixit_ » ; un constat par QR code (trois au plus sur l'appareil) ; chacun gardé 30 jours au plus après la dernière
// MODIFICATION d'une réponse (changer d'étape ou reprendre ne repousse rien) ; l'effacement ne touche que le constat du
// QR code ouvert.

const JETON = 'a'.repeat(32)
const AUTRE = 'b'.repeat(32)
const JOUR = 24 * 60 * 60 * 1000
const T0 = Date.UTC(2026, 11, 7, 10)
const VALEURS = { s_adr: '12 rue des Tilleuls', a_qual: 'loc', n_nat: ['canal'], a_ok: true }
const ID_LIEN = '11111111-2222-4333-8444-555555555555'
const PREUVE = `${ID_LIEN}.66666666-7777-4888-8999-aaaaaaaaaaaa.${Math.floor(T0 / 1000) + 30 * 86400}.${'c'.repeat(64)}`
const LIEN = { id: ID_LIEN, suivi: 'd'.repeat(64), role: 'voisin' as const, partie: 'B' as const, jeton: 'e'.repeat(64), creeLe: '2026-12-07T10:00:00.000Z', expireLe: '2027-01-06T10:00:00.000Z' }
/** Brouillon complet tel que le stockage doit le rendre. */
const complet = (jeton: string, etape: number, modifieLe: number, valeurs: object, preuve: string | null = null, lien: object | null = null) =>
  ({ format: 'signaleau-1', jeton, etape, modifieLe, valeurs, preuve, lien })

const clesOutil = (): string[] =>
  [localStorage, sessionStorage].flatMap((s) => Array.from({ length: s.length }, (_, i) => s.key(i) ?? '')).filter((c) => c.startsWith(PREFIXE_CLES_CONSTAT_DDE))
  .sort((a, b) => a.localeCompare(b))

/** Réseau simulé : seule l'annulation du lien d'un brouillon purgé en part (audit du lot 2, B2). */
const reseau = vi.fn(async (_url: string, _init?: RequestInit) => new Response(JSON.stringify({ etat: 'annule' }), { status: 200 }))

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  reseau.mockClear()
  vi.stubGlobal('fetch', reseau)
})
afterEach(() => {
  vi.unstubAllGlobals()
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
    expect(lireBrouillonConstatDde(JETON, T0 + JOUR)).toEqual(complet(JETON, 4, T0, VALEURS))
  })

  it('deux immeubles, deux constats : aucun n’écrase l’autre, chacun se relit par son QR code', () => {
    enregistrerBrouillonConstatDde({ jeton: JETON, etape: 1, valeurs: { s_adr: 'Immeuble A' } }, T0)
    enregistrerBrouillonConstatDde({ jeton: AUTRE, etape: 3, valeurs: { s_adr: 'Immeuble B' } }, T0 + JOUR)
    enregistrerBrouillonConstatDde({ jeton: JETON, etape: 2, valeurs: { s_adr: 'Immeuble A', s_faita: 'Paris' } }, T0 + 2 * JOUR)
    expect(lireBrouillonConstatDde(JETON, T0 + 3 * JOUR)).toEqual(complet(JETON, 2, T0 + 2 * JOUR, { s_adr: 'Immeuble A', s_faita: 'Paris' }))
    expect(lireBrouillonConstatDde(AUTRE, T0 + 3 * JOUR)).toEqual(complet(AUTRE, 3, T0 + JOUR, { s_adr: 'Immeuble B' }))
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
    enregistrerBrouillonConstatDde({ jeton: JETON, etape: 2, valeurs: { ...VALEURS, s_faita: 'Paris' } }, T0 + 20 * JOUR)
    expect(lireBrouillonConstatDde(JETON, T0 + 45 * JOUR)?.etape).toBe(2)
  })

  it('changer d’étape ne repousse pas l’effacement : l’étape est gardée, la date de modification reste', () => {
    enregistrerBrouillonConstatDde({ jeton: JETON, etape: 1, valeurs: VALEURS }, T0)
    expect(enregistrerEtapeConstatDde(JETON, 5, T0 + 20 * JOUR)).toBe(true)
    expect(lireBrouillonConstatDde(JETON, T0 + 20 * JOUR)).toEqual(complet(JETON, 5, T0, VALEURS))
    expect(lireBrouillonConstatDde(JETON, T0 + 30 * JOUR + 1)).toBeNull()
  })

  it('changer d’étape sans constat enregistré (aucune réponse modifiée) : rien n’est créé', () => {
    expect(enregistrerEtapeConstatDde(JETON, 3, T0)).toBe(true)
    expect(clesOutil()).toEqual([])
    // Constat périmé : l'étape ne le ranime pas (ni date ni étape changées). Elle ne le retire pas non plus : c'est
    // l'affaire de l'ouverture d'une page (purge) ou de la réponse suivante, qui le remplace (N1).
    enregistrerBrouillonConstatDde({ jeton: JETON, etape: 1, valeurs: VALEURS }, T0)
    const avant = localStorage.getItem(cleBrouillonConstatDde(JETON))
    expect(enregistrerEtapeConstatDde(JETON, 3, T0 + 31 * JOUR)).toBe(true)
    expect(localStorage.getItem(cleBrouillonConstatDde(JETON))).toBe(avant)
    expect(lireBrouillonConstatDde(JETON, T0 + 31 * JOUR)).toBeNull()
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

  it('brouillon Signal’Eau : réponses, preuve et lien d’invitation relus à l’identique ; l’étape garde preuve et lien', () => {
    expect(enregistrerBrouillonConstatDde({ jeton: JETON, etape: 3, valeurs: VALEURS, preuve: PREUVE, lien: LIEN }, T0)).toBe(true)
    expect(lireBrouillonConstatDde(JETON, T0)).toEqual(complet(JETON, 3, T0, VALEURS, PREUVE, LIEN))
    expect(JSON.parse(localStorage.getItem(cleBrouillonConstatDde(JETON)) ?? '{}').format).toBe('signaleau-1')
    enregistrerEtapeConstatDde(JETON, 6, T0 + JOUR)
    expect(lireBrouillonConstatDde(JETON, T0 + JOUR)).toEqual(complet(JETON, 6, T0, VALEURS, PREUVE, LIEN))
  })

  it('lien du syndic : jeton null ; sans preuve ni lien, null pour les deux', () => {
    const syndic = { ...LIEN, role: 'syndic' as const, jeton: null }
    enregistrerBrouillonConstatDde({ jeton: JETON, etape: 0, valeurs: VALEURS, lien: syndic }, T0)
    expect(lireBrouillonConstatDde(JETON, T0)).toEqual(complet(JETON, 0, T0, VALEURS, null, syndic))
    enregistrerBrouillonConstatDde({ jeton: AUTRE, etape: 0, valeurs: VALEURS }, T0)
    expect(lireBrouillonConstatDde(AUTRE, T0)).toEqual(complet(AUTRE, 0, T0, VALEURS, null, null))
  })

  it('une preuve expirée reste dans le brouillon (la reprise décide) ; la date du lien ne purge rien', () => {
    const expiree = `${ID_LIEN}.66666666-7777-4888-8999-aaaaaaaaaaaa.1000000000.${'c'.repeat(64)}`
    enregistrerBrouillonConstatDde({ jeton: JETON, etape: 0, valeurs: VALEURS, preuve: expiree }, T0)
    expect(lireBrouillonConstatDde(JETON, T0 + JOUR)?.preuve).toBe(expiree)
  })

  it('aucune signature n’est jamais écrite : clés sig et signature, images data:image/', () => {
    const valeurs = {
      ...VALEURS, sig: 'data:image/png;base64,AAAA', signature: 'x', a_sig: 'data:image/png;base64,BBBB', b_sig_img: 'data:image/svg+xml;base64,CCCC',
      liste: ['ok', 'data:image/png;base64,DDDD'],
    }
    enregistrerBrouillonConstatDde({ jeton: JETON, etape: 1, valeurs }, T0)
    const texte = localStorage.getItem(cleBrouillonConstatDde(JETON)) ?? ''
    expect(texte).not.toContain('data:image/')
    expect(texte).not.toContain('"sig"')
    expect(texte).not.toContain('"signature"')
    // Une liste qui porte un fichier embarqué n'est pas gardée du tout (règle de l'instantané d'un lien).
    expect(lireBrouillonConstatDde(JETON, T0)?.valeurs).toEqual(VALEURS)
  })

  // Vague de correction du lot 1 (10/12/2026) : une seule règle « signature ou photo », celle des liens.
  it('règle de l’instantané d’un lien : clés sig…, signature, photo, fichier embarqué quelle que soit la casse ; « Fait à » et « Le » gardés', () => {
    const valeurs = {
      ...VALEURS, sig_lieu: 'Ville Exemple', sig_date: '2026-12-07', sigA: 'x', b_signature: 'x', photo_1: 'x',
      piece: '  DATA:application/pdf;base64,AAAA',
    }
    enregistrerBrouillonConstatDde({ jeton: JETON, etape: 1, valeurs }, T0)
    expect(lireBrouillonConstatDde(JETON, T0)?.valeurs).toEqual({ ...VALEURS, sig_lieu: 'Ville Exemple', sig_date: '2026-12-07' })
  })

  it('clé « __proto__ » dans un brouillon stocké : le prototype des réponses lues ne change pas', () => {
    const brut = JSON.stringify(complet(JETON, 0, T0, VALEURS)).replace('"valeurs":{', '"valeurs":{"__proto__":["x"],')
    expect(brut).toContain('__proto__')
    localStorage.setItem(cleBrouillonConstatDde(JETON), brut)
    const lues = lireBrouillonConstatDde(JETON, T0)?.valeurs
    expect(lues).toMatchObject(VALEURS)
    expect(Object.getPrototypeOf(lues)).toBe(Object.prototype)
    expect(Array.isArray(Object.getPrototypeOf(lues))).toBe(false)
  })

  it('une signature glissée dans un brouillon déjà stocké est retirée à la lecture', () => {
    localStorage.setItem(cleBrouillonConstatDde(JETON), JSON.stringify(complet(JETON, 0, T0, { ...VALEURS, sig: 'x', autre: 'data:image/png;base64,E' })))
    expect(lireBrouillonConstatDde(JETON, T0)?.valeurs).toEqual(VALEURS)
  })

  it('brouillon à l’ancien format (sans « signaleau-1 ») : lu comme absent et effacé ; la purge l’efface aussi', () => {
    const ancien = JSON.stringify({ jeton: JETON, etape: 1, modifieLe: T0, valeurs: { adresse: 'a' } })
    localStorage.setItem(cleBrouillonConstatDde(JETON), ancien)
    expect(lireBrouillonConstatDde(JETON, T0)).toBeNull()
    expect(clesOutil()).toEqual([])
    localStorage.setItem(cleBrouillonConstatDde(JETON), ancien)
    localStorage.setItem(cleBrouillonConstatDde(AUTRE), JSON.stringify({ ...JSON.parse(ancien), format: 'v1', jeton: AUTRE }))
    expect(purgerConstatDdePerime(T0)).toBe(false)
    expect(clesOutil()).toEqual([])
  })

  it('forme inattendue : null et clé effacée (valeur, preuve, lien mal formés, rôle inconnu)', () => {
    const base = complet(JETON, 1, T0, VALEURS)
    const mauvais: object[] = [
      { ...base, valeurs: { ...VALEURS, n: 3 } }, { ...base, valeurs: { ...VALEURS, n: null } }, { ...base, valeurs: { ...VALEURS, n: [1] } },
      { ...base, valeurs: { ...VALEURS, n: { a: 'b' } } }, { ...base, valeurs: ['a'] }, { ...base, valeurs: null }, { ...base, valeurs: undefined },
      { ...base, preuve: 12 }, { ...base, preuve: 'pas-une-preuve' }, { ...base, preuve: undefined },
      { ...base, lien: 'x' }, { ...base, lien: { ...LIEN, role: 'proprietaire' } }, { ...base, lien: { ...LIEN, suivi: 'court' } },
      { ...base, lien: { ...LIEN, jeton: 'zz' } }, { ...base, lien: { ...LIEN, jeton: null } }, { ...base, lien: { ...LIEN, role: 'syndic', jeton: 'e'.repeat(64) } },
      { ...base, lien: { ...LIEN, partie: 'C' } }, { ...base, lien: { ...LIEN, id: '' } }, { ...base, lien: { ...LIEN, creeLe: 'hier' } },
      { ...base, lien: { ...LIEN, expireLe: 5 } }, { ...base, lien: { ...LIEN, expireLe: undefined } },
    ]
    for (const brouillon of mauvais) {
      localStorage.setItem(cleBrouillonConstatDde(JETON), JSON.stringify(brouillon))
      expect(lireBrouillonConstatDde(JETON, T0)).toBeNull()
      expect(clesOutil()).toEqual([])
    }
  })

  it('stockage refusé par le navigateur : faux, sans exception', () => {
    enregistrerBrouillonConstatDde({ jeton: JETON, etape: 0, valeurs: VALEURS }, T0)
    const pose = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('plein', 'QuotaExceededError') })
    expect(enregistrerBrouillonConstatDde({ jeton: JETON, etape: 0, valeurs: VALEURS }, T0)).toBe(false)
    expect(enregistrerEtapeConstatDde(JETON, 2, T0)).toBe(false)
    pose.mockRestore()
  })
})

// Plan Signal'Eau du 09/12/2026, tâche 12, corrections du 10/12/2026 : la preuve de signalement n'est écrite à l'ouverture
// de l'outil que sur un constat commencé (origine connue) ; sinon elle attend la première réponse. Un brouillon sans
// origine ne prend jamais la place d'un constat commencé : il est retiré en premier.
describe('constat Signal’Eau : preuve gardée à l’ouverture, constat commencé', () => {
  const COMMENCE = { origin: 'voisin', me: 'A', s_adr: '12 rue Fictive' }

  it('constat commencé : la preuve s’ajoute sans changer la date de modification, les réponses, l’étape ni le lien', () => {
    enregistrerBrouillonConstatDde({ jeton: JETON, etape: 3, valeurs: COMMENCE, lien: LIEN }, T0)
    expect(garderPreuveConstatDde(JETON, PREUVE, T0 + JOUR)).toBe(true)
    expect(lireBrouillonConstatDde(JETON, T0 + JOUR)).toEqual(complet(JETON, 3, T0, COMMENCE, PREUVE, LIEN))
  })

  it('aucun constat commencé pour ce QR code (aucun brouillon, sans origine, origine inconnue) : rien n’est écrit', () => {
    expect(garderPreuveConstatDde(JETON, PREUVE, T0)).toBe(false)
    expect(clesOutil()).toEqual([])
    for (const valeurs of [{ s_adr: '12 rue Fictive' }, { ...COMMENCE, origin: 'bidon' }]) {
      enregistrerBrouillonConstatDde({ jeton: JETON, etape: 0, valeurs }, T0)
      expect(garderPreuveConstatDde(JETON, PREUVE, T0 + JOUR)).toBe(false)
      expect(lireBrouillonConstatDde(JETON, T0 + JOUR)).toEqual(complet(JETON, 0, T0, valeurs))
    }
  })

  it('stockage plein (écriture refusée) : faux, sans exception, aucun constat retiré', () => {
    enregistrerBrouillonConstatDde({ jeton: JETON, etape: 1, valeurs: COMMENCE }, T0)
    enregistrerBrouillonConstatDde({ jeton: AUTRE, etape: 1, valeurs: COMMENCE }, T0)
    const avant = clesOutil()
    const ecrire = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('plein', 'QuotaExceededError') })
    expect(garderPreuveConstatDde(JETON, PREUVE, T0 + JOUR)).toBe(false)
    ecrire.mockRestore()
    expect(clesOutil()).toEqual(avant)
    expect(lireBrouillonConstatDde(JETON, T0 + JOUR)?.preuve).toBeNull()
  })

  it('brouillon sans origine : retiré avant tout constat commencé quand il faut de la place', () => {
    const [c, d, x, y] = ['c', 'd', 'e', 'f'].map((l) => l.repeat(32))
    enregistrerBrouillonConstatDde({ jeton: c, etape: 2, valeurs: COMMENCE, lien: LIEN }, T0)
    enregistrerBrouillonConstatDde({ jeton: d, etape: 1, valeurs: COMMENCE }, T0 + JOUR)
    // Brouillon sans origine (version précédente de l'outil, ou réponses de départ seules), le plus récent des trois.
    enregistrerBrouillonConstatDde({ jeton: x, etape: 0, valeurs: { s_adr: '12 rue Fictive' }, preuve: PREUVE }, T0 + 2 * JOUR)
    enregistrerBrouillonConstatDde({ jeton: y, etape: 0, valeurs: COMMENCE }, T0 + 3 * JOUR)
    expect(clesOutil()).toEqual([c, d, y].map(cleBrouillonConstatDde))
    expect(lireBrouillonConstatDde(c, T0 + 3 * JOUR)).toEqual(complet(c, 2, T0, COMMENCE, null, LIEN))
  })

  it('constat commencé = une origine connue ; ni un brouillon sans origine, ni une origine inconnue, ni l’absence de constat', () => {
    expect(constatDdeCommence(JETON, T0)).toBe(false)
    enregistrerBrouillonConstatDde({ jeton: JETON, etape: 0, valeurs: { s_adr: '12 rue Fictive', origin: '' }, preuve: PREUVE }, T0)
    expect(constatDdeCommence(JETON, T0)).toBe(false)
    enregistrerBrouillonConstatDde({ jeton: JETON, etape: 0, valeurs: { ...COMMENCE, origin: 'bidon' } }, T0)
    expect(constatDdeCommence(JETON, T0)).toBe(false)
    enregistrerBrouillonConstatDde({ jeton: JETON, etape: 0, valeurs: { ...COMMENCE, origin: 'toString' } }, T0)
    expect(constatDdeCommence(JETON, T0)).toBe(false)
    enregistrerBrouillonConstatDde({ jeton: JETON, etape: 0, valeurs: COMMENCE }, T0)
    expect(constatDdeCommence(JETON, T0)).toBe(true)
  })
})

// Plan Signal'Eau du 09/12/2026, tâche 13 : le lien d'invitation de l'autre partie se garde (ou s'oublie : reprise faite
// après le PDF, annulation) sans dater le constat ; seule une réponse modifiée le date.
describe('constat Signal’Eau : lien d’invitation gardé sans dater le constat', () => {
  const COMMENCE = { origin: 'voisin', me: 'A', s_adr: '12 rue Fictive' }

  it('lien posé puis retiré : ni la date de modification, ni les réponses, ni l’étape, ni la preuve ne changent', () => {
    enregistrerBrouillonConstatDde({ jeton: JETON, etape: 3, valeurs: COMMENCE, preuve: PREUVE }, T0)
    expect(enregistrerLienConstatDde(JETON, LIEN, T0 + JOUR)).toBe(true)
    expect(lireBrouillonConstatDde(JETON, T0 + JOUR)).toEqual(complet(JETON, 3, T0, COMMENCE, PREUVE, LIEN))
    expect(oublierLienConstatDde(JETON, ID_LIEN, T0 + 2 * JOUR)).toBe(true)
    expect(lireBrouillonConstatDde(JETON, T0 + 2 * JOUR)).toEqual(complet(JETON, 3, T0, COMMENCE, PREUVE, null))
  })

  it('aucun constat enregistré : un lien ne peut pas être gardé (faux, rien n’est créé) ; le retirer réussit', () => {
    expect(enregistrerLienConstatDde(JETON, LIEN, T0)).toBe(false)
    expect(clesOutil()).toEqual([])
    expect(oublierLienConstatDde(JETON, ID_LIEN, T0)).toBe(true)
    expect(clesOutil()).toEqual([])
  })

  // Revue finale de la branche (I1, deux onglets) : l'identifiant, la clé de suivi et le jeton d'un lien ne vivent que
  // dans le brouillon. Un onglet resté ouvert, qui ne connaît pas le lien créé depuis par un autre, réécrivait le
  // brouillon sans lui : plus personne ne pouvait lire la réponse de l'invité ni annuler le lien.
  it('deux onglets : une réponse enregistrée sans lien ni preuve garde ceux qui sont déjà sur l’appareil', () => {
    // Onglet A : constat commencé, sans preuve ni lien. Onglet B : la preuve arrive, puis le lien est créé.
    enregistrerBrouillonConstatDde({ jeton: JETON, etape: 1, valeurs: COMMENCE }, T0)
    enregistrerBrouillonConstatDde({ jeton: JETON, etape: 3, valeurs: COMMENCE, preuve: PREUVE }, T0 + 1000)
    expect(enregistrerLienConstatDde(JETON, LIEN, T0 + 2000)).toBe(true)
    // Onglet A, resté ouvert : une réponse modifiée y réenregistre le brouillon.
    const suivantes = { ...COMMENCE, a_nom: 'Camille Exemple' }
    expect(enregistrerBrouillonConstatDde({ jeton: JETON, etape: 2, valeurs: suivantes }, T0 + JOUR)).toBe(true)
    const garde = lireBrouillonConstatDde(JETON, T0 + JOUR)
    expect(garde).toEqual(complet(JETON, 2, T0 + JOUR, suivantes, PREUVE, LIEN))
    expect(garde?.lien?.suivi).toBe(LIEN.suivi)
  })

  it('un lien ou une preuve donnés à l’enregistrement remplacent ceux qui sont gardés', () => {
    const autreLien = { ...LIEN, id: 'autre-lien', suivi: 'f'.repeat(64) }
    const autrePreuve = PREUVE.replace(/c{64}$/, 'd'.repeat(64))
    enregistrerBrouillonConstatDde({ jeton: JETON, etape: 3, valeurs: COMMENCE, preuve: PREUVE, lien: LIEN }, T0)
    enregistrerBrouillonConstatDde({ jeton: JETON, etape: 3, valeurs: COMMENCE, preuve: autrePreuve, lien: autreLien }, T0 + 1000)
    expect(lireBrouillonConstatDde(JETON, T0 + 1000)).toEqual(complet(JETON, 3, T0 + 1000, COMMENCE, autrePreuve, autreLien))
  })

  it('oubli voulu d’un lien : celui qui est nommé seulement ; le lien créé depuis par un autre onglet reste', () => {
    const autreLien = { ...LIEN, id: 'autre-lien', suivi: 'f'.repeat(64) }
    enregistrerBrouillonConstatDde({ jeton: JETON, etape: 3, valeurs: COMMENCE, preuve: PREUVE, lien: autreLien }, T0)
    expect(oublierLienConstatDde(JETON, ID_LIEN, T0 + 1000)).toBe(true)
    expect(lireBrouillonConstatDde(JETON, T0 + 1000)?.lien).toEqual(autreLien)
    expect(oublierLienConstatDde(JETON, 'autre-lien', T0 + 2000)).toBe(true)
    expect(lireBrouillonConstatDde(JETON, T0 + 2000)).toEqual(complet(JETON, 3, T0, COMMENCE, PREUVE, null))
    // Oublié pour de bon : une réponse modifiée ensuite ne le fait pas revenir.
    enregistrerBrouillonConstatDde({ jeton: JETON, etape: 3, valeurs: COMMENCE }, T0 + 3000)
    expect(lireBrouillonConstatDde(JETON, T0 + 3000)?.lien).toBeNull()
  })

  // Un lien écrit par-dessus un autre (page qui n'a pas su qu'une autre en avait créé un) : la clé de suivi du premier
  // serait perdue, sa réponse en ligne sans plus personne pour la lire. Il est annulé au mieux, comme le lien d'un
  // constat retiré de l'appareil.
  it('lien gardé par-dessus un autre lien encore valable : le lien remplacé est annulé au mieux, une fois ; le même lien regardé de nouveau, aucune requête', async () => {
    const autreLien = { ...LIEN, id: '99999999-2222-4333-8444-555555555555', suivi: 'f'.repeat(64), jeton: 'a'.repeat(64) }
    enregistrerBrouillonConstatDde({ jeton: JETON, etape: 3, valeurs: COMMENCE, preuve: PREUVE }, T0)
    expect(enregistrerLienConstatDde(JETON, LIEN, T0 + 1000)).toBe(true)
    expect(enregistrerLienConstatDde(JETON, LIEN, T0 + 2000)).toBe(true)
    await Promise.resolve()
    expect(reseau).not.toHaveBeenCalled()
    expect(enregistrerLienConstatDde(JETON, autreLien, T0 + 3000)).toBe(true)
    expect(lireBrouillonConstatDde(JETON, T0 + 3000)?.lien).toEqual(autreLien)
    await Promise.resolve()
    expect(reseau.mock.calls.map(([url, init]) => [url, JSON.parse(String(init?.body))])).toEqual([
      ['/api/vitfixsignal/constat/suivi', { id: ID_LIEN, suivi: LIEN.suivi, action: 'annuler' }],
    ])
  })

  it('lien gardé par-dessus un lien déjà expiré, ou écriture refusée : aucune annulation', async () => {
    const expire = { ...LIEN, expireLe: new Date(T0 + 500).toISOString() }
    const autreLien = { ...LIEN, id: '99999999-2222-4333-8444-555555555555', suivi: 'f'.repeat(64) }
    enregistrerBrouillonConstatDde({ jeton: JETON, etape: 3, valeurs: COMMENCE, preuve: PREUVE, lien: expire }, T0)
    expect(enregistrerLienConstatDde(JETON, autreLien, T0 + 1000)).toBe(true)
    await Promise.resolve()
    expect(reseau).not.toHaveBeenCalled()
    const refus = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('plein', 'QuotaExceededError') })
    expect(enregistrerLienConstatDde(JETON, LIEN, T0 + 2000)).toBe(false)
    refus.mockRestore()
    await Promise.resolve()
    expect(reseau).not.toHaveBeenCalled()
    expect(lireBrouillonConstatDde(JETON, T0 + 2000)?.lien).toEqual(autreLien)
  })

  // Dernier commit de la revue finale (N1, décision 74). Un constat gardé périmé (ou illisible) ne donne ni sa preuve ni
  // son lien à qui ne les connaît pas : une page neuve ne le reprend pas. Mais la page restée ouverte sur ce constat,
  // qui enregistre une réponse, connaît son lien et sa preuve : elle les donne en repli (lienConnu, preuveConnue), pris
  // seulement quand rien de lisible n'est gardé. Rien n'est alors perdu, et aucune annulation ne part.
  describe('constat gardé périmé, illisible ou absent au moment d’enregistrer une réponse', () => {
    /** Lien créé 20 jours après la dernière modification : il court encore 20 jours après la péremption du constat. */
    const LIEN_TARDIF = { ...LIEN, creeLe: new Date(T0 + 20 * JOUR).toISOString(), expireLe: new Date(T0 + 50 * JOUR).toISOString() }
    const APRES = T0 + 31 * JOUR
    const annulations = () => reseau.mock.calls.map(([url, init]) => [url, JSON.parse(String(init?.body))])
    const perime = () => enregistrerBrouillonConstatDde({ jeton: JETON, etape: 3, valeurs: COMMENCE, preuve: PREUVE, lien: LIEN_TARDIF }, T0)

    it('qui ne connaît ni le lien ni la preuve du constat périmé ne les reprend pas ; le lien qui court encore, dont la clé est perdue, est annulé au mieux, une fois', async () => {
      perime()
      expect(enregistrerBrouillonConstatDde({ jeton: JETON, etape: 0, valeurs: COMMENCE }, APRES)).toBe(true)
      expect(lireBrouillonConstatDde(JETON, APRES)).toEqual(complet(JETON, 0, APRES, COMMENCE, null, null))
      await Promise.resolve()
      expect(annulations()).toEqual([['/api/vitfixsignal/constat/suivi', { id: ID_LIEN, suivi: LIEN.suivi, action: 'annuler' }]])
    })

    it('page restée ouverte, qui connaît le lien et la preuve : une réponse changée les garde, le constat est redaté, aucune annulation ne part', async () => {
      perime()
      const suivantes = { ...COMMENCE, a_nom: 'Camille Exemple' }
      expect(enregistrerBrouillonConstatDde({ jeton: JETON, etape: 2, valeurs: suivantes, lienConnu: LIEN_TARDIF, preuveConnue: PREUVE }, APRES)).toBe(true)
      expect(lireBrouillonConstatDde(JETON, APRES)).toEqual(complet(JETON, 2, APRES, suivantes, PREUVE, LIEN_TARDIF))
      await Promise.resolve()
      await Promise.resolve()
      expect(reseau).not.toHaveBeenCalled()
    })

    it('changer d’étape sur la page restée ouverte ne retire pas le constat périmé et n’annule pas son lien ; la réponse suivante garde tout', async () => {
      perime()
      expect(enregistrerEtapeConstatDde(JETON, 1, APRES)).toBe(true)
      await Promise.resolve()
      expect(reseau).not.toHaveBeenCalled()
      expect(JSON.parse(localStorage.getItem(cleBrouillonConstatDde(JETON)) ?? '{}')).toMatchObject({ etape: 3, modifieLe: T0, lien: LIEN_TARDIF })
      expect(enregistrerBrouillonConstatDde({ jeton: JETON, etape: 1, valeurs: COMMENCE, lienConnu: LIEN_TARDIF, preuveConnue: PREUVE }, APRES)).toBe(true)
      expect(lireBrouillonConstatDde(JETON, APRES)).toEqual(complet(JETON, 1, APRES, COMMENCE, PREUVE, LIEN_TARDIF))
      await Promise.resolve()
      expect(reseau).not.toHaveBeenCalled()
    })

    it('l’ouverture d’une page (purge) retire toujours le constat périmé et annule au mieux son lien qui court encore', async () => {
      perime()
      expect(purgerConstatDdePerime(APRES)).toBe(false)
      expect(localStorage.getItem(cleBrouillonConstatDde(JETON))).toBeNull()
      await Promise.resolve()
      expect(annulations()).toEqual([['/api/vitfixsignal/constat/suivi', { id: ID_LIEN, suivi: LIEN.suivi, action: 'annuler' }]])
    })

    it('constat évincé de l’appareil (plus rien sous la clé) ou illisible : le lien et la preuve connus de la page reviennent avec la réponse', async () => {
      perime()
      localStorage.removeItem(cleBrouillonConstatDde(JETON))
      expect(enregistrerBrouillonConstatDde({ jeton: JETON, etape: 2, valeurs: COMMENCE, lienConnu: LIEN_TARDIF, preuveConnue: PREUVE }, T0 + JOUR)).toBe(true)
      expect(lireBrouillonConstatDde(JETON, T0 + JOUR)).toEqual(complet(JETON, 2, T0 + JOUR, COMMENCE, PREUVE, LIEN_TARDIF))
      localStorage.setItem(cleBrouillonConstatDde(JETON), '{illisible')
      expect(enregistrerBrouillonConstatDde({ jeton: JETON, etape: 2, valeurs: COMMENCE, lienConnu: LIEN_TARDIF, preuveConnue: PREUVE }, T0 + JOUR)).toBe(true)
      expect(lireBrouillonConstatDde(JETON, T0 + JOUR)).toEqual(complet(JETON, 2, T0 + JOUR, COMMENCE, PREUVE, LIEN_TARDIF))
      await Promise.resolve()
      expect(reseau).not.toHaveBeenCalled()
    })

    it('constat périmé dont le lien n’est pas celui que la page connaît : le lien connu est gardé, l’autre annulé au mieux', async () => {
      const autre = { ...LIEN_TARDIF, id: '99999999-2222-4333-8444-555555555555', suivi: 'f'.repeat(64) }
      perime()
      expect(enregistrerBrouillonConstatDde({ jeton: JETON, etape: 2, valeurs: COMMENCE, lienConnu: autre, preuveConnue: null }, APRES)).toBe(true)
      expect(lireBrouillonConstatDde(JETON, APRES)).toEqual(complet(JETON, 2, APRES, COMMENCE, null, autre))
      await Promise.resolve()
      expect(annulations()).toEqual([['/api/vitfixsignal/constat/suivi', { id: ID_LIEN, suivi: LIEN.suivi, action: 'annuler' }]])
    })

    it('I1 reste : un constat gardé LISIBLE l’emporte toujours sur ce que la page connaît (autre lien, lien oublié ailleurs, autre preuve)', async () => {
      const connu = { ...LIEN, id: '99999999-2222-4333-8444-555555555555', suivi: 'f'.repeat(64) }
      const autrePreuve = PREUVE.replace(/c{64}$/, 'd'.repeat(64))
      enregistrerBrouillonConstatDde({ jeton: JETON, etape: 3, valeurs: COMMENCE, preuve: PREUVE, lien: LIEN }, T0)
      enregistrerBrouillonConstatDde({ jeton: JETON, etape: 3, valeurs: COMMENCE, lienConnu: connu, preuveConnue: autrePreuve }, T0 + 1000)
      expect(lireBrouillonConstatDde(JETON, T0 + 1000)).toEqual(complet(JETON, 3, T0 + 1000, COMMENCE, PREUVE, LIEN))
      // Lien oublié volontairement par une autre page, constat gardé sans preuve : la page qui les connaît encore ne les remet pas.
      expect(oublierLienConstatDde(JETON, ID_LIEN, T0 + 2000)).toBe(true)
      enregistrerBrouillonConstatDde({ jeton: JETON, etape: 3, valeurs: COMMENCE, lienConnu: LIEN, preuveConnue: autrePreuve }, T0 + 3000)
      expect(lireBrouillonConstatDde(JETON, T0 + 3000)).toEqual(complet(JETON, 3, T0 + 3000, COMMENCE, PREUVE, null))
      await Promise.resolve()
      expect(reseau).not.toHaveBeenCalled()
    })

    it('écriture refusée sur un constat périmé : il reste tel quel sur l’appareil, rien n’est annulé', async () => {
      perime()
      const refus = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('plein', 'QuotaExceededError') })
      expect(enregistrerBrouillonConstatDde({ jeton: JETON, etape: 2, valeurs: COMMENCE, lienConnu: LIEN_TARDIF, preuveConnue: PREUVE }, APRES)).toBe(false)
      refus.mockRestore()
      await Promise.resolve()
      expect(reseau).not.toHaveBeenCalled()
      expect(JSON.parse(localStorage.getItem(cleBrouillonConstatDde(JETON)) ?? '{}')).toMatchObject({ modifieLe: T0, preuve: PREUVE, lien: LIEN_TARDIF })
    })
  })

  it('stockage refusé : faux, sans exception', () => {
    enregistrerBrouillonConstatDde({ jeton: JETON, etape: 1, valeurs: COMMENCE }, T0)
    const ecrire = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('plein', 'QuotaExceededError') })
    expect(enregistrerLienConstatDde(JETON, LIEN, T0)).toBe(false)
    ecrire.mockRestore()
    expect(lireBrouillonConstatDde(JETON, T0)?.lien).toBeNull()
    expect(enregistrerLienConstatDde(JETON, LIEN, T0)).toBe(true)
    const refus = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('plein', 'QuotaExceededError') })
    expect(oublierLienConstatDde(JETON, ID_LIEN, T0)).toBe(false)
    refus.mockRestore()
    expect(lireBrouillonConstatDde(JETON, T0)?.lien).toEqual(LIEN)
  })

  // Tâche 14, correction du tour 2 (arbitrages 42 et 44) : l'empreinte des déclarations vues par l'invité, posée à la
  // création du lien, se garde avec lui. Un brouillon d'avant n'en a pas : il se lit quand même (la signature de
  // l'invité ne sera pas importée).
  it('empreinte du lien : gardée et relue telle quelle, sans dater le constat', () => {
    const avec = { ...LIEN, empreinte: '[["c_orig","B"],["s_adr","12 rue Fictive"]]' }
    enregistrerBrouillonConstatDde({ jeton: JETON, etape: 3, valeurs: COMMENCE, preuve: PREUVE }, T0)
    expect(enregistrerLienConstatDde(JETON, avec, T0 + JOUR)).toBe(true)
    expect(lireBrouillonConstatDde(JETON, T0 + JOUR)).toEqual(complet(JETON, 3, T0, COMMENCE, PREUVE, avec))
    enregistrerBrouillonConstatDde({ jeton: JETON, etape: 4, valeurs: COMMENCE, preuve: PREUVE, lien: avec }, T0)
    expect(lireBrouillonConstatDde(JETON, T0)?.lien).toEqual(avec)
  })

  // Audit de sécurité du lot 2, B2 : le constat est gardé 30 jours après sa dernière modification, son lien 30 jours
  // après sa création, plus tardive. Un brouillon purgé alors que son lien court encore laisserait la réponse de l'invité
  // en ligne sans plus personne pour la lire ni l'annuler : le lien est annulé au mieux, à la purge.
  describe('brouillon retiré de l’appareil alors que son lien court encore', () => {
    /** Lien créé 20 jours après la dernière modification du constat : il expire 20 jours après la purge de celui-ci. */
    const LIEN_TARDIF = { ...LIEN, creeLe: new Date(T0 + 20 * JOUR).toISOString(), expireLe: new Date(T0 + 50 * JOUR).toISOString() }
    const annulations = () => reseau.mock.calls.map(([url, init]) => [url, JSON.parse(String(init?.body))])
    const ANNULATION = ['/api/vitfixsignal/constat/suivi', { id: ID_LIEN, suivi: LIEN.suivi, action: 'annuler' }]
    /** L'annulation part juste après la lecture ou la purge, jamais pendant : le temps de la laisser partir. */
    const apresLecture = () => Promise.resolve()

    it('purge d’un constat périmé : son lien non expiré est annulé, une fois ; la requête ne porte ni cookie ni Referer', async () => {
      enregistrerBrouillonConstatDde({ jeton: JETON, etape: 3, valeurs: COMMENCE, preuve: PREUVE, lien: LIEN_TARDIF }, T0)
      expect(purgerConstatDdePerime(T0 + 30 * JOUR)).toBe(true)
      await apresLecture()
      expect(reseau).not.toHaveBeenCalled()
      expect(purgerConstatDdePerime(T0 + 31 * JOUR)).toBe(false)
      expect(clesOutil()).toEqual([])
      await apresLecture()
      expect(annulations()).toEqual([ANNULATION])
      expect(reseau.mock.calls[0][1]).toMatchObject({ method: 'POST', cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer' })
      // Plus rien sur l'appareil : une seconde purge n'envoie rien.
      purgerConstatDdePerime(T0 + 32 * JOUR)
      await apresLecture()
      expect(reseau).toHaveBeenCalledTimes(1)
    })

    it('constat périmé lu sans purge (outil ou carte de reprise) : même annulation', async () => {
      enregistrerBrouillonConstatDde({ jeton: JETON, etape: 3, valeurs: COMMENCE, preuve: PREUVE, lien: LIEN_TARDIF }, T0)
      expect(lireBrouillonConstatDde(JETON, T0 + 31 * JOUR)).toBeNull()
      await apresLecture()
      expect(annulations()).toEqual([ANNULATION])
    })

    // Correction du tour 1 de la tâche 16 (S5) : l'outil lit le constat dans son rendu (état initial) ; une requête n'a
    // pas à partir de là. La lecture retire le constat, l'annulation part juste après, une seule fois.
    it('la lecture n’envoie rien elle-même : l’annulation part juste après, une fois, même si le constat est relu aussitôt', async () => {
      enregistrerBrouillonConstatDde({ jeton: JETON, etape: 3, valeurs: COMMENCE, preuve: PREUVE, lien: LIEN_TARDIF }, T0)
      expect(lireBrouillonConstatDde(JETON, T0 + 31 * JOUR)).toBeNull()
      expect(clesOutil()).toEqual([])
      // Un rendu refait (mode strict de React) relit aussitôt : plus rien à retirer, donc rien de plus à annuler.
      expect(lireBrouillonConstatDde(JETON, T0 + 31 * JOUR)).toBeNull()
      expect(constatDdeCommence(JETON, T0 + 31 * JOUR)).toBe(false)
      expect(reseau).not.toHaveBeenCalled()
      await apresLecture()
      expect(annulations()).toEqual([ANNULATION])
    })

    it('lien déjà expiré, constat sans lien, constat encore gardé : aucune requête', async () => {
      enregistrerBrouillonConstatDde({ jeton: JETON, etape: 3, valeurs: COMMENCE, preuve: PREUVE, lien: LIEN }, T0)
      enregistrerBrouillonConstatDde({ jeton: AUTRE, etape: 3, valeurs: COMMENCE, preuve: PREUVE }, T0)
      enregistrerBrouillonConstatDde({ jeton: 'c'.repeat(32), etape: 3, valeurs: COMMENCE, preuve: PREUVE, lien: LIEN_TARDIF }, T0 + 10 * JOUR)
      // 31 jours après : les deux premiers sont purgés (lien expiré la veille ; aucun lien), le troisième reste.
      expect(purgerConstatDdePerime(T0 + 31 * JOUR)).toBe(true)
      expect(clesOutil()).toEqual([cleBrouillonConstatDde('c'.repeat(32))])
      await apresLecture()
      expect(reseau).not.toHaveBeenCalled()
    })

    it('constat évincé par un quatrième : son lien non expiré est annulé ; les constats gardés ne perdent rien', async () => {
      const jetons = ['c', 'd', 'e', 'f'].map((l) => l.repeat(32))
      enregistrerBrouillonConstatDde({ jeton: jetons[0], etape: 0, valeurs: COMMENCE, lien: LIEN_TARDIF }, T0)
      enregistrerBrouillonConstatDde({ jeton: jetons[1], etape: 0, valeurs: COMMENCE, lien: { ...LIEN_TARDIF, id: 'autre-lien' } }, T0 + JOUR)
      enregistrerBrouillonConstatDde({ jeton: jetons[2], etape: 0, valeurs: COMMENCE }, T0 + 2 * JOUR)
      expect(reseau).not.toHaveBeenCalled()
      enregistrerBrouillonConstatDde({ jeton: jetons[3], etape: 0, valeurs: COMMENCE }, T0 + 21 * JOUR)
      expect(clesOutil()).toEqual([jetons[1], jetons[2], jetons[3]].map(cleBrouillonConstatDde))
      await apresLecture()
      expect(annulations()).toEqual([ANNULATION])
    })

    it('brouillon mal formé retiré à la lecture, mais dont le lien se lit encore : annulé aussi', async () => {
      localStorage.setItem(cleBrouillonConstatDde(JETON), JSON.stringify({ ...complet(JETON, 3, T0, COMMENCE, PREUVE, LIEN_TARDIF), preuve: 12 }))
      expect(lireBrouillonConstatDde(JETON, T0 + 21 * JOUR)).toBeNull()
      await apresLecture()
      expect(annulations()).toEqual([ANNULATION])
    })

    it('réseau coupé pendant l’annulation : la purge se fait quand même, sans exception ni promesse rejetée', async () => {
      reseau.mockRejectedValueOnce(new TypeError('Failed to fetch'))
      enregistrerBrouillonConstatDde({ jeton: JETON, etape: 3, valeurs: COMMENCE, preuve: PREUVE, lien: LIEN_TARDIF }, T0)
      expect(purgerConstatDdePerime(T0 + 31 * JOUR)).toBe(false)
      await apresLecture()
      await Promise.resolve()
      expect(clesOutil()).toEqual([])
      expect(reseau).toHaveBeenCalledTimes(1)
    })

    it('stockage qui refuse le retrait : le constat reste, son lien n’est pas annulé', async () => {
      enregistrerBrouillonConstatDde({ jeton: JETON, etape: 3, valeurs: COMMENCE, preuve: PREUVE, lien: LIEN_TARDIF }, T0)
      const retrait = vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => { throw new Error('refus') })
      try {
        purgerConstatDdePerime(T0 + 31 * JOUR)
      } finally {
        retrait.mockRestore()
      }
      expect(clesOutil()).toEqual([cleBrouillonConstatDde(JETON)])
      await apresLecture()
      expect(reseau).not.toHaveBeenCalled()
    })
  })

  it('brouillon d’avant l’empreinte : lien relu sans elle ; empreinte d’une autre forme : oubliée, le lien et le constat restent', () => {
    enregistrerBrouillonConstatDde({ jeton: JETON, etape: 3, valeurs: COMMENCE, preuve: PREUVE, lien: LIEN }, T0)
    const lu = lireBrouillonConstatDde(JETON, T0)?.lien
    expect(lu).toEqual(LIEN)
    expect(lu).not.toHaveProperty('empreinte')
    for (const empreinte of [5, null, ['c_orig'], { c_orig: 'B' }, '']) {
      localStorage.setItem(cleBrouillonConstatDde(JETON), JSON.stringify(complet(JETON, 3, T0, COMMENCE, PREUVE, { ...LIEN, empreinte })))
      const relu = lireBrouillonConstatDde(JETON, T0)
      expect(relu, JSON.stringify(empreinte)).toEqual(complet(JETON, 3, T0, COMMENCE, PREUVE, LIEN))
      expect(relu?.lien, JSON.stringify(empreinte)).not.toHaveProperty('empreinte')
    }
  })
})

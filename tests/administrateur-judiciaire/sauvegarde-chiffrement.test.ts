import { describe, expect, it } from 'vitest'
import {
  ErreurSauvegarde,
  ITERATIONS_PBKDF2,
  LONGUEUR_MIN_PHRASE,
  TAILLE_MAX_FICHIER,
  chiffrerSauvegarde,
  dechiffrerSauvegarde,
  lireEnveloppe,
} from '@/lib/administrateur-judiciaire/domain/sauvegarde/chiffrement'

/**
 * Chiffrement de la sauvegarde (décision du 16/12/2026 du responsable du projet) : AES-GCM 256, clé dérivée par
 * PBKDF2-SHA-256 à 600 000 itérations, sel de 16 octets, IV de 12 octets, phrase de 12 caractères au minimum, aucune
 * récupération. Paramètres écrits dans l'en-tête ; taille et en-tête contrôlés AVANT tout déchiffrement. Les tests
 * dérivent avec peu d'itérations (paramètre réservé aux tests), sauf celui de la valeur de production. Données fictives.
 */

const PHRASE = 'phrase fictive de test'
const ITERATIONS_TEST = 1000
const CLAIR = JSON.stringify({ tables: { coproprietaires: [{ id: 'P1', nom: 'Personne Fictive' }] } })
const BASE = { clair: CLAIR, phrase: PHRASE, versionSchema: 6, mode: 'reel' as const, compte: 'a'.repeat(32), creeLe: '2026-12-16T10:00:00.000Z' }

const chiffrer = (surcharge: Partial<typeof BASE> = {}) => chiffrerSauvegarde({ ...BASE, ...surcharge, iterations: ITERATIONS_TEST })
const lire = (texte: string) => lireEnveloppe(texte, { iterationsMinimales: ITERATIONS_TEST })
const codeDe = async (action: () => unknown): Promise<string> => {
  try {
    await action()
  } catch (e) {
    if (e instanceof ErreurSauvegarde) return e.code
    throw e
  }
  return 'aucune erreur'
}

describe('constantes de production', () => {
  it('600 000 itérations, 12 caractères, taille maximale définie', () => {
    expect(ITERATIONS_PBKDF2).toBe(600_000)
    expect(LONGUEUR_MIN_PHRASE).toBe(12)
    expect(TAILLE_MAX_FICHIER).toBeGreaterThan(0)
  })

  it('sans paramètre de test, le fichier porte 600 000 itérations et se relit', async () => {
    const fichier = await chiffrerSauvegarde(BASE)
    const enveloppe = lireEnveloppe(fichier)
    expect(enveloppe.entete.kdf.iterations).toBe(600_000)
    expect(await dechiffrerSauvegarde(enveloppe, PHRASE)).toBe(CLAIR)
  })

  it('un fichier à moins de 600 000 itérations est refusé à la lecture de l’en-tête, sans dérivation', async () => {
    expect(await codeDe(async () => lireEnveloppe(await chiffrer()))).toBe('fichier_illisible')
  })
})

describe('aller-retour et en-tête', () => {
  it('le clair revient ; l’en-tête écrit les paramètres', async () => {
    const enveloppe = lire(await chiffrer())
    expect(enveloppe.entete).toMatchObject({
      format: 'vitfix-aj-sauvegarde',
      versionFormat: 1,
      versionSchema: 6,
      mode: 'reel',
      compte: 'a'.repeat(32),
      creeLe: '2026-12-16T10:00:00.000Z',
      kdf: { algorithme: 'PBKDF2', hachage: 'SHA-256', iterations: ITERATIONS_TEST },
      chiffrement: { algorithme: 'AES-GCM', longueurCle: 256 },
    })
    expect(atob(enveloppe.entete.kdf.sel)).toHaveLength(16)
    expect(atob(enveloppe.entete.chiffrement.iv)).toHaveLength(12)
    expect(await dechiffrerSauvegarde(enveloppe, PHRASE)).toBe(CLAIR)
  })

  it('deux exports du même contenu : sel, IV et chiffré différents', async () => {
    const [a, b] = [lire(await chiffrer()), lire(await chiffrer())]
    expect(a.entete.kdf.sel).not.toBe(b.entete.kdf.sel)
    expect(a.entete.chiffrement.iv).not.toBe(b.entete.chiffrement.iv)
    expect(a.donnees).not.toBe(b.donnees)
  })

  it('le fichier ne contient ni la phrase ni une donnée en clair', async () => {
    const fichier = await chiffrer()
    expect(fichier).not.toContain(PHRASE)
    expect(fichier).not.toContain('Personne Fictive')
    expect(fichier).not.toContain(btoa('Personne Fictive').slice(0, 12))
  })

  it('une phrase saisie en forme décomposée (accents) ouvre un fichier chiffré en forme composée', async () => {
    const fichier = await chiffrer({ phrase: 'clé fictive éprouvée' })
    expect(await dechiffrerSauvegarde(lire(fichier), 'clé fictive éprouvée'.normalize('NFD'))).toBe(CLAIR)
  })
})

describe('refus', () => {
  it('phrase de moins de 12 caractères : refusée au chiffrement et au déchiffrement', async () => {
    expect(await codeDe(() => chiffrer({ phrase: 'onze caract' }))).toBe('phrase_trop_courte')
    const enveloppe = lire(await chiffrer())
    expect(await codeDe(() => dechiffrerSauvegarde(enveloppe, 'court'))).toBe('phrase_trop_courte')
  })

  it('mauvaise phrase : erreur typée', async () => {
    const enveloppe = lire(await chiffrer())
    expect(await codeDe(() => dechiffrerSauvegarde(enveloppe, 'une autre phrase fictive'))).toBe('phrase_incorrecte_ou_fichier_altere')
  })

  it('en-tête modifié (mode, compte, version, date) : le déchiffrement échoue', async () => {
    const fichier = JSON.parse(await chiffrer())
    for (const modification of [{ mode: 'demo' }, { compte: 'b'.repeat(32) }, { versionSchema: 7 }, { creeLe: '2026-12-17T10:00:00.000Z' }]) {
      const altere = lire(JSON.stringify({ ...fichier, entete: { ...fichier.entete, ...modification } }))
      expect(await codeDe(() => dechiffrerSauvegarde(altere, PHRASE))).toBe('phrase_incorrecte_ou_fichier_altere')
    }
  })

  it('chiffré modifié : le déchiffrement échoue', async () => {
    const fichier = JSON.parse(await chiffrer())
    const octets = atob(fichier.donnees)
    const altere = btoa(String.fromCharCode(octets.charCodeAt(0) ^ 1) + octets.slice(1))
    expect(await codeDe(() => dechiffrerSauvegarde(lire(JSON.stringify({ ...fichier, donnees: altere })), PHRASE))).toBe(
      'phrase_incorrecte_ou_fichier_altere',
    )
  })

  it('avant tout déchiffrement : fichier trop volumineux, JSON tronqué, format inconnu, en-tête incomplet', async () => {
    const fichier = await chiffrer()
    const objet = JSON.parse(fichier)
    expect(await codeDe(() => lire('x'.repeat(TAILLE_MAX_FICHIER + 1)))).toBe('fichier_trop_volumineux')
    expect(await codeDe(() => lire(fichier.slice(0, fichier.length - 20)))).toBe('fichier_illisible')
    expect(await codeDe(() => lire('{}'))).toBe('fichier_illisible')
    expect(await codeDe(() => lire(JSON.stringify({ ...objet, entete: { ...objet.entete, format: 'autre' } })))).toBe('format_inconnu')
    expect(await codeDe(() => lire(JSON.stringify({ ...objet, entete: { ...objet.entete, versionFormat: 2 } })))).toBe('format_inconnu')
    expect(await codeDe(() => lire(JSON.stringify({ ...objet, entete: { ...objet.entete, kdf: { ...objet.entete.kdf, sel: 'AAAA' } } })))).toBe(
      'fichier_illisible',
    )
    expect(
      await codeDe(() => lire(JSON.stringify({ ...objet, entete: { ...objet.entete, kdf: { ...objet.entete.kdf, iterations: 1e12 } } }))),
    ).toBe('fichier_illisible')
    expect(await codeDe(() => lire(JSON.stringify({ ...objet, entete: { ...objet.entete, clef: 'en trop' } })))).toBe('fichier_illisible')
  })
})

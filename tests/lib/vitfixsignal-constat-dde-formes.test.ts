// tests/lib/vitfixsignal-constat-dde-formes.test.ts
//
// Vague de correction du lot 1 (10/12/2026), groupe E. Les formes communes du constat (preuve, jeton d'un lien, rôles,
// signature ou photo) vivent dans lib/vitfixsignal/constat-dde/formes.ts, module sans aucun import : la page publique
// du QR code (AppSignalementQr.tsx, lib/vitfixsignal/api.ts) n'entraîne plus zod, le modèle Signal'Eau ni la dérivation
// de clé dans son paquet. Les règles écrites en double n'ont plus qu'une copie.

import { existsSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, resolve, sep } from 'node:path'
import { describe, expect, it } from 'vitest'
import * as formes from '@/lib/vitfixsignal/constat-dde/formes'
import * as liens from '@/lib/vitfixsignal/constat-dde/liens'
import * as preuve from '@/lib/vitfixsignal/constat-dde/preuve'
import { FORMAT_UUID_QR, depuisHexQr, enHexQr } from '@/lib/vitfixsignal/hex'
import * as modele from '@/lib/vitfixsignal/signaleau/modele'

const RACINE = process.cwd()
const source = (chemin: string): string => readFileSync(join(RACINE, chemin), 'utf8')
const court = (fichier: string): string => fichier.slice(RACINE.length + 1).split(sep).join('/')

/** Modules nommés par les imports de valeurs d'un fichier (les « import type » et les imports dynamiques ne comptent pas). */
function importsDeValeurs(fichier: string): string[] {
  const noms: string[] = []
  let courant: string | null = null
  for (const brute of readFileSync(fichier, 'utf8').split('\n')) {
    const ligne = brute.trimEnd()
    if (courant === null) {
      const debut = (ligne.startsWith('import ') || ligne.startsWith('export ')) && !ligne.startsWith('import type ') && !ligne.startsWith('export type ')
      if (!debut) continue
      courant = ligne
    } else {
      courant = `${courant} ${ligne}`
    }
    const nom = /(?: from |^import )'([^']+)'/.exec(courant)?.[1]
    if (nom) {
      noms.push(nom)
      courant = null
    } else if (courant.startsWith('export ') && !courant.startsWith('export {') && !courant.startsWith('export *')) {
      // « export const … », « export function … » : une déclaration, pas un renvoi vers un autre module.
      courant = null
    }
  }
  return noms
}

/** Fichier du dépôt désigné par un import (« @/… » ou relatif) ; null : un paquet. */
function fichierImporte(depuis: string, nom: string): string | null {
  let base: string
  if (nom.startsWith('@/')) base = join(RACINE, nom.slice(2))
  else if (nom.startsWith('.')) base = resolve(dirname(depuis), nom)
  else return null
  if (existsSync(base) && statSync(base).isFile()) return base
  const trouve = ['.ts', '.tsx', '/index.ts', '/index.tsx'].map((suffixe) => `${base}${suffixe}`).find((chemin) => existsSync(chemin))
  if (!trouve) throw new Error(`import introuvable : ${nom} dans ${court(depuis)}`)
  return trouve
}

/** Tout ce qu'un fichier charge avec lui : fichiers du dépôt et paquets, de proche en proche. */
function fermeture(entree: string): { fichiers: string[]; paquets: string[] } {
  const fichiers = new Set<string>()
  const paquets = new Set<string>()
  const aVoir = [join(RACINE, entree)]
  for (let fichier = aVoir.pop(); fichier; fichier = aVoir.pop()) {
    if (fichiers.has(fichier)) continue
    fichiers.add(fichier)
    for (const nom of importsDeValeurs(fichier)) {
      const cible = fichierImporte(fichier, nom)
      if (cible === null) paquets.add(nom)
      else aVoir.push(cible)
    }
  }
  return { fichiers: [...fichiers].map(court), paquets: [...paquets] }
}

describe('constat : formes communes dans un module sans dépendance', () => {
  it.each(['lib/vitfixsignal/constat-dde/formes.ts', 'lib/vitfixsignal/hex.ts'])('%s : aucun import', (chemin) => {
    expect(fermeture(chemin)).toEqual({ fichiers: [chemin], paquets: [] })
    expect(source(chemin)).not.toMatch(/^import /m)
  })

  it.each([
    'components/vitfixsignal/AppSignalementQr.tsx',
    'lib/vitfixsignal/api.ts',
  ])('%s : ni zod, ni les schémas des liens, ni le modèle Signal’Eau, ni la dérivation de clé dans son paquet', (entree) => {
    const { fichiers, paquets } = fermeture(entree)
    expect(paquets).not.toContain('zod')
    expect(fichiers).toContain('lib/vitfixsignal/constat-dde/formes.ts')
    for (const interdit of [
      'lib/vitfixsignal/constat-dde/liens.ts', 'lib/vitfixsignal/constat-dde/devis.ts', 'lib/vitfixsignal/constat-dde/preuve.ts',
      'lib/vitfixsignal/signaleau/modele.ts', 'lib/vitfixsignal/cle-hkdf.ts', 'lib/vitfixsignal/variables.ts',
    ]) expect(fichiers).not.toContain(interdit)
  })

  it('les anciens noms rendent les mêmes objets', () => {
    expect(liens.FORMAT_JETON_LIEN_CONSTAT).toBe(formes.FORMAT_JETON_LIEN_CONSTAT)
    expect(liens.ROLES_LIEN_CONSTAT).toBe(formes.ROLES_LIEN_CONSTAT)
    expect(liens.reponseSignatureOuPhoto).toBe(formes.reponseSignatureOuPhoto)
    expect(preuve.FORMAT_PREUVE_CONSTAT_QR).toBe(formes.FORMAT_PREUVE_CONSTAT_QR)
    // Borne du corps reçu : au-dessus de la longueur exacte d'une preuve (149 caractères).
    expect(formes.PREUVE_LONGUEUR_MAX).toBe(200)
  })

  it('origines du dégât : les clés de formes.ts sont exactement celles du modèle, dans le même ordre, et un seul contrôle', () => {
    expect([...formes.CLES_ORIGINES_SIGNALEAU]).toEqual(Object.keys(modele.ORIGINES_SIGNALEAU))
    expect(modele.estOrigineSignalEau).toBe(formes.estOrigineSignalEau)
    for (const cle of formes.CLES_ORIGINES_SIGNALEAU) expect(formes.estOrigineSignalEau(cle)).toBe(true)
    for (const autre of ['constructor', '__proto__', 'toString', '', 'Voisin', null, undefined, 1, ['voisin']]) {
      expect(formes.estOrigineSignalEau(autre)).toBe(false)
    }
  })
})

describe('règles en double : une seule copie', () => {
  it('borne de la preuve : écrite dans formes.ts seulement', () => {
    expect(source('lib/vitfixsignal/constat-dde/formes.ts').split('PREUVE_LONGUEUR_MAX = ')).toHaveLength(2)
    for (const chemin of ['lib/vitfixsignal/constat-dde/liens.ts', 'lib/vitfixsignal/constat-dde/devis.ts']) {
      expect(source(chemin)).not.toContain('PREUVE_LONGUEUR_MAX = ')
      expect(source(chemin)).toContain('PREUVE_LONGUEUR_MAX')
    }
  })

  it('hexadécimal et forme d’un identifiant : écrits dans hex.ts seulement, pour la preuve et pour les liens de désinscription', () => {
    for (const chemin of ['lib/vitfixsignal/constat-dde/preuve.ts', 'lib/vitfixsignal/diffusion-lien.ts']) {
      const texte = source(chemin)
      for (const copie of ['const enHex', 'function depuisHex', 'const FORMAT_UUID', '.toString(16)', 'Number.parseInt(']) expect(texte).not.toContain(copie)
      expect(texte).toContain("from '@/lib/vitfixsignal/hex'")
    }
    const octets = new Uint8Array([0, 15, 160, 255])
    expect(enHexQr(octets.buffer)).toBe('000fa0ff')
    expect([...depuisHexQr('000fa0ff')]).toEqual([0, 15, 160, 255])
    expect(FORMAT_UUID_QR.test('11111111-2222-4333-8444-555555555555')).toBe(true)
    expect(FORMAT_UUID_QR.test('11111111-2222-4333-8444-55555555555A')).toBe(false)
    expect(FORMAT_UUID_QR.test('11111111-2222-4333-8444-5555555555555')).toBe(false)
  })

  it('« couleur ou null » : le format n’est appliqué qu’à un endroit, dans reglage.ts', () => {
    expect(source('lib/vitfixsignal/constat-dde/reglage.ts').split('FORMAT_COULEUR_SIGNALEAU.test(')).toHaveLength(2)
    for (const chemin of ['lib/vitfixsignal/constat-dde/api-reglage.ts', 'app/api/vitfixsignal/cabinets/[id]/constat-dde/route.ts']) {
      expect(source(chemin)).not.toContain('FORMAT_COULEUR_SIGNALEAU')
      expect(source(chemin)).toContain('couleurOuNullQr(')
    }
  })

  // Revue finale de la branche (D1) : le message au voisin, la page de l'invité et le devis écrivaient l'adresse du
  // sinistre sans le contrôle du PDF, et répétaient le code postal et la ville déjà écrits dans « numéro et rue ».
  it('« code postal et ville déjà écrits dans numéro et rue » : écrit dans le modèle Signal’Eau seulement, repris par le PDF et par les écrans', () => {
    const modeleSignalEau = source('lib/vitfixsignal/signaleau/modele.ts')
    expect(modeleSignalEau.split('export function cpVilleDejaEcritsSignalEau(')).toHaveLength(2)
    for (const chemin of ['lib/vitfixsignal/signaleau/pdf.ts', 'components/vitfixsignal/signaleau/LienSignalEauQr.tsx']) {
      const texte = source(chemin)
      for (const copie of ['function cpVilleDejaEcrits', 'function motsEcrits', 'const mots = ', '.toLocaleLowerCase(']) expect(texte).not.toContain(copie)
      expect(texte).toContain('cpVilleDejaEcritsSignalEau(')
    }
    // Les deux autres écrans passent par la fonction de LienSignalEauQr, sans composer l'adresse eux-mêmes.
    for (const chemin of ['components/vitfixsignal/signaleau/PageLienSignalEauQr.tsx', 'components/vitfixsignal/signaleau/DevisSignalEauQr.tsx']) {
      const texte = source(chemin)
      expect(texte).toContain('adresseSinistreSignalEau(')
      expect(texte).not.toContain("'s_cp'")
      expect(texte).not.toContain('s_ville')
    }
  })

  it('« une ligne de texte saisie » : composée dans liens.ts seulement (texteUneLigneQr), reprise par le devis', () => {
    const composition = 'UNE_LIGNE_SANS_CONTROLE_QR.test(v) && texteStockableQr(v)'
    expect(source('lib/vitfixsignal/constat-dde/liens.ts').split(composition)).toHaveLength(2)
    expect(source('lib/vitfixsignal/constat-dde/liens.ts')).toContain('export const texteUneLigneQr = ')
    const devis = source('lib/vitfixsignal/constat-dde/devis.ts')
    expect(devis).not.toContain('UNE_LIGNE_SANS_CONTROLE_QR')
    expect(devis).toContain('texteUneLigneQr(')
  })

  it('fonction du 09/12/2026 absente (42883 ou cache de PostgREST) : une seule règle, pour le réglage et pour la purge', () => {
    for (const chemin of ['lib/vitfixsignal/constat-dde/serveur-liens.ts', 'app/api/vitfixsignal/cabinets/[id]/constat-dde/route.ts']) {
      expect(source(chemin)).not.toContain("'42883'")
      expect(source(chemin)).toContain('fonctionSignalEauAbsenteQr(')
    }
  })
})

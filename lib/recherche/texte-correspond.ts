/**
 * Filtre d'une liste par saisie libre : champs « Rechercher… » des écrans du tableau de bord pro (membres de
 * l'équipe, annonces du Marketplace, conversations d'un agent IA).
 *
 * Sans tenir compte des accents, de la casse ni de la ponctuation, chaque mot saisi doit se trouver dans l'un des
 * textes de l'élément (nom, e-mail, téléphone, rôle…), n'importe où dans le mot : « pont » trouve « Dupont ». Toutes
 * les écritures comptent (un nom en cyrillique se cherche en cyrillique), et « lukasz » trouve « Łukasz ». Un mot qui
 * contient un chiffre se cherche aussi sans les espaces du texte : « 912345 » trouve « +351 912 345 678 », « 350L »
 * trouve « 350 L ». Une saisie vide, ou faite de ponctuation seule, ne filtre rien.
 *
 * La recherche du menu BTP (cleDeRecherche, lib/btp/recherche-modules.ts) garde sa propre clé, limitée à l'alphabet
 * latin : ses libellés le sont tous.
 */

import { normalizeForSearch } from '@/lib/fuzzy-match'

/** Lettres que la décomposition Unicode ne ramène pas à une lettre latine simple (NFD ne leur retire rien). */
const LETTRES_SIMPLIFIEES: Readonly<Record<string, string>> = {
  'œ': 'oe', 'æ': 'ae', 'ß': 'ss', 'ł': 'l', 'đ': 'd', 'ø': 'o', 'ı': 'i',
}

/** Minuscules, sans accents ; tout ce qui n'est ni lettre ni chiffre (quelle que soit l'écriture) devient une espace. */
function cleDeTexte(texte: string): string {
  return normalizeForSearch(texte)
    .replaceAll(/[œæßłđøı]/g, lettre => LETTRES_SIMPLIFIEES[lettre] ?? lettre)
    .replaceAll(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
}

/** Mots utiles de la saisie (aucun si elle est vide ou faite de ponctuation). */
export function motsDeLaSaisie(saisie: string): string[] {
  const cle = cleDeTexte(saisie)
  return cle ? cle.split(' ') : []
}

/** Vrai si la saisie ne filtre rien (vide, espaces, ponctuation seule). */
export function saisieVide(saisie: string): boolean {
  return motsDeLaSaisie(saisie).length === 0
}

/** Vrai si chaque mot de la saisie se trouve dans l'un des textes ; toujours vrai pour une saisie vide. */
export function texteCorrespond(saisie: string, textes: ReadonlyArray<string | null | undefined>): boolean {
  const mots = motsDeLaSaisie(saisie)
  if (mots.length === 0) return true
  const fiches = textes.map(texte => {
    const cle = cleDeTexte(texte ?? '')
    return { cle, sansEspaces: cle.replaceAll(' ', '') }
  })
  return mots.every(mot => {
    const avecChiffre = /\d/.test(mot)
    return fiches.some(fiche => fiche.cle.includes(mot) || (avecChiffre && fiche.sansEspaces.includes(mot)))
  })
}

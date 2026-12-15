// tests/lib/vitfixsignal-regles-saisie.test.ts
//
// Vitfix Signal (vague de correction du lot 1, 10/12/2026) : un seul module pour les règles de saisie d'un texte,
// lib/vitfixsignal/regles-saisie.ts. Il porte la règle des caractères invisibles déjà appliquée au commentaire de clôture
// (cloture.ts) et aux textes de diffusion (diffusion-texte.ts) — caractères de format (Cf), demi-codets isolés (Cs),
// points de code ignorables par défaut, sauf les sélecteurs de variante U+FE0E et U+FE0F des émojis — et la règle « une
// ligne, sans caractère de contrôle » du constat. Les modules qui en avaient une copie la prennent ici ; ce qu'ils
// acceptent ne change pas (leurs propres tests le gardent). Tous les caractères invisibles sont écrits en \uXXXX.

import { readFileSync } from 'fs'
import { join } from 'path'
import { describe, expect, it } from 'vitest'
import {
  SOURCE_INVISIBLES_QR, UNE_LIGNE_SANS_CONTROLE_QR, plusieursLignesSansControleQr, retirerInvisiblesQr,
} from '@/lib/vitfixsignal/regles-saisie'

describe('retirerInvisiblesQr', () => {
  it.each([
    ['inversion bidirectionnelle (U+202E) et son retour (U+202C)', 'Pa\u202eris\u202c', 'Paris'],
    ['isolats (U+2066, U+2069)', '\u2066Résidence\u2069 Les Pins', 'Résidence Les Pins'],
    ['espace et liant sans chasse (U+200B, U+200D), antiliant (U+200C)', 'Rési\u200bdent\u200d Exem\u200cple', 'Résident Exemple'],
    ['BOM (U+FEFF) et trait d’union conditionnel (U+00AD)', '\ufeffRési\u00addent', 'Résident'],
    ['marques de sens (U+200E, U+200F, U+061C)', 'a\u200eb\u200fc\u061cd', 'abcd'],
    ['ignorables par défaut hors Cf (U+034F, U+115F, U+1160, U+3164, U+FFA0, U+180B)', 'a\u034fb\u115fc\u1160d\u3164e\uffa0f\u180bg', 'abcdefg'],
    ['demi-codet isolé (haut, puis bas)', 'a\ud83db\ude00c', 'abc'],
    ['étiquettes (U+E0001, U+E0041)', 'a\u{e0001}\u{e0041}b', 'ab'],
  ])('%s : retirés', (_cas, saisie, attendu) => {
    expect(retirerInvisiblesQr(saisie)).toBe(attendu)
  })

  it.each([
    ['texte accentué et ponctuation', 'Résidence « Les Tilleuls » – bâtiment B, 2ᵉ étage'],
    ['émoji hors du plan de base (paire complète)', 'Fuite 💧 au plafond'],
    ['sélecteurs de variante des émojis (U+FE0E, U+FE0F)', 'Urgent ⚠\ufe0f ✈\ufe0e'],
    ['espaces insécable et fine insécable', 'n°\u00a012\u202f000'],
    ['sauts de ligne et tabulation (ce module ne juge pas les lignes)', 'a\nb\r\n\tc'],
    ['texte vide', ''],
  ])('%s : inchangé', (_cas, saisie) => {
    expect(retirerInvisiblesQr(saisie)).toBe(saisie)
  })

  it('rejouable : appliquée deux fois, même résultat ; aucun état gardé entre deux appels', () => {
    const saisie = 'Rési\u200bdent\u202e Exemple'
    const propre = retirerInvisiblesQr(saisie)
    expect(retirerInvisiblesQr(propre)).toBe(propre)
    expect(retirerInvisiblesQr(saisie)).toBe(propre)
    expect(retirerInvisiblesQr('\u200b')).toBe('')
  })

  it('SOURCE_INVISIBLES_QR : la source de la règle, à composer dans une expression « u » (cloture, diffusion-texte)', () => {
    const regle = new RegExp(SOURCE_INVISIBLES_QR, 'u')
    for (const invisible of ['\u200b', '\u202e', '\ufeff', '\u3164', '\ud83d']) expect(regle.test(invisible), invisible.codePointAt(0)?.toString(16)).toBe(true)
    for (const visible of ['a', ' ', '\n', '\ufe0f', '\ufe0e', '💧']) expect(regle.test(visible), visible.codePointAt(0)?.toString(16)).toBe(false)
  })
})

describe('une ligne, plusieurs lignes : aucun caractère de contrôle', () => {
  it.each(['Résident Exemple', '12 rue Fictive, 75000 Paris', '', 'n°\u00a012'])('une ligne acceptée : « %s »', (texte) => {
    expect(UNE_LIGNE_SANS_CONTROLE_QR.test(texte)).toBe(true)
  })

  it.each([
    ['saut de ligne', 'a\nb'], ['retour chariot', 'a\rb'], ['tabulation', 'a\tb'], ['caractère nul', 'a\u0000b'], ['sonnerie', 'a\u0007b'],
    ['contrôle C1 (U+0085)', 'a\u0085b'], ['effacement (U+007F)', 'a\u007fb'], ['séparateur de ligne (U+2028)', 'a\u2028b'],
    ['séparateur de paragraphe (U+2029)', 'a\u2029b'],
  ])('une ligne refusée : %s', (_cas, texte) => {
    expect(UNE_LIGNE_SANS_CONTROLE_QR.test(texte)).toBe(false)
  })

  it('plusieurs lignes : sauts de ligne et tabulations permis, aucun autre caractère de contrôle', () => {
    expect(plusieursLignesSansControleQr('12 rue Fictive\r\nBâtiment B\n\tporte 3')).toBe(true)
    expect(plusieursLignesSansControleQr('')).toBe(true)
    for (const refuse of ['Fuite\u0007', 'a\u0000b', 'a\u2028b', 'a\u2029b', 'a\u0085b']) expect(plusieursLignesSansControleQr(refuse)).toBe(false)
  })
})

describe('une seule copie de chaque règle', () => {
  const lire = (chemin: string) => readFileSync(join(process.cwd(), chemin), 'utf-8')
  const MODULES = [
    'lib/vitfixsignal/cloture.ts', 'lib/vitfixsignal/diffusion-texte.ts', 'lib/vitfixsignal/email-constat.ts',
    'lib/vitfixsignal/constat-dde/devis.ts', 'lib/vitfixsignal/constat-dde/liens.ts', 'lib/vitfixsignal/constat-dde/reglage.ts',
  ]

  it.each(MODULES)('%s prend la règle dans regles-saisie.ts, sans la réécrire', (chemin) => {
    const source = lire(chemin)
    expect(source).toContain("from '@/lib/vitfixsignal/regles-saisie'")
    // Ni la catégorie Cf ou Cs, ni la plage des caractères de contrôle, ni un sélecteur de variante en clair.
    expect(source).not.toMatch(/\\p\{C[fs]\}/)
    expect(source).not.toContain(String.raw`\u0000-\u001f`)
    expect(source).not.toMatch(/[\ufe0e\ufe0f]/)
  })

  it('aucun caractère invisible en clair dans le module ni dans les modules qui s’en servent', () => {
    const invisible = new RegExp(SOURCE_INVISIBLES_QR, 'u')
    for (const chemin of ['lib/vitfixsignal/regles-saisie.ts', ...MODULES]) expect(invisible.test(lire(chemin)), chemin).toBe(false)
  })

  it('module sans dépendance (importable par le navigateur comme par le serveur)', () => {
    expect(lire('lib/vitfixsignal/regles-saisie.ts')).not.toMatch(/^import /m)
  })
})

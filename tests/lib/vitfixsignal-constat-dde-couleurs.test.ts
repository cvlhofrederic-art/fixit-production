import { describe, expect, it } from 'vitest'
import {
  CONTRASTE_ACCENT_MIN_QR, CONTRASTE_PRINCIPALE_MIN_QR, contrasteAfficheQr, contrasteCouleursQr, controlerCouleurQr,
  couleurAccentAcceptableQr, couleurPrincipaleAcceptableQr, normaliserCouleurQr,
} from '@/lib/vitfixsignal/constat-dde/couleurs'

// Couleurs de l'outil Signal'Eau réglées par cabinet (plan du 09/12/2026, tâche 8). Contraste WCAG 2.1 contre le blanc :
// texte blanc sur la couleur principale (boutons), couleur d'accent sur le fond blanc de l'outil (titres, repères). La
// base n'accepte que « #rrggbb » en minuscules : la saisie est normalisée avant l'envoi et avant l'appel à la base.

describe('normaliserCouleurQr', () => {
  it('« #ABC » et « #AABBCC » → « #aabbcc » ; espaces autour retirés', () => {
    expect(normaliserCouleurQr('#ABC')).toBe('#aabbcc')
    expect(normaliserCouleurQr('#AABBCC')).toBe('#aabbcc')
    expect(normaliserCouleurQr('#1565c0')).toBe('#1565c0')
    expect(normaliserCouleurQr('#036')).toBe('#003366')
    expect(normaliserCouleurQr('  #1565C0 ')).toBe('#1565c0')
  })

  it.each([
    '', ' ', 'abc', '1565c0', '#abcd', '#12345', '#1234567', '#ggg', 'red', 'rgb(0, 0, 0)', '#12 345', '##123456',
    'red;background:url(x)', '#1565c0;', '#1565c0 #e65100',
  ])('« %s » → null', (saisie) => {
    expect(normaliserCouleurQr(saisie)).toBeNull()
  })
})

describe('contrasteCouleursQr (WCAG 2.1)', () => {
  it('noir sur blanc : 21 ; blanc sur blanc : 1 ; même résultat dans les deux sens', () => {
    expect(contrasteCouleursQr('#000000', '#ffffff')).toBe(21)
    expect(contrasteCouleursQr('#ffffff', '#ffffff')).toBe(1)
    expect(contrasteCouleursQr('#ffffff', '#1565c0')).toBe(contrasteCouleursQr('#1565c0', '#ffffff'))
  })

  it('valeurs de référence contre le blanc', () => {
    expect(contrasteCouleursQr('#1e88e5', '#ffffff')).toBeCloseTo(3.68, 2)
    expect(contrasteCouleursQr('#1565c0', '#ffffff')).toBeCloseTo(5.75, 2)
    expect(contrasteCouleursQr('#767676', '#ffffff')).toBeCloseTo(4.54, 2)
    expect(contrasteCouleursQr('#ffff00', '#ffffff')).toBeCloseTo(1.07, 2)
    expect(contrasteCouleursQr('#ABC', '#FFF')).toBe(contrasteCouleursQr('#aabbcc', '#ffffff'))
  })

  it('couleur illisible : NaN (jamais acceptée)', () => {
    expect(contrasteCouleursQr('red', '#ffffff')).toBeNaN()
    expect(contrasteCouleursQr('#000000', '')).toBeNaN()
  })
})

describe('couleurs acceptables', () => {
  it('seuils : 4,5 pour la couleur principale, 3 pour l’accent', () => {
    expect(CONTRASTE_PRINCIPALE_MIN_QR).toBe(4.5)
    expect(CONTRASTE_ACCENT_MIN_QR).toBe(3)
  })

  it('principale : contraste d’au moins 4,5 contre le blanc, sans arrondi', () => {
    expect(couleurPrincipaleAcceptableQr('#1e88e5')).toBe(false) // 3,7
    expect(couleurPrincipaleAcceptableQr('#1565c0')).toBe(true)
    expect(couleurPrincipaleAcceptableQr('#767676')).toBe(true) // 4,54
    expect(couleurPrincipaleAcceptableQr('#777777')).toBe(false) // 4,48 : jamais arrondi à 4,5
    expect(couleurPrincipaleAcceptableQr('#ffff00')).toBe(false)
    expect(couleurPrincipaleAcceptableQr('#000000')).toBe(true)
  })

  it('accent : contraste d’au moins 3 contre le blanc', () => {
    expect(couleurAccentAcceptableQr('#1e88e5')).toBe(true)
    expect(couleurAccentAcceptableQr('#949494')).toBe(true) // 3,03
    expect(couleurAccentAcceptableQr('#959595')).toBe(false) // 2,99
    expect(couleurAccentAcceptableQr('#ffff00')).toBe(false)
  })

  it('saisie non normalisable : refusée', () => {
    expect(couleurPrincipaleAcceptableQr('noir')).toBe(false)
    expect(couleurAccentAcceptableQr('#12345')).toBe(false)
  })
})

describe('controlerCouleurQr : saisie d’un champ de la fenêtre', () => {
  it('vide : couleur par défaut de l’outil (null)', () => {
    expect(controlerCouleurQr('', 'principale')).toEqual({ ok: true, couleur: null })
    expect(controlerCouleurQr('   ', 'accent')).toEqual({ ok: true, couleur: null })
  })

  it('acceptée : la couleur normalisée', () => {
    expect(controlerCouleurQr(' #1565C0', 'principale')).toEqual({ ok: true, couleur: '#1565c0' })
    expect(controlerCouleurQr('#1E88E5', 'accent')).toEqual({ ok: true, couleur: '#1e88e5' })
  })

  it('hors format : motif format', () => {
    expect(controlerCouleurQr('bleu', 'principale')).toEqual({ ok: false, motif: 'format' })
  })

  it('trop claire : motif contraste et ratio mesuré', () => {
    const refus = controlerCouleurQr('#1e88e5', 'principale')
    expect(refus).toEqual({ ok: false, motif: 'contraste', ratio: expect.closeTo(3.68, 2) })
    expect(controlerCouleurQr('#ffff00', 'accent')).toEqual({ ok: false, motif: 'contraste', ratio: expect.closeTo(1.07, 2) })
  })
})

describe('contrasteAfficheQr', () => {
  it('virgule décimale, deux chiffres au plus, tronqué (une couleur refusée n’affiche jamais le seuil)', () => {
    expect(contrasteAfficheQr(contrasteCouleursQr('#1e88e5', '#ffffff'))).toBe('3,67')
    expect(contrasteAfficheQr(contrasteCouleursQr('#777777', '#ffffff'))).toBe('4,47')
    expect(contrasteAfficheQr(21)).toBe('21')
    expect(contrasteAfficheQr(3.5)).toBe('3,5')
  })
})

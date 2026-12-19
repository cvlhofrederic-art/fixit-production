// tests/lib/tracking-token.test.ts
//
// Jeton de suivi GPS (lib/security/tracking-token.ts) : seul générateur genererJetonSuivi(), appelé par
// app/(commun)/pro/mobile/page.tsx. Le jeton sert de nom d'objet Storage ({token}.json) en service role, et
// la lecture publique GET /api/tracking/[token] rend pendant 24 h le nom de l'artisan, l'adresse et la position :
// 128 bits d'aléa tirés par crypto.getRandomValues (constat F23 du test d'intrusion simulé du 18/12/2026 ; l'ancien
// jeton, horodatage + 4 caractères de Math.random(), n'en avait qu'une vingtaine une fois l'heure connue). Tout ce qui
// n'a pas le format émis est refusé avant toute construction de chemin.

import { afterEach, describe, it, expect, vi } from 'vitest'
import { TRACKING_TOKEN_PATTERN, genererJetonSuivi, tokenSuiviValide } from '@/lib/security/tracking-token'

/** Jeton au format émis, construit pour ne porter aucune valeur littérale à forte entropie (scan gitleaks). */
const VALIDE = `TRK-${'0123456789ABCDEF'.repeat(2)}`

afterEach(() => {
  vi.restoreAllMocks()
})

describe('genererJetonSuivi', () => {
  it('produit des jetons au format accepté par le serveur, tous différents', () => {
    const jetons = Array.from({ length: 500 }, () => genererJetonSuivi())
    for (const jeton of jetons) {
      expect(jeton).toMatch(TRACKING_TOKEN_PATTERN)
      expect(tokenSuiviValide(jeton)).toBe(true)
    }
    expect(new Set(jetons).size).toBe(jetons.length)
  })

  it('tire 16 octets (128 bits) de crypto.getRandomValues, écrits en hexadécimal majuscule', () => {
    const tirage = vi.spyOn(crypto, 'getRandomValues').mockImplementation((tableau) => {
      const octets = tableau as Uint8Array
      octets.forEach((_, i) => { octets[i] = i * 17 })
      return tableau
    })
    expect(genererJetonSuivi()).toBe('TRK-00112233445566778899AABBCCDDEEFF')
    expect(tirage).toHaveBeenCalledTimes(1)
    const [tableau] = tirage.mock.calls[0]
    expect(tableau).toBeInstanceOf(Uint8Array)
    expect((tableau as Uint8Array).length).toBe(16)
  })

  it('ne dépend ni de l’heure ni de Math.random : deux jetons tirés au même instant diffèrent', () => {
    vi.spyOn(Date, 'now').mockReturnValue(1_766_000_000_000)
    vi.spyOn(Math, 'random').mockReturnValue(0.5)
    expect(genererJetonSuivi()).not.toBe(genererJetonSuivi())
  })

  it('chaque position hexadécimale varie : aucun caractère figé par un horodatage', () => {
    const jetons = Array.from({ length: 300 }, () => genererJetonSuivi().slice('TRK-'.length))
    for (let position = 0; position < 32; position++) {
      expect(new Set(jetons.map((j) => j[position])).size, `position ${position}`).toBeGreaterThan(4)
    }
  })
})

describe('TRACKING_TOKEN_PATTERN', () => {
  it.each([
    [VALIDE],
    [`TRK-${'0'.repeat(32)}`],
    [`TRK-${'F'.repeat(32)}`],
  ])('accepte %s', (jeton) => {
    expect(tokenSuiviValide(jeton)).toBe(true)
  })

  it.each([
    ['vide', ''],
    ['ancien format (horodatage en base 36 + 4 caractères)', 'TRK-MH6V0ABC-X9ZQ'],
    ['ancien format, suffixe court', 'TRK-00000000-0'],
    ['minuscules', VALIDE.toLowerCase()],
    ['préfixe en minuscules', `trk-${VALIDE.slice(4)}`],
    ['31 caractères', VALIDE.slice(0, -1)],
    ['33 caractères', `${VALIDE}0`],
    ['lettre hors de l’hexadécimal', `${VALIDE.slice(0, -1)}G`],
    ['UUID v4', '550e8400-e29b-41d4-a716-446655440000'],
    ['remontée', '../x'],
    ['remontée après un jeton valide', `${VALIDE}/../x`],
    ['extension ajoutée', `${VALIDE}.json`],
    ['point', `${VALIDE.slice(0, -2)}.F`],
    ['encodage', `${VALIDE.slice(0, -6)}%2E%2E`],
    ['espace', `${VALIDE.slice(0, -1)} `],
    ['préfixe absent', VALIDE.slice(4)],
    ['retour à la ligne', `${VALIDE}\n`],
  ])('refuse un jeton %s', (_cas, jeton) => {
    expect(tokenSuiviValide(jeton)).toBe(false)
  })

  it.each([[null], [undefined], [42], [{ jeton: VALIDE }]])('refuse une valeur non textuelle (%s)', (valeur) => {
    expect(tokenSuiviValide(valeur)).toBe(false)
  })
})

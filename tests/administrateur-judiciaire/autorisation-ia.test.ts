/**
 * IA par cabinet, en deux niveaux (décision du 18/12/2026) : règle pure de
 * lib/administrateur-judiciaire/autorisation-ia.ts.
 * - deux listes fermées indépendantes : « texte » (assistants et projet de PV) et « pièces » (lecture de factures et
 *   analyse de devis) ; l'une n'ouvre pas l'autre ;
 * - liste absente, vide ou mal formée : niveau fermé pour tous ;
 * - aucune exemption : la règle ne connaît ni rôle, ni profil, ni mode, seulement l'identifiant du cabinet ;
 * - chaque agent et chaque tâche a un niveau (table exhaustive).
 * Identifiants fictifs.
 */
import { describe, expect, it } from 'vitest'
import {
  CODE_IA_NON_ACTIVEE,
  NIVEAU_IA_PAR_FONCTION,
  VARIABLE_CABINETS_IA,
  iaAutorisee,
  lireListesIA,
} from '@/lib/administrateur-judiciaire/autorisation-ia'

const CAB = '00000000-0000-4000-8000-00000000000a'
const AUTRE = '00000000-0000-4000-8000-00000000000b'

describe('IA par cabinet — règle pure', () => {
  it('noms des deux secrets et code du refus', () => {
    expect(VARIABLE_CABINETS_IA).toEqual({ texte: 'AJ_CABINETS_IA_TEXTE', pieces: 'AJ_CABINETS_IA_PIECES' })
    expect(CODE_IA_NON_ACTIVEE).toBe('ia_non_activee')
  })

  it('listes indépendantes : « texte » seul n’ouvre pas « pièces », et l’inverse', () => {
    const texteSeul = lireListesIA({ texte: CAB, pieces: '' })
    expect(iaAutorisee(CAB, 'texte', texteSeul)).toBe(true)
    expect(iaAutorisee(CAB, 'pieces', texteSeul)).toBe(false)
    const piecesSeul = lireListesIA({ texte: undefined, pieces: CAB })
    expect(iaAutorisee(CAB, 'texte', piecesSeul)).toBe(false)
    expect(iaAutorisee(CAB, 'pieces', piecesSeul)).toBe(true)
  })

  it('un cabinet absent de la liste reste fermé, même si un autre y figure', () => {
    const listes = lireListesIA({ texte: AUTRE, pieces: AUTRE })
    expect(iaAutorisee(CAB, 'texte', listes)).toBe(false)
    expect(iaAutorisee(CAB, 'pieces', listes)).toBe(false)
    expect(iaAutorisee(AUTRE, 'texte', listes)).toBe(true)
  })

  it.each([
    ['absent', undefined],
    ['nul', null],
    ['vide', ''],
    ['blanc', '   '],
    ['mal formé', 'tous,*,cabinet-1,u-aj'],
  ])('secret %s : fermé pour tous', (_cas, valeur) => {
    const listes = lireListesIA({ texte: valeur, pieces: valeur })
    for (const id of [CAB, 'u-aj', '*', 'tous', '']) {
      expect(iaAutorisee(id, 'texte', listes)).toBe(false)
      expect(iaAutorisee(id, 'pieces', listes)).toBe(false)
    }
  })

  it('casse et espaces ignorés, dans la liste comme dans l’identifiant ; une entrée invalide n’écarte pas les autres', () => {
    const listes = lireListesIA({ texte: ` ${CAB.toUpperCase()} , pas-un-identifiant`, pieces: '' })
    expect(iaAutorisee(CAB, 'texte', listes)).toBe(true)
    expect(iaAutorisee(`  ${CAB.toUpperCase()} `, 'texte', listes)).toBe(true)
  })

  it('identifiant de cabinet vide : fermé', () => {
    const listes = lireListesIA({ texte: CAB, pieces: CAB })
    expect(iaAutorisee('', 'texte', listes)).toBe(false)
    expect(iaAutorisee('   ', 'pieces', listes)).toBe(false)
  })

  it('table des fonctions : les cinq agents et le projet de PV en « texte », factures et devis en « pièces »', () => {
    expect(NIVEAU_IA_PAR_FONCTION).toEqual({
      fixy: 'texte',
      max: 'texte',
      lea: 'texte',
      tempo: 'texte',
      alfredo: 'texte',
      'redaction-pv': 'texte',
      'saisie-facture': 'pieces',
      'analyse-devis': 'pieces',
    })
  })
})

// tests/lib/messages-refus.test.ts — motif d'une réponse en échec, dans la langue de l'écran (28/11/2026).
//
// motifDeLaReponse sert l'écran du Comptable IA (fichier partagé artisan / BTP). Un 503 n'y donne un motif que pour la
// panne de lecture des droits d'un compte invité, reconnue à son code : tout autre 503 garde le message de l'écran,
// « Erreur serveur (503) », pour l'artisan comme pour le gérant.

import { describe, it, expect } from 'vitest'
import { MESSAGES_REFUS_DOCUMENTS, messageRefusDocuments, motifDeLaReponse } from '@/lib/documents/messages-refus'

const reponse = (status: number, corps: unknown) => new Response(typeof corps === 'string' ? corps : JSON.stringify(corps), { status })

describe('motifDeLaReponse', () => {
  it('503 perimetre_illisible : « réessayez » dans la langue de l’écran', async () => {
    const corps = { error: MESSAGES_REFUS_DOCUMENTS.perimetre_illisible.fr, code: 'perimetre_illisible' }
    expect(await motifDeLaReponse(reponse(503, corps), true)).toBe(MESSAGES_REFUS_DOCUMENTS.perimetre_illisible.pt)
    expect(await motifDeLaReponse(reponse(503, corps), false)).toBe(MESSAGES_REFUS_DOCUMENTS.perimetre_illisible.fr)
  })

  it('503 d’une autre cause : aucun motif, l’écran garde son message (artisan comme gérant)', async () => {
    expect(await motifDeLaReponse(reponse(503, { error: 'Service indisponible' }), false)).toBe('')
    expect(await motifDeLaReponse(reponse(503, { error: 'x', code: 'lecture_impossible' }), true)).toBe('')
    expect(await motifDeLaReponse(reponse(503, 'pas du JSON'), true)).toBe('')
  })

  it('403 et 409 : le motif traduit par son code, sinon le texte du serveur (comme avant)', async () => {
    expect(await motifDeLaReponse(reponse(403, { error: 'refus', code: 'aucun_droit_comptabilite' }), true))
      .toBe(MESSAGES_REFUS_DOCUMENTS.aucun_droit_comptabilite.pt)
    expect(await motifDeLaReponse(reponse(409, { error: 'refus', code: 'societe_non_resolue' }), false))
      .toBe(MESSAGES_REFUS_DOCUMENTS.societe_non_resolue.fr)
    expect(await motifDeLaReponse(reponse(403, { error: 'Texte du serveur' }), true)).toBe('Texte du serveur')
    expect(await motifDeLaReponse(reponse(403, 'illisible'), false)).toBe('')
  })

  it('autres statuts : aucun motif, et le corps n’est pas lu', async () => {
    for (const status of [401, 429, 500]) {
      const res = reponse(status, { error: 'x', code: 'perimetre_illisible' })
      expect(await motifDeLaReponse(res, true)).toBe('')
      expect(res.bodyUsed).toBe(false)
    }
  })
})

describe('portugais européen', () => {
  // « acessar » est la forme brésilienne : un gérant portugais lit « aceder a » (19/12/2026).
  it('fiche_societe_absente : « aceder aos documentos », et aucun « acessar » dans les textes PT', () => {
    expect(MESSAGES_REFUS_DOCUMENTS.fiche_societe_absente.pt).toContain('aceder aos documentos')
    for (const [code, { pt }] of Object.entries(MESSAGES_REFUS_DOCUMENTS)) {
      expect(pt, code).not.toMatch(/\bacessar\b/i)
    }
  })
})

describe('droits_equipe_illisibles', () => {
  it('écran Comptes utilisateurs du gérant : texte FR et PT, traduit par son code', () => {
    expect(MESSAGES_REFUS_DOCUMENTS.droits_equipe_illisibles.fr).toMatch(/droits de l'équipe.*réessayez/i)
    expect(messageRefusDocuments({ message: 'texte français', code: 'droits_equipe_illisibles' }, true))
      .toBe('Não foi possível ler as permissões da equipa neste momento. Tente novamente dentro de instantes.')
  })
})

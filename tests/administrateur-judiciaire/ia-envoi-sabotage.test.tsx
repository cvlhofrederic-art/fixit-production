import './fuseau-paris'
import 'fake-indexeddb/auto'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { espionnerFetch } from './aide-envoi-ia'
import { FICHES, FIXES, formesDe, secretsDans } from './corpus-pseudonymes'
import { oublierNomsConnus } from '@/lib/administrateur-judiciaire/db/noms-connus'
import { viderBaseLocale } from '@/lib/administrateur-judiciaire/db/reset'
import { ajDb } from '@/lib/administrateur-judiciaire/db/schema'
import { ErreurPreparationLocale, posterIA } from '@/lib/administrateur-judiciaire/ia/envoi-ia'
import { CLE_LIAISON_COPRO_AJ } from '@/lib/liaison-copro-aj/stockage'

/**
 * Sabotage (décision du 19/12/2026) : le contrôle final est retiré de la couche d'envoi, tout le reste est réel. Le
 * corpus doit alors échouer — des noms partent en clair. Si cet essai passait au rouge, le corpus ne garderait plus
 * le contrôle final : on pourrait le retirer sans qu'aucun essai ne le voie.
 */

vi.mock('@/lib/administrateur-judiciaire/ia/controle-envoi', async (importerOriginal) => ({
  ...(await importerOriginal<typeof import('@/lib/administrateur-judiciaire/ia/controle-envoi')>()),
  motsEnCause: () => [],
}))

const SUIVI = { createdAt: '2026-06-01T08:00:00.000Z', updatedAt: '2026-06-01T08:00:00.000Z', createdBy: null, updatedBy: null }

/** Envoi d'un texte : le corps posté, ou null si l'envoi a été refusé. */
async function envoyer(message: string, appels: ReadonlyArray<{ corps: Record<string, unknown> }>): Promise<Record<string, unknown> | null> {
  try {
    await posterIA('agent', { agent: 'lea', message })
    return appels.at(-1)?.corps ?? null
  } catch (erreur) {
    if (erreur instanceof ErreurPreparationLocale) return null
    throw erreur
  }
}

describe('sabotage — sans le contrôle final, le corpus échoue', () => {
  beforeAll(async () => {
    localStorage.removeItem(CLE_LIAISON_COPRO_AJ)
    await viderBaseLocale()
    for (const [i, { nom, source }] of FICHES.entries()) {
      const id = String(i).padStart(2, '0')
      if (source === 'prestataire') await ajDb.table('prestataires').put({ ...SUIVI, id: `pr${id}`, nom, metier: 'Couvreur', ville: 'Morlaix', siret: '', fiche: { contacts: [] } })
      else await ajDb.table('coproprietaires').put({ ...SUIVI, id: `cp${id}`, lotId: `l${id}`, nom, tel: '', mail: '', solde: 0, statut: 'À jour' })
    }
    oublierNomsConnus()
  })
  afterAll(() => {
    vi.unstubAllGlobals()
  })

  it('formes « jamais en clair » du gabarit : sans le contrôle final, beaucoup partent en clair (I1 échoue)', async () => {
    const { appels } = espionnerFetch()
    let parties = 0
    let total = 0
    for (const fiche of FICHES.filter(({ source }) => source === 'copropriétaire' || source === 'prestataire')) {
      // Une forme sur sept : l'essai reste court, et la proportion parle d'elle-même.
      for (const forme of formesDe(fiche).filter(({ issue }, i) => issue === 'jamais en clair' && i % 7 === 0)) {
        total += 1
        const corps = await envoyer(`Relance vers ${forme.texte} envoyée hier.`, appels)
        if (corps !== null && secretsDans(forme.secrets, corps).length > 0) parties += 1
      }
    }
    expect(total).toBeGreaterThan(300)
    // Avec le contrôle final, ce nombre est zéro (ia-envoi-corpus.test.tsx). Sans lui, plus de la moitié part.
    expect(parties / total).toBeGreaterThan(0.5)
  })

  it('formes fixées refusées : sans le contrôle final, elles partent', async () => {
    const { appels } = espionnerFetch()
    const parties: string[] = []
    for (const { texte, envoye } of FIXES.filter((fixe) => fixe.envoye === null)) {
      if (envoye === null && (await envoyer(texte, appels)) !== null) parties.push(texte)
    }
    expect(parties).toContain('kervaliec doit combien ?')
    expect(parties).toContain('Pièce FactureKervaliec jointe')
    expect(parties.length).toBeGreaterThan(10)
  })
})

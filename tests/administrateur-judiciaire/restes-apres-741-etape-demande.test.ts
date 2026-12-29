import { describe, expect, it } from 'vitest'
import {
  creerEtapeDossier,
  enchainerEtapeDossier,
  limiteDemandeDeLEtape,
  programmerEtape,
  realiserEtapeDossier,
  type EtapeDossier,
  type SaisieEtapeDossier,
} from '@/lib/administrateur-judiciaire/domain/etapes-dossier'
import { creerRattachement } from '@/lib/administrateur-judiciaire/domain/fiches-liees'
import { enTeteDuModule } from './en-tete-module'

/**
 * Reste « après #741 » de J67, R24 : l'étape née d'une demande porte les deux dates de cette demande, « datée du » et
 * « reçue le », et la question n° 9 de l'en-tête d'etapes-dossier.ts est fermée. Le mois « à compter de la demande »
 * (L. 1965 art. 8-2 et art. 21, al. 7, en vigueur depuis le 01/06/2020, relus sur Légifrance le 01/12/2026) se compte
 * depuis la date connue la plus tôt, jamais depuis la date de création de l'étape. Données fictives.
 */

const saisie = (surcharge: Partial<SaisieEtapeDossier> = {}): SaisieEtapeDossier => ({
  id: 'e-1',
  titre: 'Mettre la fiche synthétique à disposition',
  etapeType: 'FICHE_SYNTHETIQUE',
  creeeLe: '2026-11-10',
  origine: 'manuelle',
  creeeParId: 'collab-A',
  demandeurId: 'cop-1',
  demandeurNature: 'coproprietaire',
  realisateurId: 'collab-B',
  rattachements: [creerRattachement('Copropriété', 'copro-fictive')],
  ...surcharge,
})

describe('J67, R24 — étape née d’une demande : « datée du » et « reçue le »', () => {
  it('les deux dates sont gardées telles que saisies', () => {
    const etape = creerEtapeDossier(saisie({ demandeDateeDu: '2026-11-03', demandeRecueLe: '2026-11-06' }))
    expect(etape).toMatchObject({ demandeDateeDu: '2026-11-03', demandeRecueLe: '2026-11-06', creeeLe: '2026-11-10' })
  })

  it('une seule date saisie : l’autre reste absente', () => {
    const datee = creerEtapeDossier(saisie({ demandeDateeDu: '2026-11-03' }))
    expect(datee.demandeDateeDu).toBe('2026-11-03')
    expect(datee).not.toHaveProperty('demandeRecueLe')
    const recue = creerEtapeDossier(saisie({ demandeRecueLe: '2026-11-06', demandeDateeDu: null }))
    expect(recue.demandeRecueLe).toBe('2026-11-06')
    expect(recue).not.toHaveProperty('demandeDateeDu')
  })

  it('aucune date saisie : aucune clé ajoutée, les étapes déjà créées ne changent pas', () => {
    const etape = creerEtapeDossier(saisie())
    expect(etape).not.toHaveProperty('demandeDateeDu')
    expect(etape).not.toHaveProperty('demandeRecueLe')
    expect(creerEtapeDossier(saisie({ demandeDateeDu: null, demandeRecueLe: null }))).toEqual(etape)
  })

  it('date mal formée : refus', () => {
    expect(() => creerEtapeDossier(saisie({ demandeDateeDu: '03/11/2026' }))).toThrow('Date de la demande invalide (03/11/2026) : AAAA-MM-JJ attendu.')
    expect(() => creerEtapeDossier(saisie({ demandeRecueLe: '2026-02-30' }))).toThrow('Date de réception de la demande invalide (2026-02-30) : AAAA-MM-JJ attendu.')
  })

  it('réalisation et programmation gardent les deux dates', () => {
    const etape = creerEtapeDossier(saisie({ demandeDateeDu: '2026-11-03', demandeRecueLe: '2026-11-06' }))
    expect(programmerEtape(etape, { aFaireLe: '2026-11-20' })).toMatchObject({ demandeDateeDu: '2026-11-03', demandeRecueLe: '2026-11-06' })
    expect(realiserEtapeDossier(etape, { date: '2026-11-21', compteRendu: '' }).etape).toMatchObject({ demandeDateeDu: '2026-11-03', demandeRecueLe: '2026-11-06' })
  })

  it('🔵 l’étape enchaînée ne recopie pas les dates de la demande (elle naît du geste du collaborateur, J20)', () => {
    const processus = [
      { etapeType: 'FICHE_SYNTHETIQUE', titre: 'Mettre la fiche synthétique à disposition', delaiJours: 0 },
      { etapeType: 'CONFIRMATION', titre: 'Confirmer la mise à disposition', delaiJours: 5 },
    ]
    const faite = realiserEtapeDossier(creerEtapeDossier(saisie({ demandeDateeDu: '2026-11-03', demandeRecueLe: '2026-11-06' })), { date: '2026-11-21', compteRendu: '' }).etape
    const suivante = enchainerEtapeDossier(faite, processus, { id: 'e-2', date: '2026-11-21', creeeParId: 'collab-B' }) as EtapeDossier
    expect(suivante.id).toBe('e-2')
    expect(suivante).not.toHaveProperty('demandeDateeDu')
    expect(suivante).not.toHaveProperty('demandeRecueLe')
  })
})

describe('J67, R24 — limite d’un mois à compter de la demande, lue sur l’étape', () => {
  it('la date connue la plus tôt fait partir le mois, jamais la date de création de l’étape', () => {
    const etape = creerEtapeDossier(saisie({ creeeLe: '2026-11-10', demandeDateeDu: '2026-11-03', demandeRecueLe: '2026-11-06' }))
    expect(limiteDemandeDeLEtape(etape, 'fiche_synthetique')).toEqual({
      limite: '2026-12-03',
      base: 'datee_du',
      depuis: '2026-11-03',
      fondement: 'L. 1965 art. 8-2',
      justification:
        'Délai de gestion d’un mois à compter de la demande (L. 1965 art. 8-2), compté depuis la date de la demande, le 03/11/2026 : réponse au plus tard le 03/12/2026 (J67, R24).',
    })
  })

  it('réception seule : le mois part de la réception (pièces demandées par le conseil syndical)', () => {
    const etape = creerEtapeDossier(saisie({ demandeurNature: 'conseil_syndical', demandeRecueLe: '2026-11-06' }))
    expect(limiteDemandeDeLEtape(etape, 'pieces_conseil_syndical')).toMatchObject({ limite: '2026-12-06', base: 'recue_le', fondement: 'L. 1965 art. 21, al. 7' })
  })

  it('sans date de la demande ni réception : aucune limite (null), la date de création ne la remplace pas', () => {
    expect(limiteDemandeDeLEtape(creerEtapeDossier(saisie()), 'fiche_synthetique')).toBeNull()
  })

  it('aucune pénalité annoncée', () => {
    const etape = creerEtapeDossier(saisie({ demandeDateeDu: '2026-11-03' }))
    expect(limiteDemandeDeLEtape(etape, 'fiche_synthetique')?.justification).not.toMatch(/pénalit/i)
  })

  it('la limite de gestion de l’étape (« Limite ») n’est pas modifiée', () => {
    const etape = creerEtapeDossier(saisie({ limite: '2026-11-30', demandeDateeDu: '2026-11-03' }))
    limiteDemandeDeLEtape(etape, 'fiche_synthetique')
    expect(etape.limite).toBe('2026-11-30')
  })
})

describe('J67, R24 — en-têtes : la question n° 9 est fermée', () => {
  it('etapes-dossier.ts : décision citée, question retirée des points non établis', () => {
    const { texte } = enTeteDuModule('etapes-dossier')
    const nonEtabli = texte.slice(texte.indexOf('🔴 Non établi'), texte.indexOf('Le droit'))
    expect(nonEtabli).not.toMatch(/compte-t-on de l'envoi ou de la réception/)
    expect(nonEtabli).toMatch(/les n° 1, 3 à 7, 9 et 11 sont tranchées \(J20 à J24, J41, J44 et J67, R24, ci-dessus\)/)
    expect(texte).toMatch(/J67, R24 \(décision du 17\/11\/2026 ; reste « après la PR #741 », fait le 01\/12\/2026\)/)
    expect(texte).toMatch(/demandeDateeDu.*demandeRecueLe.*limiteDemandeDeLEtape/)
    expect(texte).toMatch(/jamais depuis la date de création de l'étape/)
    expect(texte).not.toMatch(/pourra servir aux délais comptés « à compter de la demande »/)
  })

  it('delai-a-compter-de-la-demande.ts : les deux dates sont sur l’étape, plus de renvoi « après la PR #741 »', () => {
    const { texte } = enTeteDuModule('delai-a-compter-de-la-demande')
    expect(texte).not.toMatch(/après la PR #741/)
    expect(texte).toMatch(/etapes-dossier\.limiteDemandeDeLEtape/)
    expect(texte).toMatch(/enregistrement des deux dates : à brancher/)
  })
})

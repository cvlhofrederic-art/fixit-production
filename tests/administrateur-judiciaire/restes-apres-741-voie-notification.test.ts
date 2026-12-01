import './fuseau-paris'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { controlerVoieNotification, type ContexteVoieNotification } from '@/lib/administrateur-judiciaire/domain/controle-voie-notification'
import { composerDateIso as d } from '@/lib/administrateur-judiciaire/domain/dates'
import { exigibiliteAnticipee } from '@/lib/administrateur-judiciaire/domain/recouvrement'
import { finDelaiContestationAg } from '@/lib/administrateur-judiciaire/domain/statut-assemblee'
import {
  creerConsentementVoieElectronique,
  creerDemandeVoiePostale,
  creerRenonciationVoiePostale,
  type RenonciationVoiePostale,
  type SensConsentementVoieElectronique,
} from '@/lib/administrateur-judiciaire/domain/voie-notification'
import { chaineLe, lreLe } from './donnees-delai-contestation'
import { enTeteDuModule } from './en-tete-module'

/**
 * Restes « après #741 » du contrôle de la voie de notification (controle-voie-notification.ts, sorti de
 * statut-assemblee.ts) : motif corrigé de J67, R17 ; retour à la voie électronique de J74 (renonciation à la voie postale,
 * accord donné après un refus) lu par le calcul des délais. La marque « extension de J59 à confirmer » (tranchée par J66)
 * est retirée à part, dans la branche fix/judiciaire-voie-notification-j66 : elle n'est pas refaite ici. Textes relus sur
 * Légifrance le 01/12/2026 : D. 1967 art. 64-4 (en vigueur depuis le 25/12/2025) et sa version du 04/07/2020 au
 * 24/12/2025 ; L. 1965 art. 42-1 (en vigueur depuis le 11/04/2024). Identités fictives.
 */

const ID = 'id-1'
const demande = (recueLe: string) => creerDemandeVoiePostale({ identiteId: ID, recueLe, origine: 'courrier' })
const consent = (sens: SensConsentementVoieElectronique, recuLe: string) => creerConsentementVoieElectronique({ identiteId: ID, sens, recuLe })
const renonciation = (recueLe: string, surcharge: Partial<RenonciationVoiePostale> = {}): RenonciationVoiePostale => ({
  identiteId: ID,
  dateeLe: recueLe,
  recueLe,
  justificatif: 'avis de réception fictif',
  adresseElectronique: 'coproprietaire@exemple.test',
  ...surcharge,
})
/** Envoi par le procédé d'un prestataire qualifié : hors du consentement de J53, propre à la LRE. */
const envoi = (date: string, voie: ContexteVoieNotification) => controlerVoieNotification('prestataire_qualifie', date, ID, null, voie)
const refus = (resultat: ReturnType<typeof envoi>) => {
  if (!('motif' in resultat)) throw new Error(`Refus attendu : ${JSON.stringify(resultat)}`)
  return resultat
}
const source = (nomModule: string): string =>
  readFileSync(join(__dirname, '..', '..', 'lib', 'administrateur-judiciaire', 'domain', `${nomModule}.ts`), 'utf8').replaceAll('\r\n', '\n')

describe('J67, R17 — motif d’une demande reçue avant le 25/12/2025 : choix prudent, l’ancien texte avait déjà huit jours', () => {
  const CHOIX_PRUDENT =
    "effet retenu à sa réception, choix prudent, plus strict que le texte : le retrait de l'accord prenait déjà effet le lendemain du huitième jour suivant sa réception"

  it('envoi d’avant le 25/12/2025, demande reçue depuis le 11/04/2024', () => {
    const resultat = refus(envoi(d(2025, 9, 15), { consentements: [consent('accord', d(2023, 5, 1))], demandesVoiePostale: [demande(d(2025, 6, 1))] }))
    expect(resultat.cause).toBe('voie_postale_demandee')
    expect(resultat.motif).toBe(
      `Voie postale demandée par ce copropriétaire, demande reçue le 01/06/2025 (« à tout moment et par tout moyen », L. 1965 art. 42-1, al. 2, version de la loi du 9 avril 2024 ; elle vaut au moins retrait de l'accord exprès, D. 1967 art. 64-4, rédaction en vigueur du 04/07/2020 au 24/12/2025 ; ${CHOIX_PRUDENT}) : l'envoi électronique du 15/09/2025 ne fait pas courir le délai pour lui ; le notifier par lettre recommandée avec avis de réception (D. 1967 art. 64-1).`,
    )
  })

  it('envoi depuis le 25/12/2025, refus reçu le 20/12/2025 (J52)', () => {
    const resultat = refus(envoi(d(2025, 12, 27), { consentements: [consent('refus', d(2025, 12, 20))] }))
    expect(resultat.cause).toBe('voie_postale_demandee')
    expect(resultat.motif).toContain(`rédaction en vigueur du 04/07/2020 au 24/12/2025 ; ${CHOIX_PRUDENT} ; décret du 22/12/2025 sans règle transitoire`)
    expect(resultat.motif).toContain('décision du 17/11/2026, J52')
  })

  it('demande reçue avant le 11/04/2024 : motif inchangé (il ne disait rien d’inexact)', () => {
    const resultat = refus(envoi(d(2025, 9, 15), { consentements: [consent('accord', d(2023, 5, 1))], demandesVoiePostale: [demande(d(2023, 6, 1))] }))
    expect(resultat.motif).toContain(
      "demande reçue le 01/06/2023 (retrait de l'accord exprès à la voie électronique, D. 1967 art. 64-4, rédaction en vigueur du 04/07/2020 au 24/12/2025 ; effet retenu à sa réception)",
    )
  })

  it('plus aucun message ni commentaire ne dit que le délai de huit jours « n’existait pas », ni « ancienne règle »', () => {
    for (const nomModule of ['controle-voie-notification', 'statut-assemblee']) {
      expect(source(nomModule)).not.toMatch(/n'existait pas/)
      expect(source(nomModule)).not.toMatch(/ancienne règle/)
    }
    expect(source('controle-voie-notification')).toMatch(/J67, R17/)
  })
})

describe('J74 — retour à la voie électronique lu par le calcul des délais (renonciation à la voie postale)', () => {
  // demande reçue le 01/02/2026 (effet le 10/02/2026), renonciation reçue le 01/06/2026 (effet le 10/06/2026)
  const voie: ContexteVoieNotification = { demandesVoiePostale: [demande(d(2026, 2, 1))], renonciations: [creerRenonciationVoiePostale(renonciation(d(2026, 6, 1)))] }

  it('envoi électronique avant l’effet de la renonciation : refusé, le motif cite le retour en attente', () => {
    const resultat = refus(envoi(d(2026, 6, 5), voie))
    expect(resultat.cause).toBe('voie_postale_demandee')
    expect(resultat.motif).toBe(
      "Voie postale demandée par ce copropriétaire (effet le 10/02/2026), encore en vigueur le 05/06/2026. Retour à la voie électronique pas encore en vigueur : Renonciation à la voie postale reçue le 01/06/2026 : effet le 10/06/2026, lendemain du 8e jour suivant sa réception (D. 1967 art. 64-4, même règle que la demande de voie postale ; J74). La notification électronique du 05/06/2026, envoyée avant cette date, ne vaut pas notification et ne fait courir aucun délai : la refaire par lettre recommandée avec avis de réception (D. 1967 art. 64-1 ; J74).",
    )
    // veille de l'effet : encore refusé
    expect(refus(envoi(d(2026, 6, 9), voie)).cause).toBe('voie_postale_demandee')
  })

  it('envoi électronique à l’effet de la renonciation : la voie électronique est rétablie, le délai se calcule', () => {
    expect(envoi(d(2026, 6, 10), voie)).toEqual({ avertissements: [] })
  })

  it('sans renonciation passée, rien ne change : la voie postale demeure', () => {
    const resultat = refus(envoi(d(2026, 6, 10), { demandesVoiePostale: [demande(d(2026, 2, 1))] }))
    expect(resultat.motif).toBe(
      "Voie postale demandée par ce copropriétaire (effet le 10/02/2026) : l'envoi électronique du 10/06/2026 ne fait pas courir le délai pour lui ; le notifier par lettre recommandée avec avis de réception (D. 1967 art. 64-1, 64-4).",
    )
  })

  it('renonciation incomplète (sans justificatif) : écartée, la voie postale demeure sans retour cité', () => {
    const incomplete = { demandesVoiePostale: [demande(d(2026, 2, 1))], renonciations: [renonciation(d(2026, 6, 1), { justificatif: ' ' })] }
    const resultat = refus(envoi(d(2026, 7, 1), incomplete))
    expect(resultat.cause).toBe('voie_postale_demandee')
    expect(resultat.motif).not.toMatch(/Retour à la voie électronique/)
  })

  it('renonciation reçue avant la demande : elle ne la lève pas', () => {
    const avant = { demandesVoiePostale: [demande(d(2026, 2, 1))], renonciations: [creerRenonciationVoiePostale(renonciation(d(2026, 1, 15)))] }
    expect(refus(envoi(d(2026, 7, 1), avant)).cause).toBe('voie_postale_demandee')
  })

  it('délai de contestation de l’AG (art. 42) : le contexte de voie porte les renonciations', () => {
    const lreDu = (date: string) => finDelaiContestationAg(chaineLe(date), [lreLe(date)], 'ag-1', { opposantsOuDefaillants: 1, professionnel: true, voie })
    const avant = lreDu(d(2026, 6, 5))
    expect(avant).toMatchObject({ etat: 'refuse', cause: 'voie_postale_demandee' })
    expect(avant.etat === 'refuse' ? avant.motif : '').toMatch(/Renonciation à la voie postale reçue le 01\/06\/2026 : effet le 10\/06\/2026/)
    expect(lreDu(d(2026, 6, 10)).etat).not.toBe('refuse')
  })

  it('🔵 inchangé : une LRAR envoyée après l’effet de la renonciation ne porte pas l’avertissement « LRAR sans demande »', () => {
    expect(controlerVoieNotification('lrar', d(2026, 7, 1), ID, null, voie)).toEqual({ avertissements: [] })
  })

  it('🔵 inchangé : envoi d’avant le 25/12/2025, les renonciations ne sont pas lues (régime de l’accord exprès)', () => {
    const ancien: ContexteVoieNotification = {
      consentements: [consent('accord', d(2023, 5, 1))],
      demandesVoiePostale: [demande(d(2025, 6, 1))],
      renonciations: [creerRenonciationVoiePostale(renonciation(d(2025, 7, 1)))],
    }
    const resultat = refus(envoi(d(2025, 9, 15), ancien))
    expect(resultat.cause).toBe('voie_postale_demandee')
    expect(resultat.motif).not.toMatch(/Retour à la voie électronique/)
    expect(enTeteDuModule('controle-voie-notification').texte).toMatch(/envoi fait avant le 25\/12\/2025 : les renonciations ne sont pas lues/)
  })

  it('exigibilité de l’art. 19-2 : la voie du débiteur porte les renonciations', () => {
    const miseEnDemeure = (date: string) => ({ formeEnvoi: 'Email' as const, modeNotification: 'prestataire_qualifie' as const, dateDepot: date, datePremierePresentation: null, dateAvisElectronique: date })
    const debiteur = { identiteId: ID, professionnel: null, ...voie }
    expect(exigibiliteAnticipee(miseEnDemeure(d(2026, 6, 5)), debiteur)).toMatchObject({ etat: 'non_calculable' })
    expect(exigibiliteAnticipee(miseEnDemeure(d(2026, 6, 10)), debiteur)).toMatchObject({ etat: 'calculee', dateEvenement: d(2026, 6, 10) })
  })
})

describe('J74 — accord donné après un refus : le motif cite l’accord en attente', () => {
  it('depuis le 25/12/2025 : refus du 01/03/2026, accord du 01/06/2026, envoi du 05/06/2026', () => {
    const resultat = refus(envoi(d(2026, 6, 5), { consentements: [consent('refus', d(2026, 3, 1)), consent('accord', d(2026, 6, 1))] }))
    expect(resultat.cause).toBe('voie_postale_demandee')
    expect(resultat.motif).toBe(
      "Voie postale demandée par ce copropriétaire (effet le 10/03/2026), encore en vigueur le 05/06/2026. Retour à la voie électronique pas encore en vigueur : Accord à la voie électronique, donné après un refus, reçu le 01/06/2026 : effet le 10/06/2026, lendemain du 8e jour suivant sa réception (D. 1967 art. 64-4, même règle que la demande de voie postale ; J74). La notification électronique du 05/06/2026, envoyée avant cette date, ne vaut pas notification et ne fait courir aucun délai : la refaire par lettre recommandée avec avis de réception (D. 1967 art. 64-1 ; J74).",
    )
  })

  it('avant le 25/12/2025 : refus du 01/10/2025, accord du 10/12/2025, envoi du 12/12/2025 : accord en attente cité, et non « non enregistré »', () => {
    const consentements = [consent('refus', d(2025, 10, 1)), consent('accord', d(2025, 12, 10))]
    const resultat = refus(envoi(d(2025, 12, 12), { consentements }))
    expect(resultat.cause).toBe('accord_electronique_absent')
    expect(resultat.motif).toBe(
      "Notification électronique envoyée le 12/12/2025, avant le 25/12/2025 : accord exprès du copropriétaire à la voie électronique reçu, mais pas encore en vigueur (D. 1967 art. 64-3, rédaction en vigueur du 04/07/2020 au 24/12/2025 ; L. 1965 art. 42-1, version de la loi du 9 avril 2024 : portée débattue, deux lectures selon le GRECCO, préconisation n° 19, source secondaire ; lecture prudente retenue). Retour à la voie électronique pas encore en vigueur : Accord à la voie électronique, donné après un refus, reçu le 10/12/2025 : effet le 19/12/2025, lendemain du 8e jour suivant sa réception (D. 1967 art. 64-4, même règle que la demande de voie postale ; J74). La notification électronique du 12/12/2025, envoyée avant cette date, ne vaut pas notification et ne fait courir aucun délai : la refaire par lettre recommandée avec avis de réception (D. 1967 art. 64-1 ; J74).",
    )
    // à l'effet de l'accord, l'envoi d'avant le 25/12/2025 est admis
    expect(envoi(d(2025, 12, 19), { consentements })).toEqual({ avertissements: [] })
  })

  it('avant le 25/12/2025, sans aucun accord : motif inchangé', () => {
    expect(refus(envoi(d(2025, 12, 12), {})).motif).toMatch(/accord exprès du copropriétaire à la voie électronique non enregistré \(/)
  })
})

describe('J74 et J52 — retour en attente après une demande reçue avant le 25/12/2025 : le motif garde la justification de J52', () => {
  const J52 =
    "(« à tout moment et par tout moyen », L. 1965 art. 42-1, al. 2, version de la loi du 9 avril 2024 ; elle vaut au moins retrait de l'accord exprès, D. 1967 art. 64-4, rédaction en vigueur du 04/07/2020 au 24/12/2025 ; effet retenu à sa réception, choix prudent, plus strict que le texte : le retrait de l'accord prenait déjà effet le lendemain du huitième jour suivant sa réception ; décret du 22/12/2025 sans règle transitoire pour les notifications, C. civ. art. 2 ; décision du 17/11/2026, J52)"

  it('demande reçue le 20/12/2025, renonciation reçue le 10/01/2026, envoi du 15/01/2026 : J52 puis le retour en attente', () => {
    const voie: ContexteVoieNotification = { demandesVoiePostale: [demande(d(2025, 12, 20))], renonciations: [creerRenonciationVoiePostale(renonciation(d(2026, 1, 10)))] }
    const resultat = refus(envoi(d(2026, 1, 15), voie))
    expect(resultat.cause).toBe('voie_postale_demandee')
    expect(resultat.motif).toBe(
      `Voie postale demandée par ce copropriétaire : demande reçue le 20/12/2025, avant le 25/12/2025 ${J52}, encore en vigueur le 15/01/2026. Retour à la voie électronique pas encore en vigueur : Renonciation à la voie postale reçue le 10/01/2026 : effet le 19/01/2026, lendemain du 8e jour suivant sa réception (D. 1967 art. 64-4, même règle que la demande de voie postale ; J74). La notification électronique du 15/01/2026, envoyée avant cette date, ne vaut pas notification et ne fait courir aucun délai : la refaire par lettre recommandée avec avis de réception (D. 1967 art. 64-1 ; J74).`,
    )
    // à l'effet de la renonciation, la voie électronique est rétablie
    expect(envoi(d(2026, 1, 19), voie)).toEqual({ avertissements: [] })
  })

  it('refus reçu le 20/12/2025, accord reçu le 10/01/2026, envoi du 15/01/2026 : J52 puis l’accord en attente', () => {
    const resultat = refus(envoi(d(2026, 1, 15), { consentements: [consent('refus', d(2025, 12, 20)), consent('accord', d(2026, 1, 10))] }))
    expect(resultat.cause).toBe('voie_postale_demandee')
    expect(resultat.motif).toBe(
      `Voie postale demandée par ce copropriétaire : refus de la voie électronique ou retrait de l'accord reçu le 20/12/2025, avant le 25/12/2025, valant demande de voie postale ${J52}, encore en vigueur le 15/01/2026. Retour à la voie électronique pas encore en vigueur : Accord à la voie électronique, donné après un refus, reçu le 10/01/2026 : effet le 19/01/2026, lendemain du 8e jour suivant sa réception (D. 1967 art. 64-4, même règle que la demande de voie postale ; J74). La notification électronique du 15/01/2026, envoyée avant cette date, ne vaut pas notification et ne fait courir aucun délai : la refaire par lettre recommandée avec avis de réception (D. 1967 art. 64-1 ; J74).`,
    )
  })

  it('sans retour en attente, le motif de J52 ne change pas', () => {
    expect(refus(envoi(d(2026, 1, 15), { demandesVoiePostale: [demande(d(2025, 12, 20))] })).motif).toBe(
      `Voie postale demandée par ce copropriétaire : demande reçue le 20/12/2025, avant le 25/12/2025 ${J52} : l'envoi électronique du 15/01/2026 ne vaut pas notification et ne fait pas courir le délai pour lui ; le notifier par lettre recommandée avec avis de réception (D. 1967 art. 64-1).`,
    )
  })
})

describe('J74 — en-têtes : le reste « après la PR #741 » est levé', () => {
  it('voie-notification.ts : le calcul des délais lit les renonciations', () => {
    const texte = enTeteDuModule('voie-notification').texte
    expect(texte).not.toMatch(/à faire après #741/)
    expect(texte).not.toMatch(/le calcul du délai ne lit pas les renonciations/)
    expect(texte).toMatch(/Le calcul des délais \(controle-voie-notification\.ts\) lit les renonciations/)
  })
})

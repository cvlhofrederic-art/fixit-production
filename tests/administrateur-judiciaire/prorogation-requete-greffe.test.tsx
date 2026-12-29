import './fuseau-paris'
import 'fake-indexeddb/auto'
import { etat, mandatDe, monterEcranMissions, utiliserBaseDemoNeuve } from './aide-prorogation'
import { cleanup, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import { OrdonnancesMissionsModule } from '@/components/administrateur-judiciaire/modules/mandat/OrdonnancesMissions'
import { useDonneesStore } from '@/lib/administrateur-judiciaire/db/donnees-store'
import { repoCoproprietes, repoMandats } from '@/lib/administrateur-judiciaire/db/repositories'
import { ajDb, type Mandat } from '@/lib/administrateur-judiciaire/db/schema'
import { TYPES_ACTES_JUGE } from '@/lib/administrateur-judiciaire/domain/actes/actes-juge'
import { proposerDocumentJuge } from '@/lib/administrateur-judiciaire/domain/actes/dossier-juge'
import { fusionnerCoproMandat, type CoproprieteVue } from '@/lib/administrateur-judiciaire/domain/coproprietes'
import { construireFiche360Copropriete, type Fiche360Copropriete } from '@/lib/administrateur-judiciaire/domain/fiche-360'
import {
  etiquetteTuileMissionsExpirees,
  situationProrogation,
  suiteMissionExpiree,
  texteAlerteMissionsExpirees,
  ventilationMissionsExpirees,
  type SituationProrogation,
} from '@/lib/administrateur-judiciaire/domain/prorogation-mission'
import { viderDepotSiEcheanceChange } from '@/lib/administrateur-judiciaire/domain/saisie-mandat'
import { DATE_DEMO_ISO } from '@/lib/administrateur-judiciaire/mode'

/**
 * Décision du 08/12/2026, vérification de droit (option C+) : sans ordonnance de prorogation enregistrée, une mission
 * dont la date de fin est passée reste « expirée », même si une requête a été déposée à temps (Cass. 3e civ., 14 janv.
 * 2016, n° 14-24.989). La date saisie est celle du dépôt de la requête au greffe ; elle est vidée quand la date de fin
 * de mission enregistrée change. L'écran Ordonnances & missions dit où en est la requête (déposée avant le terme,
 * ordonnance attendue ; déposée après le terme, prorogation contestable), et, sans requête datée, ne conseille plus de
 * la déposer soi-même (Cass. 3e civ., 21 janv. 2021, n° 19-20.801) : suite selon le régime. Le dossier du juge ne
 * propose plus de nouvelle requête quand une requête est datée.
 * Réponses du référent métier du 14/12/2026 (#986 · d1 A) : sans requête datée, la tuile dit « aucune requête datée »
 * (les mots du début de l'alerte) au lieu de « prorogation à demander », et le bouton « Demander la prorogation » est
 * retiré de l'écran.
 * Démonstration : jour du 04/06/2026 ; Les Tilleuls (C3, art. 29-1) : échéance du 05/05/2026, requête du 20/04/2026.
 */

const ARRET_FIN_MISSION = 'Cass. 3e civ., 14 janv. 2016, n° 14-24.989'
const ARRET_REQUETE_TARDIVE = 'Cass. 3e civ., 21 janv. 2021, n° 19-20.801'
const FIN_SANS_PROROGATION = `La mission cesse à la date fixée par l'ordonnance, sans prorogation ou renouvellement par le juge (${ARRET_FIN_MISSION}).`

utiliserBaseDemoNeuve()

describe('situation de la requête en prorogation (domaine)', () => {
  const vue = (echeance: Date | string, prorogationDemandeeLe: Date | string | null, fondement = 'art. 29-1 — difficulté') => ({
    echeance,
    prorogationDemandeeLe,
    fondement,
  })

  it('requête déposée au greffe avant le terme : date « JJ/MM/AAAA » (Date de la base ou texte de l’écran)', () => {
    expect(situationProrogation(vue('05/05/2026', '20/04/2026'))).toEqual({ cas: 'requete_avant_terme', deposeeLe: '20/04/2026' })
    expect(situationProrogation(vue(new Date(2026, 4, 5), new Date(2026, 3, 20)))).toEqual({
      cas: 'requete_avant_terme',
      deposeeLe: '20/04/2026',
    })
  })

  // Jour même de l'échéance : point non tranché (formule du juge, « au » ou « jusqu'au »). Ce test fixe la règle provisoire
  // de l'application, pour qu'un changement soit voulu ; il ne vaut pas lecture du droit. À revoir après l'avis d'un avocat
  // ou du greffe.
  it('règle provisoire, jour de l’échéance non tranché : requête déposée ce jour-là classée avant le terme', () => {
    expect(situationProrogation(vue('05/05/2026', '05/05/2026'))).toEqual({ cas: 'requete_avant_terme', deposeeLe: '05/05/2026' })
  })

  it('requête déposée après le terme', () => {
    expect(situationProrogation(vue('05/05/2026', '06/05/2026'))).toEqual({ cas: 'requete_apres_terme', deposeeLe: '06/05/2026' })
  })

  it('sans requête datée (absente ou illisible) : le régime du mandat', () => {
    expect(situationProrogation(vue('05/05/2026', null))).toEqual({ cas: 'sans_requete', regime: 'ap291' })
    expect(situationProrogation(vue('05/05/2026', '31/02/2026', 'Administrateur provisoire (art. 47)'))).toEqual({
      cas: 'sans_requete',
      regime: 'ap47',
    })
    expect(situationProrogation(vue('05/05/2026', null, 'art. 46 — carence'))).toEqual({ cas: 'sans_requete', regime: 'sj' })
    expect(situationProrogation(vue('05/05/2026', null, 'Mandat ad hoc'))).toEqual({ cas: 'sans_requete', regime: null })
  })

  it('suite d’une mission expirée, selon la requête puis, sans requête, selon le régime', () => {
    expect(suiteMissionExpiree({ cas: 'requete_avant_terme', deposeeLe: '20/04/2026' })).toBe(
      'requête en prorogation déposée au greffe le 20/04/2026, ordonnance attendue',
    )
    expect(suiteMissionExpiree({ cas: 'requete_apres_terme', deposeeLe: '06/05/2026' })).toBe(
      'requête déposée après le terme : prorogation contestable (dépôt au greffe le 06/05/2026)',
    )
    expect(suiteMissionExpiree({ cas: 'sans_requete', regime: 'ap47' })).toBe(
      `aucune requête datée ; l'administrateur ne peut plus demander lui-même la prorogation sans risque (${ARRET_REQUETE_TARDIVE}) : nouvelle désignation par le juge, à la demande de tout intéressé (D. 1967 art. 47)`,
    )
    expect(suiteMissionExpiree({ cas: 'sans_requete', regime: 'ap291' })).toBe(
      `aucune requête datée ; l'administrateur ne peut plus demander lui-même la prorogation sans risque (${ARRET_REQUETE_TARDIVE}) : saisine du juge par une autre personne habilitée, ou d'office (L. 1965 art. 29-1, I, al. 3 ; D. 1967 art. 62-11, IV)`,
    )
    expect(suiteMissionExpiree({ cas: 'sans_requete', regime: 'sj' })).toBe('aucune requête datée ; suite à faire confirmer')
    expect(suiteMissionExpiree({ cas: 'sans_requete', regime: null })).toBe('aucune requête datée ; suite à faire confirmer')
    for (const regime of ['ap47', 'ap291', 'sj', null] as const)
      expect(suiteMissionExpiree({ cas: 'sans_requete', regime })).not.toMatch(/déposer sans délai/)
  })

  it('tuile « Missions expirées » : une étiquette par situation, sans doublon ; ventilation du compte', () => {
    const avant: SituationProrogation = { cas: 'requete_avant_terme', deposeeLe: '20/04/2026' }
    const apres: SituationProrogation = { cas: 'requete_apres_terme', deposeeLe: '06/05/2026' }
    const sans: SituationProrogation = { cas: 'sans_requete', regime: 'ap47' }
    expect(etiquetteTuileMissionsExpirees([])).toBeNull()
    expect(etiquetteTuileMissionsExpirees([avant])).toBe('prorogation demandée le 20/04/2026, ordonnance attendue')
    expect(etiquetteTuileMissionsExpirees([apres])).toBe('requête déposée après le terme : prorogation contestable')
    // Sans requête datée : « aucune requête datée » (#986 · d1 A, réponses du référent métier du 14/12/2026).
    expect(etiquetteTuileMissionsExpirees([sans])).toBe('aucune requête datée')
    expect(etiquetteTuileMissionsExpirees([sans, avant, { cas: 'sans_requete', regime: 'sj' }])).toBe(
      'aucune requête datée · prorogation demandée le 20/04/2026, ordonnance attendue',
    )
    expect(ventilationMissionsExpirees([sans, apres])).toBeNull()
    expect(ventilationMissionsExpirees([avant, sans])).toBe('dont 1 avec requête déposée avant le terme')
    expect(ventilationMissionsExpirees([avant, avant, apres])).toBe('dont 2 avec requête déposée avant le terme')
  })

  it('alerte « Mission expirée » : la règle de 2016 avec son numéro, puis la suite (nommée par mission s’il y en a plusieurs)', () => {
    expect(texteAlerteMissionsExpirees([{ nom: 'Copropriété Les Tilleuls', situation: { cas: 'requete_avant_terme', deposeeLe: '20/04/2026' } }])).toBe(
      `${FIN_SANS_PROROGATION} Requête en prorogation déposée au greffe le 20/04/2026, ordonnance attendue.`,
    )
    expect(
      texteAlerteMissionsExpirees([
        { nom: 'Copropriété Les Tilleuls', situation: { cas: 'requete_avant_terme', deposeeLe: '20/04/2026' } },
        { nom: 'Résidence Le Méridien', situation: { cas: 'sans_requete', regime: 'sj' } },
      ]),
    ).toBe(
      `${FIN_SANS_PROROGATION} Copropriété Les Tilleuls : requête en prorogation déposée au greffe le 20/04/2026, ordonnance attendue. Résidence Le Méridien : aucune requête datée ; suite à faire confirmer.`,
    )
  })
})

describe('date de dépôt vidée quand la date de fin de mission enregistrée change', () => {
  const depot = new Date(2026, 3, 20)

  it('domaine : nouvelle échéance → dépôt vidé, même si la modification en porte un ; même jour ou sans échéance → inchangé', () => {
    const avant = { echeance: new Date(2026, 4, 5), prorogationDemandeeLe: depot }
    expect(viderDepotSiEcheanceChange(avant, { echeance: new Date(2027, 4, 5) })).toEqual({
      echeance: new Date(2027, 4, 5),
      prorogationDemandeeLe: null,
    })
    expect(viderDepotSiEcheanceChange(avant, { echeance: new Date(2027, 4, 5), prorogationDemandeeLe: depot })).toEqual({
      echeance: new Date(2027, 4, 5),
      prorogationDemandeeLe: null,
    })
    expect(viderDepotSiEcheanceChange(avant, { echeance: new Date(2026, 4, 5, 12) })).toEqual({ echeance: new Date(2026, 4, 5, 12) })
    const sansEcheance: Partial<Mandat> = { statut: 'En gestion' }
    expect(viderDepotSiEcheanceChange(avant, sansEcheance)).toEqual({ statut: 'En gestion' })
    expect(viderDepotSiEcheanceChange({ echeance: new Date(2026, 4, 5) }, { echeance: new Date(2027, 4, 5) })).toEqual({
      echeance: new Date(2027, 4, 5),
    })
  })

  it('base : une nouvelle échéance enregistrée sur le mandat vide la date de dépôt, avec une trace au journal', async () => {
    const tilleuls = await mandatDe('C3')
    expect(tilleuls.prorogationDemandeeLe).toEqual(depot)
    const apres = await repoMandats.update(tilleuls.id, { echeance: new Date(2027, 4, 5) })
    expect(apres.prorogationDemandeeLe).toBeNull()
    expect((await mandatDe('C3')).prorogationDemandeeLe).toBeNull()
    const journal = (await ajDb.activityLog.toArray()).filter(
      (ligne) => ligne.entite === 'mandats' && ligne.entiteId === tilleuls.id && ligne.action === 'update',
    )
    expect(journal.at(-1)).toMatchObject({ avant: { prorogationDemandeeLe: depot }, apres: { prorogationDemandeeLe: null } })
  })

  it('base : une autre modification du mandat garde la date de dépôt', async () => {
    const tilleuls = await mandatDe('C3')
    await repoMandats.update(tilleuls.id, { notifOrdonnance: 'En cours', echeance: new Date(2026, 4, 5) })
    expect((await mandatDe('C3')).prorogationDemandeeLe).toEqual(depot)
  })
})

async function rendreMissions(): Promise<void> {
  useDonneesStore.setState({ loaded: false, loading: false })
  await etat().loadAll()
  await monterEcranMissions(<OrdonnancesMissionsModule />)
}

/** Carte « Mission(s) expirée(s) » de la rangée d'indicateurs. */
const tuileExpirees = (): HTMLElement =>
  (Array.from(document.querySelectorAll('.kpi')) as HTMLElement[]).find((kpi) =>
    /^Missions? expirées?$/.test(kpi.querySelector('.lbl')?.textContent ?? ''),
  ) as HTMLElement

const alerteExpirees = (): HTMLElement => screen.getByText(/^Missions? expirées? :/).closest('.alert') as HTMLElement

describe('écran Ordonnances & missions (démonstration du 04/06/2026)', () => {
  it('Les Tilleuls, requête du 20/04/2026 avant le terme du 05/05/2026 : toujours expirée, ordonnance attendue', async () => {
    await rendreMissions()
    const tuile = tuileExpirees()
    expect(tuile.querySelector('.num')?.textContent).toBe('1')
    expect(tuile.querySelector('.lbl')?.textContent).toBe('Mission expirée')
    expect(tuile.querySelector('.trend')?.textContent).toBe('prorogation demandée le 20/04/2026, ordonnance attendue')
    expect(tuile.querySelector('.sub')?.textContent).toBe('Les Tilleuls · dont 1 avec requête déposée avant le terme')
    expect(alerteExpirees().querySelector('b')?.textContent).toBe('Mission expirée : Copropriété Les Tilleuls')
    expect(alerteExpirees().querySelector('p')?.textContent).toBe(
      `${FIN_SANS_PROROGATION} Requête en prorogation déposée au greffe le 20/04/2026, ordonnance attendue.`,
    )
    expect(document.body.textContent).not.toMatch(/déposer sans délai/)
    expect(document.body.textContent).not.toMatch(/prorogation à demander/)
  })

  it('requête déposée après le terme : prorogation contestable', async () => {
    await repoMandats.update((await mandatDe('C3')).id, { prorogationDemandeeLe: new Date(2026, 4, 12) })
    await rendreMissions()
    expect(tuileExpirees().querySelector('.trend')?.textContent).toBe('requête déposée après le terme : prorogation contestable')
    expect(tuileExpirees().querySelector('.sub')?.textContent).toBe('Les Tilleuls')
    expect(alerteExpirees().querySelector('p')?.textContent).toBe(
      `${FIN_SANS_PROROGATION} Requête déposée après le terme : prorogation contestable (dépôt au greffe le 12/05/2026).`,
    )
  })

  it('sans requête datée (art. 29-1) : plus de « déposer sans délai », suite selon le régime', async () => {
    await repoMandats.update((await mandatDe('C3')).id, { prorogationDemandeeLe: null })
    await rendreMissions()
    expect(tuileExpirees().querySelector('.num')?.textContent).toBe('1')
    expect(tuileExpirees().querySelector('.sub')?.textContent).toBe('Les Tilleuls')
    expect(alerteExpirees().querySelector('p')?.textContent).toBe(
      `${FIN_SANS_PROROGATION} Aucune requête datée ; l'administrateur ne peut plus demander lui-même la prorogation sans risque (${ARRET_REQUETE_TARDIVE}) : saisine du juge par une autre personne habilitée, ou d'office (L. 1965 art. 29-1, I, al. 3 ; D. 1967 art. 62-11, IV).`,
    )
    expect(document.body.textContent).not.toMatch(/déposer sans délai/)
  })

  it('sans requête datée, quel que soit le régime : « aucune requête datée » dans la tuile, plus de « Demander la prorogation » (#986 · d1 A)', async () => {
    for (const fondement of ['art. 29-1 — difficulté', 'Administrateur provisoire (art. 47)', 'art. 46 — carence']) {
      await repoMandats.update((await mandatDe('C3')).id, { fondement, prorogationDemandeeLe: null })
      await rendreMissions()
      expect(tuileExpirees().querySelector('.trend')?.textContent, fondement).toBe('aucune requête datée')
      expect(document.body.textContent, fondement).not.toMatch(/prorogation à demander/)
      expect(screen.queryByRole('button', { name: 'Demander la prorogation' }), fondement).toBeNull()
      // La ligne de la mission garde « Ouvrir le dossier ».
      const ligne = screen.getByText('RG 24/04521').parentElement as HTMLElement
      expect(Array.from(ligne.querySelectorAll('button'), (bouton) => bouton.textContent), fondement).toEqual(['Ouvrir le dossier'])
      cleanup()
    }
  })

  it('deux missions expirées : compte ventilé, une suite par mission, une étiquette par situation', async () => {
    await repoMandats.update((await mandatDe('C1')).id, { echeance: new Date(2026, 4, 1) })
    await rendreMissions()
    const tuile = tuileExpirees()
    expect(tuile.querySelector('.num')?.textContent).toBe('2')
    expect(tuile.querySelector('.lbl')?.textContent).toBe('Missions expirées')
    expect(tuile.querySelector('.sub')?.textContent).toBe('Résidence Le Méridien, Les Tilleuls · dont 1 avec requête déposée avant le terme')
    expect(tuile.querySelector('.trend')?.textContent).toBe(
      'aucune requête datée · prorogation demandée le 20/04/2026, ordonnance attendue',
    )
    // Aucune des deux lignes n'a « Demander la prorogation » (#986 · d1 A), avec ou sans requête datée.
    expect(screen.queryByRole('button', { name: 'Demander la prorogation' })).toBeNull()
    expect(alerteExpirees().querySelector('p')?.textContent).toBe(
      `${FIN_SANS_PROROGATION} Résidence Le Méridien : aucune requête datée ; suite à faire confirmer. Copropriété Les Tilleuls : requête en prorogation déposée au greffe le 20/04/2026, ordonnance attendue.`,
    )
  })
})

describe('dossier du juge : proposition du document', () => {
  let vues: CoproprieteVue[] = []
  const vue = (code: string): CoproprieteVue => {
    const trouvee = vues.find((candidate) => candidate.code === code)
    if (!trouvee) throw new Error(`copropriété ${code} introuvable`)
    return trouvee
  }
  const proposer = (copro: CoproprieteVue) =>
    proposerDocumentJuge(
      construireFiche360Copropriete(
        copro,
        { lots: [], coproprietaires: [], echeances: [], contrats: [], sinistres: [], prestataires: [] },
        DATE_DEMO_ISO,
      ) as Fiche360Copropriete,
      [],
      DATE_DEMO_ISO,
    )

  beforeEach(async () => {
    const [copros, mandats] = await Promise.all([repoCoproprietes.list(), repoMandats.list()])
    vues = copros.map((copro) => fusionnerCoproMandat(copro, mandats.find((mandat) => mandat.coproprieteId === copro.id)))
  })

  // La rémunération « pour la période écoulée » est hors du périmètre de la décision du 08/12/2026 : elle n'est pas testée
  // ici, son sort quand une requête est datée reste à valider avec ce point.
  it('requête datée (Les Tilleuls) : plus de nouvelle requête en prorogation', () => {
    const proposition = proposer(vue('TL'))
    expect(proposition.type).not.toBe('requete_prorogation')
    expect(proposition.objectifs).not.toContain('prorogation')
    expect(proposition.dureeProrogation).toBeNull()
    expect(proposition.motifs).toContain(
      `Mission expirée depuis 30 j : sans prorogation ou renouvellement par le juge, elle a cessé à la date fixée (${ARRET_FIN_MISSION}) ; requête en prorogation déposée au greffe le 20/04/2026, ordonnance attendue.`,
    )
  })

  it('requête déposée après le terme : pas de nouvelle requête, prorogation contestable', () => {
    const proposition = proposer({ ...vue('TL'), prorogationDemandeeLe: new Date(2026, 4, 12) })
    expect(proposition.objectifs).not.toContain('prorogation')
    expect(proposition.motifs).toContain(
      `Mission expirée depuis 30 j : sans prorogation ou renouvellement par le juge, elle a cessé à la date fixée (${ARRET_FIN_MISSION}) ; requête déposée après le terme : prorogation contestable (dépôt au greffe le 12/05/2026).`,
    )
  })

  it('mission qui expire bientôt, requête déjà datée : ordonnance attendue, pas de nouvelle requête', () => {
    const proposition = proposer({ ...vue('CV'), prorogationDemandeeLe: new Date(2026, 5, 1) })
    expect(proposition.type).not.toBe('requete_prorogation')
    expect(proposition.objectifs).not.toContain('prorogation')
    expect(proposition.motifs).toContain('Mission expirant dans 48 j : requête en prorogation déposée au greffe le 01/06/2026, ordonnance attendue.')
  })

  it('sans requête datée : requête proposée comme avant, avec la référence complète et le dépôt au greffe', () => {
    const expiree = proposer({ ...vue('TL'), prorogationDemandeeLe: undefined })
    expect(expiree.type).toBe('requete_prorogation')
    expect(expiree.motifs).toContain(
      `Mission expirée depuis 30 j : sans prorogation ou renouvellement par le juge, elle a cessé à la date fixée (${ARRET_FIN_MISSION}).`,
    )
    const bientot = proposer(vue('CV'))
    expect(bientot.type).toBe('requete_prorogation')
    expect(bientot.motifs).toContain('Mission expirant dans 48 j : la requête en prorogation doit être déposée au greffe avant le 22/07/2026.')
  })
})

describe('références de l’arrêt du 14 janv. 2016 dans les actes', () => {
  it('requête en prorogation : numéro de pourvoi et « sans prorogation ou renouvellement par le juge »', () => {
    expect(TYPES_ACTES_JUGE.requete_prorogation.quand).toBe(
      `avant la date fixée par l'ordonnance : la mission cesse à cette date sans prorogation ou renouvellement par le juge (${ARRET_FIN_MISSION})`,
    )
  })
})

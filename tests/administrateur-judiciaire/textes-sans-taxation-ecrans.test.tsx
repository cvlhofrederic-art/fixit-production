import './fuseau-paris'
import 'fake-indexeddb/auto'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import type { ReactElement } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { DEMO_AUTOMATISATIONS } from '@/components/administrateur-judiciaire/data/automatisations'
import { DEMO_ACTES_CIRCUIT_VALIDATION } from '@/components/administrateur-judiciaire/data/circuit-validation'
import { DEMO_COPROPRIETES } from '@/components/administrateur-judiciaire/data/coproprietes'
import { DEMO_NOTIFICATIONS } from '@/components/administrateur-judiciaire/data/notifications'
import { DEMO_OBLIGATIONS } from '@/components/administrateur-judiciaire/data/obligations'
import { DEMO_EVENEMENTS_PLANNING } from '@/components/administrateur-judiciaire/data/planning'
import { DEMO_TACHES } from '@/components/administrateur-judiciaire/data/taches'
import { repondreAgentSimule } from '@/components/administrateur-judiciaire/modules/agents-ia/AgentChatPage'
import { MaxJuridiqueModule } from '@/components/administrateur-judiciaire/modules/agents-ia/MaxJuridiqueModule'
import { TempoEcheancesModule } from '@/components/administrateur-judiciaire/modules/agents-ia/TempoEcheancesModule'
import { CircuitValidationModule } from '@/components/administrateur-judiciaire/modules/cabinet/CircuitValidationModule'
import { PlanningModule } from '@/components/administrateur-judiciaire/modules/gestion/PlanningModule'
import { DossierJugeModule } from '@/components/administrateur-judiciaire/modules/mandat/DossierJugeModule'
import { DossierJuridictionnelModule } from '@/components/administrateur-judiciaire/modules/pilotage/DossierJuridictionnel'
import { EtenduePouvoirsModule } from '@/components/administrateur-judiciaire/modules/pilotage/EtenduePouvoirsModule'
import {
  JOURNAL_ACTIVITE_DEMO,
  JournalActiviteModule,
} from '@/components/administrateur-judiciaire/modules/pilotage/JournalActiviteModule'
import { ToastContext } from '@/components/administrateur-judiciaire/ui/toast'
import { ajDb } from '@/lib/administrateur-judiciaire/db/schema'
import { ACTEUR_MISE_A_JOUR_HONORAIRES_DEMO, mettreAJourHonorairesDemo } from '@/lib/administrateur-judiciaire/db/seed-demo'
import { comprendreDemandeFixy } from '@/lib/administrateur-judiciaire/domain/fixy/intentions'
import { CLE_STOCKAGE_MODE } from '@/lib/administrateur-judiciaire/mode'
import { useSelectionDossier } from '@/lib/administrateur-judiciaire/selection'
import { monterShellJudiciaire, preparerShellJudiciaire } from '../helpers/shell-judiciaire'

/**
 * « Taxation » quitte les écrans et la démonstration (suite annoncée au référent métier le 10/12/2026, #1001 · c1, et
 * rappelée le 16/12/2026, #1016 · c3). Les textes qui fixent la rémunération du cabinet disent « fixer » et « arrêter »
 * (C. com. art. R. 814-27 ; D. 1967 art. 61-1-5), jamais « taxer ». Le mot reste reconnu quand l'utilisateur l'écrit.
 * Actes et textes du domaine : textes-sans-taxation-actes.test.ts. Ce n'est pas un avis juridique.
 */

// Écrans du registre remplacés par un écran factice : seule la cloche du Shell compte ici.
vi.mock('next/dynamic', () => ({
  default: () =>
    function EcranFactice() {
      return <div data-testid="ecran-registre" />
    },
}))

preparerShellJudiciaire()

/** « taxation », « taxer », « taxé(e)(s) », quel que soit le mot suivant ; ni « taxe(s) » (impôt, « ordonnance de taxe »), ni « taxable ». */
const MOT_TAXATION = /taxation|tax(?:er|ée?s?)(?!\p{L})/iu

/** Notification n03 des Tilleuls (art. 29-1) : en cours de mission, le président fixe un acompte (D. 1967 art. 61-1-5, II). */
const NOTIFICATION_ACOMPTE = {
  titre: 'Acompte 2025 fixé',
  description: 'Les Tilleuls · 14\u00A0400\u00A0€ fixés par le président du tribunal',
}

const texteEcran = (): string => (document.body.textContent ?? '').replace(/\s+/g, ' ')

async function rendre(element: ReactElement, code: string | null = null): Promise<void> {
  useSelectionDossier.setState({ code, coproprietaireId: null })
  await act(async () => {
    render(<ToastContext.Provider value={{ push: vi.fn(), dismiss: vi.fn() }}>{element}</ToastContext.Provider>)
  })
}

describe('Motif des essais', () => {
  it.each(['Taxation', 'Total à taxer (TTC)', 'perçu au-delà du taxé (2 500,00 € HT)', 'Montant taxé : 14 400 €', 'frais taxés', 'Rémunération taxée.', 'Taxés le 05/03', 'sommes taxées', 'ÉTAT TAXÉ'])(
    'reconnaît « %s »',
    (texte) => {
      expect(texte).toMatch(MOT_TAXATION)
    },
  )

  it.each(['Ordonnance de taxe', 'Déclaration de taxe', 'hors taxes', 'taxe sur les salaires', 'prix taxable'])('laisse « %s »', (texte) => {
    expect(texte).not.toMatch(MOT_TAXATION)
  })
})

describe('Données de démonstration', () => {
  it('automatisation a7 : nom et type', () => {
    expect(DEMO_AUTOMATISATIONS.find((automatisation) => automatisation.id === 'a7')).toEqual({
      id: 'a7',
      nom: 'Relance de la demande de fixation des honoraires',
      type: 'Honoraires',
      agenda: 'Mensuel',
      last: '28 mai',
      statut: 'Succès',
      pill: 'sage',
    })
  })

  it('circuit de validation : type de l’état de frais du Méridien', () => {
    expect(DEMO_ACTES_CIRCUIT_VALIDATION.find((acte) => acte.id === 2)).toEqual({
      id: 2,
      objet: 'État de frais & honoraires — Le Méridien',
      copro: 'Résidence Le Méridien',
      type: 'Honoraires',
      stage: 'verifie',
      by: 'J. Marchand',
    })
  })

  it('notification n03 : titre et description, aussi dans une démonstration neuve', async () => {
    expect(DEMO_NOTIFICATIONS.find((notification) => notification.id === 'n03')).toMatchObject({
      title: NOTIFICATION_ACOMPTE.titre,
      desc: NOTIFICATION_ACOMPTE.description,
    })
    expect(await ajDb.notifications.get('n03')).toMatchObject(NOTIFICATION_ACOMPTE)
  })

  it('planning, vendredi à 15:00', () => {
    expect(DEMO_EVENEMENTS_PLANNING.find((evenement) => evenement.id === 11)?.label).toBe(
      'État de frais au président — Le Méridien',
    )
  })

  it('journal du Méridien : dépôt du 01/06/2026', () => {
    expect(JOURNAL_ACTIVITE_DEMO.LM.find((entree) => entree.dt === '01/06/2026 11:05')?.act).toBe(
      'Dépôt de la demande de fixation des honoraires',
    )
  })

  it.each([
    ['automatisations', DEMO_AUTOMATISATIONS],
    ['circuit de validation', DEMO_ACTES_CIRCUIT_VALIDATION],
    ['notifications', DEMO_NOTIFICATIONS],
    ['planning', DEMO_EVENEMENTS_PLANNING],
    ['journal', JOURNAL_ACTIVITE_DEMO],
    ['obligations', DEMO_OBLIGATIONS],
    ['tâches', DEMO_TACHES],
  ])('%s : plus aucun « taxation », « taxer » ni « taxé »', (_nom, donnees) => {
    expect(JSON.stringify(donnees)).not.toMatch(MOT_TAXATION)
  })
})

describe('Réponses de démonstration de l’assistant Tempo', () => {
  it('automatisations configurées : reprend le nom de l’automatisation a7', () => {
    const reponse = repondreAgentSimule('echeances', 'Quelles automatisations sont actives en ce moment ?', 'Tempo')
    expect(reponse).toBe(
      '7 automatisations configurées, 6 actives : sauvegarde hebdomadaire, relance des impayés (lundi 10 h), alerte échéance J-90, rapport mensuel au tribunal, notification des ordonnances, relance de la demande de fixation des honoraires. La convocation AG est en pause.',
    )
  })

  it('rappel mensuel', () => {
    expect(repondreAgentSimule('echeances', 'Programme un rappel mensuel des échéances légales', 'Tempo')).toBe(
      "Je programme un rappel mensuel des échéances légales (le 1er à 8 h) : reddition, convocation AG, fixation des honoraires, obligations. Confirmez-vous l'activation ?",
    )
  })

  it('réponse par défaut', () => {
    expect(repondreAgentSimule('echeances', 'Bonjour', 'Tempo')).toBe(
      'Je surveille vos échéances : fin de mission, convocation AG, reddition, fixation des honoraires, obligations. 6 automatisations actives, 90 exécutions ce mois.',
    )
  })
})

describe('« Taxation » reste reconnu dans la saisie', () => {
  it('assistant Max : même réponse que pour « honoraires », et sans le mot', () => {
    const reponse = repondreAgentSimule('juridique', 'Comment se passe la taxation ?', 'Max')
    expect(reponse).toBe(repondreAgentSimule('juridique', 'Comment sont fixés mes honoraires ?', 'Max'))
    expect(reponse).toContain('fixe vos honoraires')
    expect(reponse).not.toMatch(MOT_TAXATION)
  })

  it('Fixy : « Prépare la taxation » prépare l’état de frais', () => {
    expect(comprendreDemandeFixy('Prépare la taxation', [])).toMatchObject({ type: 'acte', detail: 'etatfrais' })
  })
})

describe('Écrans', () => {
  it('Tempo : l’introduction compte les automatisations actives du Tableau', async () => {
    await rendre(<TempoEcheancesModule />)
    expect(screen.getByText(/ 6 automatisations actives, 90 exécutions ce mois\.$/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Tableau' }))
    fireEvent.click(screen.getAllByRole('button', { name: 'Mettre en pause' })[0])
    fireEvent.click(screen.getByRole('button', { name: 'Assistant' }))
    expect(screen.getByText(/ 5 automatisations actives, 90 exécutions ce mois\.$/)).toBeTruthy()
  })

  it('Max juridique : conversation « Fixation des honoraires »', async () => {
    await rendre(<MaxJuridiqueModule />)
    expect(screen.getByText('Fixation des honoraires')).toBeTruthy()
    expect(texteEcran()).not.toMatch(MOT_TAXATION)
  })

  it('Tempo : introduction, tableau et fenêtre de création', async () => {
    await rendre(<TempoEcheancesModule />)
    expect(
      screen.getByText(
        "Je surveille vos échéances : fin de mission, convocation de l'AG, reddition, fixation des honoraires, obligations réglementaires. 6 automatisations actives, 90 exécutions ce mois.",
      ),
    ).toBeTruthy()
    expect(texteEcran()).not.toMatch(MOT_TAXATION)

    fireEvent.click(screen.getByRole('button', { name: 'Tableau' }))
    const ligne = screen.getByText('Relance de la demande de fixation des honoraires').closest('tr') as HTMLElement
    expect(within(ligne).getByText('Honoraires')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Créer une automatisation' }))
    const types = within(screen.getByRole('dialog')).getByRole('combobox', { name: 'Type' })
    expect(within(types).getAllByRole('option').map((option) => option.textContent)).toEqual([
      'Sauvegarde',
      'Recouvrement',
      'Échéance légale',
      'Rapport',
      'Convocation',
      'Notification',
      'Honoraires',
    ])
    expect(texteEcran()).not.toMatch(MOT_TAXATION)
  })

  it('Circuit de validation : « Honoraires · préparé par J. Marchand »', async () => {
    await rendre(<CircuitValidationModule />)
    expect(texteEcran()).toContain('Honoraires · préparé par J. Marchand')
    expect(texteEcran()).not.toMatch(MOT_TAXATION)
  })

  it('Planning : grille et liste de la semaine', async () => {
    await rendre(<PlanningModule />)
    expect(screen.getAllByText('État de frais au président — Le Méridien').length).toBeGreaterThan(0)
    expect(texteEcran()).not.toMatch(MOT_TAXATION)
  })

  it.each(DEMO_COPROPRIETES.map((copro) => [copro.code, copro.fondement]))(
    'Dossier du juge (%s, %s) : pastille du point ouvert, sans barème affirmé',
    async (code) => {
      await rendre(<DossierJugeModule />, code)
      expect(await screen.findByText('Rémunération : point ouvert')).toBeTruthy()
      expect(texteEcran()).not.toMatch(/barème/i)
      expect(texteEcran()).not.toMatch(MOT_TAXATION)
    },
  )

  it.each(DEMO_COPROPRIETES.map((copro) => [copro.code]))('Dossier juridictionnel (%s)', async (code) => {
    await rendre(<DossierJuridictionnelModule />, code)
    expect(screen.getByText('Demande de fixation des honoraires')).toBeTruthy()
    expect(texteEcran()).not.toMatch(MOT_TAXATION)
  })

  it('Journal d’activité du Méridien', async () => {
    await rendre(<JournalActiviteModule />, 'LM')
    expect(screen.getByText('Dépôt de la demande de fixation des honoraires')).toBeTruthy()
    expect(texteEcran()).not.toMatch(MOT_TAXATION)
  })

  it('Étendue des pouvoirs : syndic judiciaire (Le Clos des Vignes)', async () => {
    await rendre(<EtenduePouvoirsModule />, 'CV')
    expect(screen.getByText('Rémunération fixée par le président du tribunal')).toBeTruthy()
    expect(texteEcran()).not.toMatch(MOT_TAXATION)
  })

  it('Cloche des notifications', async () => {
    await monterShellJudiciaire()
    await act(async () => {
      fireEvent.click(document.querySelector('button[aria-label^="Voir les notifications"]') as HTMLButtonElement)
    })
    const panneau = document.querySelector('.notifs-panel')
    expect(panneau?.textContent).toContain(NOTIFICATION_ACOMPTE.titre)
    expect(panneau?.textContent).toContain(NOTIFICATION_ACOMPTE.description)
    expect(panneau?.textContent).not.toMatch(MOT_TAXATION)
  })
})

// La cloche lit le jeu de démonstration, mais l'assistant reçoit la notification enregistrée (contexte-agent.ts).
describe('Démonstration déjà ouverte : notification n03', () => {
  const ANCIENNE = {
    titre: 'Honoraires taxés',
    description: 'Les Tilleuls · état de frais 2025 taxé par le juge (14\u00A0400\u00A0€)',
  }
  const journal = async () => (await ajDb.activityLog.toArray()).filter((ligne) => ligne.entiteId === 'n03')

  it('reçoit les nouveaux textes une seule fois, le reste ne bouge pas, une trace', async () => {
    await ajDb.notifications.update('n03', ANCIENNE)
    const avant = await ajDb.notifications.get('n03')
    const deja = (await journal()).length
    await mettreAJourHonorairesDemo()
    await mettreAJourHonorairesDemo()
    const apres = await ajDb.notifications.get('n03')
    expect(apres).toEqual({
      ...avant,
      ...NOTIFICATION_ACOMPTE,
      updatedAt: apres?.updatedAt,
      updatedBy: ACTEUR_MISE_A_JOUR_HONORAIRES_DEMO,
    })
    const traces = await journal()
    expect(traces).toHaveLength(deja + 1)
    expect(traces.filter((ligne) => ligne.qui === ACTEUR_MISE_A_JOUR_HONORAIRES_DEMO && ligne.action === 'update')).toHaveLength(1)
  })

  it.each([
    ['titre', { ...ANCIENNE, titre: 'Honoraires à relire' }],
    ['description', { ...ANCIENNE, description: 'Les Tilleuls · relu par la comptable' }],
  ])('%s changé par l’utilisateur : laissée telle quelle', async (_champ, modifiee) => {
    await ajDb.notifications.update('n03', modifiee)
    await mettreAJourHonorairesDemo()
    expect(await ajDb.notifications.get('n03')).toMatchObject(modifiee)
  })

  it('en mode données réelles : rien n’est touché', async () => {
    await ajDb.notifications.update('n03', ANCIENNE)
    localStorage.setItem(CLE_STOCKAGE_MODE, 'reel')
    await mettreAJourHonorairesDemo()
    expect(await ajDb.notifications.get('n03')).toMatchObject(ANCIENNE)
  })
})

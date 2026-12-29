import './fuseau-paris'
import 'fake-indexeddb/auto'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { ReactElement } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { espionnerFetch } from './aide-envoi-ia'
import { ConfirmationNomsProvider } from '@/components/administrateur-judiciaire/ia/ConfirmationNoms'
import { AlfredoCourriersModule } from '@/components/administrateur-judiciaire/modules/agents-ia/AlfredoCourriersModule'
import { MaxJuridiqueModule } from '@/components/administrateur-judiciaire/modules/agents-ia/MaxJuridiqueModule'
import { TempoEcheancesModule } from '@/components/administrateur-judiciaire/modules/agents-ia/TempoEcheancesModule'
import { ToastProvider } from '@/components/administrateur-judiciaire/ui/toast'
import { useDonneesStore } from '@/lib/administrateur-judiciaire/db/donnees-store'
import { oublierNomsConnus } from '@/lib/administrateur-judiciaire/db/noms-connus'
import { viderBaseLocale } from '@/lib/administrateur-judiciaire/db/reset'
import { ajDb } from '@/lib/administrateur-judiciaire/db/schema'
import { initialiserBaseDemo } from '@/lib/administrateur-judiciaire/db/seed-demo'
import { CLE_STOCKAGE_MODE } from '@/lib/administrateur-judiciaire/mode'
import { ouvrirLesDeuxNiveauxIA } from './aide-niveaux-ia'

/** Conversations des agents IA de la succursale : annulation, données d'écran transmises, copropriété choisie. */

async function monter(module: 'max' | 'tempo') {
  await act(async () => {
    render(<ToastProvider>{module === 'max' ? <MaxJuridiqueModule /> : <TempoEcheancesModule />}</ToastProvider>)
  })
}

function envoyer(question: string) {
  const champ = screen.getAllByRole('textbox').find((el) => el.getAttribute('aria-label')?.startsWith('Question à')) as HTMLInputElement
  fireEvent.change(champ, { target: { value: question } })
  fireEvent.submit(champ.closest('form') as HTMLFormElement)
}

const corpsDe = (appel: unknown[]) => JSON.parse(String((appel[1] as RequestInit).body))

describe('Agents IA — conversation', () => {
  beforeEach(async () => {
    ouvrirLesDeuxNiveauxIA()
    localStorage.removeItem(CLE_STOCKAGE_MODE)
    await viderBaseLocale()
    await initialiserBaseDemo()
    useDonneesStore.setState({ loading: false })
    await useDonneesStore.getState().loadAll()
  })
  afterEach(() => vi.unstubAllGlobals())

  it('« Nouvelle conversation » pendant l’attente : la réponse tardive n’apparaît pas dans la nouvelle conversation', async () => {
    let repondre: (r: Response) => void = () => undefined
    vi.stubGlobal('fetch', vi.fn((_url: string, init?: RequestInit) => new Promise<Response>((resolve, reject) => {
      repondre = resolve
      init?.signal?.addEventListener('abort', () => reject(new DOMException('annulé', 'AbortError')))
    })))
    await monter('max')
    envoyer('Quelle majorité pour désigner le syndic ?')
    expect(screen.getByText('Max rédige sa réponse…')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Nouvelle conversation/ }))
    await act(async () => {
      repondre(Response.json({ text: 'Réponse tardive de la première question' }))
    })
    expect(screen.queryByText('Réponse tardive de la première question')).toBeNull()
    expect(screen.queryByText('Réponse de démonstration')).toBeNull()
    expect(screen.queryByText('Max rédige sa réponse…')).toBeNull()
  })

  it('Tempo transmet l’état du Tableau : une automatisation mise en pause est connue de l’agent', async () => {
    const appel = vi.fn(async (_url: string, _init?: RequestInit) => Response.json({ text: 'ok' }))
    vi.stubGlobal('fetch', appel)
    await monter('tempo')
    fireEvent.click(screen.getByRole('button', { name: 'Tableau' }))
    const ligne = screen.getByText('Relance des impayés (plus de 30 jours)').closest('tr') as HTMLElement
    fireEvent.click(within(ligne).getByRole('button', { name: 'Mettre en pause' }))
    fireEvent.click(screen.getByRole('button', { name: 'Assistant' }))

    envoyer('Quelles automatisations sont actives ?')
    expect(await screen.findByText('ok')).toBeInTheDocument()
    const automatisations = corpsDe(appel.mock.calls[0]).contexte.ecransDemonstration.automatisations as Array<{ nom: string; statut: string }>
    expect(automatisations.find((a) => a.nom === 'Relance des impayés (plus de 30 jours)')?.statut).toBe('En pause')
    expect(corpsDe(appel.mock.calls[0]).agent).toBe('tempo')
  })

  it('la copropriété du sélecteur est transmise quand elle existe dans la base', async () => {
    const appel = vi.fn(async (_url: string, _init?: RequestInit) => Response.json({ text: 'ok' }))
    vi.stubGlobal('fetch', appel)
    await monter('max')
    envoyer('Durée de la mission ?')
    expect(await screen.findByText('ok')).toBeInTheDocument()
    const contexte = corpsDe(appel.mock.calls[0]).contexte as { coproprieteSelectionnee: string; coprietes?: unknown; coproprietes: Array<{ nom: string }> }
    expect(contexte.coproprietes.map((c) => c.nom)).toContain(contexte.coproprieteSelectionnee)
  })
})

/**
 * Décision du 23/12/2026 : quand le contrôle final ne trouve que des mots douteux, la fenêtre de la coquille demande à la
 * personne (« C'est un nom » / « Mot ordinaire ») au lieu d'un refus. Dans une discussion, les choix sont gardés jusqu'à
 * la fin de la discussion (nouvelle conversation, autre agent, page rechargée), en mémoire seulement ; pour un courrier
 * d'Alfredo, ils ne valent que pour l'envoi. Fiche inventée : « Rose Petit ».
 */
describe('Agents IA — mots douteux : la fenêtre demande au lieu de refuser (décision du 23/12/2026)', () => {
  const SUIVI = { createdAt: '2026-06-01T08:00:00.000Z', updatedAt: '2026-06-01T08:00:00.000Z', createdBy: null, updatedBy: null }
  const MUR = 'Reprendre le petit mur du jardin.'

  beforeEach(async () => {
    localStorage.removeItem(CLE_STOCKAGE_MODE)
    await viderBaseLocale()
    await initialiserBaseDemo()
    await ajDb.table('coproprietaires').put({ ...SUIVI, id: 'cp-essai', lotId: 'l-essai', nom: 'Rose Petit', tel: '', mail: '', solde: 0, statut: 'À jour' })
    oublierNomsConnus()
    useDonneesStore.setState({ loading: false })
    await useDonneesStore.getState().loadAll()
  })
  afterEach(() => vi.unstubAllGlobals())

  /** Écran rendu sous la fenêtre de la coquille ; rend de quoi le retirer (autre agent, page rechargée). */
  async function monterAvecFenetre(ecran: ReactElement): Promise<() => void> {
    let retirer: () => void = () => undefined
    await act(async () => {
      retirer = render(
        <ToastProvider>
          <ConfirmationNomsProvider>{ecran}</ConfirmationNomsProvider>
        </ToastProvider>,
      ).unmount
    })
    return retirer
  }
  const champ = () => screen.getAllByRole('textbox').find((el) => el.getAttribute('aria-label')?.startsWith('Question à')) as HTMLInputElement
  async function poser(question: string) {
    fireEvent.change(champ(), { target: { value: question } })
    await act(async () => {
      fireEvent.submit(champ().closest('form') as HTMLFormElement)
    })
  }
  const fenetre = () => screen.findByRole('dialog', { name: "Avant d'envoyer à l'IA" })
  const cliquer = (element: HTMLElement) =>
    act(async () => {
      fireEvent.click(element)
    })
  /** Attend la fenêtre, tranche chaque graphie de la même façon, puis « Envoyer ». */
  async function trancherTout(choix: "C'est un nom" | 'Mot ordinaire') {
    const dialogue = await fenetre()
    for (const groupe of within(dialogue).getAllByRole('group')) await cliquer(within(groupe).getByRole('button', { name: choix }))
    await cliquer(within(dialogue).getByRole('button', { name: 'Envoyer' }))
  }
  /** Route simulée : réponses numérotées, chacune s'affiche une fois. */
  function routeQuiRepond() {
    let numero = 0
    return espionnerFetch(() => ({ text: `Réponse n° ${++numero}` }))
  }

  it('discussion : doute → fenêtre, la question reste dans le champ ; « Mot ordinaire » → réponse affichée ; même graphie au message suivant → pas de fenêtre', async () => {
    const { appels } = routeQuiRepond()
    await monterAvecFenetre(<MaxJuridiqueModule />)
    await poser(MUR)
    const dialogue = await fenetre()
    expect(within(dialogue).getAllByRole('group').map((groupe) => groupe.textContent)).toEqual(["C'est un nomMot ordinaire"])
    expect(within(dialogue).getByRole('group', { name: '« petit »' })).toBeInTheDocument()
    // C4 : tant que la fenêtre est ouverte, la question reste dans le champ ; rien n'est parti.
    expect(champ()).toHaveValue(MUR)
    expect(appels).toHaveLength(0)
    await trancherTout('Mot ordinaire')
    expect(await screen.findByText('Réponse n° 1')).toBeInTheDocument()
    expect(appels).toHaveLength(1)
    expect(appels[0].corps.message).toBe(MUR)
    expect(champ()).toHaveValue('')
    await poser('Et le petit portail ?')
    expect(await screen.findByText('Réponse n° 2')).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(appels[1].corps.message).toBe('Et le petit portail ?')
  })

  it('discussion : « Revenir au message » ou Échap → la question quitte la conversation et revient dans le champ, qui reprend le focus ; rien n’est posté', async () => {
    const { espion } = routeQuiRepond()
    await monterAvecFenetre(<MaxJuridiqueModule />)
    const fermetures = [
      async (dialogue: HTMLElement) => cliquer(within(dialogue).getByRole('button', { name: 'Revenir au message' })),
      async () =>
        act(async () => {
          fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' })
        }),
    ]
    for (const fermer of fermetures) {
      await poser(MUR)
      await fermer(await fenetre())
      expect(screen.queryByRole('dialog')).toBeNull()
      expect(champ()).toHaveValue(MUR)
      expect(document.activeElement).toBe(champ())
      expect(screen.queryByText(MUR)).toBeNull()
      expect(screen.queryByText('Max rédige sa réponse…')).toBeNull()
      expect(screen.queryByText('Réponse de démonstration')).toBeNull()
    }
    expect(espion).not.toHaveBeenCalled()
  })

  it('« Nouvelle conversation », autre agent ou page rechargée : les choix sont oubliés, la fenêtre est redemandée', async () => {
    const { appels } = routeQuiRepond()
    let retirer = await monterAvecFenetre(<MaxJuridiqueModule />)
    await poser(MUR)
    await trancherTout('Mot ordinaire')
    expect(await screen.findByText('Réponse n° 1')).toBeInTheDocument()
    await cliquer(screen.getByRole('button', { name: /Nouvelle conversation/ }))
    await poser(MUR)
    await trancherTout('Mot ordinaire')
    expect(await screen.findByText('Réponse n° 2')).toBeInTheDocument()
    // Autre agent (Tempo), puis Max de nouveau (page rechargée) : une discussion neuve, sans aucun choix gardé.
    for (const [ecran, reponse] of [[<TempoEcheancesModule key="tempo" />, 'Réponse n° 3'], [<MaxJuridiqueModule key="max" />, 'Réponse n° 4']] as const) {
      retirer()
      retirer = await monterAvecFenetre(ecran)
      await poser(MUR)
      await trancherTout('Mot ordinaire')
      expect(await screen.findByText(reponse)).toBeInTheDocument()
    }
    expect(appels).toHaveLength(4)
  })

  it('« Nouvelle conversation » pendant que la fenêtre est ouverte : la fenêtre se ferme, rien n’est posté', async () => {
    const { espion } = routeQuiRepond()
    await monterAvecFenetre(<MaxJuridiqueModule />)
    await poser(MUR)
    await fenetre()
    await cliquer(screen.getByRole('button', { name: /Nouvelle conversation/ }))
    expect(screen.queryByRole('dialog')).toBeNull()
    await new Promise((attente) => setTimeout(attente, 30))
    expect(espion).not.toHaveBeenCalled()
    expect(screen.queryByText('Max rédige sa réponse…')).toBeNull()
    expect(screen.queryByText('Réponse de démonstration')).toBeNull()
  })

  it('page quittée pendant que la fenêtre est ouverte (autre écran de la coquille) : la fenêtre se ferme, rien n’est posté', async () => {
    const { espion } = routeQuiRepond()
    const coquille = (ecran: ReactElement | null) => (
      <ToastProvider>
        <ConfirmationNomsProvider>{ecran}</ConfirmationNomsProvider>
      </ToastProvider>
    )
    let rendu: ReturnType<typeof render> | undefined
    await act(async () => {
      rendu = render(coquille(<MaxJuridiqueModule />))
    })
    await poser(MUR)
    await fenetre()
    // Contrôle adverse du 23/12/2026 : la coquille (et sa fenêtre) reste, l'écran qui a posé la question est retiré.
    await act(async () => {
      rendu?.rerender(coquille(null))
    })
    expect(screen.queryByRole('dialog')).toBeNull()
    await new Promise((attente) => setTimeout(attente, 30))
    expect(espion).not.toHaveBeenCalled()
  })

  it('double envoi pendant la fenêtre (double Entrée, bouton cliqué deux fois) : une seule fenêtre, un seul envoi', async () => {
    const { appels } = routeQuiRepond()
    await monterAvecFenetre(<MaxJuridiqueModule />)
    fireEvent.change(champ(), { target: { value: MUR } })
    const formulaire = champ().closest('form') as HTMLFormElement
    fireEvent.submit(formulaire)
    fireEvent.submit(formulaire)
    await fenetre()
    // Fenêtre ouverte, question revenue dans le champ (C4) : un nouvel envoi ne part pas pour autant.
    fireEvent.submit(formulaire)
    fireEvent.click(within(formulaire).getByRole('button', { name: 'Envoyer' }))
    fireEvent.click(within(formulaire).getByRole('button', { name: 'Envoyer' }))
    expect(screen.getAllByRole('dialog')).toHaveLength(1)
    await trancherTout('Mot ordinaire')
    expect(await screen.findByText('Réponse n° 1')).toBeInTheDocument()
    await new Promise((attente) => setTimeout(attente, 30))
    expect(appels).toHaveLength(1)
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('courriers d’Alfredo : doute → fenêtre à chaque « Régénérer » (aucune mémoire) ; « Annuler » : aucun message d’échec, rien n’est posté', async () => {
    await ajDb.table('notifications').put({
      ...SUIVI, id: 'n-essai', kind: 'info', titre: 'Rappel', description: 'Mercier rappelle demain', date: new Date(2031, 0, 2), lu: false,
      coproprieteId: (await ajDb.coproprietes.toArray())[0].id,
    })
    await useDonneesStore.getState().loadAll()
    const { appels } = espionnerFetch(() => ({ text: 'Nouveau brouillon d’essai' }))
    await monterAvecFenetre(<AlfredoCourriersModule />)
    const regenerer = () => screen.getByRole('button', { name: 'Régénérer' })
    for (const rang of [1, 2]) {
      await cliquer(regenerer())
      await trancherTout("C'est un nom")
      await waitFor(() => expect(appels).toHaveLength(rang))
      await waitFor(() => expect(regenerer()).toBeEnabled())
    }
    expect(JSON.stringify(appels.map(({ corps }) => corps))).not.toContain('Mercier')
    await cliquer(regenerer())
    await cliquer(within(await fenetre()).getByRole('button', { name: 'Annuler' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    await waitFor(() => expect(regenerer()).toBeEnabled())
    expect(screen.queryByText('Brouillon inchangé')).toBeNull()
    expect(appels).toHaveLength(2)
  })

  it('écran sans fenêtre (hors de la coquille) : envoi refusé, dit dans la discussion ; la question revient dans le champ (S7 ; #795 · 9 A)', async () => {
    const { espion } = routeQuiRepond()
    await act(async () => {
      render(
        <ToastProvider>
          <MaxJuridiqueModule />
        </ToastProvider>,
      )
    })
    await poser('Où en est Mercier ?')
    const refus = await screen.findByText('Rien n’a été envoyé : « Mercier » est aussi un nom de la base. Reformulez, ou écrivez le nom complet ou la civilité devant le nom.')
    // Annoncé aux lecteurs d'écran : aucune notification ne le dit plus.
    expect(refus.closest('[aria-live="polite"]')).not.toBeNull()
    // Pas une panne : ni « indisponible », ni réponse type. La question est rendue au champ, prête à être récrite.
    expect(document.body.textContent).not.toMatch(/indisponible|Réponse de démonstration/)
    expect(champ()).toHaveValue('Où en est Mercier ?')
    expect(document.activeElement).toBe(champ())
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(espion).not.toHaveBeenCalled()
  })

  it('envoi refusé : la bulle d’attente annonce le refus ; ce qui a été tapé entre-temps reste dans le champ', async () => {
    const { espion } = routeQuiRepond()
    await act(async () => {
      render(
        <ToastProvider>
          <MaxJuridiqueModule />
        </ToastProvider>,
      )
    })
    fireEvent.change(champ(), { target: { value: 'Où en est Mercier ?' } })
    fireEvent.submit(champ().closest('form') as HTMLFormElement)
    const zone = screen.getByText(/rédige sa réponse/).closest('[aria-live="polite"]')
    fireEvent.change(champ(), { target: { value: 'Question suivante' } })
    const refus = await screen.findByText(/^Rien n’a été envoyé : « Mercier »/)
    // La zone existait avant le texte : c'est ce changement qu'un lecteur d'écran annonce.
    expect(zone).toContainElement(refus)
    expect(champ()).toHaveValue('Question suivante')
    expect(espion).not.toHaveBeenCalled()
  })
})

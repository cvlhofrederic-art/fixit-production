import './fuseau-paris'
import 'fake-indexeddb/auto'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { ReactElement } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { espionnerFetch } from './aide-envoi-ia'
import { DEMO_COPROPRIETES } from '@/components/administrateur-judiciaire/data/coproprietes'
import { ConfirmationNomsProvider } from '@/components/administrateur-judiciaire/ia/ConfirmationNoms'
import { RedactionPvModule } from '@/components/administrateur-judiciaire/modules/outils-ia/RedactionPvModule'
import { SaisieFacturesModule } from '@/components/administrateur-judiciaire/modules/outils-ia/SaisieFacturesModule'
import { AnalyseDevisFacturesModule } from '@/components/administrateur-judiciaire/modules/technique/AnalyseDevisFacturesModule'
import { ToastProvider } from '@/components/administrateur-judiciaire/ui/toast'
import { useDonneesStore } from '@/lib/administrateur-judiciaire/db/donnees-store'
import { viderBaseLocale } from '@/lib/administrateur-judiciaire/db/reset'
import { ajDb } from '@/lib/administrateur-judiciaire/db/schema'
import { initialiserBaseDemo } from '@/lib/administrateur-judiciaire/db/seed-demo'
import { EnvoiAnnule, posterIA } from '@/lib/administrateur-judiciaire/ia/envoi-ia'
import { AUJOURDHUI_ISO, CLE_STOCKAGE_MODE, dateLocaleIso } from '@/lib/administrateur-judiciaire/mode'
import { ouvrirLesDeuxNiveauxIA } from './aide-niveaux-ia'

// posterIA réel, observé : options passées par l'écran (fenêtre, mémoire). Sans effet sur les autres essais du fichier.
vi.mock('@/lib/administrateur-judiciaire/ia/envoi-ia', async (importerOriginal) => {
  const reel = await importerOriginal<typeof import('@/lib/administrateur-judiciaire/ia/envoi-ia')>()
  return { ...reel, posterIA: vi.fn(reel.posterIA) }
})

/**
 * Écrans IA de la succursale branchés sur Claude (via /api/administrateur-judiciaire/outils) :
 * - Analyse de devis & factures : le texte collé part à l'IA, l'analyse s'affiche en Markdown sous le formulaire ;
 * - Rédaction de PV : projet rédigé pour la copropriété et les résolutions choisies, « Copier » copie vraiment ;
 * - Saisie de factures : le fichier choisi est lu par l'IA, le formulaire d'import est pré-rempli, la facture
 *   rejoint la liste.
 * Échec de l'IA : toast, aucun résultat fictif. La route est simulée (fetch) ; aucun appel réseau.
 */

async function monter(ecran: 'analyse' | 'pv' | 'saisie') {
  await act(async () => {
    render(
      <ToastProvider>
        {ecran === 'analyse' ? <AnalyseDevisFacturesModule /> : ecran === 'pv' ? <RedactionPvModule /> : <SaisieFacturesModule />}
      </ToastProvider>,
    )
  })
}

const corpsDe = (appel: unknown[]) => JSON.parse(String((appel[1] as RequestInit).body))

/** Réponse de la route retenue jusqu'à l'appel de `repondre` (pour observer l'attente). */
function routeEnAttente() {
  let repondre: (reponse: Response) => void = () => undefined
  const appel = vi.fn((_url: string, _init?: RequestInit) => new Promise<Response>((resoudre) => (repondre = resoudre)))
  vi.stubGlobal('fetch', appel)
  return { appel, repondre: (reponse: Response) => act(async () => repondre(reponse)) }
}

describe('Écrans IA — Claude', () => {
  beforeEach(async () => {
    ouvrirLesDeuxNiveauxIA()
    localStorage.removeItem(CLE_STOCKAGE_MODE)
    await viderBaseLocale()
    await initialiserBaseDemo()
    useDonneesStore.setState({ loading: false })
    await useDonneesStore.getState().loadAll()
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    Reflect.deleteProperty(navigator, 'clipboard')
  })

  describe('Analyse de devis & factures', () => {
    const DEVIS = 'DEVIS Toitures Nord — réfection couverture 120 m² × 95 € HT, TVA 20 %'

    it('champ vide : toast d’invite, aucun appel', async () => {
      const appel = vi.fn()
      vi.stubGlobal('fetch', appel)
      await monter('analyse')
      fireEvent.click(screen.getByRole('button', { name: /Analyser/ }))
      expect(await screen.findByText('Aucun document à analyser')).toBeInTheDocument()
      expect(appel).not.toHaveBeenCalled()
    })

    it('envoie le texte collé, montre l’attente, puis affiche l’analyse en Markdown sous le formulaire', async () => {
      const { appel, repondre } = routeEnAttente()
      await monter('analyse')
      fireEvent.change(screen.getByLabelText('Contenu du devis ou de la facture'), { target: { value: `  ${DEVIS}  ` } })
      fireEvent.click(screen.getByRole('button', { name: /Analyser/ }))

      expect(screen.getByRole('status')).toHaveTextContent('Analyse du document en cours…')
      expect(screen.getByRole('button', { name: /Analyser/ })).toBeDisabled()
      // Date réelle du poste (pas la date figée de la démonstration) : un devis collé est daté d'aujourd'hui.
      // L'envoi suit la pose des pseudonymes dans le navigateur (lecture des noms de la base) : il n'est plus immédiat.
      await waitFor(() => expect(appel).toHaveBeenCalledTimes(1))
      expect(corpsDe(appel.mock.calls[0])).toEqual({ tache: 'analyse-devis', texte: DEVIS, dateDuJour: dateLocaleIso(new Date()), pseudonymes: 1 })
      expect(appel.mock.calls[0][0]).toBe('/api/administrateur-judiciaire/outils')

      await repondre(Response.json({ text: '## Verdict\n**À renégocier** : forfait échafaudage non détaillé.' }))
      const resultat = screen.getByRole('region', { name: "Résultat de l'analyse" })
      expect(within(resultat).getByRole('heading', { name: 'Verdict' })).toBeInTheDocument()
      expect(within(resultat).getByText('À renégocier').tagName).toBe('STRONG')
      expect(resultat.textContent).not.toContain('**')
      expect(screen.queryByRole('status')).toBeNull()
      expect(screen.getByRole('button', { name: /Analyser/ })).toBeEnabled()
      expect(screen.queryByText('Simulation')).toBeNull()
    })

    it('IA indisponible : toast d’erreur, aucun résultat affiché', async () => {
      vi.stubGlobal('fetch', vi.fn(async () => Response.json({ error: 'ia_indisponible' }, { status: 502 })))
      await monter('analyse')
      fireEvent.change(screen.getByLabelText('Contenu du devis ou de la facture'), { target: { value: DEVIS } })
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: /Analyser/ }))
      })
      expect(await screen.findByText('Analyse impossible')).toBeInTheDocument()
      expect(screen.queryByRole('region', { name: "Résultat de l'analyse" })).toBeNull()
    })
  })

  describe('Rédaction de procès-verbaux', () => {
    const PV = '## Procès-verbal de l’assemblée générale\n\n**Copropriété :** Le Clos des Vignes\n\n- Présents : [À COMPLÉTER]'
    const closDesVignes = DEMO_COPROPRIETES.find((copro) => copro.nom === 'Le Clos des Vignes')!

    it('génère le PV de la copropriété choisie, avec les résolutions cochées dans l’ordre et le mandat de la base', async () => {
      const { appel, repondre } = routeEnAttente()
      await monter('pv')
      fireEvent.change(screen.getByLabelText('Copropriété'), { target: { value: 'Le Clos des Vignes' } })
      fireEvent.click(screen.getByRole('button', { name: /Quitus au syndic/ }))
      fireEvent.click(screen.getByRole('button', { name: /Générer le PV/ }))

      expect(screen.getByRole('status')).toHaveTextContent('Rédaction du projet de PV en cours…')
      expect(screen.getByRole('button', { name: /Générer le PV/ })).toBeDisabled()
      await waitFor(() => expect(appel).toHaveBeenCalledTimes(1))
      const corps = corpsDe(appel.mock.calls[0])
      expect(corps.tache).toBe('redaction-pv')
      expect(corps.copropriete).toBe('Le Clos des Vignes')
      expect(corps.resolutions).toEqual(['Approbation des comptes 2025', 'Vote des travaux de toiture', 'Quitus au syndic'])
      expect(corps.dateDuJour).toBe(AUJOURDHUI_ISO)
      expect(corps.contexte.copropriete.nom).toBe('Le Clos des Vignes')
      expect(corps.contexte.copropriete.mandat.tribunal).toBe(closDesVignes.tribunal)
      expect(corps.contexte.copropriete.mandat.rg).toBe(closDesVignes.rg)
      expect(JSON.stringify(corps)).not.toContain('Résidence Le Méridien')

      await repondre(Response.json({ text: PV }))
      const projet = screen.getByRole('region', { name: "Projet de PV rédigé par l'IA" })
      expect(within(projet).getByRole('heading', { name: 'Procès-verbal de l’assemblée générale' })).toBeInTheDocument()
      expect(within(projet).getByText('Présents : [À COMPLÉTER]')).toBeInTheDocument()
      expect(screen.getByText('Projet de PV rédigé')).toBeInTheDocument()
      // Aucun document figé (ancienne simulation « Résidence Le Méridien · séance du 8 juillet 2026 »).
      expect(screen.queryByText(/séance du 8 juillet/)).toBeNull()

      // Une autre sélection rend la trame : le projet affiché correspond toujours aux paramètres.
      fireEvent.click(screen.getByRole('button', { name: /Élection du conseil syndical/ }))
      expect(screen.queryByRole('region', { name: "Projet de PV rédigé par l'IA" })).toBeNull()
      expect(screen.getByText(/4\. Élection du conseil syndical — vote : \[À COMPLÉTER\]/)).toBeInTheDocument()
    })

    it('« Copier » copie le projet rédigé (texte brut, sans marques Markdown) dans le presse-papiers et le confirme', async () => {
      vi.stubGlobal('fetch', vi.fn(async () => Response.json({ text: PV })))
      const writeText = vi.fn(async (_texte: string) => undefined)
      Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
      await monter('pv')
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: /Générer le PV/ }))
      })
      await screen.findByRole('region', { name: "Projet de PV rédigé par l'IA" })
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: /Copier/ }))
      })
      expect(writeText).toHaveBeenCalledWith(
        'Procès-verbal de l’assemblée générale\n\nCopropriété : Le Clos des Vignes\n\n- Présents : [À COMPLÉTER]',
      )
      expect(screen.getByText('Copié')).toBeInTheDocument()
      expect(screen.getByText('Projet de PV copié dans le presse-papiers.')).toBeInTheDocument()
    })

    it('presse-papiers refusé : toast d’erreur ; sans projet, « Copier » porte sur la trame affichée', async () => {
      const writeText = vi.fn(async (_texte: string) => {
        throw new DOMException('refus', 'NotAllowedError')
      })
      Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
      await monter('pv')
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: /Copier/ }))
      })
      expect(writeText.mock.calls[0][0]).toContain("PROCÈS-VERBAL D'ASSEMBLÉE GÉNÉRALE")
      expect(writeText.mock.calls[0][0]).toContain('Résidence Le Méridien')
      expect(screen.getByText('Copie impossible')).toBeInTheDocument()
    })

    it('IA indisponible : toast d’erreur, la trame reste affichée', async () => {
      vi.stubGlobal('fetch', vi.fn(async () => Response.json({ error: 'ia_indisponible' }, { status: 502 })))
      await monter('pv')
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: /Générer le PV/ }))
      })
      expect(await screen.findByText('Rédaction impossible')).toBeInTheDocument()
      expect(screen.queryByRole('region', { name: "Projet de PV rédigé par l'IA" })).toBeNull()
      expect(screen.getByText(/RÉSOLUTIONS SOUMISES AU VOTE/)).toBeInTheDocument()
    })
  })

  describe('Saisie de factures', () => {
    const champFichier = () => screen.getByLabelText('Facture fournisseur à importer (PDF, PNG, JPEG ou WebP)') as HTMLInputElement
    const choisir = (fichier: File) =>
      act(async () => {
        fireEvent.change(champFichier(), { target: { files: [fichier] } })
      })
    const totalFactures = () => screen.getByText('Total factures').previousElementSibling?.textContent

    const FACTURE = {
      fournisseur: 'Plomberie Centrale',
      siret: '12345678900012',
      numero: 'FAC-2026-077',
      date: '2026-05-28',
      montant_ht: 1000,
      tva: 100,
      montant_ttc: 1100,
      copropriete_probable: 'Le Clos des Vignes',
      compte_charge_suggere: '615 — Entretien et petites réparations',
      libelle: 'Remplacement colonne EF',
    }

    it('lit le fichier avec l’IA, pré-remplit le formulaire d’import, puis ajoute la facture à la liste', async () => {
      const { appel, repondre } = routeEnAttente()
      await monter('saisie')
      expect(totalFactures()).toBe('4')
      await choisir(new File(['contenu-png'], 'facture-plomberie.png', { type: 'image/png' }))

      expect(screen.getByRole('button', { name: /Lecture de la facture…/ })).toBeDisabled()
      // Lecture du fichier (FileReader) avant l'appel de la route.
      await waitFor(() => expect(appel).toHaveBeenCalled())
      const corps = corpsDe(appel.mock.calls[0])
      expect(corps.tache).toBe('saisie-facture')
      // Décision du 19/12/2026 : le nom choisi ne part jamais, la pièce part sous un nom neutre (extension gardée).
      expect(corps.nomFichier).toBe('Pièce 1.png')
      expect(corps.fichier).toBe(`data:image/png;base64,${btoa('contenu-png')}`)
      expect(corps.coproprietes.map((copro: { nom: string }) => copro.nom)).toContain('Le Clos des Vignes')

      await repondre(Response.json({ facture: FACTURE, modele: 'claude-sonnet-5-5' }))
      const formulaire = screen.getByRole('dialog')
      expect(within(formulaire).getByText(/facture-plomberie\.png/)).toBeInTheDocument()
      expect(within(formulaire).getByLabelText('Fournisseur')).toHaveValue('Plomberie Centrale')
      expect(within(formulaire).getByLabelText('N° facture')).toHaveValue('FAC-2026-077')
      expect(within(formulaire).getByLabelText('Date')).toHaveValue('28/05/2026')
      expect(within(formulaire).getByLabelText('Montant TTC (€)')).toHaveValue('1100,00')
      expect(within(formulaire).getByLabelText('Copropriété')).toHaveValue('Le Clos des Vignes')
      expect(within(formulaire).getByLabelText('Compte de charge suggéré')).toHaveValue('615 — Entretien et petites réparations')

      await act(async () => {
        fireEvent.click(within(formulaire).getByRole('button', { name: /Importer/ }))
      })
      expect(screen.getByText('Facture importée')).toBeInTheDocument()
      const ligne = screen.getByText('FAC-2026-077').closest('tr') as HTMLElement
      expect(within(ligne).getByText('Plomberie Centrale')).toBeInTheDocument()
      expect(within(ligne).getByText('à valider')).toBeInTheDocument()
      expect(totalFactures()).toBe('5')
      expect(screen.getByRole('button', { name: /Importer des factures/ })).toBeEnabled()
    })

    it('montants incohérents : la facture importée est classée en anomalie', async () => {
      vi.stubGlobal('fetch', vi.fn(async () => Response.json({ facture: { ...FACTURE, montant_ttc: 1500 } })))
      await monter('saisie')
      await choisir(new File(['%PDF-1.7'], 'facture.pdf', { type: 'application/pdf' }))
      const formulaire = await screen.findByRole('dialog')
      expect(within(formulaire).getByText(/HT \+ TVA ne correspond pas au TTC/)).toBeInTheDocument()
      await act(async () => {
        fireEvent.click(within(formulaire).getByRole('button', { name: /Importer/ }))
      })
      const ligne = screen.getByText('FAC-2026-077').closest('tr') as HTMLElement
      expect(within(ligne).getByText('anomalie')).toBeInTheDocument()
    })

    it('fichier trop volumineux ou format non pris en charge : toast, aucun appel', async () => {
      const appel = vi.fn()
      vi.stubGlobal('fetch', appel)
      await monter('saisie')
      const lourd = new File(['x'], 'scan.jpg', { type: 'image/jpeg' })
      Object.defineProperty(lourd, 'size', { value: 4 * 1024 * 1024 + 1 })
      await choisir(lourd)
      expect(screen.getByText('Fichier trop volumineux')).toBeInTheDocument()
      await choisir(new File(['GIF89a'], 'facture.gif', { type: 'image/gif' }))
      expect(screen.getByText('Format non pris en charge')).toBeInTheDocument()
      expect(appel).not.toHaveBeenCalled()
    })

    it('IA indisponible : toast d’erreur, aucune facture ajoutée', async () => {
      vi.stubGlobal('fetch', vi.fn(async () => Response.json({ error: 'ia_indisponible' }, { status: 502 })))
      await monter('saisie')
      await choisir(new File(['contenu'], 'facture.webp', { type: 'image/webp' }))
      expect(await screen.findByText('Lecture impossible')).toBeInTheDocument()
      expect(screen.queryByRole('dialog')).toBeNull()
      expect(totalFactures()).toBe('4')
    })
  })
})

/**
 * Décision du 23/12/2026 : sur les écrans sans discussion (analyse de devis, procès-verbal, saisie de facture), un mot
 * douteux ouvre la fenêtre de la coquille à chaque envoi : le choix ne vaut que pour cet envoi. « Revenir au message » :
 * rien n'est posté, aucun message d'échec, le texte saisi reste en place. Hors de la coquille : le refus d'avant.
 */
describe('Écrans IA — mots douteux : la fenêtre demande à chaque envoi (décision du 23/12/2026)', () => {
  const DEVIS = 'Devis Mercier — reprise du mur de clôture'

  beforeEach(async () => {
    localStorage.removeItem(CLE_STOCKAGE_MODE)
    await viderBaseLocale()
    await initialiserBaseDemo()
    useDonneesStore.setState({ loading: false })
    await useDonneesStore.getState().loadAll()
    vi.mocked(posterIA).mockClear()
  })
  afterEach(() => vi.unstubAllGlobals())

  async function monterAvecFenetre(ecran: ReactElement) {
    await act(async () => {
      render(
        <ToastProvider>
          <ConfirmationNomsProvider>{ecran}</ConfirmationNomsProvider>
        </ToastProvider>,
      )
    })
  }
  const fenetre = () => screen.findByRole('dialog', { name: "Avant d'envoyer à l'IA" })
  const cliquer = (element: HTMLElement) =>
    act(async () => {
      fireEvent.click(element)
    })
  async function trancherTout(choix: "C'est un nom" | 'Mot ordinaire') {
    const dialogue = await fenetre()
    for (const groupe of within(dialogue).getAllByRole('group')) await cliquer(within(groupe).getByRole('button', { name: choix }))
    await cliquer(within(dialogue).getByRole('button', { name: 'Envoyer' }))
  }
  const revenir = async () => cliquer(within(await fenetre()).getByRole('button', { name: 'Revenir au message' }))

  it('analyse de devis : doute → fenêtre à chaque « Analyser » ; « C’est un nom » : le nom ne part pas ; « Revenir au message » : aucun message d’échec, texte en place', async () => {
    const { appels } = espionnerFetch(() => ({ text: '## Verdict\nConforme.' }))
    await monterAvecFenetre(<AnalyseDevisFacturesModule />)
    fireEvent.change(screen.getByLabelText('Contenu du devis ou de la facture'), { target: { value: DEVIS } })
    const analyser = () => screen.getByRole('button', { name: /Analyser/ })
    for (const rang of [1, 2]) {
      await cliquer(analyser())
      await trancherTout("C'est un nom")
      await waitFor(() => expect(appels).toHaveLength(rang))
      await waitFor(() => expect(analyser()).toBeEnabled())
    }
    expect(JSON.stringify(appels.map(({ corps }) => corps))).not.toContain('Mercier')
    await cliquer(analyser())
    await revenir()
    expect(screen.queryByRole('dialog')).toBeNull()
    await waitFor(() => expect(analyser()).toBeEnabled())
    expect(screen.queryByText('Analyse impossible')).toBeNull()
    expect(screen.getByLabelText('Contenu du devis ou de la facture')).toHaveValue(DEVIS)
    expect(appels).toHaveLength(2)
  })

  it('procès-verbal : doute dans le mandat → fenêtre à chaque « Générer le PV » ; « Revenir au message » : aucun message d’échec', async () => {
    const copro = (await ajDb.coproprietes.toArray()).find(({ nom }) => nom === 'Le Clos des Vignes')
    const mandat = (await ajDb.mandats.toArray()).find(({ coproprieteId }) => coproprieteId === copro?.id)
    expect(mandat).toBeDefined()
    await ajDb.mandats.update(mandat?.id ?? '', { motif: 'Carence du syndic, signalée par Mercier' })
    await useDonneesStore.getState().loadAll()
    const { appels } = espionnerFetch(() => ({ text: '## Procès-verbal\n\n- Présents : [À COMPLÉTER]' }))
    await monterAvecFenetre(<RedactionPvModule />)
    fireEvent.change(screen.getByLabelText('Copropriété'), { target: { value: 'Le Clos des Vignes' } })
    const generer = () => screen.getByRole('button', { name: /Générer le PV/ })
    for (const rang of [1, 2]) {
      await cliquer(generer())
      await trancherTout("C'est un nom")
      await waitFor(() => expect(appels).toHaveLength(rang))
      await waitFor(() => expect(generer()).toBeEnabled())
    }
    expect(JSON.stringify(appels.map(({ corps }) => corps))).not.toContain('Mercier')
    await cliquer(generer())
    await revenir()
    expect(screen.queryByRole('dialog')).toBeNull()
    await waitFor(() => expect(generer()).toBeEnabled())
    expect(screen.queryByText('Rédaction impossible')).toBeNull()
    expect(appels).toHaveLength(2)
  })

  it('saisie de facture : la fenêtre de la coquille est passée à chaque lecture, sans mémoire ; « Revenir au message » : aucun message d’échec, aucune facture', async () => {
    // Les textes lus d'une facture (nom neutre de la pièce, noms des copropriétés, protégés) ne font pas de doute avec la
    // base : la fenêtre est demandée ici par un envoi simulé, pour voir le branchement de l'écran.
    espionnerFetch(() => ({ facture: { fournisseur: 'Plomberie Centrale', numero: 'FAC-2026-078', date: '2026-05-28', montant_ht: 100, tva: 10, montant_ttc: 110 } }))
    await monterAvecFenetre(<SaisieFacturesModule />)
    const champFichier = screen.getByLabelText('Facture fournisseur à importer (PDF, PNG, JPEG ou WebP)') as HTMLInputElement
    const choisir = (nom: string) =>
      act(async () => {
        fireEvent.change(champFichier, { target: { files: [new File(['contenu-png'], nom, { type: 'image/png' })] } })
      })
    const lire = () => screen.getByRole('button', { name: /Importer des factures|Lecture de la facture…/ })
    await choisir('facture-1.png')
    await screen.findByRole('dialog')
    await cliquer(within(screen.getByRole('dialog')).getByRole('button', { name: /Annuler/ }))
    await choisir('facture-2.png')
    await screen.findByRole('dialog')
    expect(posterIA).toHaveBeenCalledTimes(2)
    for (const [, , options] of vi.mocked(posterIA).mock.calls) {
      expect(options?.confirmer).toEqual(expect.any(Function))
      expect(options?.memoire).toBeUndefined()
    }
    await cliquer(within(screen.getByRole('dialog')).getByRole('button', { name: /Annuler/ }))
    vi.mocked(posterIA).mockImplementationOnce(async (_route, _corps, options) => {
      const choix = await options?.confirmer?.([{ ecrit: 'Garnier', extraits: ['Facture Garnier'], autres: 0, origine: 'saisie', nomSeulement: false }], options.signal)
      if (choix === null) throw new EnvoiAnnule()
      throw new Error('choix inattendu')
    })
    await choisir('facture-3.png')
    await revenir()
    expect(screen.queryByRole('dialog')).toBeNull()
    await waitFor(() => expect(lire()).toBeEnabled())
    expect(screen.queryByText('Lecture impossible')).toBeNull()
  })

  it('écran sans fenêtre (hors de la coquille) : le refus d’avant et son message (S7)', async () => {
    const { espion } = espionnerFetch()
    await act(async () => {
      render(
        <ToastProvider>
          <AnalyseDevisFacturesModule />
        </ToastProvider>,
      )
    })
    fireEvent.change(screen.getByLabelText('Contenu du devis ou de la facture'), { target: { value: DEVIS } })
    await cliquer(screen.getByRole('button', { name: /Analyser/ }))
    expect(await screen.findByText('Analyse impossible')).toBeInTheDocument()
    expect(
      screen.getByText('L’assistant IA est momentanément indisponible. Rien n’a été envoyé : « Mercier » est aussi un nom de la base. Reformulez, ou écrivez le nom complet ou la civilité devant le nom.'),
    ).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(espion).not.toHaveBeenCalled()
  })
})

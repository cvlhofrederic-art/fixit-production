import './fuseau-paris'
import 'fake-indexeddb/auto'
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TresorerieModule } from '@/components/administrateur-judiciaire/modules/finances/TresorerieModule'
import { ToastContext, type ToastApi } from '@/components/administrateur-judiciaire/ui/toast'
import { cloturerCompteBancaire, enregistrerCompteBancaire, type SaisieCompteBancaire } from '@/lib/administrateur-judiciaire/db/comptes-bancaires'
import { useDonneesStore } from '@/lib/administrateur-judiciaire/db/donnees-store'
import { importerReleveSurCompte } from '@/lib/administrateur-judiciaire/db/releves-bancaires'
import { viderBaseLocale } from '@/lib/administrateur-judiciaire/db/reset'
import { ajDb } from '@/lib/administrateur-judiciaire/db/schema'
import { initialiserBaseDemo } from '@/lib/administrateur-judiciaire/db/seed-demo'
import { formatEurosCentimes } from '@/lib/administrateur-judiciaire/domain/format'
import { CLE_STOCKAGE_MODE } from '@/lib/administrateur-judiciaire/mode'
import { useSelectionDossier } from '@/lib/administrateur-judiciaire/selection'
import { millisecondeSuivante } from './milliseconde-suivante'

/**
 * Écran « Banque et recouvrement », panneau « Comptes bancaires du mandat » : rappel « solder puis clôturer » d'un compte
 * repris de l'ancien syndic ou administrateur (décision du référent métier du 28/11/2026, PR 848, point 6, choix A : le
 * rappel est réactivé pour les comptes repris dont le solde d'ouverture est saisi). Le rappel lit le solde du tableau
 * des comptes. Compte repris sans solde d'ouverture : bandeau « solde inconnu ici », inchangé. Base de démonstration
 * (jour figé au 04/06/2026), comptes fictifs.
 */

// IBAN de test publiés (exemples déjà utilisés par les tests D-BANQUE) : clés valides, aucun compte réel.
const IBAN_A = 'FR76 3000 6000 0112 3456 7890 189'
const IBAN_B = 'FR14 2004 1010 0505 0001 3M02 606'

const REPRIS = "Ancien compte : compte repris de l'ancien syndic ou administrateur"
const RAPPEL = `${REPRIS} non soldé (1\u00a0500,00\u00a0€). Virer le solde sur le compte du mandat puis le clôturer.`
const A_CLOTURER = `${REPRIS} soldé. Le clôturer.`
const SOLDE_INCONNU = "Compte repris de l'ancien syndic ou administrateur : solde inconnu ici."
const NON_LANCE = "Compte repris de l'ancien syndic ou administrateur : rappel « solder puis clôturer » non lancé."
const TEXTE_NON_LANCE =
  'Les contrôles des comptes ne sont pas lancés tant que le mode appliqué n’est pas établi : un compte repris encore ouvert n’est pas signalé ici.'
const CONFORMES = 'Comptes conformes au mode appliqué.'

const patienter = () =>
  act(async () => {
    await new Promise((resoudre) => setTimeout(resoudre, 30))
  })

/** Compte créé dans une milliseconde à lui : le tableau des comptes suit l'ordre de création (milliseconde-suivante.ts). */
const ajouter = async (saisie: Partial<SaisieCompteBancaire> = {}) => {
  await millisecondeSuivante()
  return enregistrerCompteBancaire('C2', { nature: 'courant', libelle: 'Compte principal', intitule: null, iban: IBAN_A, bic: null, etablissement: null, ...saisie })
}
const ajouterRepris = (montant: string | null, saisie: Partial<SaisieCompteBancaire> = {}) =>
  ajouter({
    nature: 'repris_ancien_gestionnaire',
    libelle: 'Ancien compte',
    iban: IBAN_B,
    ...(montant === null ? {} : { soldeOuverture: { montant, au: '2026-05-01' } }),
    ...saisie,
  })

async function chargerStore() {
  useDonneesStore.setState({ loaded: false, loading: false })
  await useDonneesStore.getState().loadAll()
}

beforeEach(async () => {
  localStorage.removeItem(CLE_STOCKAGE_MODE)
  await viderBaseLocale()
  await initialiserBaseDemo()
  await chargerStore()
  useSelectionDossier.setState({ code: null, coproprietaireId: null })
})

afterEach(() => cleanup())

async function rendre() {
  const push = vi.fn<ToastApi['push']>(() => undefined)
  await act(async () => {
    render(
      <ToastContext.Provider value={{ push, dismiss: vi.fn() }}>
        <TresorerieModule />
      </ToastContext.Provider>,
    )
  })
  await patienter()
  await waitFor(() => expect(screen.queryByText('Chargement…')).toBeNull())
}

const panneauComptes = () => screen.getByRole('heading', { level: 3, name: 'Comptes bancaires du mandat' }).closest('.panel') as HTMLElement
const lignesComptes = () => within(panneauComptes()).queryAllByRole('row').slice(1)
const titresAlertes = () => Array.from(panneauComptes().querySelectorAll('.alert b')).map((titre) => titre.textContent ?? '')
const alerteDe = (titre: string) =>
  Array.from(panneauComptes().querySelectorAll('.alert')).find((alerte) => alerte.querySelector('b')?.textContent === titre) as HTMLElement
const euros = (montant: number) => formatEurosCentimes(montant)

describe('Rappel « solder puis clôturer » : compte repris au solde d’ouverture saisi', () => {
  it('solde non nul : le rappel s’affiche, en avertissement, sans fondement ; plus de « Comptes conformes » ni de bandeau « non lancé »', async () => {
    await ajouter()
    await ajouterRepris('1500')
    await rendre()
    expect(lignesComptes()[1].textContent).toContain(euros(1500))
    expect(titresAlertes()).toContain(RAPPEL)
    expect(alerteDe(RAPPEL).className).toContain('warn')
    expect(alerteDe(RAPPEL).textContent).not.toContain('Fondement')
    expect(titresAlertes()).not.toContain(CONFORMES)
    expect(titresAlertes()).not.toContain(NON_LANCE)
    expect(titresAlertes()).not.toContain(SOLDE_INCONNU)
    expect(panneauComptes().textContent).not.toContain('ce rappel ne lit pas encore le solde du compte')
  })

  it('solde nul, compte encore ouvert : rappel « clôturer » seul, plus de « Comptes conformes » (#912 point 8)', async () => {
    await ajouter()
    await ajouterRepris('0')
    await rendre()
    expect(lignesComptes()[1].textContent).toContain(euros(0))
    expect(titresAlertes()).toContain(A_CLOTURER)
    expect(alerteDe(A_CLOTURER).className).toContain('warn')
    expect(titresAlertes()).not.toContain(CONFORMES)
    expect(titresAlertes().filter((titre) => titre.includes('non soldé') || titre.includes('solder puis clôturer') || titre.includes('solde inconnu'))).toEqual([])
  })

  it('le rappel suit le solde du tableau : soldé par une ligne de relevé importée après le solde d’ouverture, il ne reste qu’à clôturer', async () => {
    await ajouter()
    const repris = await ajouterRepris('500')
    await importerReleveSurCompte('C2', repris.id, [{ date: '2026-05-10', libelle: 'VIR VERS COMPTE DU MANDAT', montant: -500 }])
    await chargerStore()
    await rendre()
    expect(lignesComptes()[1].textContent).toContain(euros(0))
    expect(lignesComptes()[1].textContent).toContain('dont ouverture')
    expect(titresAlertes().filter((titre) => titre.includes('non soldé'))).toEqual([])
    expect(titresAlertes()).toContain(A_CLOTURER)
    expect(titresAlertes()).not.toContain(CONFORMES)
  })

  it('compte repris clôturé au solde non nul : plus de rappel', async () => {
    await ajouter()
    const repris = await ajouterRepris('1500')
    await cloturerCompteBancaire(repris.id)
    await rendre()
    expect(titresAlertes()).not.toContain(RAPPEL)
    expect(titresAlertes()).toContain(CONFORMES)
  })
})

describe('Rappel « solder puis clôturer » : ce qui ne change pas', () => {
  it('compte repris sans solde d’ouverture : bandeau « solde inconnu ici », rappel non lancé pour lui', async () => {
    await ajouter()
    await ajouterRepris(null)
    await rendre()
    expect(titresAlertes()).toContain(SOLDE_INCONNU)
    expect(alerteDe(SOLDE_INCONNU).textContent).toContain(
      'Le rappel « solder puis clôturer » n’est pas lancé : sans solde d’ouverture saisi, le solde affiché ne reprend pas le solde du compte avant le premier relevé importé.',
    )
    expect(titresAlertes()).not.toContain(RAPPEL)
    expect(titresAlertes()).not.toContain(NON_LANCE)
  })

  it('un compte repris de chaque sorte : le rappel pour le premier, le bandeau « solde inconnu ici » pour le second', async () => {
    await ajouter()
    await ajouterRepris('1500')
    await ajouterRepris(null, { libelle: 'Ancien livret', iban: null })
    await rendre()
    expect(titresAlertes()).toContain(RAPPEL)
    expect(titresAlertes()).toContain(SOLDE_INCONNU)
    expect(titresAlertes()).not.toContain(NON_LANCE)
  })
})

describe('Rappel « solder puis clôturer » : mode du mandat illisible', () => {
  /** Valeur inconnue écrite hors de l'écran : le mode ne se résout pas, aucun contrôle ne tourne. */
  async function rendreModeIllisible() {
    const mandat = (await ajDb.mandats.toArray()).find((candidat) => candidat.coproprieteId === 'C2')
    expect(mandat).toBeDefined()
    await ajDb.mandats.update(mandat?.id ?? '', { modeComptesBancaires: 'livret' as never })
    await chargerStore()
    await rendre()
    expect(titresAlertes()).toContain('Mode du mandat illisible')
  }

  it('aucun contrôle ne tourne : le bandeau « rappel non lancé » reste, et dit pourquoi', async () => {
    await ajouter()
    await ajouterRepris('1500')
    await rendreModeIllisible()
    expect(titresAlertes()).not.toContain(CONFORMES)
    expect(titresAlertes()).not.toContain(RAPPEL)
    expect(titresAlertes()).toContain(NON_LANCE)
    expect(alerteDe(NON_LANCE).textContent).toContain(TEXTE_NON_LANCE)
    expect(panneauComptes().textContent).not.toContain('ce rappel ne lit pas encore le solde du compte')
  })

  it('compte repris à 0 €, encore ouvert : le bandeau le couvre aussi (décision du 03/12/2026, #912 point b2, choix A)', async () => {
    await ajouter()
    await ajouterRepris('0')
    await rendreModeIllisible()
    expect(lignesComptes()[1].textContent).toContain(euros(0))
    expect(titresAlertes()).not.toContain(CONFORMES)
    expect(titresAlertes()).not.toContain(A_CLOTURER)
    expect(titresAlertes()).not.toContain(SOLDE_INCONNU)
    expect(titresAlertes()).toContain(NON_LANCE)
    expect(alerteDe(NON_LANCE).textContent).toContain(TEXTE_NON_LANCE)
    expect(panneauComptes().textContent).not.toContain('qui garde un solde')
  })
})

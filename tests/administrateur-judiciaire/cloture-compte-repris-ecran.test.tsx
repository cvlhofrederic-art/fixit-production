import './fuseau-paris'
import 'fake-indexeddb/auto'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TresorerieModule } from '@/components/administrateur-judiciaire/modules/finances/TresorerieModule'
import { ToastContext, type ToastApi } from '@/components/administrateur-judiciaire/ui/toast'
import { enregistrerCompteBancaire, type SaisieCompteBancaire } from '@/lib/administrateur-judiciaire/db/comptes-bancaires'
import { useDonneesStore } from '@/lib/administrateur-judiciaire/db/donnees-store'
import { importerReleveSurCompte } from '@/lib/administrateur-judiciaire/db/releves-bancaires'
import { viderBaseLocale } from '@/lib/administrateur-judiciaire/db/reset'
import { ajDb } from '@/lib/administrateur-judiciaire/db/schema'
import { initialiserBaseDemo } from '@/lib/administrateur-judiciaire/db/seed-demo'
import { formatEurosCentimes } from '@/lib/administrateur-judiciaire/domain/format'
import { CLE_STOCKAGE_MODE } from '@/lib/administrateur-judiciaire/mode'
import { useSelectionDossier } from '@/lib/administrateur-judiciaire/selection'

/**
 * Écran « Banque et recouvrement », confirmation « Clôturer le compte » d'un compte repris de l'ancien syndic ou
 * administrateur (décision du 02/12/2026, page « Suites du 01/12 », #912 · 6, réponse A du référent métier) : clôturé, le
 * compte sort des contrôles et son rappel « à solder ou à clôturer » disparaît, même s'il garde un solde. L'avertissement
 * de solde non nul (#857 · 5) rappelle donc, pour ce compte, de virer le solde avant de clôturer, au lieu de « Vérifier
 * qu'aucun relevé ne manque », toujours sans blocage. Les autres comptes ne changent pas. Base de démonstration (jour
 * figé au 04/06/2026), comptes fictifs.
 */

// IBAN de test publiés (exemples déjà utilisés par les tests D-BANQUE) : clés valides, aucun compte réel.
const IBAN_A = 'FR76 3000 6000 0112 3456 7890 189'
const IBAN_B = 'FR14 2004 1010 0505 0001 3M02 606'

const SANS_BLOCAGE = 'Avertissement, sans blocage : la clôture reste possible.'
const RELEVES = 'Vérifier qu’aucun relevé ne manque.'
const VIRER = 'Virer le solde sur le compte du mandat avant de clôturer.'
const VIRER_FONDS =
  "Vérifier s'il reste le compte séparé du fonds de travaux ; sinon, virer son solde sur le nouveau compte séparé du fonds avant de clôturer."
const DECOUVERT = 'Régulariser le découvert avant de clôturer.'
const DECOUVERT_FONDS = "Régulariser le découvert, puis vérifier s'il reste le compte séparé du fonds de travaux ; sinon, le clôturer."

const patienter = () =>
  act(async () => {
    await new Promise((resoudre) => setTimeout(resoudre, 30))
  })

const ajouter = (saisie: Partial<SaisieCompteBancaire> = {}) =>
  enregistrerCompteBancaire('C2', { nature: 'courant', libelle: 'Compte principal', intitule: null, iban: IBAN_A, bic: null, etablissement: null, ...saisie })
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
  return { push }
}

const panneauComptes = () => screen.getByRole('heading', { level: 3, name: 'Comptes bancaires du mandat' }).closest('.panel') as HTMLElement
const dialogue = () => screen.getByRole('dialog')
const avertissement = () => dialogue().querySelector('.alert.warn') as HTMLElement | null

/** Clique « Clôturer » sur le compte nommé et attend la confirmation (ouverte après le contrôle des arrêtés du compte). */
async function demanderCloture(nom: string) {
  await act(async () => {
    fireEvent.click(within(panneauComptes()).getByRole('button', { name: `Clôturer ${nom}` }))
  })
  await screen.findByRole('dialog')
}

describe('Confirmation « Clôturer le compte » d’un compte repris : virer le solde avant de clôturer (#912 · 6, choix A)', () => {
  it('compte repris non soldé : l’avertissement rappelle de virer le solde, la clôture reste possible', async () => {
    await ajouter()
    const repris = await ajouterRepris('1500')
    const { push } = await rendre()
    await demanderCloture('Ancien compte')
    expect(avertissement()?.querySelector('b')?.textContent).toBe(`Solde du compte non nul : ${formatEurosCentimes(1500)}`)
    expect(avertissement()?.textContent).toContain(`${SANS_BLOCAGE} ${VIRER}`)
    expect(avertissement()?.textContent).not.toContain(RELEVES)
    // Texte de la confirmation inchangé, bouton actif : la clôture se fait comme avant.
    expect(dialogue().textContent).toContain('Il ne compte plus dans les contrôles du mandat. Sans retour depuis cet écran.')
    const bouton = within(dialogue()).getByRole('button', { name: 'Clôturer le compte' })
    expect(bouton).toBeEnabled()
    const toasts = push.mock.calls.length
    await act(async () => {
      fireEvent.click(bouton)
    })
    await waitFor(() => expect(push.mock.calls.length).toBeGreaterThan(toasts))
    expect(push.mock.calls.at(-1)?.[0]).toMatchObject({ kind: 'success', title: 'Compte clôturé' })
    expect((await ajDb.banques.get(repris.id))?.actif).toBe(false)
  })

  it('compte repris qui tenait le fonds de travaux : vérifier d’abord s’il reste le compte séparé du fonds (#912 point 3)', async () => {
    await ajouter()
    await ajouterRepris('8000', { tenaitFondsTravaux: true })
    await rendre()
    await demanderCloture('Ancien compte')
    expect(avertissement()?.textContent).toContain(`${SANS_BLOCAGE} ${VIRER_FONDS}`)
    expect(avertissement()?.textContent).not.toContain(RELEVES)
  })

  it('compte repris à découvert : solde négatif affiché, découvert à régulariser avant de clôturer', async () => {
    await ajouter()
    await ajouterRepris('-120,50')
    await rendre()
    await demanderCloture('Ancien compte')
    expect(avertissement()?.querySelector('b')?.textContent).toBe('Solde du compte non nul : -120,50 €')
    expect(avertissement()?.textContent).toContain(`${SANS_BLOCAGE} ${DECOUVERT}`)
    expect(avertissement()?.textContent).not.toContain(RELEVES)
  })

  it('compte repris à découvert qui tenait le fonds de travaux : le texte de #912 point b1', async () => {
    await ajouter()
    await ajouterRepris('-120,50', { tenaitFondsTravaux: true })
    await rendre()
    await demanderCloture('Ancien compte')
    expect(avertissement()?.textContent).toContain(`${SANS_BLOCAGE} ${DECOUVERT_FONDS}`)
  })

  it('compte repris au solde d’ouverture saisi puis des lignes importées après son jour : le solde du tableau, à virer', async () => {
    await ajouter()
    const repris = await ajouterRepris('0')
    await importerReleveSurCompte('C2', repris.id, [{ date: '2026-05-10', libelle: 'VIR CHARGES', montant: 450 }])
    await chargerStore()
    await rendre()
    await demanderCloture('Ancien compte')
    expect(avertissement()?.querySelector('b')?.textContent).toBe(`Solde du compte non nul : ${formatEurosCentimes(450)}`)
    expect(avertissement()?.textContent).toContain(`${SANS_BLOCAGE} ${VIRER}`)
  })
})

/**
 * Relecture du 06/12/2026 : sans solde d'ouverture saisi, le solde affiché ne reprend que les lignes de relevé importées,
 * pas le solde du compte avant le premier relevé ; le rappel de #912 n'est pas lancé pour ce compte (le panneau le dit :
 * « solde inconnu ici »). La confirmation garde donc l'avertissement de #857 · 5 ; cas soumis au référent métier.
 */
describe('Confirmation « Clôturer le compte » d’un compte repris sans solde d’ouverture : avertissement de #857 · 5 inchangé', () => {
  it('lignes importées au crédit : « Vérifier qu’aucun relevé ne manque », pas de consigne de virer le solde', async () => {
    await ajouter()
    const repris = await ajouterRepris(null)
    await importerReleveSurCompte('C2', repris.id, [{ date: '2026-05-10', libelle: 'VIR CHARGES', montant: 450 }])
    await chargerStore()
    await rendre()
    await demanderCloture('Ancien compte')
    expect(avertissement()?.querySelector('b')?.textContent).toBe(`Solde du compte non nul : ${formatEurosCentimes(450)}`)
    expect(avertissement()?.textContent).toContain(`${SANS_BLOCAGE} ${RELEVES}`)
    expect(avertissement()?.textContent).not.toContain('avant de clôturer')
  })

  it('lignes importées au débit, compte qui tenait le fonds de travaux : même avertissement, aucun découvert annoncé', async () => {
    await ajouter()
    const repris = await ajouterRepris(null, { tenaitFondsTravaux: true })
    await importerReleveSurCompte('C2', repris.id, [{ date: '2026-05-10', libelle: 'PRLV ASSURANCE', montant: -120.5 }])
    await chargerStore()
    await rendre()
    await demanderCloture('Ancien compte')
    expect(avertissement()?.querySelector('b')?.textContent).toBe(`Solde du compte non nul : ${formatEurosCentimes(-120.5)}`)
    expect(avertissement()?.textContent).toContain(`${SANS_BLOCAGE} ${RELEVES}`)
    expect(avertissement()?.textContent).not.toContain('Régulariser le découvert')
    expect(avertissement()?.textContent).not.toContain('avant de clôturer')
  })
})

describe('Confirmation « Clôturer le compte » : ce qui ne change pas', () => {
  it('compte repris soldé (0 €), qu’il ait tenu le fonds de travaux ou non : aucun avertissement de solde', async () => {
    await ajouter()
    await ajouterRepris('0')
    await ajouterRepris('0', { libelle: 'Ancien compte du fonds', iban: null, tenaitFondsTravaux: true })
    await rendre()
    for (const nom of ['Ancien compte', 'Ancien compte du fonds']) {
      await demanderCloture(nom)
      expect(dialogue().textContent).toContain('Sans retour depuis cet écran.')
      expect(dialogue().querySelector('.alert')).toBeNull()
      expect(dialogue().textContent).not.toContain('avant de clôturer')
      fireEvent.click(within(dialogue()).getByRole('button', { name: 'Annuler' }))
      await patienter()
    }
  })

  it('autre compte au solde non nul : avertissement de #857 · 5 inchangé, « Vérifier qu’aucun relevé ne manque »', async () => {
    await ajouter({ soldeOuverture: { montant: '1500', au: '2026-05-01' } })
    await rendre()
    await demanderCloture('Compte principal')
    expect(avertissement()?.querySelector('b')?.textContent).toBe(`Solde du compte non nul : ${formatEurosCentimes(1500)}`)
    expect(avertissement()?.textContent).toContain(`${SANS_BLOCAGE} ${RELEVES}`)
    expect(avertissement()?.textContent).not.toContain('avant de clôturer')
  })
})

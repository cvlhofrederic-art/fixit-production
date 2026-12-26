import './fuseau-paris'
import 'fake-indexeddb/auto'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TresorerieModule } from '@/components/administrateur-judiciaire/modules/finances/TresorerieModule'
import { SELECTEUR_FOCUSABLES } from '@/components/administrateur-judiciaire/ui/clavier'
import { retirerLeFocusDesBoutonsGrises } from './focus-bouton-grise'
import { ToastContext, ToastProvider, type ToastApi } from '@/components/administrateur-judiciaire/ui/toast'
import { cloturerCompteBancaire, enregistrerCompteBancaire, type SaisieCompteBancaire } from '@/lib/administrateur-judiciaire/db/comptes-bancaires'
import { useDonneesStore } from '@/lib/administrateur-judiciaire/db/donnees-store'
import { cloturerArreteCompte, ouvrirArreteCompte } from '@/lib/administrateur-judiciaire/db/rapprochements'
import { importerReleveSurCompte } from '@/lib/administrateur-judiciaire/db/releves-bancaires'
import { viderBaseLocale } from '@/lib/administrateur-judiciaire/db/reset'
import { ajDb } from '@/lib/administrateur-judiciaire/db/schema'
import { initialiserBaseDemo } from '@/lib/administrateur-judiciaire/db/seed-demo'
import { formatEurosCentimes } from '@/lib/administrateur-judiciaire/domain/format'
import { CLE_STOCKAGE_MODE } from '@/lib/administrateur-judiciaire/mode'
import { useSelectionDossier } from '@/lib/administrateur-judiciaire/selection'
import { millisecondeSuivante } from './milliseconde-suivante'

/**
 * Écran « Banque et recouvrement » : solde d'ouverture des comptes bancaires (PR 799, point 2, choix A validé par le
 * référent métier, décision du 26/11/2026). Formulaires « Nouveau compte » et « Modifier » : deux champs facultatifs,
 * « Solde d'ouverture » (montant signé) et « au » (date, pas après aujourd'hui). Le solde affiché du compte et le solde
 * compta de ses arrêtés le reprennent, avec les lignes datées après son jour : l'arrêté d'un compte ouvert avant le
 * premier relevé importé se clôture. Base de démonstration (jour figé au 04/06/2026).
 * Réponses du référent métier du 28/11/2026 (PR 848) : solde de FIN de journée (point 2, choix B) ; lignes datées de son
 * jour ou d'avant signalées, hors du solde (point 3, choix A) ; solde d'ouverture daté après un arrêté refusé (point 4,
 * choix A) ; arrêté daté avant lui refusé (point 5, choix A) ; ligne « dont ouverture … » sous le solde et nom
 * accessible « Solde d'ouverture au » (point 7, choix A) ; bandeau du solde d'ouverture illisible (point 8, choix A).
 * Réponses du référent métier du 01/12/2026 (PR 848, page de validation) : « Nouvel arrêté » daté avant le solde
 * d'ouverture, « Solde compta : solde inconnu avant le JJ/MM/AAAA » à la place du montant, et calendrier du champ borné
 * à la date du solde d'ouverture (point 6, choix B) ; avertissement des lignes déjà comprises d'un compte clôturé, « Si ce
 * n'est pas le cas : compte clôturé, solde d'ouverture à reprendre dans la base locale. » (point 7, choix B).
 * Décisions du 02/12/2026 : les deux refus qui disent comment déclôturer plusieurs arrêtés restent affichés jusqu'au clic
 * sur « × » (q858b-02 A) ; « Nouvel arrêté », la phrase d'explication est masquée quand le solde est inconnu (q858b-03 A).
 * Relecture du même jour : ce refus nomme le compte, un seul est affiché à la fois, et il est fermé quand on quitte l'écran
 * ou quand on change de copropriété.
 * Correctif : l'avertissement « lignes déjà comprises » d'une analyse de relevé suit le solde d'ouverture du compte.
 */

// IBAN de test publiés (exemples déjà utilisés par les tests D-BANQUE) : clés valides, aucun compte réel.
const IBAN_A = 'FR76 3000 6000 0112 3456 7890 189'
const IBAN_B = 'FR14 2004 1010 0505 0001 3M02 606'

const RELEVE = [
  { date: '2026-05-10', libelle: 'VIR CHARGES', montant: 450 },
  { date: '2026-05-20', libelle: 'PRLV EAU', montant: -120.5 },
  { date: '2026-06-02', libelle: 'VIR JUIN', montant: 99 },
]

const patienter = () =>
  act(async () => {
    await new Promise((resoudre) => setTimeout(resoudre, 30))
  })

/**
 * Compte créé dans une milliseconde à lui : le tableau des comptes et les bandeaux qui en nomment plusieurs suivent
 * l'ordre de création (milliseconde-suivante.ts).
 */
const ajouter = async (saisie: Partial<SaisieCompteBancaire> = {}) => {
  await millisecondeSuivante()
  return enregistrerCompteBancaire('C2', { nature: 'courant', libelle: 'Compte principal', intitule: null, iban: IBAN_A, bic: null, etablissement: null, ...saisie })
}

beforeEach(async () => {
  localStorage.removeItem(CLE_STOCKAGE_MODE)
  await viderBaseLocale()
  await initialiserBaseDemo()
  useDonneesStore.setState({ loaded: false, loading: false })
  await useDonneesStore.getState().loadAll()
  useSelectionDossier.setState({ code: null, coproprietaireId: null })
})

afterEach(() => cleanup())

let pushCourant: ReturnType<typeof vi.fn<ToastApi['push']>>
let dismissCourant: ReturnType<typeof vi.fn<ToastApi['dismiss']>>

async function rendre() {
  // Comme le fournisseur : chaque toast a son numéro.
  let numero = 0
  pushCourant = vi.fn<ToastApi['push']>(() => ++numero)
  dismissCourant = vi.fn<ToastApi['dismiss']>()
  await act(async () => {
    render(
      <ToastContext.Provider value={{ push: pushCourant, dismiss: dismissCourant }}>
        <TresorerieModule />
      </ToastContext.Provider>,
    )
  })
  await patienter()
  await waitFor(() => expect(screen.queryByText('Chargement…')).toBeNull())
}

const panneauComptes = () => screen.getByRole('heading', { level: 3, name: 'Comptes bancaires du mandat' }).closest('.panel') as HTMLElement
const panneauRapprochement = () => screen.getByRole('heading', { level: 3, name: /^Rapprochement/ }).closest('.panel') as HTMLElement
const lignesComptes = () => within(panneauComptes()).queryAllByRole('row').slice(1)
const titresAlertes = () => Array.from(panneauComptes().querySelectorAll('.alert b')).map((titre) => titre.textContent ?? '')
const dialogue = () => within(screen.getByRole('dialog'))
const dernierToast = () => pushCourant.mock.calls.at(-1)?.[0]
const euros = (montant: number) => formatEurosCentimes(montant)

/**
 * Phrase ajoutée au bandeau des soldes d'ouverture illisibles, juste après le conseil des comptes actifs (réponses du
 * référent métier du 07/12/2026, #958 · c2 B) : texte de la simulation, espaces insécables dans les guillemets ; « les
 * retire » quand plusieurs comptes actifs en portent un.
 */
const RETRAIT_PAR_ENREGISTRER = (pronom: 'le' | 'les') =>
  `« Enregistrer » dans « Modifier » ${pronom} retire si « Solde d’ouverture » et « au » restent vides.`

/** Ouvre « Nouvel arrêté » sur un compte au solde d'ouverture daté (relevé importé) et saisit la date de l'arrêté. */
async function ouvrirNouvelArrete(ouvertureAu: string, arreteAu: string) {
  const { id } = await ajouter({ soldeOuverture: { montant: '1000', au: ouvertureAu } })
  await importerReleveSurCompte('C2', id, RELEVE)
  await rendre()
  fireEvent.click(within(panneauRapprochement()).getByRole('button', { name: /Nouvel arrêté/ }))
  fireEvent.change(dialogue().getByLabelText('Date de l’arrêté'), { target: { value: arreteAu } })
}

/** Le formulaire montre le solde compta à la date de l'arrêté et dit d'où il part (solde d'ouverture + lignes importées). */
function verifierSoldeEtPhraseOuverture(soldeComptaAffiche: string, ouvertureFr: string) {
  expect(screen.getByRole('dialog').textContent).toContain(soldeComptaAffiche)
  expect(screen.getByRole('dialog').textContent).toContain(
    `Solde d’ouverture du ${ouvertureFr} et lignes de relevé importées sur ce compte datées après ce jour, jusqu’à la date de l’arrêté`,
  )
}

/** Clique et attend le toast qui confirme ou refuse l'écriture, puis la relecture. */
async function cliquerEtAttendre(bouton: HTMLElement) {
  const avant = pushCourant.mock.calls.length
  await act(async () => {
    fireEvent.click(bouton)
  })
  await waitFor(() => expect(pushCourant.mock.calls.length).toBeGreaterThan(avant))
  await patienter()
}

function saisirOuverture(montant: string, au: string) {
  fireEvent.change(dialogue().getByLabelText('Solde d’ouverture'), { target: { value: montant } })
  fireEvent.change(dialogue().getByLabelText('au'), { target: { value: au } })
}
const enregistrer = () => cliquerEtAttendre(dialogue().getByRole('button', { name: 'Enregistrer' }))
const ouvrirModifier = () => fireEvent.click(within(lignesComptes()[0]).getByRole('button', { name: /^Modifier/ }))

describe('Solde d’ouverture : formulaires « Nouveau compte » et « Modifier »', () => {
  it('« Nouveau compte » : deux champs facultatifs, vides ; le compte s’enregistre sans solde d’ouverture', async () => {
    await rendre()
    fireEvent.click(within(panneauComptes()).getByRole('button', { name: /Nouveau compte/ }))
    expect(dialogue().getByLabelText('Solde d’ouverture')).toHaveValue('')
    expect(dialogue().getByLabelText('au')).toHaveValue('')
    expect(dialogue().getByLabelText('au')).toHaveAttribute('type', 'date')
    // Jamais une date après aujourd'hui (jour figé de la démonstration).
    expect(dialogue().getByLabelText('au')).toHaveAttribute('max', '2026-06-04')
    expect(screen.getByRole('dialog').textContent).toContain('Vide : le compte part de zéro ; négatif : découvert.')
    expect(screen.getByRole('dialog').textContent).toContain('Solde à la fin de ce jour, ses mouvements compris.')
    expect(screen.getByRole('dialog').textContent).not.toContain('Solde au début de ce jour')
    // Libellé affiché inchangé (« au ») ; nom lu par les lecteurs d'écran : « Solde d'ouverture au » (point 7).
    expect(dialogue().getByLabelText('au')).toHaveAccessibleName('Solde d’ouverture au')
    expect(dialogue().getByLabelText('Solde d’ouverture')).toHaveAccessibleName('Solde d’ouverture')
    fireEvent.change(dialogue().getByLabelText('IBAN'), { target: { value: IBAN_A } })
    await enregistrer()
    expect(dernierToast()).toMatchObject({ kind: 'success', title: 'Compte enregistré' })
    const [ligne] = await ajDb.banques.toArray()
    expect(ligne).not.toHaveProperty('soldeOuvertureCentimes')
    expect(within(lignesComptes()[0]).getByText('—')).toBeInTheDocument()
  })

  it('« Nouveau compte » avec un solde d’ouverture : écrit sur le compte, et le solde affiché n’est plus « — »', async () => {
    await rendre()
    fireEvent.click(within(panneauComptes()).getByRole('button', { name: /Nouveau compte/ }))
    fireEvent.change(dialogue().getByLabelText('IBAN'), { target: { value: IBAN_A } })
    saisirOuverture('1 000,00', '2026-05-01')
    await enregistrer()
    expect(dernierToast()).toMatchObject({ kind: 'success', title: 'Compte enregistré' })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect((await ajDb.banques.toArray())[0]).toMatchObject({ soldeOuvertureCentimes: 100_000, soldeOuvertureAu: '2026-05-01' })
    expect(lignesComptes()[0].textContent).toContain(euros(1000))
    expect(panneauComptes().textContent).toContain(
      'Solde par compte : solde d’ouverture saisi sur le compte, plus les lignes de relevé importées sur son sous-compte 512 datées après le jour de ce solde',
    )
  })

  it('tableau des comptes (point 7) : ligne grise « dont ouverture … au … » sous le solde, seulement pour un compte au solde d’ouverture', async () => {
    const { id } = await ajouter({ soldeOuverture: { montant: '1000', au: '2026-05-01' } })
    await importerReleveSurCompte('C2', id, RELEVE)
    const autre = await ajouter({ nature: 'fonds_travaux', libelle: 'Fonds de travaux', iban: IBAN_B })
    await importerReleveSurCompte('C2', autre.id, RELEVE)
    await ajouter({ nature: 'placement', libelle: 'Livret', iban: null, soldeOuverture: { montant: '-200,50', au: '2026-01-31' } })
    await rendre()
    const [principal, fonds, livret] = lignesComptes()
    /** Ligne grise de la cellule « Solde » (troisième colonne) d'une ligne du tableau. */
    const partOuverture = (ligne: HTMLElement) => ligne.querySelector<HTMLElement>('td:nth-child(3) .muted')
    expect(principal.textContent).toContain(euros(1428.5))
    const part = partOuverture(principal)
    // Séparateur des milliers visible : espace insécable ordinaire, comme les montants des arrêtés (décision du
    // 26/11/2026, rb-c02 A) ; l'espace fine du format français ne s'affiche pas dans la police du texte.
    expect(part?.textContent).toBe('dont ouverture 1 000,00 € au 01/05/2026')
    expect(part?.textContent).not.toContain(' ')
    // Même cellule que le solde, sur sa propre ligne.
    expect(part?.closest('td')?.textContent).toContain(euros(1428.5))
    expect(part).toHaveStyle({ display: 'block' })
    expect(fonds.textContent).toContain(euros(428.5))
    expect(fonds.textContent).not.toContain('dont ouverture')
    expect(partOuverture(fonds)).toBeNull()
    // Compte sans ligne importée, à découvert : le solde est le solde d'ouverture, la ligne grise le dit aussi.
    expect(partOuverture(livret)?.textContent).toBe(`dont ouverture ${euros(-200.5)} au 31/01/2026`)
  })

  it('« Modifier » : champs préremplis ; découvert accepté ; champs vidés : solde d’ouverture retiré', async () => {
    const { id } = await ajouter({ soldeOuverture: { montant: '1000', au: '2026-05-01' } })
    await importerReleveSurCompte('C2', id, RELEVE)
    await rendre()
    expect(lignesComptes()[0].textContent).toContain(euros(1428.5))
    ouvrirModifier()
    expect(dialogue().getByLabelText('Solde d’ouverture')).toHaveValue('1000,00')
    expect(dialogue().getByLabelText('au')).toHaveValue('2026-05-01')
    saisirOuverture('-200,50', '2026-05-15')
    await enregistrer()
    expect(dernierToast()).toMatchObject({ kind: 'success', title: 'Compte modifié' })
    expect(await ajDb.banques.get(id)).toMatchObject({ soldeOuvertureCentimes: -20_050, soldeOuvertureAu: '2026-05-15' })
    // −200,50 − 120,50 + 99,00 : le virement du 10/05 est antérieur au solde d'ouverture.
    expect(lignesComptes()[0].textContent).toContain(euros(-222))
    ouvrirModifier()
    expect(dialogue().getByLabelText('Solde d’ouverture')).toHaveValue('-200,50')
    saisirOuverture('', '')
    await enregistrer()
    expect(await ajDb.banques.get(id)).toMatchObject({ soldeOuvertureCentimes: null, soldeOuvertureAu: null })
    expect(lignesComptes()[0].textContent).toContain(euros(428.5))
  })

  it('saisie refusée (date après aujourd’hui, montant sans date, montant illisible) : toast, formulaire ouvert, rien n’est écrit', async () => {
    await rendre()
    fireEvent.click(within(panneauComptes()).getByRole('button', { name: /Nouveau compte/ }))
    fireEvent.change(dialogue().getByLabelText('IBAN'), { target: { value: IBAN_A } })
    saisirOuverture('100', '2026-06-05')
    await enregistrer()
    // Apostrophe courbe dans tout le toast (réponses du référent métier du 14/12/2026, #997 · c1, choix B).
    expect(dernierToast()).toMatchObject({ kind: 'warn', title: 'Enregistrement impossible', desc: 'Solde d’ouverture daté du 05/06/2026, après aujourd’hui.' })
    saisirOuverture('100', '')
    await enregistrer()
    expect(dernierToast()).toMatchObject({ kind: 'warn', desc: 'Solde d’ouverture : date à saisir (champ « au »), ou vider le montant.' })
    saisirOuverture('cent euros', '2026-05-01')
    await enregistrer()
    expect(dernierToast()).toMatchObject({ kind: 'warn', desc: expect.stringMatching(/Solde d’ouverture illisible/) })
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(await ajDb.banques.count()).toBe(0)
  })
})

describe('Solde d’ouverture : solde du compte et avertissements', () => {
  it('lignes de relevé datées avant le solde d’ouverture : avertissement sur le compte, elles n’entrent pas dans son solde', async () => {
    const { id } = await ajouter({ soldeOuverture: { montant: '1000', au: '2026-05-15' } })
    await importerReleveSurCompte('C2', id, RELEVE)
    await rendre()
    // 1 000,00 − 120,50 + 99,00.
    expect(lignesComptes()[0].textContent).toContain(euros(978.5))
    expect(titresAlertes()).toContain('Compte principal : 1 ligne de relevé datée au plus tard du 15/05/2026, date du solde d’ouverture.')
    expect(panneauComptes().textContent).toContain(
      'Tenue pour déjà comprise dans ce solde, elle n’entre pas dans le solde du compte. Si ce n’est pas le cas, corriger la date ou le montant du solde d’ouverture.',
    )
  })

  it('ligne de relevé datée du jour même du solde d’ouverture (fin de journée) : déjà comprise elle aussi, signalée, hors du solde', async () => {
    const { id } = await ajouter({ soldeOuverture: { montant: '1000', au: '2026-05-20' } })
    await importerReleveSurCompte('C2', id, RELEVE)
    await rendre()
    // 1 000,00 + 99,00 : le virement du 10/05 et le prélèvement du 20/05 sont déjà dans le solde d'ouverture.
    expect(lignesComptes()[0].textContent).toContain(euros(1099))
    expect(titresAlertes()).toContain('Compte principal : 2 lignes de relevé datées au plus tard du 20/05/2026, date du solde d’ouverture.')
    expect(panneauComptes().textContent).toContain('Tenues pour déjà comprises dans ce solde, elles n’entrent pas dans le solde du compte.')
  })

  it('compte clôturé (ligne sans « Modifier ») : la seconde phrase de l’avertissement renvoie à la base locale ; compte actif : inchangée', async () => {
    // Réponse du référent métier du 01/12/2026 (PR 848, point 7, choix B).
    const SI_ACTIF = 'Si ce n’est pas le cas, corriger la date ou le montant du solde d’ouverture.'
    const SI_CLOTURE = 'Si ce n’est pas le cas : compte clôturé, solde d’ouverture à reprendre dans la base locale.'
    const alerte = (debutDuTitre: string) =>
      Array.from(panneauComptes().querySelectorAll('.alert')).find((bloc) => bloc.querySelector('b')?.textContent?.startsWith(debutDuTitre))?.textContent ?? ''
    const { id } = await ajouter({ soldeOuverture: { montant: '1000', au: '2026-05-15' } })
    await importerReleveSurCompte('C2', id, RELEVE)
    const autre = await ajouter({ nature: 'fonds_travaux', libelle: 'Fonds de travaux', iban: IBAN_B, soldeOuverture: { montant: '500', au: '2026-05-20' } })
    await importerReleveSurCompte('C2', autre.id, RELEVE)
    await cloturerCompteBancaire(id)
    await rendre()
    // Le compte clôturé n'a pas de bouton « Modifier » : le conseil « corriger » n'y serait pas faisable.
    const ligneCloturee = lignesComptes().find((ligne) => ligne.textContent?.includes('Compte principal'))
    expect(ligneCloturee).toBeDefined()
    expect(within(ligneCloturee as HTMLElement).queryByRole('button', { name: /^Modifier/ })).toBeNull()
    expect(alerte('Compte principal : 1 ligne de relevé datée au plus tard du 15/05/2026')).toBe(
      `Compte principal : 1 ligne de relevé datée au plus tard du 15/05/2026, date du solde d’ouverture.Tenue pour déjà comprise dans ce solde, elle n’entre pas dans le solde du compte. ${SI_CLOTURE}`,
    )
    // Compte actif, dans le même panneau : texte inchangé.
    expect(alerte('Fonds de travaux : 2 lignes de relevé datées au plus tard du 20/05/2026')).toBe(
      `Fonds de travaux : 2 lignes de relevé datées au plus tard du 20/05/2026, date du solde d’ouverture.Tenues pour déjà comprises dans ce solde, elles n’entrent pas dans le solde du compte. ${SI_ACTIF}`,
    )

    // Le second compte clôturé à son tour : même phrase au pluriel, plus aucun conseil « corriger ».
    cleanup()
    await cloturerCompteBancaire(autre.id)
    await rendre()
    expect(alerte('Fonds de travaux : 2 lignes de relevé datées au plus tard du 20/05/2026')).toBe(
      `Fonds de travaux : 2 lignes de relevé datées au plus tard du 20/05/2026, date du solde d’ouverture.Tenues pour déjà comprises dans ce solde, elles n’entrent pas dans le solde du compte. ${SI_CLOTURE}`,
    )
    expect(panneauComptes().textContent).not.toContain(SI_ACTIF)
  })

  it('toutes les lignes après le jour du solde d’ouverture, ou compte sans solde d’ouverture : aucun avertissement', async () => {
    const { id } = await ajouter({ soldeOuverture: { montant: '1000', au: '2026-05-09' } })
    await importerReleveSurCompte('C2', id, RELEVE)
    const autre = await ajouter({ nature: 'fonds_travaux', libelle: 'Fonds de travaux', iban: IBAN_B })
    await importerReleveSurCompte('C2', autre.id, RELEVE)
    await rendre()
    expect(titresAlertes().filter((titre) => titre.includes('solde d’ouverture'))).toEqual([])
  })

  it('solde d’ouverture écrit hors de l’écran sans date ou mal formé (point 8) : bandeau, il n’entre dans aucun solde', async () => {
    const { id } = await ajouter()
    await importerReleveSurCompte('C2', id, RELEVE)
    const autre = await ajouter({ nature: 'fonds_travaux', libelle: 'Fonds de travaux', iban: IBAN_B, soldeOuverture: { montant: '300', au: '2026-05-01' } })
    await ajDb.banques.update(id, { soldeOuvertureCentimes: 100_000 })
    await rendre()
    expect(titresAlertes()).toContain('1 solde d’ouverture de la base non pris en compte')
    const bandeau = Array.from(panneauComptes().querySelectorAll('.alert')).find((alerte) => alerte.textContent?.includes('non pris en compte'))
    // Texte entier : la phrase de #958 · c2 B suit le conseil, et finit le bandeau.
    expect(bandeau?.querySelector('p')?.textContent).toBe(
      `Compte principal : sans date ou mal formé, il n’entre ni dans le solde du compte ni dans ses arrêtés. À saisir de nouveau (« Modifier »), ou à reprendre dans la base locale. ${RETRAIT_PAR_ENREGISTRER('le')}`,
    )
    expect(bandeau).toHaveClass('rust')
    // Hors du solde, comme avant : lignes importées seulement, sans ligne « dont ouverture ».
    expect(lignesComptes()[0].textContent).toContain(euros(428.5))
    expect(lignesComptes()[0].textContent).not.toContain('dont ouverture')
    // « Modifier » : champs vides ; un solde d'ouverture saisi remplace les champs illisibles, le bandeau disparaît.
    ouvrirModifier()
    expect(dialogue().getByLabelText('Solde d’ouverture')).toHaveValue('')
    expect(dialogue().getByLabelText('au')).toHaveValue('')
    saisirOuverture('1000', '2026-05-01')
    await enregistrer()
    expect(await ajDb.banques.get(id)).toMatchObject({ soldeOuvertureCentimes: 100_000, soldeOuvertureAu: '2026-05-01' })
    expect(titresAlertes().filter((titre) => titre.includes('non pris en compte'))).toEqual([])

    cleanup()
    await ajDb.banques.update(id, { soldeOuvertureAu: '01/05/2026' })
    await ajDb.banques.update(autre.id, { soldeOuvertureCentimes: null })
    await rendre()
    expect(titresAlertes()).toContain('2 soldes d’ouverture de la base non pris en compte')
    expect(panneauComptes().textContent).toContain(
      `Compte principal, Fonds de travaux : sans date ou mal formés, ils n’entrent ni dans le solde de ces comptes ni dans leurs arrêtés. À saisir de nouveau (« Modifier »), ou à reprendre dans la base locale. ${RETRAIT_PAR_ENREGISTRER('les')}`,
    )
  })

  it('solde d’ouverture illisible d’un compte clôturé (ligne sans « Modifier ») : le bandeau ne conseille que la base locale', async () => {
    const CONSEIL_ACTIF = 'À saisir de nouveau (« Modifier »), ou à reprendre dans la base locale.'
    const { id } = await ajouter()
    const autre = await ajouter({ nature: 'fonds_travaux', libelle: 'Fonds de travaux', iban: IBAN_B })
    await ajDb.banques.update(autre.id, { soldeOuvertureCentimes: 30_000 })
    await cloturerCompteBancaire(autre.id)
    await rendre()
    // La ligne du compte clôturé n'a pas de bouton « Modifier », et son solde d'ouverture ne se modifie plus.
    const ligneCloturee = lignesComptes().find((ligne) => ligne.textContent?.includes('Fonds de travaux'))
    expect(ligneCloturee).toBeDefined()
    expect(within(ligneCloturee as HTMLElement).queryByRole('button', { name: /^Modifier/ })).toBeNull()
    expect(titresAlertes()).toContain('1 solde d’ouverture de la base non pris en compte')
    expect(panneauComptes().textContent).toContain(
      'Fonds de travaux : sans date ou mal formé, il n’entre ni dans le solde du compte ni dans ses arrêtés. Compte clôturé : à reprendre dans la base locale.',
    )
    expect(panneauComptes().textContent).not.toContain(CONSEIL_ACTIF)
    expect(panneauComptes().textContent).not.toContain('Enregistrer » dans')

    // Un compte actif et un compte clôturé : « Modifier » pour le premier, la base locale seule pour le second, nommé. La
    // phrase de #958 · c2 B vient juste après le conseil des comptes actifs, avant celle des comptes clôturés.
    cleanup()
    await ajDb.banques.update(id, { soldeOuvertureAu: '2026-05-01' })
    await rendre()
    expect(titresAlertes()).toContain('2 soldes d’ouverture de la base non pris en compte')
    expect(panneauComptes().textContent).toContain(
      `Compte principal, Fonds de travaux : sans date ou mal formés, ils n’entrent ni dans le solde de ces comptes ni dans leurs arrêtés. ${CONSEIL_ACTIF} ${RETRAIT_PAR_ENREGISTRER('le')} Compte clôturé (Fonds de travaux) : à reprendre dans la base locale.`,
    )

    // Deux comptes clôturés : plus aucun « Modifier » à conseiller.
    cleanup()
    await cloturerCompteBancaire(id)
    await rendre()
    expect(panneauComptes().textContent).toContain(
      'Compte principal, Fonds de travaux : sans date ou mal formés, ils n’entrent ni dans le solde de ces comptes ni dans leurs arrêtés. Comptes clôturés : à reprendre dans la base locale.',
    )
    expect(panneauComptes().textContent).not.toContain(CONSEIL_ACTIF)
    expect(panneauComptes().textContent).not.toContain('Enregistrer » dans')
  })

  it('solde d’ouverture illisible : « Modifier » enregistré avec les deux champs vides le retire, et le bandeau disparaît (décision du 28/11/2026, #848 · 9, choix B)', async () => {
    const { id } = await ajouter()
    await importerReleveSurCompte('C2', id, RELEVE)
    await ajDb.banques.update(id, { soldeOuvertureCentimes: 100_000 })
    await rendre()
    expect(titresAlertes()).toContain('1 solde d’ouverture de la base non pris en compte')
    ouvrirModifier()
    expect(dialogue().getByLabelText('Solde d’ouverture')).toHaveValue('')
    expect(dialogue().getByLabelText('au')).toHaveValue('')
    await enregistrer()
    expect(dernierToast()).toMatchObject({ kind: 'success', title: 'Compte modifié' })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(await ajDb.banques.get(id)).toMatchObject({ soldeOuvertureCentimes: null, soldeOuvertureAu: null })
    expect(titresAlertes().filter((titre) => titre.includes('non pris en compte'))).toEqual([])
    // Solde du compte inchangé : le solde d'ouverture illisible n'y entrait pas.
    expect(lignesComptes()[0].textContent).toContain(euros(428.5))
  })

  it('solde d’ouverture illisible et arrêté illisible sur le compte : « Modifier » change le libellé et retire le solde illisible, sans refus (retour de relecture)', async () => {
    const { id } = await ajouter()
    await ajDb.banques.update(id, { soldeOuvertureCentimes: 100_000 })
    await ajDb.rapprochements.add({
      id: 'arrete-externe',
      createdAt: '2026-11-01T08:00:00.000Z',
      updatedAt: '2026-11-01T08:00:00.000Z',
      createdBy: null,
      updatedBy: null,
      bancaireId: id,
      statut: 'Clôturé',
    })
    await rendre()
    ouvrirModifier()
    fireEvent.change(dialogue().getByLabelText('Libellé'), { target: { value: 'Compte de gestion' } })
    await enregistrer()
    expect(dernierToast()).toMatchObject({ kind: 'success', title: 'Compte modifié' })
    expect(await ajDb.banques.get(id)).toMatchObject({ libelle: 'Compte de gestion', soldeOuvertureCentimes: null, soldeOuvertureAu: null })
    expect(titresAlertes().filter((titre) => titre.includes('non pris en compte'))).toEqual([])
  })

  it('aucun solde d’ouverture illisible : aucun bandeau', async () => {
    await ajouter({ soldeOuverture: { montant: '1000', au: '2026-05-01' } })
    await ajouter({ nature: 'fonds_travaux', libelle: 'Fonds de travaux', iban: IBAN_B })
    await rendre()
    expect(titresAlertes().filter((titre) => titre.includes('non pris en compte'))).toEqual([])
  })

  it('compte repris sans solde d’ouverture : solde inconnu signalé ; avec solde d’ouverture : solde affiché, rappel « à solder » lancé', async () => {
    const repris = await ajouter({ nature: 'repris_ancien_gestionnaire', libelle: 'Ancien compte', iban: IBAN_B })
    await rendre()
    expect(titresAlertes()).toContain('Compte repris de l’ancien syndic ou administrateur : solde inconnu ici.')
    expect(panneauComptes().textContent).toContain(
      'Le rappel « solder puis clôturer » n’est pas lancé : sans solde d’ouverture saisi, le solde affiché ne reprend pas le solde du compte avant le premier relevé importé.',
    )
    cleanup()
    await enregistrerCompteBancaire(
      'C2',
      { nature: 'repris_ancien_gestionnaire', libelle: 'Ancien compte', intitule: null, iban: IBAN_B, bic: null, etablissement: null, soldeOuverture: { montant: '500', au: '2026-05-01' } },
      { id: repris.id },
    )
    await rendre()
    expect(lignesComptes()[0].textContent).toContain(euros(500))
    expect(titresAlertes()).not.toContain('Compte repris de l’ancien syndic ou administrateur : solde inconnu ici.')
    // Contrôle « compte repris à solder » réactivé (décision du 28/11/2026, point 6 ; rappel-compte-repris-ecran.test.tsx).
    // Apostrophe courbe dans tout le rappel (réponses du référent métier du 07/12/2026, #959 · c4 (2)).
    expect(titresAlertes()).toContain(
      'Ancien compte : compte repris de l’ancien syndic ou administrateur non soldé (500,00\u00a0€). Virer le solde sur le compte du mandat puis le clôturer.',
    )
  })

  it('compte repris au solde d’ouverture saisi, avec un compte courant : jamais « Comptes conformes » tant qu’il garde un solde', async () => {
    await ajouter()
    await ajouter({ nature: 'repris_ancien_gestionnaire', libelle: 'Ancien compte', iban: IBAN_B, soldeOuverture: { montant: '500', au: '2026-05-01' } })
    await rendre()
    expect(lignesComptes()[1].textContent).toContain(euros(500))
    // Le contrôle « compte repris à solder » lit le solde du compte : son rappel remplace « Comptes conformes » et le bandeau « non lancé ».
    expect(titresAlertes()).not.toContain('Comptes conformes au mode appliqué.')
    expect(titresAlertes()).toContain(
      'Ancien compte : compte repris de l’ancien syndic ou administrateur non soldé (500,00\u00a0€). Virer le solde sur le compte du mandat puis le clôturer.',
    )
    expect(titresAlertes()).not.toContain('Compte repris de l’ancien syndic ou administrateur : rappel « solder puis clôturer » non lancé.')
    expect(titresAlertes()).not.toContain('Compte repris de l’ancien syndic ou administrateur : solde inconnu ici.')
  })

  it('compte repris clôturé au solde d’ouverture saisi, ou aucun compte repris : aucun bandeau du rappel', async () => {
    await ajouter({ soldeOuverture: { montant: '500', au: '2026-05-01' } })
    const repris = await ajouter({ nature: 'repris_ancien_gestionnaire', libelle: 'Ancien compte', iban: IBAN_B, soldeOuverture: { montant: '0', au: '2026-05-01' } })
    await cloturerCompteBancaire(repris.id)
    await rendre()
    expect(titresAlertes().filter((titre) => titre.includes('solder puis clôturer') || titre.includes('solde inconnu'))).toEqual([])
  })
})

describe('Solde d’ouverture : rapprochement', () => {
  it('« Nouvel arrêté » : le solde compta montré reprend le solde d’ouverture, et le formulaire le dit', async () => {
    await ouvrirNouvelArrete('2026-05-01', '2026-05-31')
    verifierSoldeEtPhraseOuverture('Solde compta du compte au 31/05/2026 : 1 329,50 €', '01/05/2026')
  })

  it('« Nouvel arrêté » daté avant le solde d’ouverture : « Solde compta : solde inconnu avant le JJ/MM/AAAA » à la place du montant, calendrier borné à ce jour', async () => {
    // Réponse du référent métier du 01/12/2026 (PR 848, point 6, choix B).
    const { id } = await ajouter({ soldeOuverture: { montant: '1000', au: '2026-05-01' } })
    await importerReleveSurCompte('C2', id, RELEVE)
    await rendre()
    fireEvent.click(within(panneauRapprochement()).getByRole('button', { name: /Nouvel arrêté/ }))
    const champDate = dialogue().getByLabelText('Date de l’arrêté')
    // Le calendrier ne propose plus de date antérieure au solde d'ouverture ; le jour même reste proposé.
    expect(champDate).toHaveAttribute('min', '2026-05-01')
    // Date antérieure saisie au clavier : plus de montant, plus de « sous-compte 512 ».
    fireEvent.change(champDate, { target: { value: '2026-04-30' } })
    const inconnu = dialogue().getByText('Solde compta : solde inconnu avant le 01/05/2026')
    expect(inconnu.tagName).toBe('P')
    expect(inconnu.querySelector('b')).toBeNull()
    expect(screen.getByRole('dialog').textContent).not.toContain('Solde compta du')
    expect(screen.getByRole('dialog').textContent).not.toContain('30/04/2026')
    expect(screen.getByRole('dialog').textContent).not.toContain(euros(0))
    // Décision du 02/12/2026 (q858b-03, choix A) : sans montant, la phrase d'explication est masquée.
    expect(screen.getByRole('dialog').textContent).not.toContain('Lignes de relevé importées sur ce compte')
    expect(screen.getByRole('dialog').textContent).not.toContain('montant recalculé')
    expect(inconnu.nextElementSibling).toBeNull()
    // Le jour même du solde d'ouverture : le montant revient, et sa phrase avec lui.
    fireEvent.change(champDate, { target: { value: '2026-05-01' } })
    expect(screen.getByRole('dialog').textContent).toContain('Solde compta du compte au 01/05/2026 : 1 000,00 €')
    expect(screen.getByRole('dialog').textContent).not.toContain('solde inconnu')
    expect(screen.getByRole('dialog').textContent).toContain('montant recalculé jusqu’à la clôture de l’arrêté, puis figé.')
  })

  it('« Nouvel arrêté », date vidée : « date de l’arrêté à saisir », la phrase d’explication reste (le solde n’est pas dit inconnu)', async () => {
    await ajouter({ soldeOuverture: { montant: '1000', au: '2026-05-01' } })
    await rendre()
    fireEvent.click(within(panneauRapprochement()).getByRole('button', { name: /Nouvel arrêté/ }))
    fireEvent.change(dialogue().getByLabelText('Date de l’arrêté'), { target: { value: '' } })
    expect(screen.getByRole('dialog').textContent).toContain('Solde compta : date de l’arrêté à saisir.')
    expect(screen.getByRole('dialog').textContent).toContain('montant recalculé jusqu’à la clôture de l’arrêté, puis figé.')
  })

  it('« Nouvel arrêté » d’un compte sans solde d’ouverture : calendrier non borné, solde du sous-compte 512 à toute date', async () => {
    const { id } = await ajouter()
    await importerReleveSurCompte('C2', id, RELEVE)
    await rendre()
    fireEvent.click(within(panneauRapprochement()).getByRole('button', { name: /Nouvel arrêté/ }))
    const champDate = dialogue().getByLabelText('Date de l’arrêté')
    expect(champDate).not.toHaveAttribute('min')
    fireEvent.change(champDate, { target: { value: '2026-04-30' } })
    expect(screen.getByRole('dialog').textContent).toContain(`Solde compta du sous-compte 512 au 30/04/2026 : ${euros(0)}`)
    expect(screen.getByRole('dialog').textContent).toContain('Lignes de relevé importées sur ce compte jusqu’à cette date')
    expect(screen.getByRole('dialog').textContent).not.toContain('solde inconnu')
  })

  it('« Nouvel arrêté » daté avant le solde d’ouverture (point 5) : refusé, « solde inconnu avant le JJ/MM/AAAA », formulaire ouvert', async () => {
    const { id } = await ajouter({ soldeOuverture: { montant: '1000', au: '2026-05-01' } })
    await importerReleveSurCompte('C2', id, RELEVE)
    await rendre()
    fireEvent.click(within(panneauRapprochement()).getByRole('button', { name: /Nouvel arrêté/ }))
    fireEvent.change(dialogue().getByLabelText('Date de l’arrêté'), { target: { value: '2026-04-30' } })
    fireEvent.change(dialogue().getByLabelText('Solde banque'), { target: { value: '0' } })
    await enregistrer()
    expect(dernierToast()).toMatchObject({
      kind: 'warn',
      title: 'Ouverture refusée',
      desc: 'Arrêté daté du 30/04/2026 : solde inconnu avant le 01/05/2026, date du solde d’ouverture du compte.',
    })
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(await ajDb.rapprochements.count()).toBe(0)
  })

  it('« Nouvel arrêté » daté du jour même du solde d’ouverture : il y entre tel quel, les lignes de ce jour y sont déjà, et le formulaire le dit', async () => {
    await ouvrirNouvelArrete('2026-05-10', '2026-05-10')
    // 1 000,00 à la fin du 10/05 : le virement de ce jour y est déjà.
    verifierSoldeEtPhraseOuverture('Solde compta du compte au 10/05/2026 : 1 000,00 €', '10/05/2026')
    expect(screen.getByRole('dialog').textContent).not.toContain('sous-compte 512')
    // La veille : solde inconnu (réponse du 01/12/2026, point 6), plus de montant, ni de phrase (q858b-03 A).
    fireEvent.change(dialogue().getByLabelText('Date de l’arrêté'), { target: { value: '2026-05-09' } })
    expect(dialogue().getByText('Solde compta : solde inconnu avant le 10/05/2026')).toBeInTheDocument()
    expect(screen.getByRole('dialog').textContent).not.toContain('Solde compta du')
    expect(screen.getByRole('dialog').textContent).not.toContain('Lignes de relevé importées sur ce compte')
  })

  it('arrêté bloqué par un écart faute de solde d’ouverture : celui-ci saisi, l’écart tombe à zéro et l’arrêté se clôture', async () => {
    const { id } = await ajouter()
    await importerReleveSurCompte('C2', id, RELEVE)
    const arrete = await ouvrirArreteCompte(id, { dateArrete: '2026-05-31', soldeBanqueCentimes: 132_950 })
    await rendre()
    expect(panneauRapprochement().textContent).toContain('Solde compta 329,50 €')
    expect(panneauRapprochement().textContent).toContain('Écart 1 000,00 €')
    await cliquerEtAttendre(within(panneauRapprochement()).getByRole('button', { name: 'Clôturer l’arrêté du 31/05/2026' }))
    expect(dernierToast()).toMatchObject({ kind: 'warn', title: 'Clôture refusée' })

    ouvrirModifier()
    saisirOuverture('1000', '2026-05-01')
    await enregistrer()
    expect(dernierToast()).toMatchObject({ kind: 'success', title: 'Compte modifié' })
    expect(panneauRapprochement().textContent).toContain('Solde compta 1 329,50 €')
    expect(panneauRapprochement().textContent).toContain(`Écart ${euros(0)}`)
    await cliquerEtAttendre(within(panneauRapprochement()).getByRole('button', { name: 'Clôturer l’arrêté du 31/05/2026' }))
    expect(dernierToast()).toMatchObject({ kind: 'success', title: 'Arrêté clôturé' })
    expect(await ajDb.rapprochements.get(arrete.id)).toMatchObject({ statut: 'Clôturé', soldeComptaCentimes: 132_950 })
  })

  it('arrêté clôturé qui couvre la date du solde d’ouverture : « Modifier » refuse de le changer, déclôturer d’abord', async () => {
    const { id } = await ajouter({ soldeOuverture: { montant: '1000', au: '2026-05-01' } })
    await importerReleveSurCompte('C2', id, RELEVE)
    const arrete = await ouvrirArreteCompte(id, { dateArrete: '2026-05-31', soldeBanqueCentimes: 132_950 })
    await cloturerArreteCompte(arrete.id)
    await rendre()
    ouvrirModifier()
    saisirOuverture('900', '2026-05-01')
    await enregistrer()
    expect(dernierToast()).toMatchObject({
      kind: 'warn',
      title: 'Enregistrement impossible',
      desc: 'Solde d’ouverture non modifié : l’arrêté clôturé du 31/05/2026 couvre sa date. Déclôturer d’abord cet arrêté.',
    })
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(await ajDb.banques.get(id)).toMatchObject({ soldeOuvertureCentimes: 100_000 })
    expect(panneauRapprochement().textContent).toContain('Solde compta 1 329,50 €')
  })

  it('solde d’ouverture daté après un arrêté du compte (point 4) : « Modifier » le refuse, formulaire ouvert, rien n’est écrit', async () => {
    const { id } = await ajouter()
    await importerReleveSurCompte('C2', id, RELEVE)
    await ouvrirArreteCompte(id, { dateArrete: '2026-05-31', soldeBanqueCentimes: 132_950 })
    await rendre()
    ouvrirModifier()
    saisirOuverture('1329,50', '2026-06-01')
    await enregistrer()
    expect(dernierToast()).toMatchObject({
      kind: 'warn',
      title: 'Enregistrement impossible',
      desc: 'Solde d’ouverture refusé : daté du 01/06/2026, après le premier arrêté du compte (31/05/2026, en cours). Un solde d’ouverture se date avant le premier arrêté du compte, ou le même jour. Le dater au plus tard du 31/05/2026, ou abandonner d’abord cet arrêté en cours.',
    })
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(await ajDb.banques.get(id)).not.toHaveProperty('soldeOuvertureCentimes')
    // Refus court, en une seule étape : durée ordinaire, il part seul.
    expect(dernierToast()).not.toHaveProperty('duration')
  })

  describe('refus qui disent comment déclôturer plusieurs arrêtés (q858b-02 A, décision du 02/12/2026)', () => {
    /**
     * Le compte est nommé comme dans les listes de comptes de l'écran : son nom et la fin de son IBAN. « … » et les quatre
     * chiffres sont joints (U+2060) : ils ne se séparent pas en bout de ligne (décision du 03/12/2026, point #934 · c4 A).
     */
    const fin = (chiffres: string) => `…\u2060${chiffres}`
    const TITRE_REFUS = `Enregistrement impossible : Compte principal · ${fin('0189')}`

    /** Compte à deux arrêtés clôturés (15/05 et 31/05/2026), sans ou avec solde d'ouverture. */
    async function deuxArretesClotures(soldeOuverture?: { montant: string; au: string }, saisie: Partial<SaisieCompteBancaire> = {}) {
      const { id } = await ajouter({ soldeOuverture, ...saisie })
      await importerReleveSurCompte('C2', id, RELEVE)
      const ouverture = soldeOuverture ? 100_000 : 0
      for (const [dateArrete, lignes] of [
        ['2026-05-15', 45_000],
        ['2026-05-31', 32_950],
      ] as const)
        await cloturerArreteCompte((await ouvrirArreteCompte(id, { dateArrete, soldeBanqueCentimes: ouverture + lignes })).id)
    }

    it('daté après le premier arrêté, ou arrêtés clôturés qui couvrent la date : toast sans durée, affiché jusqu’au clic sur « × »', async () => {
      await deuxArretesClotures()
      await rendre()
      ouvrirModifier()
      saisirOuverture('1329,50', '2026-06-01')
      await enregistrer()
      expect(dernierToast()).toMatchObject({
        kind: 'warn',
        title: TITRE_REFUS,
        desc: expect.stringMatching(/^Solde d’ouverture refusé : .* Un abandon est définitif : l’arrêté abandonné est à refaire\.$/),
        duration: 0,
      })
      saisirOuverture('1329,50', '2026-05-01')
      await enregistrer()
      expect(dernierToast()).toMatchObject({
        title: TITRE_REFUS,
        desc: expect.stringMatching(/^Solde d’ouverture non modifié : 2 arrêtés clôturés .* Un abandon est définitif : l’arrêté abandonné est à refaire\.$/),
        duration: 0,
      })
      expect(screen.getByRole('dialog')).toBeInTheDocument()
    })

    it('clic suivant sur « Enregistrer » : le refus affiché se ferme, avant un refus court, un nouveau long refus ou un succès (décision du 03/12/2026, point #934 · c3 A)', async () => {
      await deuxArretesClotures({ montant: '1000', au: '2026-05-01' })
      await rendre()
      ouvrirModifier()
      saisirOuverture('900', '2026-05-01')
      await enregistrer()
      expect(dernierToast()).toMatchObject({ duration: 0 })
      const premier = pushCourant.mock.results.at(-1)?.value
      expect(dismissCourant).not.toHaveBeenCalled()
      /** Le dernier refus fermé l'a été au clic, avant le message qui suit. */
      const fermeAvantLeMessage = () =>
        expect(dismissCourant.mock.invocationCallOrder.at(-1)).toBeLessThan(pushCourant.mock.invocationCallOrder.at(-1) ?? 0)
      // Refus court : durée ordinaire, le long refus est fermé au clic.
      saisirOuverture('cent euros', '2026-05-01')
      await enregistrer()
      expect(dernierToast()).toMatchObject({ title: 'Enregistrement impossible' })
      expect(dernierToast()).not.toHaveProperty('duration')
      expect(dismissCourant.mock.calls).toEqual([[premier]])
      fermeAvantLeMessage()
      // Nouveau long refus : plus rien à fermer, il s'affiche.
      saisirOuverture('800', '2026-05-01')
      await enregistrer()
      expect(dernierToast()).toMatchObject({ duration: 0 })
      const second = pushCourant.mock.results.at(-1)?.value
      expect(dismissCourant.mock.calls).toEqual([[premier]])
      // Saisie d'origine remise : enregistrée ; le refus est fermé au clic, avant « Compte modifié ».
      saisirOuverture('1000', '2026-05-01')
      await enregistrer()
      expect(dernierToast()).toMatchObject({ kind: 'success', title: 'Compte modifié' })
      expect(dismissCourant.mock.calls).toEqual([[premier], [second]])
      fermeAvantLeMessage()
    })

    it('compte renommé dans le même formulaire : le refus le nomme comme le tableau, où il est inchangé', async () => {
      await deuxArretesClotures()
      await rendre()
      ouvrirModifier()
      fireEvent.change(dialogue().getByLabelText('Libellé'), { target: { value: 'Nouveau nom' } })
      saisirOuverture('1329,50', '2026-05-01')
      await enregistrer()
      expect(dernierToast()).toMatchObject({ title: TITRE_REFUS, duration: 0 })
      expect(lignesComptes()[0].textContent).toContain('Compte principal')
    })

    describe('avec le vrai fournisseur de toasts (relecture du 02/12/2026)', () => {
      /** Refus à relire affichés (les autres toasts sont laissés de côté). */
      const refusAffiches = () =>
        Array.from(document.querySelectorAll('.vfx-toast')).filter((toast) => toast.textContent?.includes('un par un, du plus récent au plus ancien')) as HTMLElement[]
      const titres = () => refusAffiches().map((toast) => toast.querySelector('.vfx-toast__title')?.textContent)
      let montrer: (ecran: boolean) => Promise<void>

      /** Écran sous le fournisseur, qui reste monté quand l'écran est quitté, comme dans l'application. */
      async function rendreApplication() {
        const application = (ecran: boolean) => <ToastProvider>{ecran && <TresorerieModule />}</ToastProvider>
        let rendu: ReturnType<typeof render> | undefined
        montrer = async (ecran) => {
          await act(async () => {
            if (rendu) rendu.rerender(application(ecran))
            else rendu = render(application(ecran))
          })
          await patienter()
          await waitFor(() => expect(screen.queryByText('Chargement…')).toBeNull())
        }
        await montrer(true)
      }

      const cliquerEnregistrer = () =>
        act(async () => {
          fireEvent.click(dialogue().getByRole('button', { name: 'Enregistrer' }))
        })

      /** « Modifier » d'un compte, solde d'ouverture refusé, fenêtre fermée. */
      async function refuser(compte = 'Compte principal') {
        fireEvent.click(screen.getByRole('button', { name: `Modifier ${compte}` }))
        saisirOuverture('1329,50', '2026-05-01')
        await cliquerEnregistrer()
        await waitFor(() => expect(titres()).toContain(`Enregistrement impossible : ${compte} · ${fin(compte === 'Compte principal' ? '0189' : '2606')}`))
        fireEvent.click(dialogue().getByRole('button', { name: 'Annuler' }))
        await patienter()
      }

      it('écran quitté : le refus est fermé ; cinq refus, l’écran quitté entre chacun : un seul message à la fois', async () => {
        await deuxArretesClotures()
        await rendreApplication()
        for (let tour = 1; tour <= 5; tour++) {
          await refuser()
          expect(titres()).toEqual([TITRE_REFUS])
          await montrer(false)
          expect(refusAffiches()).toEqual([])
          await montrer(true)
          expect(refusAffiches()).toEqual([])
        }
      })

      it('autre copropriété choisie : le refus est fermé, et ne revient pas au retour', async () => {
        await deuxArretesClotures()
        await rendreApplication()
        await refuser()
        expect(titres()).toEqual([TITRE_REFUS])
        await act(async () => useSelectionDossier.getState().choisirCopro('TL'))
        await patienter()
        expect(panneauComptes().textContent).not.toContain('Compte principal')
        expect(refusAffiches()).toEqual([])
        await act(async () => useSelectionDossier.getState().choisirCopro(null))
        await patienter()
        expect(lignesComptes()[0].textContent).toContain('Compte principal')
        expect(refusAffiches()).toEqual([])
      })

      it('même écran, même copropriété : le refus reste, fenêtre fermée ; celui d’un autre compte le remplace ; « × » le ferme', async () => {
        await deuxArretesClotures()
        await deuxArretesClotures(undefined, { nature: 'fonds_travaux', libelle: 'Fonds de travaux', iban: IBAN_B })
        await rendreApplication()
        await refuser()
        await patienter()
        expect(titres()).toEqual([TITRE_REFUS])
        await refuser('Fonds de travaux')
        expect(titres()).toEqual([`Enregistrement impossible : Fonds de travaux · ${fin('2606')}`])
        fireEvent.click(within(refusAffiches()[0]).getByRole('button', { name: 'Fermer' }))
        expect(refusAffiches()).toEqual([])
      })

      it('fenêtre du compte ouverte, refus affiché : Tab atteint le × du refus puis revient dans la fenêtre ; Échap ferme la fenêtre, le refus reste (décision du 03/12/2026, point #934 · c4 (5))', async () => {
        await deuxArretesClotures()
        await rendreApplication()
        fireEvent.click(screen.getByRole('button', { name: 'Modifier Compte principal' }))
        saisirOuverture('1329,50', '2026-05-01')
        await cliquerEnregistrer()
        await waitFor(() => expect(titres()).toEqual([TITRE_REFUS]))
        const elementsDeLaFenetre = Array.from(screen.getByRole('dialog').querySelectorAll<HTMLElement>(SELECTEUR_FOCUSABLES))
        const [premier, dernier] = [elementsDeLaFenetre[0], elementsDeLaFenetre.at(-1) as HTMLElement]
        const croix = within(refusAffiches()[0]).getByRole('button', { name: 'Fermer' })
        dernier.focus()
        expect(fireEvent.keyDown(dernier, { key: 'Tab' })).toBe(false)
        expect(document.activeElement).toBe(croix)
        expect(fireEvent.keyDown(croix, { key: 'Tab' })).toBe(false)
        expect(document.activeElement).toBe(premier)
        expect(fireEvent.keyDown(premier, { key: 'Tab', shiftKey: true })).toBe(false)
        expect(document.activeElement).toBe(croix)
        expect(fireEvent.keyDown(croix, { key: 'Tab', shiftKey: true })).toBe(false)
        expect(document.activeElement).toBe(dernier)
        croix.focus()
        fireEvent.keyDown(croix, { key: 'Escape' })
        await patienter()
        expect(screen.queryByRole('dialog')).toBeNull()
        expect(titres()).toEqual([TITRE_REFUS])
      })

      it('fenêtre du compte, « Enregistrer » grisé pendant l’enregistrement puis refus : le focus reste sur « Enregistrer », Tab va au × du refus ; × activé : le focus revient sur « Enregistrer » (réponses du référent métier du 07/12/2026, #957 · c1 A et c3 B)', async () => {
        const chrome = retirerLeFocusDesBoutonsGrises()
        try {
          await deuxArretesClotures()
          await rendreApplication()
          fireEvent.click(screen.getByRole('button', { name: 'Modifier Compte principal' }))
          saisirOuverture('1329,50', '2026-05-01')
          const bouton = dialogue().getByRole('button', { name: 'Enregistrer' })
          bouton.focus()
          await cliquerEnregistrer()
          await waitFor(() => expect(titres()).toEqual([TITRE_REFUS]))
          await patienter()
          // Le bouton s'est bien grisé avec le focus (Chrome le lui retire) ; il le retrouve après le refus.
          expect(chrome.retraits()).toBeGreaterThan(0)
          expect(bouton).toBeEnabled()
          expect(document.activeElement).toBe(bouton)
          const croix = within(refusAffiches()[0]).getByRole('button', { name: 'Fermer' })
          expect(fireEvent.keyDown(bouton, { key: 'Tab' })).toBe(false)
          expect(document.activeElement).toBe(croix)
          fireEvent.click(croix)
          await patienter()
          expect(refusAffiches()).toEqual([])
          expect(document.activeElement).toBe(bouton)
        } finally {
          chrome.arreter()
        }
      })

      it('autre fenêtre relevée, « Nouvel arrêté » : « Enregistrer » grisé pendant l’écriture, puis « Ouverture refusée » par la base : le focus reste sur « Enregistrer », Tab va au × du refus (réponses du référent métier du 07/12/2026, #957 · c1 A)', async () => {
        const chrome = retirerLeFocusDesBoutonsGrises()
        try {
          const { id } = await ajouter({ soldeOuverture: { montant: '1000', au: '2026-05-01' } })
          await importerReleveSurCompte('C2', id, RELEVE)
          await rendreApplication()
          fireEvent.click(within(panneauRapprochement()).getByRole('button', { name: /Nouvel arrêté/ }))
          // Date avant le solde d'ouverture : la saisie passe le contrôle de l'écran, l'écriture dans la base la refuse.
          fireEvent.change(dialogue().getByLabelText('Date de l’arrêté'), { target: { value: '2026-04-30' } })
          fireEvent.change(dialogue().getByLabelText('Solde banque'), { target: { value: '0' } })
          const bouton = dialogue().getByRole('button', { name: 'Enregistrer' })
          bouton.focus()
          await cliquerEnregistrer()
          const refusOuverture = () =>
            Array.from(document.querySelectorAll<HTMLElement>('.vfx-toast')).filter(
              (toast) => toast.querySelector('.vfx-toast__title')?.textContent === 'Ouverture refusée',
            )
          await waitFor(() => expect(refusOuverture()).toHaveLength(1))
          await patienter()
          expect(screen.getByRole('dialog')).toBeInTheDocument()
          expect(chrome.retraits()).toBeGreaterThan(0)
          expect(bouton).toBeEnabled()
          expect(document.activeElement).toBe(bouton)
          expect(fireEvent.keyDown(bouton, { key: 'Tab' })).toBe(false)
          expect(document.activeElement).toBe(within(refusOuverture()[0]).getByRole('button', { name: 'Fermer' }))
        } finally {
          chrome.arreter()
        }
      })

      describe('fermé au clic suivant sur « Enregistrer », dans la fenêtre d’un compte (décision du 03/12/2026, point #934 · c3 A)', () => {
        /** Titres de tous les messages affichés. */
        const messages = () => Array.from(document.querySelectorAll('.vfx-toast__title')).map((titre) => titre.textContent)

        it('refusé encore : un seul refus, le nouveau ; réussi : « Compte modifié » seul, sans le vieux refus', async () => {
          await deuxArretesClotures()
          await rendreApplication()
          fireEvent.click(screen.getByRole('button', { name: 'Modifier Compte principal' }))
          saisirOuverture('1329,50', '2026-05-01')
          await cliquerEnregistrer()
          await waitFor(() => expect(titres()).toEqual([TITRE_REFUS]))
          const premier = refusAffiches()[0]
          await cliquerEnregistrer()
          await waitFor(() => {
            expect(refusAffiches()).toHaveLength(1)
            expect(refusAffiches()[0]).not.toBe(premier)
          })
          expect(messages()).toEqual([TITRE_REFUS])
          saisirOuverture('', '')
          await cliquerEnregistrer()
          await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
          expect(refusAffiches()).toEqual([])
          expect(messages()).toEqual(['Compte modifié'])
        })

        it('« Enregistrer » de « Nouveau compte » le ferme aussi ; « Annuler » ne le ferme pas', async () => {
          await deuxArretesClotures()
          await rendreApplication()
          await refuser()
          expect(titres()).toEqual([TITRE_REFUS])
          fireEvent.click(within(panneauComptes()).getByRole('button', { name: /Nouveau compte/ }))
          fireEvent.click(dialogue().getByRole('button', { name: 'Annuler' }))
          await patienter()
          expect(titres()).toEqual([TITRE_REFUS])
          fireEvent.click(within(panneauComptes()).getByRole('button', { name: /Nouveau compte/ }))
          fireEvent.change(dialogue().getByLabelText('Libellé'), { target: { value: 'Compte de passage' } })
          await cliquerEnregistrer()
          await waitFor(() => expect(messages()).toContain('Compte enregistré'))
          expect(refusAffiches()).toEqual([])
        })
      })
    })

    it('écran quitté, ou copropriété changée, pendant l’enregistrement : le refus arrivé après garde une durée ordinaire', async () => {
      await deuxArretesClotures()
      const partir = [() => cleanup(), () => act(() => useSelectionDossier.getState().choisirCopro('TL'))]
      for (const quitter of partir) {
        useSelectionDossier.setState({ code: null, coproprietaireId: null })
        await rendre()
        ouvrirModifier()
        saisirOuverture('1329,50', '2026-05-01')
        fireEvent.click(dialogue().getByRole('button', { name: 'Enregistrer' }))
        quitter()
        await waitFor(() => expect(dernierToast()).toMatchObject({ title: TITRE_REFUS }))
        expect(dernierToast()).not.toHaveProperty('duration')
        cleanup()
      }
    })
  })
})

describe('Solde d’ouverture changé après l’analyse d’un relevé : avertissement « lignes déjà comprises » recalculé', () => {
  const CSV = 'Date;Libellé;Montant\n05/05/2026;VIR MAI;100,00\n25/05/2026;VIR FIN MAI;50,00'
  const panneauImport = () => screen.getByRole('heading', { level: 3, name: 'Importer un relevé' }).closest('.panel') as HTMLElement
  const titresImport = () => Array.from(panneauImport().querySelectorAll('.alert b')).map((titre) => titre.textContent ?? '')

  it('ajouté, déplacé puis retiré : l’analyse et les imputations choisies restent, l’avertissement suit', async () => {
    await ajouter()
    await rendre()
    fireEvent.change(within(panneauImport()).getByLabelText('Relevé bancaire'), { target: { value: CSV } })
    fireEvent.click(within(panneauImport()).getByRole('button', { name: /Analyser/ }))
    expect(titresImport()).toEqual([])
    const copro = () => within(panneauImport()).getByLabelText('Copropriétaire ligne 1') as HTMLSelectElement
    const choisi = Array.from(copro().options).find((option) => option.value !== '')?.value ?? ''
    expect(choisi).not.toBe('')
    fireEvent.change(copro(), { target: { value: choisi } })

    const changer = async (montant: string, au: string) => {
      ouvrirModifier()
      saisirOuverture(montant, au)
      await enregistrer()
      expect(dernierToast()).toMatchObject({ kind: 'success', title: 'Compte modifié' })
    }
    await changer('1000', '2026-05-10')
    expect(titresImport()).toEqual(['1 avertissement'])
    expect(panneauImport().textContent).toContain('1 ligne datée au plus tard du 10/05/2026, date du solde d’ouverture du compte')
    expect(copro()).toHaveValue(choisi)
    await changer('1000', '2026-05-31')
    expect(panneauImport().textContent).toContain('2 lignes datées au plus tard du 31/05/2026, date du solde d’ouverture du compte')
    expect(panneauImport().textContent).not.toContain('10/05/2026')
    await changer('', '')
    expect(titresImport()).toEqual([])
    expect(within(panneauImport()).getByRole('button', { name: 'Importer 2 lignes' })).toBeEnabled()
    expect(copro()).toHaveValue(choisi)
  })
})

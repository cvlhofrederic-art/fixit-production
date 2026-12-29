import './fuseau-paris'
import 'fake-indexeddb/auto'
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { importerReleveSurCompte } from '@/lib/administrateur-judiciaire/db/releves-bancaires'
import { ajDb } from '@/lib/administrateur-judiciaire/db/schema'
import { formatEurosCentimes } from '@/lib/administrateur-judiciaire/domain/format'
import { ajouter, ajouterRepris, chargerStore, preparerBase } from './ecran-compte-repris-commun'
import { monterTresorerie, patienter } from './ecran-rapprochement-commun'

/**
 * Écran « Banque et recouvrement », confirmation « Clôturer le compte » d'un compte repris de l'ancien syndic ou
 * administrateur (décision du 02/12/2026, page « Suites du 01/12 », #912 · 6, réponse A du référent métier) : clôturé, le
 * compte sort des contrôles et son rappel « à solder ou à clôturer » disparaît, même s'il garde un solde. L'avertissement
 * de solde non nul (#857 · 5) rappelle donc, pour ce compte, de virer le solde avant de clôturer, au lieu de « Vérifier
 * qu'aucun relevé ne manque », toujours sans blocage. Les autres comptes ne changent pas. Base de démonstration (jour
 * figé au 04/06/2026), comptes fictifs.
 */

// Signes doubles collés au mot voisin, apostrophes courbes : réponses du référent métier du 07/12/2026, #959 · c4 (2) et (3).
const SANS_BLOCAGE = 'Avertissement, sans blocage\u00a0: la clôture reste possible.'
/** Titre de l'avertissement : « : » collé au mot d'avant ; montant de formatEurosCentimes. */
const TITRE = (montant: number) => `Solde du compte non nul\u00a0: ${formatEurosCentimes(montant)}`
const RELEVES = 'Vérifier qu’aucun relevé ne manque.'
const VIRER = 'Virer le solde sur le compte du mandat avant de clôturer.'
const VIRER_FONDS =
  'Vérifier s’il reste le compte séparé du fonds de travaux\u00a0; sinon, virer son solde sur le nouveau compte séparé du fonds avant de clôturer.'
const DECOUVERT = 'Régulariser le découvert avant de clôturer.'
// Réponses du référent métier du 07/12/2026, #959 · c2, choix B.
const DECOUVERT_FONDS = 'Régulariser le découvert, puis vérifier s’il reste le compte séparé du fonds de travaux avant de clôturer.'

beforeEach(preparerBase)

afterEach(() => cleanup())

const rendre = async () => ({ push: await monterTresorerie() })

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
    expect(avertissement()?.querySelector('b')?.textContent).toBe(TITRE(1500))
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
    expect(avertissement()?.querySelector('b')?.textContent).toBe('Solde du compte non nul\u00a0: -120,50\u00a0€')
    expect(avertissement()?.textContent).toContain(`${SANS_BLOCAGE} ${DECOUVERT}`)
    expect(avertissement()?.textContent).not.toContain(RELEVES)
  })

  it('compte repris à découvert qui tenait le fonds de travaux : même fin « avant de clôturer » que les autres phrases (#959 · c2, choix B)', async () => {
    await ajouter()
    await ajouterRepris('-120,50', { tenaitFondsTravaux: true })
    await rendre()
    // Le rappel du panneau garde le texte de #912 point b1, accepté le 03/12/2026 ; apostrophe courbe (#959 · c4 (2)).
    expect(panneauComptes().textContent).toContain(
      'Régulariser le découvert, puis vérifier s’il reste le compte séparé du fonds de travaux ; sinon, le clôturer.',
    )
    await demanderCloture('Ancien compte')
    expect(avertissement()?.textContent).toContain(`${SANS_BLOCAGE} ${DECOUVERT_FONDS}`)
    expect(avertissement()?.textContent).not.toContain('sinon, le clôturer')
  })

  it('compte repris au solde d’ouverture saisi puis des lignes importées après son jour : le solde du tableau, à virer', async () => {
    await ajouter()
    const repris = await ajouterRepris('0')
    await importerReleveSurCompte('C2', repris.id, [{ date: '2026-05-10', libelle: 'VIR CHARGES', montant: 450 }])
    await chargerStore()
    await rendre()
    await demanderCloture('Ancien compte')
    expect(avertissement()?.querySelector('b')?.textContent).toBe(TITRE(450))
    expect(avertissement()?.textContent).toContain(`${SANS_BLOCAGE} ${VIRER}`)
  })
})

/**
 * Relecture du 06/12/2026 : sans solde d'ouverture saisi, le solde affiché ne reprend que les lignes de relevé importées,
 * pas le solde du compte avant le premier relevé ; le rappel de #912 n'est pas lancé pour ce compte (le panneau le dit :
 * « solde inconnu ici »). Réponses du référent métier du 07/12/2026, #959 · c3, choix C : la confirmation le dit, pour un
 * solde d'ouverture absent ou illisible, et dit comment avoir le vrai solde ; aucune consigne de virer ni de régulariser.
 */
const SANS_SOLDE_OUVERTURE =
  'Solde d’ouverture absent ou illisible\u00a0: le solde affiché ne reprend que les relevés importés. Saisir le solde d’ouverture ou vérifier qu’aucun relevé ne manque.'

describe('Confirmation « Clôturer le compte » d’un compte repris sans solde d’ouverture : le solde affiché n’est pas connu (#959 · c3, choix C)', () => {
  it('lignes importées au crédit : la phrase du solde d’ouverture absent, pas de consigne de virer le solde', async () => {
    await ajouter()
    const repris = await ajouterRepris(null)
    await importerReleveSurCompte('C2', repris.id, [{ date: '2026-05-10', libelle: 'VIR CHARGES', montant: 450 }])
    await chargerStore()
    await rendre()
    await demanderCloture('Ancien compte')
    expect(avertissement()?.querySelector('b')?.textContent).toBe(TITRE(450))
    expect(avertissement()?.textContent).toContain(`${SANS_BLOCAGE} ${SANS_SOLDE_OUVERTURE}`)
    expect(avertissement()?.textContent).not.toContain(RELEVES)
    expect(avertissement()?.textContent).not.toContain('avant de clôturer')
  })

  it('lignes importées au débit, compte qui tenait le fonds de travaux : même phrase, aucun découvert annoncé', async () => {
    await ajouter()
    const repris = await ajouterRepris(null, { tenaitFondsTravaux: true })
    await importerReleveSurCompte('C2', repris.id, [{ date: '2026-05-10', libelle: 'PRLV ASSURANCE', montant: -120.5 }])
    await chargerStore()
    await rendre()
    await demanderCloture('Ancien compte')
    expect(avertissement()?.querySelector('b')?.textContent).toBe(TITRE(-120.5))
    expect(avertissement()?.textContent).toContain(`${SANS_BLOCAGE} ${SANS_SOLDE_OUVERTURE}`)
    expect(avertissement()?.textContent).not.toContain('Régulariser le découvert')
    expect(avertissement()?.textContent).not.toContain('avant de clôturer')
  })

  it('solde d’ouverture illisible (montant enregistré sans date) : même phrase', async () => {
    await ajouter()
    const repris = await ajouterRepris('1000')
    // Écriture hors de l'écran : montant sans date, solde d'ouverture illisible (le panneau demande de le saisir de nouveau).
    await ajDb.banques.update(repris.id, { soldeOuvertureAu: null })
    await importerReleveSurCompte('C2', repris.id, [{ date: '2026-05-10', libelle: 'VIR CHARGES', montant: 450 }])
    await chargerStore()
    await rendre()
    await demanderCloture('Ancien compte')
    expect(avertissement()?.querySelector('b')?.textContent).toBe(TITRE(450))
    expect(avertissement()?.textContent).toContain(`${SANS_BLOCAGE} ${SANS_SOLDE_OUVERTURE}`)
    expect(avertissement()?.textContent).not.toContain('avant de clôturer')
  })

  it('sans ligne importée : aucun avertissement de solde, comme avant (limite connue, #959 · c5)', async () => {
    await ajouter()
    await ajouterRepris(null)
    await rendre()
    await demanderCloture('Ancien compte')
    expect(dialogue().textContent).toContain('Sans retour depuis cet écran.')
    expect(dialogue().querySelector('.alert')).toBeNull()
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
    expect(avertissement()?.querySelector('b')?.textContent).toBe(TITRE(1500))
    expect(avertissement()?.textContent).toContain(`${SANS_BLOCAGE} ${RELEVES}`)
    expect(avertissement()?.textContent).not.toContain('avant de clôturer')
  })
})

/** Espace sécable avant « : ; ! ? » » ou après « « » : un signe qui peut rester seul en bout de ligne. */
const SIGNE_SEUL = /[ \t\r\n][:;!?»]|«[ \t\r\n]/g
const signesSeuls = (texte: string | null | undefined) => (texte ?? '').match(SIGNE_SEUL) ?? []

/** Typographie de la confirmation ouverte : aucun signe seul possible, aucune apostrophe droite, aucune espace fine. */
function verifierTypographie() {
  const texte = dialogue().textContent
  expect(signesSeuls(texte)).toEqual([])
  expect(texte).not.toContain("'")
  expect(texte).not.toContain('\u202f')
}

/**
 * Réponses du référent métier du 07/12/2026, #959 · c4, propositions (2) et (3), validées :
 * (2) l'apostrophe de « s'il » était droite, celle de « qu’aucun » courbe : tout est mis en courbe ;
 * (3) sur un petit téléphone (320 px), un signe restait seul en bout de ligne (le « : » de « sans blocage : » commençait
 * une ligne, le guillemet ouvrant avant « Clôturé » finissait la ligne d'avant) : les signes doubles sont collés au mot
 * voisin par une espace insécable (U+00A0) ; et l'espace des milliers du titre « Solde du compte non nul » est bien
 * visible (U+00A0, et non l'espace fine U+202F), comme dans le rappel et les arrêtés.
 */
describe('Confirmation « Clôturer le compte » : apostrophes et signes (#959 · c4 (2) et (3))', () => {
  it('titre : espace des milliers bien visible, « : » collé au mot d’avant', async () => {
    await ajouter()
    await ajouterRepris('1500')
    await rendre()
    await demanderCloture('Ancien compte')
    expect(avertissement()?.querySelector('b')?.textContent).toBe('Solde du compte non nul\u00a0: 1\u00a0500,00\u00a0€')
  })

  it('« Clôturé » : guillemets collés au mot ; « sans blocage : » : signe collé au mot d’avant', async () => {
    await ajouter()
    await ajouterRepris('1500')
    await rendre()
    await demanderCloture('Ancien compte')
    expect(dialogue().textContent).toContain('Le compte reste dans la liste, marqué «\u00a0Clôturé\u00a0». Il ne compte plus dans les contrôles du mandat.')
    expect(avertissement()?.textContent).toContain(`${SANS_BLOCAGE} ${VIRER}`)
    verifierTypographie()
  })

  it('compte qui tenait le fonds de travaux : apostrophe courbe dans « s’il », « ; » collé au mot d’avant', async () => {
    await ajouter()
    await ajouterRepris('8000', { tenaitFondsTravaux: true })
    await rendre()
    await demanderCloture('Ancien compte')
    expect(avertissement()?.querySelector('b')?.textContent).toBe('Solde du compte non nul\u00a0: 8\u00a0000,00\u00a0€')
    expect(avertissement()?.textContent).toContain(`${SANS_BLOCAGE} ${VIRER_FONDS}`)
    verifierTypographie()
  })

  it('compte à découvert qui tenait le fonds de travaux : même typographie', async () => {
    await ajouter()
    await ajouterRepris('-120,50', { tenaitFondsTravaux: true })
    await rendre()
    await demanderCloture('Ancien compte')
    expect(avertissement()?.textContent).toContain(`${SANS_BLOCAGE} ${DECOUVERT_FONDS}`)
    verifierTypographie()
  })

  it('compte repris sans solde d’ouverture : « : » de la phrase collé au mot d’avant', async () => {
    await ajouter()
    const repris = await ajouterRepris(null)
    await importerReleveSurCompte('C2', repris.id, [{ date: '2026-05-10', libelle: 'VIR CHARGES', montant: 1450 }])
    await chargerStore()
    await rendre()
    await demanderCloture('Ancien compte')
    expect(avertissement()?.querySelector('b')?.textContent).toBe('Solde du compte non nul\u00a0: 1\u00a0450,00\u00a0€')
    expect(avertissement()?.textContent).toContain(`${SANS_BLOCAGE} ${SANS_SOLDE_OUVERTURE}`)
    verifierTypographie()
  })

  it('autre compte au solde non nul : même typographie, avec « Vérifier qu’aucun relevé ne manque »', async () => {
    await ajouter({ soldeOuverture: { montant: '1500', au: '2026-05-01' } })
    await rendre()
    await demanderCloture('Compte principal')
    expect(avertissement()?.textContent).toContain(`${SANS_BLOCAGE} ${RELEVES}`)
    verifierTypographie()
  })

  it('compte sans avertissement de solde : « Clôturé » entre guillemets collés, aucun signe seul', async () => {
    await ajouter()
    await ajouterRepris('0')
    await rendre()
    await demanderCloture('Ancien compte')
    expect(dialogue().querySelector('.alert')).toBeNull()
    verifierTypographie()
  })
})

/**
 * Mêmes gestes dans le formulaire actuel (DevisFactureFormBTP) et dans les sections de l'éditeur final : le document
 * enregistré tout seul après la saisie doit être le même, champ pour champ. Données fictives.
 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, screen } from '@testing-library/react'

vi.mock('@/lib/i18n/context', async (importOriginal) => {
  const reel = await importOriginal<typeof import('@/lib/i18n/context')>()
  return { ...reel, useTranslation: () => ({ t: reel.traducteurPour('fr'), locale: 'fr' }), useLocale: () => 'fr' }
})
vi.mock('@/lib/supabase', async () => (await import('../helpers/mocks-formulaires-devis')).supabaseNavigateur())
vi.mock('@/lib/document-sync', async () => (await import('../helpers/mocks-formulaires-devis')).synchroMuette())
vi.mock('@/lib/fetch-authentifie', async () => (await import('../helpers/mocks-formulaires-devis')).fetchAuthentifieVide())
vi.mock('sonner', async () => (await import('../helpers/mocks-formulaires-devis')).notifications())

import { brouillons, champ, champActuel, ecrire, FRANCAISE, ID, monter, montrerLAncien, PORTUGAISE, type Montage } from '../helpers/editeur-renseignements'

/** Un geste : l'étiquette dans le formulaire actuel (et son rang s'il y en a deux), celle de l'éditeur final, et la valeur. */
type Geste = readonly [actuel: string | [string, number], final: string, valeur: string, valeurFinale?: string]
type Clic = readonly [actuel: string | RegExp, final: string | RegExp]
interface Cas { nom: string; montage: Montage; clics?: Clic[]; gestes: Geste[] }

const PARTICULIER: Geste[] = [
  ['Titre / Objet', 'Titre', 'Ravalement'],
  ['Prénom', 'Prénom', 'Léa'], ['Nom *', 'Nom', 'Essai'], [['Email', 1], 'Email', 'lea@essai.test'], [['Téléphone', 1], 'Téléphone', '0600000000'],
  ['Numéro et rue', 'Adresse', '14 rue Test'], ['Étage', 'Étage', '2'], ['N° appartement', 'N° appartement', '5'],
  ['Code postal', 'Code postal', '13001'], ['Ville', 'Localité', 'Marseille'], ['Pays', 'Pays', 'Belgique'],
  ["Lieu d'intervention", "Lieu d'intervention", '9 place Test'], ['Bâtiment', 'Bâtiment', 'B'], [['Étage', 1], 'Étage du lieu', '6'],
  ['Espaces communs', 'Espaces communs', 'Hall'], ['Extérieur', 'Extérieur', 'Jardin'],
  ["Date d'émission", "Date d'émission", '2026-07-10'], ['Validité (jours)', 'Validité', '45', '2026-08-24'],
]
const ENTREPRISE: Geste[] = [
  ['Adresse siège social', 'Adresse siège social', '2 rue du Siège'], ['RCS / RM', 'RCS / RM', 'RCS 1'], ['N° TVA intra', 'N° TVA intracommunautaire', 'FR 1'],
  ['Code APE', 'Code APE / NAF', '4399C'], ['Capital social', 'Capital social', '5 000 €'],
  ["Type d'assurance", "Type d'assurance", 'both'], ["Nom de l'assureur", 'Assureur', 'Assureur Test'], ['N° de contrat', 'Police n°', 'P-1'],
  ['Couverture', 'Couverture', 'Europe'], ['Nom du médiateur', 'Nom du médiateur', 'Médiation Test'], ['Site web', 'Site web du médiateur', 'https://mediation.test'],
]
const DATES: Geste[] = [["Délai d'exécution", "Délai d'exécution", '6'], ['Début du chantier', 'Début du chantier', '2026-08-03']]
const LIGNE = [{ id: 1, description: 'Mur', qty: 1, unit: 'u', priceHT: 1000, tvaRate: 20, totalHT: 1000 }]
const FACTURE = { docType: 'facture', status: 'brouillon', docNumber: '', lines: LIGNE }

const CAS: Cas[] = [
  { nom: 'devis d’un particulier', montage: {}, gestes: [...PARTICULIER, ...ENTREPRISE, ...DATES] },
  { nom: 'devis d’une société portugaise', montage: { artisan: PORTUGAISE }, gestes: PARTICULIER },
  {
    nom: 'facture de situation d’un professionnel, en autoliquidation', montage: { genre: 'facture', ouvert: FACTURE },
    clics: [['Professionnel', 'Professionnel'], [/^Autoliquidation/, 'regime'], [/^Facture de situation/, /^Facture de situation/]],
    gestes: [
      [['Raison sociale', 1], 'Nom', 'SCI Exemple'], [['SIRET', 1], 'SIRET', '98765432100011'], ['Ordre de service', 'Ordre de service', 'OS-1'],
      ['N° de situation', 'N° de situation', '3'], ['Avancement', 'Avancement (%)', '42.5'],
      ['Référence marché', 'Référence marché principal', 'M-7'], ["Maître d'ouvrage final", "Maître d'ouvrage final (nom + adresse)", 'Mairie Test'],
    ],
  },
  {
    nom: 'facture d’acompte', montage: { genre: 'facture', ouvert: FACTURE }, clics: [[/^Acompte|^Facture d.acompte/, /^Facture d'acompte/]],
    gestes: [["N° d'acompte", "N° d'acompte", '1'], ['Sur (total)', 'Sur (total)', '3'], ['Pourcentage', 'Pourcentage', '30']],
  },
  {
    nom: 'avoir', montage: { genre: 'facture', ouvert: FACTURE }, clics: [[/^Avoir/, /^Avoir/]],
    gestes: [['Facture annulée', 'Facture annulée (référence)', 'FACT-2025-9'], ["Motif d'annulation", "Motif d'annulation", 'Erreur de quantité']],
  },
  { nom: 'devis passé en pro forma', montage: {}, clics: [['Facture proforma', /Facture pro forma/]], gestes: [['Prénom', 'Prénom', 'Léa'], ['Nom *', 'Nom', 'Essai']] },
]

beforeEach(() => {
  localStorage.clear()
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'], now: new Date('2026-07-01T10:00:00.000Z') })
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({ clients: [] })))
})
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals() })

const bouton = (nom: string | RegExp): HTMLElement => {
  const trouve = screen.getAllByRole('button').concat(screen.queryAllByRole('radio')).find(({ textContent }) => (typeof nom === 'string' ? textContent?.trim() === nom : nom.test(textContent?.trim() ?? '')))
  if (!trouve) throw new Error(`Bouton « ${String(nom)} » absent`)
  return trouve
}

/** Le document que l'écran vient d'enregistrer tout seul, sans son identifiant, son numéro de version ni l'heure. */
async function enregistre(): Promise<Record<string, unknown>> {
  await act(async () => { await vi.advanceTimersByTimeAsync(4000) })
  const [document] = brouillons()
  const { id: _id, savedAt: _savedAt, versionBrouillon: _version, ...reste } = document
  return reste
}

it.each(CAS)('$nom : même document enregistré', async ({ montage, clics = [], gestes }) => {
  montrerLAncien(montage)
  await act(async () => { await Promise.resolve() })
  for (const [actuel] of clics) fireEvent.click(bouton(actuel))
  for (const [actuel, , valeur] of gestes) {
    const [libelle, rang] = typeof actuel === 'string' ? [actuel, 0] : actuel
    ecrire(champActuel(libelle, rang), valeur)
  }
  const attendu = await enregistre()
  cleanup()
  localStorage.removeItem(`fixit_drafts_${ID}`)
  localStorage.clear()

  await monter(montage)
  for (const [, final] of clics) {
    if (final === 'regime') ecrire(champ('Régime de TVA du document'), 'autoliquidation_btp')
    else fireEvent.click(bouton(final))
  }
  if (gestes.some(([, final]) => final === "Lieu d'intervention")) fireEvent.click(screen.getByRole('checkbox', { name: /lieu d'intervention est différent/ }))
  for (const [, final, valeur, valeurFinale] of gestes) ecrire(champDuBonBloc(final), valeurFinale ?? valeur)
  const obtenu = await enregistre()

  expect(Object.keys(attendu).length).toBeGreaterThan(20)
  expect(obtenu).toEqual(attendu)
  expect(obtenu.companyName).toBe((montage.artisan ?? FRANCAISE).company_name)
})

/** Téléphone, e-mail et numéro fiscal existent aussi dans « Entreprise » : ces gestes visent ceux du client. */
function champDuBonBloc(libelle: string): HTMLElement {
  if (!['Email', 'Téléphone', 'SIRET', 'NIF'].includes(libelle)) return champ(libelle)
  const client = document.querySelector<HTMLElement>('[data-sec="client"]')!
  const etiquette = [...client.querySelectorAll('label')].find(({ textContent }) => textContent?.replaceAll('*', '').trim() === libelle)!
  return etiquette.parentElement!.querySelector<HTMLElement>('input')!
}

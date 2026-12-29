/**
 * Éditeur final de devis et de factures (components/dashboard/final/editeur/sections) : type, objet, entreprise, assurance,
 * client et dates, montés sur la vraie logique de l'éditeur. La lecture d'un document émis et la comparaison avec le
 * formulaire actuel sont dans les deux autres fichiers. Données fictives.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, screen, within } from '@testing-library/react'

const ecran = vi.hoisted(() => ({ locale: 'fr' as 'fr' | 'pt', chantiers: [] as Array<Record<string, unknown>>, anime: [] as unknown[] }))
vi.mock('@/lib/i18n/context', async (importOriginal) => {
  const reel = await importOriginal<typeof import('@/lib/i18n/context')>()
  return { ...reel, useTranslation: () => ({ t: reel.traducteurPour(ecran.locale), locale: ecran.locale }), useLocale: () => ecran.locale }
})
vi.mock('@/lib/supabase', async () => (await import('../helpers/mocks-formulaires-devis')).supabaseNavigateur())
vi.mock('@/lib/document-sync', async () => (await import('../helpers/mocks-formulaires-devis')).synchroMuette())
vi.mock('@/lib/fetch-authentifie', async () => (await import('../helpers/mocks-formulaires-devis')).fetchAuthentifieVide())
vi.mock('sonner', async () => (await import('../helpers/mocks-formulaires-devis')).notifications())
vi.mock('@/lib/hooks/use-btp-data', () => ({
  signalerChargementImpossible: vi.fn(), useBTPData: () => ({ items: ecran.chantiers, loading: false, error: null, refresh: vi.fn() }),
}))
vi.mock('@/components/dashboard/final/commun/mouvement', async (importOriginal) => ({
  ...await importOriginal<object>(), animer: (...appel: unknown[]) => { ecran.anime.push(appel[2]); return null },
}))

import { clientsDesDocuments } from '@/components/dashboard/final/editeur/sections/clientsConnus'
import { VITFIX_SOCIETE_PROFIL_ID } from '@/lib/pdf/modeles-societes'
import { fetchAuthentifie } from '@/lib/fetch-authentifie'
import type { SavedDocument } from '@/lib/types'
import { ferme, paroles, propre } from '../helpers/ecran-final'
import { absent, banc, champ, champsDe, ecrire, FRANCAISE, ID, laisserLire, monter, PORTUGAISE, section } from '../helpers/editeur-renseignements'

const FACTURES = [
  { id: 'f1', docType: 'facture', docNumber: 'FACT-2026-001', status: 'envoye', clientName: 'SCI Exemple', docDate: '2026-05-02', lines: [{ description: 'Mur', totalHT: 1000, qty: 1, priceHT: 1000, tvaRate: 20 }] },
  { id: 'f2', docType: 'facture', docNumber: 'FACT-2026-002', status: 'paid', clientName: 'Zoé Exemple', docDate: '2026-06-02', lines: [{ description: 'Toit', totalHT: 500, qty: 1, priceHT: 500, tvaRate: 20 }] },
  { id: 'f3', docType: 'facture', docNumber: '', status: 'brouillon', clientName: 'Brouillon Exemple', docDate: '2026-06-03' },
  { id: 'f4', docType: 'facture', factureSubType: 'avoir', docNumber: 'AV-2026-001', status: 'envoye', clientName: 'SCI Exemple', docDate: '2026-06-04' },
  { id: 'f5', docType: 'facture', docNumber: 'FACT-2026-003', status: 'annule', clientName: 'SCI Exemple', docDate: '2026-06-05' },
  { id: 'f6', docType: 'facture', docNumber: 'FACT-2026-009', status: 'brouillon', clientName: 'SCI Exemple', docDate: '2026-06-05' },
  { id: 'd1', docType: 'devis', docNumber: 'DEV-2026-001', status: 'envoye', clientName: 'SCI Exemple', docDate: '2026-06-06' },
]
const FICHES = [
  { id: 'm1', name: 'SCI Exemple', type: 'syndic', email: 'sci@exemple.test', siret: '98765432100011', street: '4 rue Haute', postalCode: '69001', city: 'Lyon', country: 'France', interventionAddresses: [{ id: 'l1', label: 'Hall', address: '5 rue Basse, 69001 Lyon' }] },
  { id: 'm2', name: 'Zoé Exemple', type: 'particulier', firstName: 'Zoé', lastName: 'Exemple', mainAddress: '8 rue du Port, 13002 Marseille' },
]
const garderLesFiches = () => localStorage.setItem(`fixit_manual_clients_${ID}`, JSON.stringify(FICHES))
const cliquer = (nom: string | RegExp, role = 'button') => fireEvent.click(screen.getByRole(role, { name: nom }))
const options = (libelle: string) => within(champ(libelle)).getAllByRole('option').map((option) => propre(option.textContent))

beforeEach(() => {
  localStorage.clear()
  vi.clearAllMocks()
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'], now: new Date('2026-07-01T10:00:00.000Z') })
  Object.assign(ecran, { locale: 'fr', chantiers: [], anime: [] })
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({ clients: [] })))
})
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals() })

describe('type du document', () => {
  it('un compte qui ne modifie pas les factures n’en crée pas depuis un devis', async () => {
    await monter({ droits: ferme({ modules: ['factures'] }) })
    const proForma = screen.getByRole('button', { name: /Facture pro forma/ })
    expect(proForma).toBeDisabled()
    expect(proForma).toHaveAttribute('title', 'Votre compte ne peut pas créer de facture.')
    cleanup()
    await monter({ genre: 'facture', droits: ferme({ modules: ['devis'] }) })
    expect(screen.queryByRole('button', { name: 'Faire plutôt un devis' })).toBeNull()
  })

  it('devis : passer en facture pro forma change de document, et le devis se retrouve', async () => {
    await monter()
    const devis = banc.ed.docId
    expect(screen.getByRole('group', { name: 'Type de document' })).toBeInTheDocument()
    expect(screen.queryByRole('radiogroup', { name: 'Type de facture' })).toBeNull()
    cliquer(/Facture pro forma/)
    expect(banc.ed).toMatchObject({ docType: 'facture', factureSubType: 'standard' })
    expect(banc.ed.docId).not.toBe(devis)
    expect(screen.getByRole('button', { name: /Facture pro forma/ })).toHaveAttribute('aria-pressed', 'true')
    cliquer(/Prix proposé/)
    expect(banc.ed).toMatchObject({ docType: 'devis', docId: devis })
  })

  it('document déjà numéroté : l’autre type est grisé, avec sa raison', async () => {
    await monter({ ouvert: { id: 'x', docType: 'devis', docNumber: 'DEV-2026-009', status: 'brouillon' } })
    const proForma = screen.getByRole('button', { name: /Facture pro forma/ })
    expect(proForma).toBeDisabled()
    expect(proForma).toHaveAttribute('title', expect.stringContaining('son type ne change plus'))
    fireEvent.click(proForma)
    expect(banc.ed.docType).toBe('devis')
  })

  it('facture : quatre types, un seul choisi, et le retour possible au devis', async () => {
    await monter({ genre: 'facture' })
    expect(screen.queryByRole('group', { name: 'Type de document' })).toBeNull()
    expect(screen.getAllByRole('radio').slice(0, 4).map((r) => [propre(r.textContent), r.getAttribute('aria-checked')])).toEqual([
      ['Facture normaleTravaux ou prestation terminés', 'true'], ["Facture d'acompteAvance avant les travaux", 'false'],
      ['Facture de situationAvancement du chantier en cours', 'false'], ['AvoirAnnule ou corrige une facture', 'false'],
    ])
    cliquer('Faire plutôt un devis')
    expect(banc.ed.docType).toBe('devis')
    expect(screen.getByRole('group', { name: 'Type de document' })).toBeInTheDocument()
  })

  it('situation : rang, avancement et sa barre, jamais au-delà de la largeur', async () => {
    const { container } = await monter({ genre: 'facture' })
    cliquer(/Facture de situation/, 'radio')
    ecrire(champ('N° de situation'), '3')
    ecrire(champ('Avancement (%)'), '42.5')
    expect(banc.ed).toMatchObject({ situationNumber: 3, situationAvancement: 42.5 })
    const barre = container.querySelector<HTMLElement>('.oc-av i')!
    expect(barre.style.width).toBe('42.5%')
    ecrire(champ('Avancement (%)'), '300')
    expect(barre.style.width).toBe('100%')
    expect(champ('Avancement (%)')).toHaveAttribute('aria-invalid', 'true')
    ecrire(champ('Avancement (%)'), '')
    expect(banc.ed.situationAvancement).toBeUndefined()
    expect(champ('Avancement (%)')).not.toHaveAttribute('aria-invalid')
  })

  it('acompte : 50 % d’office, et changer la part repart des lignes entières', async () => {
    await monter({ genre: 'facture', ouvert: { docType: 'facture', status: 'brouillon', docNumber: '', lines: [{ id: 1, description: 'Mur', qty: 1, unit: 'u', priceHT: 1000, tvaRate: 20, totalHT: 1000 }] } })
    cliquer(/Facture d'acompte/, 'radio')
    expect(champ('Pourcentage')).toHaveValue(50)
    expect(banc.ed.lines[0].priceHT).toBe(500)
    ecrire(champ('Pourcentage'), '30')
    ecrire(champ("N° d'acompte"), '1')
    ecrire(champ('Sur (total)'), '3')
    expect(banc.ed).toMatchObject({ acomptePourcentage: 30, acompteOrdre: 1, acompteTotal: 3 })
    expect(banc.ed.lines[0].priceHT).toBe(300)
    cliquer(/Facture normale/, 'radio')
    expect(banc.ed.lines[0].priceHT).toBe(1000)
  })

  it('avoir : la facture se choisit parmi celles émises, ou se tape', async () => {
    await monter({ genre: 'facture', documents: FACTURES })
    cliquer(/^Avoir/, 'radio')
    expect(options('Facture annulée (référence)')).toEqual([
      'Choisir la facture…', 'FACT-2026-002 · Zoé Exemple · 600 €', 'FACT-2026-001 · SCI Exemple · 1 200 €', 'Saisir un autre numéro…',
    ])
    ecrire(champ('Facture annulée (référence)'), 'FACT-2026-001')
    expect(banc.ed.parentInvoiceNumber).toBe('FACT-2026-001')
    expect(absent('Numéro de la facture')).toBe(true)
    ecrire(champ('Facture annulée (référence)'), '__autre__')
    expect(banc.ed.parentInvoiceNumber).toBe('')
    ecrire(champ('Numéro de la facture'), 'FACT-2025-9')
    expect(banc.ed.parentInvoiceNumber).toBe('FACT-2025-9')
    expect(screen.getByRole('radio', { name: /^Avoir/ }).title).toContain('AVOIR sur facture FACT-2025-9')
    // Taper un numéro de la liste ne retire pas le champ sous les doigts.
    ecrire(champ('Numéro de la facture'), 'FACT-2026-001')
    expect(champ('Numéro de la facture')).toHaveValue('FACT-2026-001')
    ecrire(champ("Motif d'annulation"), 'Erreur de quantité')
    expect(banc.ed.avoirMotif).toBe('Erreur de quantité')
  })

  it('avoir d’une facture absente de la liste : son champ reste ouvert même quand la frappe passe par un numéro connu', async () => {
    const ouvert = { docType: 'facture', factureSubType: 'avoir', status: 'brouillon', docNumber: '', parentInvoiceNumber: 'FACT-2026-0015' }
    await monter({ genre: 'facture', documents: FACTURES, ouvert })
    ecrire(champ('Numéro de la facture'), 'FACT-2026-001')
    expect(champ('Numéro de la facture')).toHaveValue('FACT-2026-001')
  })

  it('avoir sans aucune facture émise : le numéro se tape', async () => {
    await monter({ genre: 'facture' })
    cliquer(/^Avoir/, 'radio')
    ecrire(champ('Facture annulée (référence)'), 'FACT-2025-9')
    expect(banc.ed.parentInvoiceNumber).toBe('FACT-2025-9')
  })
})

describe('objet', () => {
  const CHANTIERS = [
    { id: 'c1', titre: 'Façade', client: 'SCI Exemple', statut: 'En cours', created_at: '2026-01-01' },
    { id: 'c2', titre: 'Toit', client: 'SCI Exemple', statut: 'Annulé', created_at: '2026-02-01' },
  ]

  it('titre et chantier ; « Aucun » choisi à la main est noté comme un choix', async () => {
    ecran.chantiers = CHANTIERS
    await monter({ ouvert: { docType: 'devis', status: 'brouillon', docNumber: '', chantierId: 'c1' } })
    ecrire(champ('Titre'), 'Ravalement')
    expect(banc.ed.docTitle).toBe('Ravalement')
    expect(options('Chantier associé')).toEqual(['Aucun', 'CH-001 · Façade', 'CH-002 · Toit'])
    expect(champ('Chantier associé')).toHaveValue('c1')
    expect(banc.ed.chantierChoisiRef.current).toBe(false)
    ecrire(champ('Chantier associé'), '')
    expect(banc.ed.chantierId).toBe('')
    expect(banc.ed.chantierChoisiRef.current).toBe(true)
  })

  it('chantier relié que ce compte ne voit pas : dit tel quel, jamais « Aucun »', async () => {
    await monter({ ouvert: { docType: 'devis', status: 'brouillon', docNumber: '', chantierId: 'ailleurs' } })
    expect((champ('Chantier associé') as unknown as HTMLSelectElement).selectedOptions[0].textContent).toBe('Chantier non affiché')
  })

  it('import d’un rendez-vous confirmé : client, lieu et ligne', async () => {
    await monter({ bookings: [
      { id: 'b1', status: 'confirmed', booking_date: '2026-06-20', client_name: 'Léa Essai', address: '3 rue Neuve', services: { name: 'Peinture' }, price_ttc: 120 },
      { id: 'b2', status: 'pending', booking_date: '2026-06-21', client_name: 'Autre' },
      { id: 'b3', status: 'confirmed', booking_date: '2026-06-24', client_name: 'Noé Essai', services: { name: 'Enduit' } },
    ] })
    expect(options('Import rapide depuis une intervention')).toEqual(['Choisir un rendez-vous…', '24/06/2026 · Enduit · Noé Essai', '20/06/2026 · Peinture · Léa Essai'])
    ecrire(champ('Import rapide depuis une intervention'), 'b1')
    expect(banc.ed).toMatchObject({ clientName: 'Léa Essai', interventionAddress: '3 rue Neuve' })
    expect(banc.ed.lines.map((l) => l.description)).toContain('Peinture')
    // Le nom arrive d'un seul tenant : il se voit, et la case du lieu se coche.
    expect(champ('Nom')).toHaveValue('Léa Essai')
    expect(screen.getByRole('checkbox', { name: /lieu d'intervention est différent/ })).toBeChecked()
  })
})

describe('entreprise et assurance', () => {
  it('repliées, avec leur résumé ; se déplient à la souris et au clavier, avec leur animation', async () => {
    await monter({ ouvert: { docType: 'devis', status: 'brouillon', docNumber: '', insuranceName: 'Assureur Test', insuranceNumber: 'P-1' } })
    const entreprise = screen.getByRole('button', { name: /BATIR TEST/ })
    expect(propre(entreprise.querySelector('.oc-dr')?.textContent)).toBe('BATIR TEST · 123 456 789 00012 · TVA normale')
    expect(propre(screen.getByRole('button', { name: /Assureur Test/ }).querySelector('.oc-dr')?.textContent)).toBe('Assureur Test · P-1')
    expect(entreprise).toHaveAttribute('aria-expanded', 'false')
    expect(ecran.anime).toEqual([])
    fireEvent.click(entreprise)
    expect(entreprise).toHaveAttribute('aria-expanded', 'true')
    expect(entreprise.closest('section')).not.toHaveClass('fechada')
    expect(ecran.anime).toEqual([{ duration: 260 }])
    fireEvent.keyDown(entreprise, { key: 'Enter' })
    expect(entreprise.closest('section')).toHaveClass('fechada')
    fireEvent.keyDown(entreprise, { key: ' ' })
    fireEvent.keyDown(entreprise, { key: ' ', repeat: true })
    expect(entreprise).toHaveAttribute('aria-expanded', 'true')
    fireEvent.keyDown(entreprise, { key: 'a' })
    expect(entreprise).toHaveAttribute('aria-expanded', 'true')
  })

  it('identité verrouillée, mentions modifiables', async () => {
    await monter()
    for (const nom of ['Désignation', 'SIRET', 'Statut juridique']) expect(champ(nom)).toHaveAttribute('readonly')
    expect(champ('SIRET')).toHaveValue('123 456 789 00012')
    const saisies: Array<[string, keyof typeof banc.ed]> = [
      ['Adresse siège social', 'companyAddress'], ['RCS / RM', 'companyRCS'], ['N° TVA intracommunautaire', 'tvaNumber'], ['Téléphone', 'companyPhone'],
      ['Email', 'companyEmail'], ['Code APE / NAF', 'companyAPE'], ['Capital social', 'companyCapital'],
    ]
    for (const [libelle, cle] of saisies) {
      ecrire(section("INFORMATIONS DE L'ENTREPRISE").getByLabelText((t) => (propre(t) ?? '').replace(/ \*$/, '') === libelle), `valeur ${libelle}`)
      expect(banc.ed[cle]).toBe(`valeur ${libelle}`)
    }
  })

  it('autoliquidation : explication, références de la sous-traitance, et ce qui manque', async () => {
    await monter()
    expect(absent('Référence marché principal')).toBe(true)
    ecrire(champ('Régime de TVA du document'), 'autoliquidation_btp')
    expect(banc.ed.regimeTva).toBe('autoliquidation_btp')
    expect(screen.getByText(/article 283, 2 nonies du CGI/)).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent(/•/)
    ecrire(champ('Référence marché principal'), 'M-7')
    ecrire(champ("Maître d'ouvrage final (nom + adresse)"), 'Mairie Test')
    expect(banc.ed).toMatchObject({ marchePrincipalRef: 'M-7', maitreOuvrageFinal: 'Mairie Test' })
  })

  it('document en franchise : son régime se lit, il ne devient pas « TVA normale »', async () => {
    await monter({ ouvert: { docType: 'devis', status: 'brouillon', docNumber: '', regimeTva: 'franchise_293b' } })
    expect(champ('Régime de TVA du document')).toHaveValue('franchise_293b')
    expect(options('Régime de TVA du document')).toEqual(['TVA normale', 'Autoliquidation (construction)', 'Franchise de TVA'])
  })

  it('assureur, police, couverture, type et médiateur', async () => {
    await monter()
    const saisies: Array<[string, string, string]> = [
      ['Assureur', 'insuranceName', 'Assureur Test'], ['Police n°', 'insuranceNumber', 'P-2'], ['Couverture', 'insuranceCoverage', 'Europe'],
      ["Type d'assurance", 'insuranceType', 'both'], ['Nom du médiateur', 'mediatorName', 'Médiation Test'], ['Site web du médiateur', 'mediatorUrl', 'https://mediation.test'],
    ]
    for (const [libelle, cle, valeur] of saisies) {
      ecrire(champ(libelle), valeur)
      expect((banc.ed as unknown as Record<string, unknown>)[cle]).toBe(valeur)
    }
  })
})

describe('phrases du formulaire actuel que la maquette n’a pas', () => {
  it('au survol et à la voix : elles ne déplacent aucune section', async () => {
    const { container } = await monter()
    expect(container.textContent).not.toMatch(/Pré-remplit automatiquement|CONFORMITÉ LÉGALE FRANÇAISE|rétractation|À convenir/)
    expect(champ('Import rapide depuis une intervention')).toHaveAccessibleDescription(/^Pré-remplit automatiquement vos infos/)
    expect(champ('Début du chantier')).toHaveAttribute('title', 'optionnel — si vide : « À convenir » sur le PDF')
  })

  it('avoir : sa règle est dans sa carte, avec la facture citée ; les limites du motif, dans son champ', async () => {
    const { container } = await monter({ genre: 'facture', ouvert: { docType: 'facture', factureSubType: 'avoir', status: 'brouillon', docNumber: '', parentInvoiceNumber: 'FACT-9' } })
    expect(container.textContent).not.toContain('Mode AVOIR')
    const carte = screen.getByRole('radio', { name: /^Avoir/ })
    expect(carte.title).toContain('prix unitaires négatifs sont autorisés')
    expect(carte.title).toContain('AVOIR sur facture FACT-9')
    expect(champ("Motif d'annulation")).toHaveAttribute('title', '5–500 chars, preuve fiscale L123-22')
  })

  it('champs gardés sous « lieu différent » : espacés de la case, sans décaler les champs du lieu', async () => {
    const { container } = await monter()
    const grille = () => container.querySelector('.oc-chk + .oc-g2')
    expect(grille()).toHaveClass('ft-sub')
    fireEvent.click(screen.getByRole('checkbox', { name: /lieu d'intervention est différent/ }))
    expect(grille()).not.toHaveClass('ft-sub')
  })
})

describe('client', () => {
  it('particulier : prénom et nom composent le nom du document, tout vider le vide aussi', async () => {
    await monter()
    expect(section('INFORMATIONS DU CLIENT').queryByLabelText(/^SIRET/)).toBeNull()
    ecrire(champ('Prénom'), 'Léa')
    ecrire(champ('Nom'), 'Essai')
    expect(banc.ed.clientName).toBe('Léa Essai')
    ecrire(champ('Prénom'), '')
    ecrire(champ('Nom'), '')
    expect(banc.ed.clientName).toBe('')
    expect(champ('Nom')).toHaveValue('')
  })

  it('nom reçu d’un seul tenant : écrire le prénom ne le fait pas disparaître', async () => {
    await monter({ ouvert: { docType: 'devis', status: 'brouillon', docNumber: '', clientName: 'Famille Essai' } })
    expect(champ('Nom')).toHaveValue('Famille Essai')
    ecrire(champ('Prénom'), 'Léa')
    expect(banc.ed.clientName).toBe('Léa Famille Essai')
  })

  it('professionnel : nom et numéro fiscal ; redevenu particulier, le numéro est effacé', async () => {
    await monter()
    cliquer('Professionnel', 'radio')
    const client = section('INFORMATIONS DU CLIENT')
    ecrire(client.getByLabelText(/^SIRET/), '98765432100011')
    ecrire(champ('Nom'), 'SCI Exemple')
    expect(banc.ed).toMatchObject({ clientType: 'professionnel', clientSiret: '98765432100011', clientName: 'SCI Exemple' })
    cliquer('Particulier', 'radio')
    expect(banc.ed).toMatchObject({ clientType: 'particulier', clientSiret: '' })
    expect(client.queryByLabelText(/^SIRET/)).toBeNull()
  })

  it('adresse détaillée et pays composent l’adresse du document', async () => {
    await monter()
    ecrire(champ('Adresse'), '14 rue Test')
    ecrire(champ('Code postal'), '1000')
    ecrire(champ('Localité'), 'Genève')
    ecrire(champ('Pays'), 'Suisse')
    ecrire(champ('Étage'), '2')
    ecrire(champ('N° appartement'), '5')
    expect(banc.ed.clientAddress).toBe('14 rue Test, Étage 2 Apt 5, 1000 Genève, Suisse')
  })

  it('adresse enregistrée sur une ligne : elle se dit sous le champ, tant que rien n’est détaillé', async () => {
    await monter({ ouvert: { id: 'a', docType: 'devis', status: 'brouillon', docNumber: 'DEV-2026-004', clientName: 'X', clientAddress: 'Portugal' } })
    expect(screen.getByText('Sur le document : Portugal')).toBeInTheDocument()
    ecrire(champ('Localité'), 'Porto')
    expect(screen.queryByText('Sur le document : Portugal')).toBeNull()
  })

  it('clients récents : quatre au plus, sans doublon ; en choisir un prend sa fiche de la base', async () => {
    garderLesFiches()
    const documents = [...FACTURES, ...['A', 'B', 'C'].map((nom, i) => ({ id: nom, docType: 'devis', status: 'envoye', docNumber: `DEV-${i}`, clientName: `Client ${nom}`, docDate: `2026-05-1${i}` }))]
    await monter({ documents })
    const recents = section('INFORMATIONS DU CLIENT').getAllByRole('button').map((b) => b.title)
    expect(recents).toEqual(['SCI Exemple', 'Brouillon Exemple', 'Zoé Exemple', 'Client C'])
    cliquer('SCI Exemple')
    expect(banc.ed).toMatchObject({ clientName: 'SCI Exemple', clientType: 'professionnel', clientEmail: 'sci@exemple.test', clientAddress: '4 rue Haute, 69001 Lyon' })
    expect(champ('Client')).toHaveValue('m1')
  })

  it('client hors de la base : ses coordonnées sont celles de son dernier document, jamais du document ouvert', () => {
    const doc = (id: string, clientCity: string, docDate: string) => ({ id, docType: 'devis', docNumber: id, clientName: 'Nouveau Exemple', clientCity, docDate })
    const documents = [doc('ancien', 'Lyon', '2026-01-01'), doc('dernier', 'Nice', '2026-03-01'), doc('ouvert', 'Brest', '2026-04-01')] as unknown as SavedDocument[]
    expect(clientsDesDocuments(documents, [], 'ouvert').map(({ name, city }) => [name, city])).toEqual([['Nouveau Exemple', 'Nice']])
  })

  it('client connu : sa carte, avec ses chantiers non annulés et son chiffre d’affaires hors taxes', async () => {
    garderLesFiches()
    ecran.chantiers = [
      { id: 'c1', titre: 'Façade', client: 'SCI Exemple', statut: 'En cours' }, { id: 'c2', titre: 'Toit', client: 'sci exemple ', statut: 'Annulé' },
    ]
    const { container } = await monter({ documents: FACTURES, ouvert: { docType: 'devis', status: 'brouillon', docNumber: '', clientName: 'SCI Exemple' } })
    expect(propre(container.querySelector('.oc-clf .c2')?.textContent)).toBe('SCI ExempleSyndic de copropriété · Lyon')
    expect([...container.querySelectorAll('.oc-clf dl > div')].map((d) => propre(d.textContent))).toEqual(['Chantiers1', 'CA cumulé1 000 €'])
    expect(container.querySelector('.oc-rap')).toBeNull()
  })

  it('compte sans les chantiers ni les factures : la carte ne montre pas de faux totaux', async () => {
    const { container } = await monter({ documents: FACTURES, droits: ferme({ modules: ['chantiers', 'factures'] }), ouvert: { docType: 'devis', status: 'brouillon', docNumber: '', clientName: 'SCI Exemple' } })
    expect(container.querySelector('.oc-clf')).not.toBeNull()
    expect(container.querySelectorAll('.oc-clf dl > div')).toHaveLength(0)
  })

  it('compte à qui l’écran Clients est fermé : la base ne se lit pas d’office', async () => {
    await monter({ droits: ferme({ ecrans: ['clients'] }) })
    expect(vi.mocked(fetch).mock.calls.filter(([url]) => String(url).includes('artisan-clients'))).toHaveLength(0)
  })

  it('« Nouveau client » vide tout ce que le client choisi avait rempli', async () => {
    garderLesFiches()
    await monter()
    ecrire(champ('Client'), 'm1')
    expect(banc.ed.clientSiret).toBe('98765432100011')
    ecrire(champ('Client'), '')
    expect(banc.ed).toMatchObject({ clientName: '', clientEmail: '', clientSiret: '', clientAddress: '', clientType: 'particulier' })
  })

  it('fenêtre de la base : recherche, choix, puis lieux enregistrés', async () => {
    garderLesFiches()
    vi.mocked(fetchAuthentifie).mockResolvedValue(Response.json({ clients: [{ id: 's1', name: 'Client Serveur', phone: '0600000000' }] }))
    await monter()
    ecrire(champ('Client'), '__base__')
    const fenetre = within(screen.getByRole('dialog', { name: 'Importer depuis la base client' }))
    expect(fenetre.getByText('Chargement…')).toBeInTheDocument()
    await act(async () => { await vi.advanceTimersByTimeAsync(10) })
    expect(fenetre.getAllByRole('button').slice(1).map((b) => propre(b.textContent))).toEqual(['Client Serveur0600000000', 'SCI Exemplesci@exemple.test · 98765432100011', 'Zoé Exemple—'])
    ecrire(fenetre.getByRole('searchbox'), 'introuvable')
    expect(fenetre.getByText('Aucun résultat.')).toBeInTheDocument()
    ecrire(fenetre.getByRole('searchbox'), '987654')
    fireEvent.click(fenetre.getByRole('button', { name: /SCI Exemple/ }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(banc.ed.clientName).toBe('SCI Exemple')
    // Lieu : celui de la fiche, ou un autre.
    cliquer(/lieu d'intervention est différent/, 'checkbox')
    expect(options("Lieu d'intervention")).toEqual(['-- Sélectionner un lieu enregistré --', 'Hall · 5 rue Basse, 69001 Lyon', 'Saisir un autre lieu…'])
    ecrire(champ("Lieu d'intervention"), '5 rue Basse, 69001 Lyon')
    expect(banc.ed.interventionAddress).toBe('5 rue Basse, 69001 Lyon')
    expect(absent('Saisir un autre lieu…')).toBe(true)
    ecrire(champ("Lieu d'intervention"), '__custom__')
    expect(banc.ed.interventionAddress).toBe('')
    ecrire(champ('Saisir un autre lieu…'), '9 place Test')
    expect(banc.ed.interventionAddress).toBe('9 place Test')
  })

  it('base vide : la fenêtre dit où créer un client', async () => {
    vi.mocked(fetchAuthentifie).mockResolvedValue(Response.json({ clients: [] }))
    await monter()
    ecrire(champ('Client'), '__base__')
    await act(async () => { await vi.advanceTimersByTimeAsync(10) })
    expect(screen.getByText("Aucun client trouvé. Créez vos clients depuis l'onglet Clients.")).toBeInTheDocument()
    cliquer('Fermer')
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('lieu décoché : retiré du document, rendu si on recoche, mais pas à un autre client', async () => {
    await monter({ ouvert: { docType: 'devis', status: 'brouillon', docNumber: '', clientName: 'Un', interventionAddress: '3 rue Neuve', interventionBatiment: 'B' } })
    const caseDuLieu = screen.getByRole('checkbox', { name: /lieu d'intervention est différent/ })
    expect(caseDuLieu).toBeChecked()
    fireEvent.click(caseDuLieu)
    expect(banc.ed).toMatchObject({ interventionAddress: '', interventionBatiment: '' })
    expect(absent("Lieu d'intervention")).toBe(true)
    fireEvent.click(caseDuLieu)
    expect(banc.ed).toMatchObject({ interventionAddress: '3 rue Neuve', interventionBatiment: 'B' })
    fireEvent.click(caseDuLieu)
    ecrire(champ('Nom'), 'Deux')
    fireEvent.click(caseDuLieu)
    expect(caseDuLieu).toBeChecked()
    expect(banc.ed.interventionAddress).toBe('')
    for (const [libelle, cle] of [['Étage du lieu', 'interventionEtage'], ['Espaces communs', 'interventionEspacesCommuns'], ['Extérieur', 'interventionExterieur']] as const) {
      ecrire(champ(libelle), 'x')
      expect(banc.ed[cle]).toBe('x')
    }
  })

  it('ordre de service : professionnel et facture seulement', async () => {
    await monter({ genre: 'facture' })
    expect(absent('Ordre de service')).toBe(true)
    cliquer('Professionnel', 'radio')
    ecrire(champ('Ordre de service'), 'OS-1')
    expect(banc.ed.ordreDeService).toBe('OS-1')
  })
})

describe('dates', () => {
  it('validité : l’écran montre une date, le document garde des jours', async () => {
    await monter()
    expect(champ("Date d'émission")).toHaveValue('2026-07-01')
    expect(champ('Validité')).toHaveValue('2026-07-31')
    expect(champ('Validité').title).toMatch(/^30\sjours$/)
    ecrire(champ('Validité'), '2026-09-29')
    expect(banc.ed.docValidity).toBe(90)
    // Une année à moitié tapée, ou une date passée, ne change rien ; à la sortie du champ, la vraie date revient.
    ecrire(champ('Validité'), '0002-09-29')
    expect(banc.ed.docValidity).toBe(90)
    expect(champ('Validité')).toHaveAttribute('aria-invalid', 'true')
    fireEvent.blur(champ('Validité'))
    expect(champ('Validité')).toHaveValue('2026-09-29')
    // La date d'émission change : la validité garde sa durée.
    ecrire(champ("Date d'émission"), '2026-07-11')
    expect(banc.ed.docValidity).toBe(90)
    expect(champ('Validité')).toHaveValue('2026-10-09')
  })

  it('délai et son unité, début du chantier', async () => {
    await monter()
    ecrire(champ("Délai d'exécution"), '6')
    ecrire(champ('Unité du délai'), 'semaines')
    ecrire(champ('Début du chantier'), '2026-08-03')
    expect(banc.ed).toMatchObject({ executionDelayDays: 6, executionDelayType: 'semaines', prestationDate: '2026-08-03' })
    ecrire(champ("Délai d'exécution"), '')
    expect(banc.ed.executionDelayDays).toBe(0)
    expect(champ("Délai d'exécution")).toHaveValue(null)
  })

  it('facture : échéance calculée du délai de paiement, sans choix ici', async () => {
    await monter({ genre: 'facture' })
    act(() => banc.ed.setPaymentDelay('45 jours fin de mois'))
    expect(champ('Échéance')).toHaveValue('2026-08-31')
    expect(champ('Échéance')).toHaveAttribute('readonly')
    act(() => banc.ed.setPaymentDelay('à convenir'))
    expect(champ('Échéance')).toHaveValue('à convenir')
    expect(absent('Validité')).toBe(true)
    expect(absent('Date de la prestation')).toBe(false)
  })
})

describe('langue de l’écran et pays de la société', () => {
  const FRANCAIS = /\b(devis|facture|client|chantier|adresse|assureur|médiateur|entreprise|jours|aucun|saisir|société|lieu)\b/i

  it.each(['devis', 'facture'] as const)('%s en portugais : aucun mot français', async (genre) => {
    ecran.locale = 'pt'
    const { container } = await monter({ artisan: PORTUGAISE, genre, documents: FACTURES })
    ecrire(champ('Regime de IVA do documento'), 'autoliquidation_btp')
    if (genre === 'facture') cliquer(/Nota de crédito/, 'radio')
    expect(paroles(container).filter((texte) => FRANCAIS.test(texte) && !/Exemple/.test(texte))).toEqual([])
  })

  it('société portugaise lue en français : son numéro est un NIF, aucune loi française', async () => {
    const { container } = await monter({ artisan: PORTUGAISE })
    ecrire(champ('Régime de TVA du document'), 'autoliquidation_btp')
    expect(champ('NIF')).toHaveValue('500 000 000')
    expect(container.textContent).not.toMatch(/CGI|Kbis|Pinel|SIRET|Code de commerce|75-1334|75 000/)
    expect(container.textContent).toContain('144/2015')
  })

  it('société française lue en portugais : ses mentions citent la loi française', async () => {
    ecran.locale = 'pt'
    const { container } = await monter({ artisan: FRANCAISE })
    ecrire(champ('Regime de IVA do documento'), 'autoliquidation_btp')
    // Le nom des deux codes français reste dans sa langue ; tout le reste se lit en portugais.
    expect(paroles(container).filter((texte) => FRANCAIS.test(texte) || /\bTVA\b/.test(texte))).toEqual([])
    expect(container.textContent).not.toContain('144/2015')
    expect(container.textContent).toMatch(/lei francesa Pinel/)
  })

  it.each([
    ['fr', FRANCAISE, 'contact@email.fr', /^06 /], ['fr', PORTUGAISE, 'contacto@email.pt', /^9\d\d /],
    ['pt', PORTUGAISE, 'contacto@email.pt', /^9\d\d /], ['pt', FRANCAISE, 'contact@email.fr', /^06 /],
  ] as const)('exemples du client, écran %s : ceux du pays de la société', async (locale, artisan, courriel, telephone) => {
    ecran.locale = locale
    await monter({ artisan })
    const zones = section(locale === 'pt' ? 'INFORMAÇÕES DO CLIENTE' : 'INFORMATIONS DU CLIENT')
    expect(zones.getByLabelText('Email').getAttribute('placeholder')).toContain(courriel)
    expect(zones.getByLabelText(locale === 'pt' ? 'Telefone' : 'Téléphone').getAttribute('placeholder')?.replace(/^Ex\.\s?:\s?/, '')).toMatch(telephone)
  })

  it('écran français, société portugaise : assureur et entité de litiges donnés en exemple sont portugais, comme leur site', async () => {
    await monter({ artisan: PORTUGAISE })
    const exemples = ['Assureur', "Nom de l'entité RAL", "Site web de l'entité RAL"].map((nom) => champ(nom).getAttribute('placeholder')?.replace(/^Ex\.\s:\s/, ''))
    expect(exemples).toEqual(['Fidelidade Seguros', 'CNIACC', 'https://www.cniacc.pt'])
  })

  it('valeurs enregistrées inchangées par la langue : pays et unité en français', async () => {
    ecran.locale = 'pt'
    await monter({ artisan: PORTUGAISE })
    expect(options('País')).toEqual(['França', 'Portugal', 'Bélgica', 'Suíça', 'Luxemburgo', 'Espanha', 'Outro'])
    ecrire(champ('País'), 'Suisse')
    ecrire(champ('Localidade'), 'Genebra')
    ecrire(champ('Unidade do prazo'), 'mois')
    expect(banc.ed).toMatchObject({ clientCountry: 'Suisse', executionDelayType: 'mois', clientAddress: 'Genebra, Suíça' })
  })
})

describe('document émis, en lecture', () => {
  const EMIS = {
    id: 'e1', docType: 'devis', status: 'envoye', docNumber: 'DEV-2026-010', docTitle: 'Muret', docDate: '2026-06-01', docValidity: 30,
    clientName: 'Famille Essai', clientAddress: '3 rue Neuve, 13001 Marseille',
  }

  it('aucun choix à faire : ni bouton, ni case, ni champ vide facultatif, ni liste d’import', async () => {
    const { container } = await monter({ lecture: true, ouvert: EMIS, documents: FACTURES })
    expect(screen.getAllByRole('button').map((b) => propre(b.textContent)?.slice(0, 12))).toEqual(['DevisPrix pr', 'BATIR TEST ·', 'Non renseign'])
    expect(screen.queryByRole('checkbox')).toBeNull()
    expect(screen.getAllByRole('radio').map((r) => r.textContent)).toEqual(['Particulier'])
    expect(container.querySelector('.oc-rap, .oc-clf, .st')).toBeNull()
    expect(absent('Import rapide depuis une intervention')).toBe(true)
    expect(champsDe(section('INFORMATIONS DU CLIENT'))).toEqual([
      'Client = Famille Essai', 'Nom * = Famille Essai', 'Prénom * = non renseigné', 'Adresse * = 3 rue Neuve, 13001 Marseille', 'Pays = France',
    ])
    expect(champsDe(section('INFORMATIONS DU DOCUMENT'))).toEqual(["Date d'émission * = 2026-06-01", 'Validité * = 2026-07-01', "Délai d'exécution = non renseigné"])
    expect(vi.mocked(fetch).mock.calls.filter(([url]) => String(url).includes('artisan-clients'))).toHaveLength(0)
  })

  it('lieu, délai et client enregistrés se lisent en entier', async () => {
    await monter({ lecture: true, ouvert: { ...EMIS, clientType: 'professionnel', clientName: 'SCI Exemple', clientSiret: '98765432100011', interventionAddress: '9 place Test', executionDelayDays: 6, executionDelayType: 'semaines' } })
    expect(champ("Délai d'exécution")).toHaveValue('6 semaines')
    expect(champ("Lieu d'intervention")).toHaveValue('9 place Test')
    expect(screen.getByRole('checkbox')).toBeChecked()
  })

  it('assurance : absente d’une facture qui n’en porte pas, lisible dès qu’un médiateur y est', async () => {
    const facture = { ...EMIS, docType: 'facture', docNumber: 'FACT-2026-010' }
    await monter({ lecture: true, genre: 'facture', ouvert: facture })
    expect(screen.queryByRole('heading', { name: 'ASSURANCE ET MÉDIATION' })).toBeNull()
    cleanup()
    await monter({ lecture: true, genre: 'facture', ouvert: { ...facture, mediatorName: 'Médiation Test' } })
    expect(section('ASSURANCE ET MÉDIATION').getByText('Médiation Test')).toBeInTheDocument()
  })

  it('échéance d’une facture émise : celle que la liste des factures affiche', async () => {
    const facture = { ...EMIS, docType: 'facture', docNumber: 'FACT-2026-010', paymentDue: '2026-06-21' }
    await monter({ lecture: true, genre: 'facture', ouvert: facture, documents: [facture] })
    expect(champ('Échéance')).toHaveValue('2026-06-21')
  })

  it('échéance d’une vieille facture sans identifiant : celle de la liste, pas le délai proposé par le formulaire', async () => {
    const { id: _id, ...sansId } = { ...EMIS, docType: 'facture', docNumber: 'FACT-2020-003', paymentDue: '2026-06-21' }
    await monter({ lecture: true, genre: 'facture', ouvert: sansId, documents: [sansId] })
    expect(champ('Échéance')).toHaveValue('2026-06-21')
  })

  it('identité verrouillée mais vide : le champ le dit', async () => {
    await monter({ lecture: true, ouvert: EMIS, artisan: { ...FRANCAISE, siret: '' } })
    expect(champ('SIRET')).toHaveAttribute('placeholder', 'non renseigné')
    cleanup()
    ecran.locale = 'pt'
    await monter({ lecture: true, ouvert: EMIS, artisan: { ...PORTUGAISE, siret: '' } })
    expect(champ('NIF')).toHaveAttribute('placeholder', 'por indicar')
  })

  it('échéance d’un ancien document sans identifiant : le sien, pas celui d’un autre sans identifiant', async () => {
    const { id: _id, ...ancien } = { ...EMIS, docType: 'facture', docNumber: 'FACT-2020-010', paymentDue: '2026-06-21' } as Record<string, unknown>
    await monter({ lecture: true, genre: 'facture', ouvert: ancien, documents: [{ ...ancien, docNumber: 'FACT-2020-009', paymentDue: '2026-05-01' }, ancien] })
    expect(champ('Échéance')).toHaveValue('2026-06-21')
  })

  it('avoir émis : sa facture d’origine et son motif, sans la règle des prix négatifs', async () => {
    await monter({ lecture: true, genre: 'facture', documents: FACTURES, ouvert: { ...EMIS, docType: 'facture', docNumber: 'AV-2026-010', factureSubType: 'avoir', parentInvoiceNumber: 'FACT-2020-1', avoirMotif: '' } })
    expect(champ('Facture annulée (référence)')).toHaveValue('FACT-2020-1')
    expect(absent("Motif d'annulation")).toBe(true)
    expect(screen.queryByText(/Mode AVOIR/)).toBeNull()
  })
})

it('une lecture de la base qui échoue ne dit rien et laisse saisir', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 500 })))
  const avertir = vi.spyOn(console, 'warn').mockImplementation(() => {})
  await monter()
  await laisserLire()
  ecrire(champ('Nom'), 'Essai')
  expect(banc.ed.clientName).toBe('Essai')
  avertir.mockRestore()
})

describe('société InvoiceXpress : NIF facultatif d’un particulier', () => {
  const certifiee = { ...PORTUGAISE, id: VITFIX_SOCIETE_PROFIL_ID } as typeof PORTUGAISE

  it('montré au particulier, gardé au changement de type', async () => {
    await monter({ artisan: certifiee, genre: 'facture' })
    fireEvent.change(screen.getByLabelText('NIF (facultatif)'), { target: { value: '123456789' } })
    act(() => banc.ed.changerTypeClient('professionnel'))
    act(() => banc.ed.changerTypeClient('particulier'))
    expect(screen.getByLabelText('NIF (facultatif)')).toHaveValue('123456789')
    expect(banc.ed.buildPayload()).toMatchObject({ clientType: 'particulier', clientSiret: '123456789' })
  })

  it('une autre société : pas de champ, et le numéro est vidé comme avant', async () => {
    await monter({ artisan: PORTUGAISE, genre: 'facture' })
    expect(screen.queryByLabelText('NIF (facultatif)')).toBeNull()
    act(() => banc.ed.changerTypeClient('professionnel'))
    act(() => banc.ed.setClientSiret('123456789'))
    act(() => banc.ed.changerTypeClient('particulier'))
    expect(banc.ed.clientSiret).toBe('')
  })
})

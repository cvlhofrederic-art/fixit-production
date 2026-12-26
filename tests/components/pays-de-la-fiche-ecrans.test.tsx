// tests/components/pays-de-la-fiche-ecrans.test.tsx
//
// Une société BTP suit le pays de sa FICHE, plus la langue de son écran (24/12/2026). Une société portugaise qui lit ses
// écrans en français y trouvait les règles françaises : TVA 20 %, URSSAF, DTU, départements, IS. Pour chaque écran :
//   - fiche portugaise, écran en français : règles portugaises, mots français ; et l'inverse ;
//   - fiche sans langue lue : le pays de la langue de l'écran ;
//   - artisan : rien ne change, le pays reste celui de sa langue, quelle que soit sa fiche.
// Les écrans du calendrier et des adresses (Obras, Gantt, Agenda, Météo, Pointage) : pays-de-la-fiche-chantiers.test.tsx.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react'
import { strFromU8, unzipSync } from 'fflate'
import type { ReactElement } from 'react'

const etat = vi.hoisted(() => ({
  vide: [] as unknown[],
  dpgf: [{ id: 'ao', titre: 'Appel essai', client: 'C', dateRemise: '2026-12-20', montantEstime: 0, statut: 'en_cours', lots: [{ numero: '1', designation: 'Lot essai', montantHT: 1000 }] }],
}))
vi.mock('@/lib/hooks/use-btp-data', async (reel) => ({
  ...(await reel<typeof import('@/lib/hooks/use-btp-data')>()),
  useBTPData: ({ table }: { table: string }) => ({
    items: table === 'dpgf' ? etat.dpgf : etat.vide, loading: false, error: null,
    add: async () => null, update: async () => true, remove: async () => true, refresh: async () => {},
  }),
}))
vi.mock('@/lib/supabase', () => {
  const requete: Record<string, unknown> = {}
  for (const nom of ['select', 'eq', 'is', 'in', 'order', 'limit', 'update']) requete[nom] = () => requete
  requete.single = async () => ({ data: null, error: null })
  requete.maybeSingle = requete.single
  const canal: Record<string, unknown> = {}
  canal.on = () => canal
  canal.subscribe = () => canal
  return {
    supabase: {
      from: () => requete, channel: () => canal, removeChannel: () => {},
      auth: {
        getSession: async () => ({ data: { session: { access_token: 'jeton-essai' } } }),
        getUser: async () => ({ data: { user: { id: 'compte-essai' } } }),
      },
    },
  }
})
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn(), info: vi.fn(), warning: vi.fn() } }))

import AideSection from '@/components/dashboard/AideSection'
import BourseAuxMarchesSection from '@/components/marches/BourseAuxMarchesSection'
import ComptabiliteSection from '@/components/dashboard/ComptabiliteSection'
import DictionnaireMateriauxSection from '@/components/dashboard/DictionnaireMateriauxSection'
import EquipesBTPV2 from '@/components/dashboard/EquipesBTPV2'
import EstimationMateriauxSection from '@/components/dashboard/EstimationMateriauxSection'
import HomeSection from '@/components/dashboard/HomeSection'
import MarketplaceProBTPSection from '@/components/dashboard/MarketplaceProBTPSection'
import MateriauxSection from '@/components/dashboard/MateriauxSection'
import RFQSection from '@/components/dashboard/RFQSection'
import SettingsSection from '@/components/dashboard/SettingsSection'
import WalletConformiteSection from '@/components/dashboard/WalletConformiteSection'
import { ContasSection } from '@/components/dashboard/btp/ContasSection'
import { DPGFSection } from '@/components/dashboard/btp/DPGFSection'
import { SousTraitanceDC4Section } from '@/components/dashboard/btp/SousTraitanceDC4Section'
import type { Country } from '@/lib/config/companyTypes'
import type { Artisan, Booking } from '@/lib/types'
import { afficherEcran, FICHES, paysDonneParLaPage, texteEcran, type Langue } from '../helpers/ecrans-pays-de-la-fiche'

type Rendu = (fiche: Artisan, orgRole: 'pro_societe' | 'artisan', pays: Country | undefined) => ReactElement
interface Ecran {
  rendu: Rendu
  /** Gestes avant de lire l'écran (onglet, formulaire). */
  ouvrir?: () => void | Promise<void>
  /** Texte propre à chaque pays, quelle que soit la langue de l'écran. */
  marque: Record<Country, RegExp>
  /** Écran que l'artisan n'a pas. */
  societeSeule?: boolean
  /** Mots attendus d'une société portugaise en français, et d'une société française en portugais. */
  mots: { ptEnFrancais: string[]; frEnPortugais: string[] }
}

const rien = () => {}
const cliquer = (nom: RegExp) => { fireEvent.click(screen.getAllByRole('button', { name: nom })[0]) }

type ProprietesReglages = React.ComponentProps<typeof SettingsSection>
const reglages = (artisan: Artisan, orgRole: 'pro_societe' | 'artisan', pays: Country | undefined): ProprietesReglages => ({
  artisan, initials: 'E', orgRole, pays, setSettingsForm: rien, savingSettings: false,
  settingsForm: {
    company_name: 'Essai', email: '', phone: '', bio: '', auto_block_duration_minutes: 240, auto_reply_message: '', zone_radius_km: 30, rcs_number: '',
    ape_code: '', share_capital: '', tva_intra: '', insurance_name: '', insurance_number: '', insurance_coverage: '', insurance_type: '', insurance_expiry: '',
    mediator_name: '', mediator_url: '',
  } as ProprietesReglages['settingsForm'],
  saveSettings: rien as never, autoAccept: false, toggleAutoAccept: rien as never, profilePhotoPreview: '', setProfilePhotoPreview: rien, profilePhotoFile: null,
  setProfilePhotoFile: rien, profilePhotoUploading: false, uploadDocument: rien as never, setProfilePhotoUploading: rien, uploadMsg: null, setUploadMsg: rien,
})

type ProprietesAccueil = React.ComponentProps<typeof HomeSection>
const accueil = (artisan: Artisan, orgRole: 'pro_societe' | 'artisan', pays: Country | undefined) => ({
  artisan, orgRole, pays, bookings: [], services: [], pendingBookings: [], completedBookings: [], totalRevenue: 0, firstName: 'E',
  navigateTo: rien, setShowNewRdv: rien, setShowDevisForm: rien, setShowFactureForm: rien, openDevisForm: rien, openFactureForm: rien,
  setActivePage: rien, setSidebarOpen: rien, openNewMotif: rien, documentsEnregistres: [],
}) as unknown as ProprietesAccueil

const VENTE = [{ id: 'b1', booking_date: '2026-11-10', status: 'completed', price_ttc: 123000, price_ht: 100000 }] as unknown as Booking[]

const ECRANS: Record<string, Ecran> = {
  Comptabilité: {
    rendu: (artisan, orgRole, pays) => <ComptabiliteSection bookings={VENTE} artisan={artisan} services={[]} orgRole={orgRole} pays={pays} />,
    ouvrir: () => cliquer(/^(Déclaration|Declaração)$/),
    marque: { PT: /IRC|IRS/, FR: /CA3|URSSAF/ },
    mots: {
      ptEnFrancais: ['Déclaration périodique de TVA (Portugal) : Novembre 2026', 'Déposer la déclaration', 'Modelo 22 (IRC)', 'Déclaration annuelle de résultat', 'IRC — Impôt portugais sur les sociétés estimé 2026'],
      frEnPortugais: ['Declaração de IVA francesa (CA3): Novembro 2026', 'Submeter a CA3', 'IS: 1.º pagamento por conta', 'Liasse fiscale (declaração anual de resultados)', 'IS (imposto francês sobre as sociedades) estimado 2026'],
    },
  },
  'Matériaux et prix': {
    rendu: (artisan, orgRole, pays) => <MateriauxSection artisan={artisan} orgRole={orgRole} onExportDevis={rien} pays={pays} />,
    ouvrir: () => cliquer(/Aide|Ajuda/),
    marque: { PT: /Maxmat/, FR: /Castorama/ },
    mots: {
      ptEnFrancais: ['Chaque matériau est recherché sur internet (Leroy Merlin PT, AKI, Maxmat…)', 'Enseignes couvertes'],
      frEnPortugais: ['Cada material é pesquisado online (Leroy Merlin, Brico Dépôt, Castorama…)', 'Lojas cobertas', 'TVA francesa de 10%'],
    },
  },
  'Estimation de matériaux': {
    rendu: (artisan, _orgRole, pays) => <EstimationMateriauxSection artisan={artisan} pays={pays} />,
    marque: { PT: /NP\/LNEC/, FR: /DTU/ },
    mots: { ptEnFrancais: ['Quantitatifs détaillés avec références NP/LNEC'], frEnPortugais: ['Quantitativos detalhados com referências DTU'] },
  },
  Conformité: {
    rendu: (artisan, orgRole, pays) => <WalletConformiteSection artisan={artisan} orgRole={orgRole} pays={pays} />,
    marque: { PT: /IMPIC/, FR: /URSSAF/ },
    mots: { ptEnFrancais: ['Certificat permanent du registre du commerce', 'Attestation de régularité Sécurité sociale', 'Licence IMPIC (alvará)'], frEnPortugais: ['Conformidade regulamentar'] },
  },
  'Accueil (pièce de conformité expirée)': {
    rendu: (artisan, orgRole, pays) => <HomeSection {...accueil(artisan, orgRole, pays)} />,
    societeSeule: true,
    marque: { PT: /Attestation de régularité Sécurité sociale|situação contributiva/, FR: /urssaf/i },
    mots: { ptEnFrancais: ['Attestation de régularité Sécurité sociale'], frEnPortugais: ['URSSAF'] },
  },
  'DPGF et appels d’offres': {
    rendu: (artisan, orgRole, pays) => <DPGFSection userId={artisan.id} authUserId="compte-essai" orgRole={orgRole} country={pays} />,
    ouvrir: () => { fireEvent.click(screen.getByText('Appel essai')) },
    marque: { PT: /23 ?%/, FR: /20 ?%/ },
    mots: { ptEnFrancais: ['TOTAL TTC (IVA 23%)'], frEnPortugais: ['(TVA 20%)'] },
  },
  'Sous-traitance': {
    rendu: (artisan, orgRole, pays) => <SousTraitanceDC4Section userId={artisan.id} authUserId="compte-essai" orgRole={orgRole} pays={pays} />,
    marque: { PT: /Fiches générées|Fichas geradas/, FR: /DC4 (générés|gerados)/ },
    mots: { ptEnFrancais: ['Nouveau sous-traitant'], frEnPortugais: ['Novo subempreiteiro'] },
  },
  'Zones d’intervention': {
    rendu: (artisan, orgRole, pays) => <SettingsSection {...reglages(artisan, orgRole, pays)} />,
    ouvrir: () => cliquer(/District$|Distrito$|Département$|Departamento$/),
    marque: { PT: /Distri(ct|to)/, FR: /D[ée]partement|Departamento/ },
    mots: { ptEnFrancais: ['Phase test : seul le district de Porto est disponible'], frEnPortugais: ['Fase de teste: apenas o departamento 13 (Bouches-du-Rhône) está disponível'] },
  },
  'Informations légales de Mon profil': {
    rendu: (artisan, orgRole, pays) => <SettingsSection {...reglages(artisan, orgRole, pays)} />,
    societeSeule: true,
    marque: { PT: /CAE/, FR: /Kbis/ },
    mots: {
      ptEnFrancais: ['Informations légales (certidão permanente)', 'Registre du commerce portugais', 'Organisme de règlement des litiges (RAL)'],
      frEnPortugais: ['Informações legais (Kbis)', 'Código de atividade (APE / NAF)', 'mediador do consumo'],
    },
  },
  'Notes de frais': {
    rendu: (artisan, _orgRole, pays) => <ContasSection userId={artisan.id} authUserId="compte-essai" pays={pays} />,
    ouvrir: () => { fireEvent.click(screen.getByRole('button', { name: /Marcar como reembolsado|Marquer comme remboursé/ })) },
    societeSeule: true,
    marque: { PT: /NIF/, FR: /URSSAF/ },
    mots: {
      ptEnFrancais: ['Sans NIF de la société', 'le comptable peut la refuser'],
      frEnPortugais: ['Sem fatura em nome da empresa', 'Reembolsar mesmo assim?'],
    },
  },
  Aide: {
    rendu: (artisan, orgRole, pays) => <AideSection navigateTo={rien} orgRole={orgRole} pays={pays} />,
    societeSeule: true,
    marque: { PT: /NIF\/NIPC/, FR: /SIRET|DC4/ },
    mots: { ptEnFrancais: ['Comment enregistrer un sous-traitant ?'], frEnPortugais: ['perfil de empresa (SIRET'] },
  },
  'Bourse aux marchés': {
    rendu: (artisan, orgRole, pays) => <BourseAuxMarchesSection artisan={artisan} orgRole={orgRole} navigateTo={rien} pays={pays} />,
    ouvrir: async () => { await vi.dynamicImportSettled() },
    marque: { PT: /pays=PT/, FR: /pays=FR/ },
    mots: { ptEnFrancais: [], frEnPortugais: ['Toda a França'] },
  },
}

/** Mois des notes de frais : une dépense de l'employé, sans justificatif ni facture au nom de la société. */
const CONTAS = {
  disponible: true, gestion: true, plafondAtteint: false, membres: [], chantiers: [], nifSociete: null, totaux: [],
  contas: [{
    id: 'conta-1', date: '2026-11-03', categorie: 'peage', valeur: 12.4, fournisseur: null, description: null, chantierId: null, chantierTitre: null,
    payePar: 'employe', rembourseLe: null, nifEmpresa: false, nomEmploye: 'Essai', membreId: null, propre: true, modifiable: true, retirable: true,
    fichiers: [], creeLe: '2026-11-03T10:00:00Z',
  }],
}

/** Un matériau trouvé : 100 € en magasin, taxe comprise. */
const MATERIAUX = { materials: [{ name: 'Essai', qty: 1, unit: 'u', category: 'Essai', norms: [], prices: [], bestPrice: null, avgPrice: 100 }], response: 'Essai' }

const reponseDe = (url: string): unknown => {
  if (url.includes('/api/btp/contas')) return CONTAS
  return url.includes('/api/materiaux-ai') ? MATERIAUX : { marches: [], listings: [] }
}

let appels: string[]
let envois: Array<Record<string, unknown>>
/** Ce que l'écran montre, et ce qu'il demande au serveur. */
const lu = () => `${texteEcran()} ${appels.join(' ')}`

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 10, 17, 10) })
  localStorage.clear()
  localStorage.setItem('fixit_wallet_fiche-essai', JSON.stringify({ urssaf: { url: 'https://exemple.test/a.pdf', name: 'a.pdf', expiryDate: '2026-11-01' } }))
  Element.prototype.scrollIntoView = rien
  appels = []
  envois = []
  vi.stubGlobal('fetch', vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
    appels.push(String(url))
    if (typeof init?.body === 'string') envois.push(JSON.parse(init.body) as Record<string, unknown>)
    return new Response(JSON.stringify(reponseDe(String(url))), { status: 200, headers: { 'Content-Type': 'application/json' } })
  }))
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

async function montrer(nom: string, fiche: Artisan, orgRole: 'pro_societe' | 'artisan', langue: Langue): Promise<string> {
  const { rendu, ouvrir } = ECRANS[nom]
  appels = []
  await afficherEcran(rendu(fiche, orgRole, paysDonneParLaPage(fiche, orgRole, langue)), langue)
  if (ouvrir) await act(async () => { await ouvrir() })
  return lu()
}

const attendrePays = (texte: string, nom: string, pays: Country) => {
  const { marque } = ECRANS[nom]
  expect(texte).toMatch(marque[pays])
  expect(texte).not.toMatch(marque[pays === 'PT' ? 'FR' : 'PT'])
}

describe.each(Object.keys(ECRANS))('%s : le pays de la fiche, les mots de l’écran', (nom) => {
  it('société portugaise, écran en français : règles portugaises en français', async () => {
    const texte = await montrer(nom, FICHES.portugaise, 'pro_societe', 'fr')
    attendrePays(texte, nom, 'PT')
    for (const mot of ECRANS[nom].mots.ptEnFrancais) expect(texte).toContain(mot)
  })

  it('société française, écran en portugais : règles françaises en portugais', async () => {
    const texte = await montrer(nom, FICHES.francaise, 'pro_societe', 'pt')
    attendrePays(texte, nom, 'FR')
    for (const mot of ECRANS[nom].mots.frEnPortugais) expect(texte).toContain(mot)
  })

  it('fiche sans langue : le pays de la langue de l’écran', async () => {
    attendrePays(await montrer(nom, FICHES.sansLangue, 'pro_societe', 'fr'), nom, 'FR')
    attendrePays(await montrer(nom, FICHES.sansLangue, 'pro_societe', 'pt'), nom, 'PT')
  })

  it.skipIf(ECRANS[nom].societeSeule)('artisan : la langue de l’écran, quelle que soit sa fiche', async () => {
    attendrePays(await montrer(nom, FICHES.portugaise, 'artisan', 'fr'), nom, 'FR')
    attendrePays(await montrer(nom, FICHES.francaise, 'artisan', 'pt'), nom, 'PT')
  })
})

// Écrans sans marque visible d'un pays à l'ouverture : ce qu'ils proposent et ce qu'ils envoient.

const FICHES_ET_LANGUES: Array<[string, Artisan, 'pro_societe' | 'artisan', Langue, Country]> = [
  ['société portugaise, écran en français', FICHES.portugaise, 'pro_societe', 'fr', 'PT'],
  ['société française, écran en portugais', FICHES.francaise, 'pro_societe', 'pt', 'FR'],
  ['fiche sans langue, écran en portugais', FICHES.sansLangue, 'pro_societe', 'pt', 'PT'],
  ['fiche sans langue, écran en français', FICHES.sansLangue, 'pro_societe', 'fr', 'FR'],
  // Artisan : ces deux écrans lisaient déjà un pays qui n'existe pas sur sa fiche, sinon la France. Rien ne change.
  ['artisan, écran en français', FICHES.portugaise, 'artisan', 'fr', 'FR'],
  ['artisan, écran en portugais', FICHES.francaise, 'artisan', 'pt', 'FR'],
]

describe('Comptabilité, premier onglet : régime de TVA du pays', () => {
  it.each([
    ['société portugaise, écran en français', FICHES.portugaise, 'fr', 'Assujetti à la TVA (IVA, régime normal)'],
    ['société française, écran en portugais', FICHES.francaise, 'pt', 'Sujeito a TVA (régime réel, França)'],
    ['société française, écran en français', FICHES.francaise, 'fr', 'Assujetti à la TVA (régime réel)'],
    ['société portugaise, écran en portugais', FICHES.portugaise, 'pt', 'Sujeito a IVA (regime normal)'],
  ] as Array<[string, Artisan, Langue, string]>)('%s', async (_cas, fiche, langue, titre) => {
    await afficherEcran(ECRANS.Comptabilité.rendu(fiche, 'pro_societe', paysDonneParLaPage(fiche, 'pro_societe', langue)), langue)
    expect(texteEcran()).toContain(titre)
  })
})

/** Fiche portugaise en français, puis fiche française en portugais. */
const CROISES: Array<[string, Artisan, Langue, Country]> = [
  ['société portugaise, écran en français', FICHES.portugaise, 'fr', 'PT'],
  ['société française, écran en portugais', FICHES.francaise, 'pt', 'FR'],
]
const ouvrirCroise = (nom: string, fiche: Artisan, langue: Langue) =>
  afficherEcran(ECRANS[nom].rendu(fiche, 'pro_societe', paysDonneParLaPage(fiche, 'pro_societe', langue)), langue)

describe('Notes de frais : formulaire et tableau du comptable', () => {
  it.each(CROISES)('%s', async (_cas, fiche, langue, pays) => {
    const attendu = pays === 'PT' ? ['Facture avec le NIF de la société', /Via Verde/] : ['Fatura em nome da empresa', /a TVA não se recupera/]
    const contenus: Blob[] = []
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: (b: Blob) => { contenus.push(b); return 'blob:essai' }, revokeObjectURL: rien }))
    await ouvrirCroise('Notes de frais', fiche, langue)
    await act(async () => { cliquer(/\(CSV\)/) })
    expect((await contenus[0].text()).split('\r\n')[0]).toMatch(new RegExp(`${String(attendu[0])}$`))
    // Le même tableau, dans l'archive du mois.
    await act(async () => { cliquer(/\(ZIP\)/) })
    await waitFor(() => { expect(contenus).toHaveLength(2) })
    const archive = unzipSync(new Uint8Array(await contenus[1].arrayBuffer()))
    expect(strFromU8(Object.values(archive)[0])).toContain(`${String(attendu[0])}\r\n`)
    await act(async () => { cliquer(/Nova conta|Nouvelle dépense/) })
    fireEvent.click(screen.getByRole('checkbox', { name: attendu[0] }))
    expect(texteEcran()).toMatch(attendu[1])
  })
})

describe('Matériaux : pays demandé à l’assistant, prix remis au devis', () => {
  it.each(CROISES)('%s', async (_cas, fiche, langue, pays) => {
    const exporter = vi.fn()
    await afficherEcran(<MateriauxSection artisan={fiche} orgRole="pro_societe" onExportDevis={exporter} pays={paysDonneParLaPage(fiche, 'pro_societe', langue)} />, langue)
    await act(async () => { cliquer(/Béton structure|Betão estrutural/) })
    expect(envois.filter(e => 'conversationHistory' in e).map(e => [e.pays, e.locale])).toEqual([[pays, langue]])
    await act(async () => { cliquer(/^📄 Export/) })
    const [ligne] = exporter.mock.calls[0][0] as Array<Record<string, unknown>>
    // Portugal : 115 € payés par le client, IVA à 23 % comprise. France : prix hors taxe, TVA de 10 % (rénovation).
    if (pays === 'PT') expect(ligne).toMatchObject({ tvaRate: 23, prixTtc: 115 })
    else expect(ligne).toMatchObject({ tvaRate: 10 })
  })
})

describe('Sous-traitance : taux et pays proposés', () => {
  it.each(CROISES)('%s', async (_cas, fiche, langue, pays) => {
    await ouvrirCroise('Sous-traitance', fiche, langue)
    const options = () => Array.from(document.querySelectorAll('select')).map(s => [s.value, s.options.length])
    await act(async () => { cliquer(/^\+ (Nouveau|Novo)/) })
    expect(options()).toContainEqual([pays === 'PT' ? '23' : '20', 4])
    await act(async () => { cliquer(/Analyse DCE|Análise do processo/) })
    expect(options()).toContainEqual([pays, 2])
  })
})

describe('Bourse aux marchés : pays des marchés publics cherchés', () => {
  it.each(CROISES)('%s', async (_cas, fiche, langue, pays) => {
    await ouvrirCroise('Bourse aux marchés', fiche, langue)
    await act(async () => { await vi.dynamicImportSettled() })
    await act(async () => { cliquer(/Scan marchés|Pesquisar concursos/) })
    // Une société lance aussi une recherche à l'ouverture : toutes demandent le même pays.
    const cherches = envois.filter(e => 'daysBack' in e).map(e => `${e.country} ${e.location}`)
    expect([...new Set(cherches)]).toEqual([pays === 'PT' ? 'PT Porto' : 'FR Marseille'])
  })
})

describe('Demandes de prix : catégories et unités du pays', () => {
  const UNITE: Record<Country, string> = { PT: 'tonelada', FR: 'tonne' }

  it.each(FICHES_ET_LANGUES)('%s', async (_cas, fiche, orgRole, langue, pays) => {
    await afficherEcran(<RFQSection artisan={fiche} orgRole={orgRole} pays={paysDonneParLaPage(fiche, orgRole, langue)} />, langue)
    await act(async () => { cliquer(/Novo pedido de cotação|Nouvelle demande de prix/) })
    const valeurs = Array.from(document.querySelectorAll('option')).map(o => o.value)
    expect(valeurs).toContain(UNITE[pays])
    expect(valeurs).not.toContain(UNITE[pays === 'PT' ? 'FR' : 'PT'])
  })
})

describe('Marketplace : pays marqué sur une nouvelle annonce', () => {
  it.each(FICHES_ET_LANGUES)('%s', async (_cas, fiche, orgRole, langue, pays) => {
    await afficherEcran(<MarketplaceProBTPSection artisan={fiche} orgRole={orgRole} pays={paysDonneParLaPage(fiche, orgRole, langue)} />, langue)
    // La liste publique garde les annonces des deux pays.
    expect(appels.filter(a => a.includes('country='))).toEqual([])
    await act(async () => { cliquer(/Publi|Nouvelle annonce|Novo anúncio/) })
    fireEvent.change(screen.getByPlaceholderText(/Caterpillar 308/), { target: { value: 'Annonce essai' } })
    await act(async () => { fireEvent.click(screen.getAllByRole('button', { name: /Publier l'annonce|Publicar anúncio/ }).slice(-1)[0]) })
    expect(envois.filter(e => e.title === 'Annonce essai').map(e => e.country)).toEqual([pays])
  })
})

describe('Équipes : heures par semaine proposées à une nouvelle fiche', () => {
  it.each([
    ['fiche portugaise, écran en français', FICHES.portugaise, 'fr', '40'],
    ['fiche française, écran en portugais', FICHES.francaise, 'pt', '35'],
    ['fiche sans langue, écran en portugais', FICHES.sansLangue, 'pt', '40'],
    ['fiche sans langue, écran en français', FICHES.sansLangue, 'fr', '35'],
  ] as Array<[string, Artisan, Langue, string]>)('%s', async (_cas, fiche, langue, heures) => {
    await afficherEcran(<EquipesBTPV2 artisan={fiche} orgRole="pro_societe" />, langue)
    await act(async () => { cliquer(/^\+ Memb/) })
    await act(async () => { cliquer(/Données financières|Dados financeiros/) })
    const libelle = screen.getByText(/Heures\/semaine|Horas\/semana/)
    expect(libelle.parentElement?.querySelector('input')?.value).toBe(heures)
  })
})

describe('Dictionnaire des matériaux : celui du Portugal, écrit en portugais', () => {
  const recherche = async (fiche: Artisan, orgRole: 'pro_societe' | 'artisan', langue: Langue) => {
    await afficherEcran(<DictionnaireMateriauxSection pays={paysDonneParLaPage(fiche, orgRole, langue)} />, langue)
    return document.querySelectorAll('input').length > 0
  }

  it('absent pour une société française, même en portugais ; présent pour la portugaise et pour l’artisan en portugais', async () => {
    expect(await recherche(FICHES.francaise, 'pro_societe', 'pt')).toBe(false)
    expect(await recherche(FICHES.portugaise, 'pro_societe', 'pt')).toBe(true)
    expect(await recherche(FICHES.sansLangue, 'pro_societe', 'pt')).toBe(true)
    expect(await recherche(FICHES.francaise, 'artisan', 'pt')).toBe(true)
    expect(await recherche(FICHES.portugaise, 'artisan', 'fr')).toBe(false)
  })
})

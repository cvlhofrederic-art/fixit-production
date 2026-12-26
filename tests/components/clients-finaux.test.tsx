/**
 * Écran Base clients du design final d'une société BTP (components/dashboard/final/clients), monté avec sa vraie logique :
 * seuls le serveur et la lecture des chantiers sont simulés. Les calculs et le hook partagé ont leurs propres tests
 * (btp-clients, useClients) ; ici, ce que l'écran montre et fait dans les deux langues.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, within } from '@testing-library/react'

const etat = vi.hoisted(() => ({
  obras: [] as Array<Record<string, unknown>>, obrasEnLecture: false, obrasEnEchec: false, obrasCoupees: false, comptes: [] as unknown[], serveur: vi.fn(), succes: vi.fn(), erreur: vi.fn(),
}))
vi.mock('sonner', () => ({ toast: { success: etat.succes, error: etat.erreur } }))
vi.mock('@/lib/supabase', () => ({ supabase: { auth: { getSession: async () => ({ data: { session: null } }) } } }))
vi.mock('@/lib/hooks/use-btp-data', () => ({
  signalerChargementImpossible: vi.fn(),
  useBTPData: () => ({ items: etat.obras, loading: etat.obrasEnLecture, error: etat.obrasEnEchec ? 'Erreur de chargement' : null, coupee: etat.obrasCoupees }),
}))

import ClientsFinal from '@/components/dashboard/final/clients/ClientsFinal'
import { LanguageProvider } from '@/lib/i18n/context'
import { acompte, avoir, devis, facture } from '../helpers/documents-btp'
import { bulles, ferme, indicateurs, lignesDuTableau, poserLesMiniGraphiques, propre, toutOuvrir } from '../helpers/ecran-final'
import { remplirLeStockage } from '../helpers/stockage-navigateur-plein'

type Props = Parameters<typeof ClientsFinal>[0]
type Langue = 'fr' | 'pt'
type Fiche = Record<string, unknown>

const CLE = 'fixit_manual_clients_fiche-1'
const ALPHA: Fiche = {
  id: 'f1', name: 'Condomínio Alfa', type: 'syndic', siret: '500 000 001', phone: '+351 210 000 001', email: 'geral@alfa.example', notes: 'Portão às 8h',
  mainAddressLabel: 'Siège social', street: 'Rua do Teste 1', floor: '2', apartmentNumber: 'B', postalCode: '1000-001', city: 'Lisboa', country: 'Portugal',
  interventionAddresses: [{ id: 'l1', label: 'Bloco Norte', address: 'Travessa do Ensaio 4' }, { id: 'l2', label: '', address: 'Largo do Ensaio' }, { id: 'l3', label: '', address: '' }],
}
const BRUNO: Fiche = { id: 'f2', name: 'Bruno Exemplo', type: 'particulier' }
const CAMARA: Fiche = { id: 'f3', name: 'Câmara de Exemplo', type: 'collectivite', email: 'obras@camara.example', mainAddress: 'Praça do Ensaio 9, 4000-009 Porto' }
const DORA: Fiche = { id: 'f4', name: 'Dora Projetos', type: 'architecte', phone: '910000004' }
const OFICINA: Fiche = { id: 'f5', name: 'Oficina Exemplo', type: 'nota de uma reserva', siret: '500000005', phone: '910000005' }
/** Client qui a un compte Vitfix : il vient du serveur, avec ses rendez-vous. */
const ANA: Fiche = {
  id: 'c1', name: 'Ana Exemplo', source: 'auth', type: 'particulier', email: 'ana@exemplo.example', phone: '910000001', address: 'Rua da Ana 3, 4100-001 Porto',
  bookings: [
    { id: 'r1', date: '2026-10-05', service: 'Fuga de água', status: 'completed', price: 80 }, { id: 'r2', date: '2026-11-06', service: 'Pintura', status: 'completed', price_ttc: 70.5 },
    { id: 'r3', date: '2027-01-08', status: 'confirmed', price: 999 }, { id: 'r4', date: '2026-09-01', service: 'Visita', status: 'cancelled' },
  ],
}
const FICHES = [ALPHA, BRUNO, CAMARA, DORA, OFICINA]
const obra = (id: string, client: string, statut: string, titre: string, dateDebut = '') => ({ id, client, statut, titre, dateDebut, budget: '', dateFin: '', created_at: `2026-0${id.slice(1)}-01T09:00:00Z` })
const DOCUMENTS = [
  facture('FT-1', 1000, { clientName: 'condomínio alfa ', status: 'paid', docDate: '2026-11-02', docTitle: 'Telhado · Bloco Norte' }), avoir('NC-1', 250, 'FT-1', { clientName: 'Condomínio Alfa', docDate: '2026-11-20' }),
  devis('ORC-1', 4000, { clientName: 'Condomínio Alfa', status: 'accepte', docDate: '2026-08-03' }), facture('BR-1', 900, { clientName: 'Condomínio Alfa', status: 'brouillon', docDate: '' }),
  acompte('AD-1', 3000.5, 'ORC-9', { clientName: 'Câmara de Exemplo' }), facture('FT-9', 7777, { clientName: 'Fora da base' }),
]

const ranger = (...fiches: Fiche[]) => localStorage.setItem(CLE, JSON.stringify(fiches))
const rangees = (): Fiche[] => JSON.parse(localStorage.getItem(CLE) ?? '[]')
const attendre = () => act(async () => { await vi.advanceTimersByTimeAsync(0) })

async function ouvrir(langue: Langue = 'pt', plus: Partial<Props> = {}, societe: Langue = 'pt') {
  const props = {
    artisan: { id: 'fiche-1', user_id: 'compte-1', company_name: 'Sociedade Exemplo', language: societe } as unknown as Props['artisan'],
    documents: DOCUMENTS as unknown as Props['documents'], lectureDocuments: 'faite' as const, relireDocuments: vi.fn(),
    droits: toutOuvrir, rubrique: 'Rubrica', aller: vi.fn(), onNewRdv: vi.fn(), onNewDevis: vi.fn(), ...plus,
  }
  const rendu = render(<LanguageProvider initialLocale={langue}><ClientsFinal {...props} /></LanguageProvider>)
  await attendre()
  return { ...rendu, props }
}
const bouton = (nom: string) => screen.getByRole('button', { name: nom })
const cliquer = (nom: string) => act(async () => { fireEvent.click(bouton(nom)) })
const champ = (nom: string) => [...screen.queryAllByRole('combobox', { name: nom }), ...screen.queryAllByRole('textbox', { name: nom })][0]
const remplir = (nom: string, valeur: string) => fireEvent.change(champ(nom), { target: { value: valeur } })
const noms = () => lignesDuTableau().map(([nom]) => nom)
/** Une ligne de la fiche dépliée ; un fait de l'histoire a son titre et son détail l'un sous l'autre. */
const lu = (element: Element) => propre([...element.querySelectorAll('dt, dd, b, small, .st')].map((e) => e.textContent).join(' '))
/** La fiche dépliée : chacun de ses trois blocs, un texte par ligne. */
const volets = () => [...document.querySelectorAll('.cl-f > section')].map((volet) => (
  [...volet.querySelectorAll('h3, dl > div, .cl-not, .bo-p, .bo-m, .cl-h, .cap')].map((e) => (e.matches('dl > div, .cl-h') ? lu(e) : propre(e.textContent)))))
const messageDErreur = () => screen.queryByRole('alert')?.textContent

beforeEach(() => {
  vi.clearAllMocks()
  vi.useFakeTimers({ now: new Date(2026, 11, 23, 10, 0) })
  Object.assign(etat, {
    obrasEnLecture: false, obrasEnEchec: false, obrasCoupees: false, comptes: [ANA],
    obras: [
      obra('o1', 'Condomínio Alfa', 'En cours', 'Telhado · Bloco Norte', '2026-12-01'), obra('o2', 'Condomínio Alfa', 'Annulé', 'Garagem', '2026-03-01'),
      obra('o3', 'Bruno Exemplo', 'Annulé', 'Cozinha'), obra('o4', 'câmara de exemplo', 'Terminé', 'Passeio'), obra('o5', 'Fora da base', 'En cours', 'Muro'),
    ],
  })
  etat.serveur.mockImplementation(async () => ({ ok: true, json: async () => ({ clients: etat.comptes }) }))
  vi.stubGlobal('fetch', etat.serveur)
  ranger(...FICHES)
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  localStorage.clear()
})

describe('ce que montre l’écran', () => {
  it('en portugais : les clients des comptes et les fiches saisies, par ordre alphabétique', async () => {
    const { container } = await ouvrir()
    expect(screen.getByRole('heading', { level: 1, name: 'Base de clientes' })).toBeInTheDocument()
    expect(container.querySelector('.page-head .sub')).toHaveTextContent('Donos de obra, síndicos, arquitetos')
    expect(indicateurs(container)).toEqual([
      'Clientes 6 2 particulares, 4 profissionais', 'Com obra 2 1 com obra em curso', 'Faturação acumulada 3 750,50 € melhor: Câmara de Exemplo',
      'Fichas sem contacto 1 telefone ou e-mail por indicar',
    ])
    expect(lignesDuTableau()).toEqual([
      ['AEAna ExemploPorto', 'Particular', '910000001ana@exemplo.example', '2', '0 €', 'OrçamentosMarcação'],
      ['BEBruno Exemplo', 'Particular', 'Sem contacto registado', '0', '0 €', 'OrçamentosMarcação'],
      ['CECâmara de ExemploPorto', 'Autarquia / Câmara Municipal', 'obras@camara.example', '1', '3 000,50 €', 'OrçamentosMarcação'],
      ['CACondomínio AlfaLisboa', 'Administração de condomínio', '+351 210 000 001geral@alfa.example', '1', '750 €', 'OrçamentosMarcação'],
      ['DPDora Projetos', 'Arquiteto / Projetista', '910000004', '0', '0 €', 'OrçamentosMarcação'],
      ['OEOficina Exemplo', 'B2B', '910000005', '0', '0 €', 'OrçamentosMarcação'],
    ])
  })

  it('en français : les mêmes chiffres, les mots français', async () => {
    const { container } = await ouvrir('fr')
    expect(screen.getByRole('heading', { level: 1, name: 'Base clients' })).toBeInTheDocument()
    expect(container.querySelector('.page-head .sub')).toHaveTextContent("Maîtres d'ouvrage, syndics, architectes")
    expect(indicateurs(container)).toEqual([
      'Clients 6 2 particuliers, 4 professionnels', 'Avec un chantier 2 1 avec un chantier en cours', 'CA cumulé 3 750,50 € 1er : Câmara de Exemplo',
      'Fiches sans contact 1 téléphone ou e-mail à compléter',
    ])
    expect(within(screen.getByRole('table')).getAllByRole('columnheader').map((th) => th.textContent)).toEqual(['Nom', 'Type', 'Contact', 'Chantiers', 'CA cumulé', 'Actions'])
    expect(lignesDuTableau()[1]).toEqual(['BEBruno Exemplo', 'Particulier', 'Aucun contact enregistré', '0', '0 €', 'DevisRendez-vous'])
  })

  it('les mini graphiques : une part par famille, les clients qui ont un chantier, une barre par client facturé, les fiches complètes', async () => {
    poserLesMiniGraphiques()
    ranger(...FICHES, { id: 'f6', name: 'Associação Exemplo', type: 'association' }, { id: 'f7', name: 'Zeferino', type: 'particulier_bailleur' })
    const { container } = await ouvrir()
    const [clients, comObra, faturacao, semContacto] = container.querySelectorAll('.kpi')
    expect(bulles(clients)).toEqual([['c-yx', 'Particulares · 3'], ['c-tx', 'Instituições · 2'], ['c-bx', 'Condomínios · 1'], ['c-vx', 'Arquitetos · 1'], ['c-ax', 'Empresas · 1']])
    expect([...container.querySelectorAll('tbody .bdg')].map((etiquette) => etiquette.className.split(' ').pop()))
      .toEqual(['t-yellow', 't-teal', 't-yellow', 't-teal', 't-blue', 't-violet', 't-amber', 't-yellow'])
    expect(new Set(bulles(comObra).map(([, texte]) => texte))).toEqual(new Set(['25% da base']))
    expect(bulles(faturacao).map(([, texte]) => texte)).toEqual(['Câmara de Exemplo · 3 000,50 €', 'Condomínio Alfa · 750 €'])
    expect(new Set(bulles(semContacto).map(([, texte]) => texte))).toEqual(new Set(['5 fichas completas']))
    expect(semContacto.querySelector('.kpi-ic')).toHaveClass('k-warn')
  })

  it('deux fiches du même nom : chacune montre ses factures, le total ne les compte qu’une fois', async () => {
    ranger(ALPHA, { ...BRUNO, name: 'CONDOMÍNIO ALFA' })
    const { container } = await ouvrir()
    expect(indicateurs(container)[2]).toBe('Faturação acumulada 750 € melhor: CONDOMÍNIO ALFA')
    expect(lignesDuTableau().map((cellules) => cellules[4])).toEqual(['0 €', '750 €', '750 €'])
  })

  it('fiches écrites ailleurs, aux valeurs nulles ou au téléphone sans guillemets : la liste s’affiche', async () => {
    ranger({ id: 'f8', name: 'Zeferino', type: 'particulier', siret: null, phone: 910000008, email: null, interventionAddresses: null, country: null, city: 'Braga' })
    await ouvrir()
    expect(lignesDuTableau()[1].slice(0, 3)).toEqual(['ZZeferinoBraga', 'Particular', '910000008'])
    fireEvent.click(screen.getByText('910000008'))
    expect(volets()[0]).toContain('Morada principal Braga')
    expect(volets()[1]).toEqual(['Locais de intervenção', 'Apenas a morada principal.'])
  })

  it('rien de facturé, tous joignables : zéro, sans premier client ni barres, et plus rien à surveiller', async () => {
    ranger(DORA)
    const { container } = await ouvrir()
    expect(indicateurs(container).slice(1)).toEqual(['Com obra 0 0 com obra em curso', 'Faturação acumulada 0 €', 'Fichas sem contacto 0 telefone ou e-mail por indicar'])
    const [, , faturacao, semContacto] = container.querySelectorAll('.kpi')
    expect(faturacao.querySelector('.kx')).toBeNull()
    expect(semContacto.querySelector('.kpi-ic')).toHaveClass('k-ok')
  })
})

describe('ce qui manque se dit', () => {
  it('rien ne s’affiche avant les réponses ; passé huit secondes, ce qui n’est pas venu se dit non chargé', async () => {
    etat.serveur.mockReturnValue(new Promise(() => {}))
    etat.obrasEnLecture = true
    const { container } = await ouvrir('pt', { lectureDocuments: 'en cours', documents: [] })
    expect(screen.getByRole('status')).toHaveTextContent('A carregar…')
    expect(container.querySelector('.kpi, table')).toBeNull()
    await act(async () => { await vi.advanceTimersByTimeAsync(8000) })
    expect(indicateurs(container)).toEqual(['Clientes — Não carregado', 'Com obra — Não carregado', 'Faturação acumulada — Não carregado', 'Fichas sem contacto — Não carregado'])
    expect(lignesDuTableau()[0]).toEqual(['BEBruno Exemplo', 'Particular', 'Sem contacto registado', '—', '—', 'OrçamentosMarcação'])
    expect(screen.getByText('Clientes com conta Vitfix não carregados')).toBeInTheDocument()
  })

  it('clients des comptes non lus : les fiches saisies restent, une phrase le dit ; sans aucune fiche, la base ne passe pas pour vide', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    etat.serveur.mockResolvedValue({ ok: false, status: 500 })
    const avecFiches = await ouvrir('fr')
    expect(noms()).toHaveLength(5)
    expect(screen.getByText('Clients des comptes Vitfix non chargés')).toBeInTheDocument()
    expect(indicateurs(avecFiches.container)[0]).toBe('Clients — Non chargé')
    avecFiches.unmount()
    ranger()
    await ouvrir('fr')
    expect(within(screen.getByRole('table')).getByText('Non chargé')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Créer mon premier client' })).toBeNull()
  })

  it('compte sans les factures, ou qui ne voit qu’une partie des chantiers : pas d’accès, jamais un total faux', async () => {
    // Le serveur ne rend pas le client d'un chantier à un compte qui les lit seulement.
    etat.obras = etat.obras.map((lue) => ({ ...lue, client: undefined }))
    const { container } = await ouvrir('fr', { droits: ferme({ ecrans: ['factures'], modules: ['chantiers'] }) })
    expect(indicateurs(container).slice(0, 3)).toEqual(['Clients 6 2 particuliers, 4 professionnels', "Avec un chantier — Pas d'accès", "CA cumulé — Pas d'accès"])
    expect(lignesDuTableau()[3].slice(3, 5)).toEqual(['—', '—'])
    fireEvent.click(screen.getByText('Condomínio Alfa'))
    // Les devis, qu'il voit, restent dans l'historique.
    expect(volets()[2]).toEqual(['Historique', 'ORC-1 Devis · 03/08/2026 · 4 000 € HT Accepté'])
  })

  it('liste des chantiers coupée par le serveur : ceux qu’il a rendus restent dans l’histoire, sans numéro ni total', async () => {
    etat.obrasCoupees = true
    const { container } = await ouvrir('fr')
    expect(indicateurs(container).slice(0, 3)).toEqual(['Clients 6 2 particuliers, 4 professionnels', 'Avec un chantier — Liste incomplète', 'CA cumulé 3 750,50 € 1er : Câmara de Exemplo'])
    expect(lignesDuTableau().map((cellules) => cellules[3])).toEqual(['—', '—', '—', '—', '—', '—'])
    fireEvent.click(screen.getByText('obras@camara.example'))
    expect(volets()[2]).toEqual(['Historique', 'AD-1 Acompte · 01/12/2026 · 3 000,50 € HT Émise', 'Passeio Chantier Terminé', 'Historique incomplet'])
    fireEvent.click(screen.getByText('910000004'))
    expect(volets()[2]).toEqual(['Historique', 'Liste incomplète'])
  })

  it('base vide : l’état vide et son bouton, sans indicateurs', async () => {
    etat.comptes = []
    ranger()
    const { container } = await ouvrir('fr')
    expect(container.querySelector('.kpi, table, .toolbar')).toBeNull()
    await cliquer('Créer mon premier client')
    expect(screen.getByRole('dialog', { name: 'Nouveau client' })).toBeInTheDocument()
  })

  it('compte en lecture : l’étiquette, et aucun bouton qui écrit', async () => {
    const { container } = await ouvrir('pt', { droits: ferme({ modules: ['clients', 'devis', 'calendar'] }) })
    expect(container.querySelector('.h1row .tag')).toHaveTextContent('Só leitura')
    expect(screen.queryByRole('button', { name: 'Novo cliente' })).toBeNull()
    expect(container.querySelectorAll('.oc-acts button')).toHaveLength(0)
  })
})

describe('recherche et filtres', () => {
  it.each([
    ['le type affiché', 'municipal', ['CECâmara de ExemploPorto']],
    ['un nom, sans ses accents ni majuscules', 'CONDOMINIO', ['CACondomínio AlfaLisboa']],
    ['un numéro fiscal, sans ses espaces', '500000001', ['CACondomínio AlfaLisboa']],
    ['un lieu d’intervention', 'bloco norte', ['CACondomínio AlfaLisboa']],
    ['les notes', 'portao', ['CACondomínio AlfaLisboa']],
    ['la ville', 'porto', ['AEAna ExemploPorto', 'CECâmara de ExemploPorto']],
    ['deux mots qui ne se suivent pas', 'exemplo oficina', ['OEOficina Exemplo']],
  ])('%s', async (_quoi, cherche, trouves) => {
    await ouvrir()
    fireEvent.change(screen.getByRole('searchbox', { name: 'Pesquisar um cliente' }), { target: { value: cherche } })
    expect(noms()).toEqual(trouves)
  })

  it('B2C, B2B et leur nombre ; une recherche sans résultat', async () => {
    await ouvrir('fr')
    expect(within(screen.getByRole('group', { name: 'Filtrer les clients' })).getAllByRole('button').map((filtre) => propre(filtre.textContent))).toEqual(['Tous 6', 'B2C 2', 'B2B 4'])
    await cliquer('B2C 2')
    expect(noms()).toEqual(['AEAna ExemploPorto', 'BEBruno Exemplo'])
    await cliquer('B2B 4')
    expect(noms()).toHaveLength(4)
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'ana' } })
    expect(lignesDuTableau()).toEqual([['Aucun client trouvé']])
  })
})

describe('fiche dépliée', () => {
  it('en portugais : contacts, lieux, histoire du plus récent au plus ancien', async () => {
    await ouvrir()
    fireEvent.click(screen.getByText('+351 210 000 001'))
    expect(volets()).toEqual([
      [
        'Contactos', 'Tipo Administração de condomínio', 'NIF / NIPC 500 000 001', 'Telefone +351 210 000 001', 'Email geral@alfa.example',
        'Sede social Rua do Teste 1, Andar 2 Fração B, 1000-001 Lisboa', 'Portão às 8h', 'Adicionado manualmente',
      ],
      ['Locais de intervenção', 'Bloco Norte · Travessa do Ensaio 4', 'Local · Largo do Ensaio'],
      [
        'Histórico', 'CH-001 · Telhado Obra · 01/12/2026 Em curso', 'NC-1 Nota de crédito · 20/11/2026 · -250 € s/ IVA Emitida',
        'FT-1 · Telhado Fatura · 02/11/2026 · 1 000 € s/ IVA Paga', 'ORC-1 Orçamento · 03/08/2026 · 4 000 € s/ IVA Aceite', 'CH-002 · Garagem Obra · 01/03/2026 Anulada',
        // Un brouillon n'a ni numéro ni date.
        'Fatura Fatura · 900 € s/ IVA Rascunho',
      ],
    ])
    expect(screen.getByRole('link', { name: '+351 210 000 001' })).toHaveAttribute('href', 'tel:+351210000001')
    expect(screen.getByRole('link', { name: 'geral@alfa.example' })).toHaveAttribute('href', 'mailto:geral@alfa.example')
  })

  it('en français, pour une société française : le pays d’un client étranger s’écrit, une adresse ancienne reste telle quelle', async () => {
    await ouvrir('fr', {}, 'fr')
    fireEvent.click(screen.getByText('+351 210 000 001'))
    expect(volets()[0]).toContain('Siège social Rua do Teste 1, Étage 2 Lot B, 1000-001 Lisboa, Portugal')
    expect(volets()[0]).toContain('SIRET 500 000 001')
    // Une seule fiche ouverte à la fois.
    fireEvent.click(screen.getByText('obras@camara.example'))
    expect(volets()).toHaveLength(3)
    expect(volets()[0]).toEqual(['Contacts', 'Type Collectivité / Mairie', 'Téléphone à renseigner', 'E-mail obras@camara.example', 'Adresse principale Praça do Ensaio 9, 4000-009 Porto', 'Ajouté manuellement'])
    expect(volets()[1]).toEqual(["Lieux d'intervention", "Seulement l'adresse principale."])
  })

  it('pays « Autre » : il ne s’écrit pas dans l’adresse', async () => {
    ranger({ ...DORA, street: 'Hauptstraße 1', city: 'Berlin', country: 'Autre' })
    await ouvrir('fr')
    fireEvent.click(screen.getByText('910000004'))
    expect(volets()[0]).toContain('Adresse principale Hauptstraße 1, Berlin')
  })

  it('client qui a un compte : ses rendez-vous, puis leur total taxe comprise ; ni Modifier ni Supprimer', async () => {
    await ouvrir('fr')
    fireEvent.click(screen.getByText('ana@exemplo.example'))
    expect(volets()[0].pop()).toBe('Compte Vitfix')
    expect(volets()[2]).toEqual([
      'Historique', 'Intervention Intervention · 08/01/2027 Confirmé', 'Pintura Intervention · 06/11/2026 · 70,50 € TTC Terminé',
      'Fuga de água Intervention · 05/10/2026 · 80 € TTC Terminé', 'Visita Intervention · 01/09/2026 Annulé', '2 interventions terminées · 150,50 € TTC',
    ])
    expect(screen.queryByRole('button', { name: 'Modifier Ana Exemplo' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Supprimer Ana Exemplo' })).toBeNull()
  })

  it.each([
    ['pt', 'Ver tudo (12)', 'Ver menos'], ['fr', 'Tout voir (12)', 'Voir moins'],
  ] as const)('en %s : plus de huit faits, un bouton montre les autres ; huit, il n’y est pas', async (langue, tout, moins) => {
    const documents = Array.from({ length: 12 }, (_, i) => devis(`ORC-${i}`, 10, { clientName: 'Dora Projetos', docDate: `2026-01-${String(i + 1).padStart(2, '0')}` }))
    const faits = () => document.querySelectorAll('.cl-h')
    const { unmount } = await ouvrir(langue, { documents: documents as unknown as Props['documents'] })
    fireEvent.click(screen.getByText('910000004'))
    expect(faits()).toHaveLength(8)
    expect(faits()[0]).toHaveTextContent('12/01/2026')
    await cliquer(tout)
    expect(faits()).toHaveLength(12)
    await cliquer(moins)
    expect(faits()).toHaveLength(8)
    unmount()
    await ouvrir(langue, { documents: documents.slice(0, 8) as unknown as Props['documents'] })
    fireEvent.click(screen.getByText('910000004'))
    expect(faits()).toHaveLength(8)
    expect(document.querySelectorAll('.cl-f button')).toHaveLength(0)
  })

  it('au clavier, depuis le nom : Entrée ouvre, Espace referme ; aucune histoire', async () => {
    await ouvrir('fr')
    const nom = bouton('Dora Projetos')
    expect(nom).toHaveAttribute('aria-expanded', 'false')
    fireEvent.keyDown(nom, { key: 'Enter' })
    expect(nom).toHaveAttribute('aria-expanded', 'true')
    expect(volets()[2]).toEqual(['Historique', 'Aucune intervention.'])
    fireEvent.keyDown(nom, { key: ' ' })
    expect(volets()).toHaveLength(0)
  })

  it('histoire incomplète : elle le dit, et n’affirme jamais « aucune intervention »', async () => {
    Object.assign(etat, { obras: [], obrasEnEchec: true })
    await ouvrir('fr')
    fireEvent.click(screen.getByText('910000004'))
    expect(volets()[2]).toEqual(['Historique', 'Non chargé'])
    fireEvent.click(screen.getByText('obras@camara.example'))
    expect(volets()[2].pop()).toBe('Historique incomplet')
  })
})

describe('boutons d’une ligne', () => {
  it('Devis part avec la fiche entière, Rendez-vous avec le nom ; ils ne déplient pas la ligne', async () => {
    const { props } = await ouvrir('fr')
    await cliquer('Devis Condomínio Alfa')
    expect(props.onNewDevis).toHaveBeenCalledWith({ ...ALPHA, source: 'manual' })
    await cliquer('Rendez-vous Ana Exemplo')
    expect(props.onNewRdv).toHaveBeenCalledWith('Ana Exemplo')
    expect(volets()).toHaveLength(0)
  })

  it('sans droit d’écrire les devis ou l’agenda, pas de bouton mort', async () => {
    await ouvrir('fr', { droits: ferme({ modules: ['devis'] }) })
    expect(screen.queryByRole('button', { name: 'Devis Bruno Exemplo' })).toBeNull()
    expect(bouton('Rendez-vous Bruno Exemplo')).toBeInTheDocument()
  })
})

describe('fenêtre d’un client', () => {
  it('nouveau particulier : pays de la société, contrôle du nom, puis la fiche s’ouvre dans la liste entière', async () => {
    await ouvrir('fr')
    await cliquer('B2B 4')
    await cliquer('Nouveau client')
    expect(champ('Pays')).toHaveValue('Portugal')
    expect(champ('Désignation')).toHaveValue('Domicile')
    await cliquer('Créer le client')
    expect(messageDErreur()).toBe('Indiquez le prénom et le nom.')
    expect(champ('Prénom')).toHaveFocus()
    remplir('Prénom', 'Eva')
    expect(messageDErreur()).toBeUndefined()
    remplir('Nom', 'Exemplo')
    remplir('Rue et n°', 'Rua Nova 5')
    remplir('Localité', 'Braga')
    await cliquer('Ajouter une adresse')
    expect(screen.getByPlaceholderText('Désignation (ex. : Chantier de la rue Nova)')).toHaveFocus()
    fireEvent.change(document.activeElement!, { target: { value: 'Garage' } })
    await cliquer('Créer le client')
    expect(etat.succes).toHaveBeenCalledWith('Client Eva Exemplo créé')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(rangees()[0]).toMatchObject({ type: 'particulier', firstName: 'Eva', street: 'Rua Nova 5', mainAddress: 'Rua Nova 5, Braga, Portugal', mainAddressLabel: 'Domicile', country: 'Portugal', interventionAddresses: [{ label: 'Garage' }] })
    expect(noms()).toHaveLength(8)
    expect(volets()[1]).toEqual(["Lieux d'intervention", 'Garage'])
  })

  it('professionnel : raison sociale puis numéro contrôlés ; redevenu particulier, le numéro ne suit pas, mais revient', async () => {
    await ouvrir()
    await cliquer('Novo cliente')
    remplir('Tipo de cliente', 'societe')
    expect(champ('Designação')).toHaveValue('Sede social')
    await cliquer('Criar o cliente')
    expect(messageDErreur()).toBe('Indique a denominação social.')
    remplir('Denominação social', 'Empresa Nova')
    remplir('NIF / NIPC', '50 000')
    await cliquer('Criar o cliente')
    expect(messageDErreur()).toBe('O NIF / NIPC deve ter 9 dígitos.')
    expect(champ('NIF / NIPC')).toHaveFocus()
    expect(rangees()).toHaveLength(5)
    remplir('NIF / NIPC', '500 000 009')
    remplir('Tipo de cliente', 'particulier')
    expect(screen.queryByLabelText('NIF / NIPC')).toBeNull()
    remplir('Tipo de cliente', 'syndic')
    expect(champ('NIF / NIPC')).toHaveValue('500 000 009')
    await cliquer('Criar o cliente')
    expect(etat.succes).toHaveBeenCalledWith('Cliente Empresa Nova criado')
    expect(rangees()[0]).toMatchObject({ type: 'syndic', name: 'Empresa Nova', siret: '500 000 009', mainAddressLabel: 'Sede social' })
  })

  it('un professionnel qui devient particulier s’enregistre sans son numéro : il ne reste pas rangé parmi les professionnels', async () => {
    await ouvrir()
    await cliquer('Editar Condomínio Alfa')
    remplir('Tipo de cliente', 'particulier')
    remplir('Nome próprio', 'Alfa')
    remplir('Apelido', 'Exemplo')
    await cliquer('Guardar alterações')
    expect(rangees()[0]).toMatchObject({ id: 'f1', type: 'particulier', name: 'Alfa Exemplo', siret: '' })
  })

  it('société française : SIRET, et la France proposée', async () => {
    await ouvrir('pt', {}, 'fr')
    await cliquer('Novo cliente')
    expect(champ('País')).toHaveValue('France')
    expect(champ('País')).toHaveDisplayValue('França')
    remplir('Tipo de cliente', 'societe')
    remplir('Denominação social', 'Empresa Nova')
    remplir('SIRET', '123')
    await cliquer('Criar o cliente')
    expect(messageDErreur()).toBe('O SIRET deve ter 9 ou 14 dígitos.')
  })

  it('modification : un ancien numéro mal écrit ne bloque pas, la désignation passe dans la langue de l’écran', async () => {
    ranger({ ...ALPHA, siret: '12' })
    await ouvrir()
    await cliquer('Editar Condomínio Alfa')
    expect(screen.getByRole('dialog', { name: 'Editar cliente · Condomínio Alfa' })).toBeInTheDocument()
    expect(champ('Designação')).toHaveValue('Sede social')
    remplir('Telefone', '910000099')
    await cliquer('Retirar Largo do Ensaio')
    await cliquer('Guardar alterações')
    expect(etat.succes).toHaveBeenCalledWith('Cliente atualizado')
    expect(rangees()).toMatchObject([{ ...ALPHA, siret: '12', phone: '910000099', mainAddressLabel: 'Sede social', interventionAddresses: [{ id: 'l1' }, { id: 'l3' }] }])
    expect(volets()).toHaveLength(0)
  })

  it('ancienne fiche : nom séparé, adresse sur une ligne rappelée et gardée', async () => {
    ranger({ ...BRUNO, mainAddress: 'Rua Antiga 8, Porto' })
    await ouvrir()
    await cliquer('Editar Bruno Exemplo')
    expect([champ('Nome próprio'), champ('Apelido')].map((c) => (c as HTMLInputElement).value)).toEqual(['Bruno', 'Exemplo'])
    expect(champ('Rua e n.º')).toHaveAccessibleDescription('Registada: Rua Antiga 8, Porto')
    await cliquer('Guardar alterações')
    expect(rangees()).toMatchObject([{ name: 'Bruno Exemplo', mainAddress: 'Rua Antiga 8, Porto' }])
  })

  it('ancienne fiche au nom écrit avec deux espaces : l’enregistrer ne change pas son nom, donc pas ce qui s’y rattache', async () => {
    ranger({ ...BRUNO, name: 'Bruno  Exemplo' })
    await ouvrir()
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /^Editar Bruno/ })) })
    await cliquer('Guardar alterações')
    expect(rangees()).toMatchObject([{ name: 'Bruno  Exemplo' }])
  })

  it('changer le nom d’un client lié à des chantiers ou à des factures prévient qu’ils ne suivront pas', async () => {
    await ouvrir('fr')
    await cliquer('Modifier Condomínio Alfa')
    const prevenu = "Les chantiers, devis et factures portent l'ancien nom : ils ne seront plus rattachés à cette fiche."
    remplir('Raison sociale', ' condomínio ALFA')
    expect(champ('Raison sociale')).not.toHaveAccessibleDescription()
    remplir('Raison sociale', 'Alfa Lda')
    expect(champ('Raison sociale')).toHaveAccessibleDescription(prevenu)
    fireEvent.keyDown(document, { key: 'Escape' })
    await cliquer('Modifier Bruno Exemplo')
    remplir('Nom', 'Outro')
    expect(champ('Nom')).toHaveAccessibleDescription(prevenu)
    fireEvent.keyDown(document, { key: 'Escape' })
    // Aucun chantier, devis ni facture : rien à dire.
    await cliquer('Modifier Dora Projetos')
    remplir('Raison sociale', 'Dora Lda')
    expect(champ('Raison sociale')).not.toHaveAccessibleDescription()
  })

  it('numéro d’un professionnel passé en particulier, puis fenêtre fermée : il revient quand même avec le type', async () => {
    await ouvrir()
    await cliquer('Editar Condomínio Alfa')
    remplir('Tipo de cliente', 'particulier')
    await cliquer('Cancelar')
    await cliquer('Editar Condomínio Alfa')
    remplir('Tipo de cliente', 'syndic')
    expect(champ('NIF / NIPC')).toHaveValue('500 000 001')
  })

  it('fermée sans enregistrer, la saisie revient ; celle d’une autre fiche n’y est pas mêlée', async () => {
    await ouvrir()
    await cliquer('Novo cliente')
    remplir('Nome próprio', 'Eva')
    await cliquer('Cancelar')
    await cliquer('Editar Bruno Exemplo')
    expect(champ('Nome próprio')).toHaveValue('Bruno')
    fireEvent.keyDown(document, { key: 'Escape' })
    await cliquer('Novo cliente')
    expect(champ('Nome próprio')).toHaveValue('Eva')
    remplir('Apelido', 'Exemplo')
    await cliquer('Criar o cliente')
    await cliquer('Novo cliente')
    expect(champ('Nome próprio')).toHaveValue('')
  })

  it('navigateur plein : la fenêtre reste, le dit, et la liste ne montre pas un client qui n’est pas enregistré', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    await ouvrir('fr')
    await cliquer('Nouveau client')
    remplir('Prénom', 'Eva')
    remplirLeStockage()
    await cliquer('Créer le client')
    expect(messageDErreur()).toBe("Le navigateur n'a plus de place pour garder cette fiche : rien n'a été enregistré.")
    expect(etat.succes).not.toHaveBeenCalled()
    await cliquer('Annuler')
    expect(noms()).toHaveLength(6)
  })

  it('fiche supprimée ailleurs pendant la saisie : rien n’est enregistré, et l’écran le dit', async () => {
    await ouvrir('fr')
    await cliquer('Modifier Condomínio Alfa')
    ranger(BRUNO)
    await cliquer('Enregistrer les modifications')
    expect(etat.erreur).toHaveBeenCalledWith("Cette fiche n'existe plus : rien n'a été enregistré.")
    expect(rangees()).toEqual([BRUNO])
  })
})

describe('suppression', () => {
  it.each([['un chantier, même annulé', 'Bruno Exemplo'], ['un chantier terminé et des factures', 'Câmara de Exemplo'], ['un chantier, un devis et des factures', 'Condomínio Alfa']])('refusée pour un client qui a %s', async (_quoi, nom) => {
    await ouvrir('fr')
    await cliquer(`Supprimer ${nom}`)
    expect(screen.getByRole('dialog', { name: 'Supprimer le client' })).toHaveTextContent(`${nom} a des chantiers, devis ou factures associés et ne peut pas être supprimé.`)
    await act(async () => { fireEvent.click(document.getElementById('dlgOk')!) })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(rangees()).toHaveLength(5)
  })

  it('refusée pour un client qui n’a que des factures, sans aucun chantier', async () => {
    etat.obras = []
    await ouvrir()
    await cliquer('Eliminar Câmara de Exemplo')
    expect(screen.getByRole('dialog', { name: 'Eliminar cliente' })).toHaveTextContent('Câmara de Exemplo tem obras, orçamentos ou faturas associados e não pode ser eliminado.')
  })

  it('confirmée, puis dite ; annulée, rien ne change', async () => {
    await ouvrir()
    await cliquer('Eliminar Dora Projetos')
    expect(screen.getByRole('alertdialog', { name: 'Eliminar cliente' })).toHaveTextContent('Eliminar Dora Projetos da base de clientes?')
    await cliquer('Cancelar')
    expect(rangees()).toHaveLength(5)
    await cliquer('Eliminar Dora Projetos')
    await cliquer('Eliminar')
    expect(etat.succes).toHaveBeenCalledWith('Cliente eliminado')
    expect(rangees().map(({ id }) => id)).toEqual(['f1', 'f2', 'f3', 'f5'])
    expect(noms()).not.toContain('DPDora Projetos')
  })

  it.each([
    ['chantiers', () => { Object.assign(etat, { obras: [], obrasEnEchec: true }) }, {}], ['documents', () => {}, { lectureDocuments: 'en échec', documents: [] } as Partial<Props>],
  ])('%s non chargés : elle ne prétend pas qu’il n’y en a pas, et ne supprime pas', async (_quoi, preparer, plus) => {
    preparer()
    await ouvrir('fr', plus)
    await act(async () => { await vi.advanceTimersByTimeAsync(8000) })
    await cliquer('Supprimer Dora Projetos')
    expect(screen.getByRole('dialog')).toHaveTextContent('impossible de savoir si Dora Projetos peut être supprimé')
    expect(screen.queryByRole('button', { name: 'Supprimer' })).toBeNull()
  })

  it('base en panne, factures lues dans la copie du navigateur : elle peut être incomplète, rien ne se supprime', async () => {
    await ouvrir('fr', { lectureDocuments: 'en échec' })
    await act(async () => { await vi.advanceTimersByTimeAsync(8000) })
    await cliquer('Supprimer Dora Projetos')
    expect(screen.getByRole('dialog')).toHaveTextContent('impossible de savoir si Dora Projetos peut être supprimé')
  })

  it('compte qui ne voit pas tout : la confirmation prévient', async () => {
    await ouvrir('fr', { droits: ferme({ modules: ['chantiers'] }) })
    await cliquer('Supprimer Dora Projetos')
    expect(screen.getByRole('alertdialog')).toHaveTextContent("Votre compte n'a pas accès à tous les chantiers, devis et factures")
  })

  it('liste des chantiers coupée par le serveur : un client lié à l’un d’eux reste ; un autre peut partir, et la confirmation prévient', async () => {
    etat.obrasCoupees = true
    await ouvrir()
    await cliquer('Eliminar Bruno Exemplo')
    expect(screen.getByRole('dialog')).toHaveTextContent('Bruno Exemplo tem obras, orçamentos ou faturas associados e não pode ser eliminado.')
    fireEvent.keyDown(document, { key: 'Escape' })
    await cliquer('Eliminar Dora Projetos')
    expect(screen.getByRole('alertdialog')).toHaveTextContent('A lista de obras está incompleta: podem existir obras mais antigas em nome deste cliente.')
    await cliquer('Eliminar')
    expect(rangees().map(({ id }) => id)).toEqual(['f1', 'f2', 'f3', 'f5'])
  })

  it('de deux fiches du même nom, l’une peut partir : l’autre garde ses chantiers et ses factures', async () => {
    ranger(ALPHA, { ...DORA, name: 'condomínio alfa' })
    await ouvrir('fr')
    await cliquer('Supprimer condomínio alfa')
    await cliquer('Supprimer')
    expect(rangees()).toEqual([ALPHA])
  })
})

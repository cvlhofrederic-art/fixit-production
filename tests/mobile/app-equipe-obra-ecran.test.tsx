/**
 * tests/mobile/app-equipe-obra-ecran.test.tsx — fiche Obra de « Vitfix Equipa » (version 1.1, 18/12/2026), rendue.
 *
 * Demande de Frédéric : dans Obras, le salarié touche une obra et retrouve ce que la direction lui a préparé (matériaux
 * à acheter, planning par jour avec ses étapes, fiches techniques…). On rend l'écran des heures entier (Pointage.tsx)
 * puis la fiche (Obra.tsx) ; le réseau est simulé par appelApi, la feuille Safari par Browser.open.
 *
 * Contrat vérifié : la carte d'une obra de l'onglet Obras ouvre sa fiche et « ‹ Obras » y ramène ; la fiche montre
 * l'adresse, la période, « Abrir no mapa » vers Plans, le planning (Hoje, Amanhã) et les documents par catégorie ; un
 * document s'ouvre par son adresse signée, un seul à la fois, et seulement s'il vient du stockage de l'appli ; un
 * document retiré, une obra plus affectée, une session expirée ou une feuille Safari indisponible se disent ; l'échec
 * d'un document sous ce document (le message qui le nomme à sa place s'il vient d'être retiré, un autre en tête des
 * documents), celui de « Atualizar » au-dessus du pied,
 * celui d'une relecture automatique en haut ; un document retiré se dit à sa place, nommé ; un refus définitif retire
 * la fiche gardée, une coupure de réseau, une session expirée, un 429 ou un 5xx la gardent (avec ses dates, plus
 * « Hoje », le lendemain) ; de deux relectures qui se croisent, la fiche affichée n'est jamais remplacée ni retirée
 * par une plus ancienne et seule la dernière lancée dit l'échec, sans effacer celui d'un document dit après son
 * lancement ; rien ne s'ouvre une fois la fiche quittée. L'horloge du téléphone est figée au 18/12/2026, le jour de la
 * fiche simulée.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { ChantierDuTelephone, ContextePointage } from '@/lib/btp/pointage-regles'
import type { FicheObraEquipa, LienDocumentObra } from '@/lib/btp/documents-obra'
import { ErreurApi, ErreurReseau } from '@/apps/equipe/src/erreurs'
import { dateLisible } from '@/apps/equipe/src/format'
import { Obra } from '@/apps/equipe/src/ecrans/Obra'
import { Pointage } from '@/apps/equipe/src/ecrans/Pointage'

// Constantes du build de l'appli (apps/equipe/src/globals.d.ts), que le tsc de la racine ne lit pas : Obra.tsx lit
// __SUPABASE_URL__ (simulée plus bas), api.ts, liens.ts et supabase.ts les autres.
declare global {
  const __SUPABASE_URL__: string
  const __SUPABASE_ANON_KEY__: string
  const __BASE_API__: string
}

const m = vi.hoisted(() => ({
  appelApi: vi.fn(),
  ouvrir: vi.fn(),
}))

vi.mock('@/apps/equipe/src/api', () => ({
  appelApi: m.appelApi,
  fuseauDuTelephone: () => 'Europe/Lisbon',
}))
vi.mock('@capacitor/browser', () => ({ Browser: { open: m.ouvrir } }))
// Client Supabase de l'appli : il lit les constantes du build au chargement ; « Sair » n'est pas touché ici.
vi.mock('@/apps/equipe/src/supabase', () => ({ supabase: { auth: { signOut: vi.fn() } } }))
// Pas de GPS dans jsdom : la position reste inconnue (aucune distance sur les cartes).
vi.mock('@/apps/equipe/src/position', async importOriginal => ({
  ...(await importOriginal<typeof import('@/apps/equipe/src/position')>()),
  suivrePosition: () => () => undefined,
}))

const STOCKAGE = 'https://projet-equipa.supabase.co'

const CHANTIER: ChantierDuTelephone = {
  id: '6f1d2c3b-4a59-4e6f-8a7b-9c0d1e2f3a4b',
  titre: 'Moradia Silva',
  adresse: 'Rua X 1, Porto',
  latitude: 41.15,
  longitude: -8.61,
  rayonM: 150,
}

const AUTRE: ChantierDuTelephone = {
  id: '7a2e3d4c-5b6a-4f70-9b8c-0d1e2f3a4b5c',
  titre: 'Armazém Norte',
  adresse: '',
  latitude: null,
  longitude: null,
  rayonM: 150,
}

const CONTEXTE: ContextePointage = {
  gerant: false,
  rattachement: 'relie',
  moi: { id: 'membre-paulo', nom: 'Paulo' },
  chantiers: [CHANTIER, AUTRE],
  pointageEnCours: null,
  pointagesOublies: [],
  historique: [],
  pointageAutoActive: false,
  reglageDisponible: true,
}

const LISTA = {
  id: 'doc-lista',
  chantierId: CHANTIER.id,
  categorie: 'materiais' as const,
  titre: 'Lista de compras',
  nomFichier: 'lista.pdf',
  typeMime: 'application/pdf',
  taille: 250_000,
  creeLe: '2026-12-17T10:00:00.000Z',
}

const COLA = {
  id: 'doc-cola',
  chantierId: CHANTIER.id,
  categorie: 'fichas_tecnicas' as const,
  titre: 'Cola de azulejo',
  nomFichier: 'cola.jpg',
  typeMime: 'image/jpeg',
  taille: 1_200_000,
  creeLe: '2026-12-16T09:00:00.000Z',
}

const ETAPE = {
  id: 'etape-laje',
  nom: 'Betonagem da laje',
  debut: '2026-12-18',
  fin: '2026-12-19',
  heureDebut: '08:00',
  heureFin: '17:00',
  responsable: 'Carlos',
  avancement: 40,
}

const FICHE: FicheObraEquipa = {
  obra: {
    id: CHANTIER.id,
    titre: 'Moradia Silva',
    adresse: 'Rua X 1, Porto',
    latitude: 41.15,
    longitude: -8.61,
    dateDebut: '2026-12-01',
    dateFin: '2027-01-15',
  },
  aujourdhui: '2026-12-18',
  horizonJours: 31,
  planning: [
    { jour: '2026-12-18', taches: [ETAPE] },
    { jour: '2026-12-19', taches: [ETAPE] },
  ],
  // Volontairement dans le désordre : la fiche range par catégorie (Materiais avant Fichas técnicas).
  documents: [COLA, LISTA],
  documentsDisponibles: true,
}

const LIEN: LienDocumentObra = {
  url: `${STOCKAGE}/storage/v1/object/sign/documents-obra/societe/obra_doc-lista.pdf?token=abc`,
  expiresInSeconds: 600,
  nom: 'lista.pdf',
  typeMime: 'application/pdf',
}

/** Réseau simulé : chaque route lue par l'appli rend sa réponse, ou l'échec donné. */
function reseau(reponses: { fiche?: () => Promise<unknown>; lien?: () => Promise<unknown> } = {}): void {
  m.appelApi.mockImplementation(async (chemin: string) => {
    if (chemin === '/api/btp/pointage') return CONTEXTE
    if (chemin === '/api/btp/equipa/obra') return reponses.fiche ? reponses.fiche() : FICHE
    if (chemin.startsWith('/api/btp/documents-obra/')) return reponses.lien ? reponses.lien() : LIEN
    throw new Error(`appel inattendu : ${chemin}`)
  })
}

const appelsA = (chemin: string) => m.appelApi.mock.calls.filter(([c]) => c === chemin)
const sectionDocuments = () => screen.getByRole('heading', { level: 2, name: 'Documentos' }).closest('section') as HTMLElement

function rendreFiche(langue: 'pt' | 'fr' = 'pt') {
  const surRetour = vi.fn()
  const seDeconnecter = vi.fn()
  render(<Obra langue={langue} chantier={CHANTIER} surRetour={surRetour} seDeconnecter={seDeconnecter} />)
  return { surRetour, seDeconnecter }
}

let defilement: ReturnType<typeof vi.spyOn>

beforeEach(() => {
  m.appelApi.mockReset()
  m.ouvrir.mockReset()
  m.ouvrir.mockResolvedValue(undefined)
  vi.stubGlobal('__SUPABASE_URL__', STOCKAGE)
  defilement = vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined)
  // Horloge du téléphone : le 18/12/2026 au matin, le jour de la fiche simulée (« Hoje », « Amanhã »).
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 11, 18, 9, 0))
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  defilement.mockRestore()
  // Posé par un test (Object.defineProperty) : retiré, celui du prototype reste.
  delete (document as unknown as Record<string, unknown>).visibilityState
})

describe('onglet Obras → fiche d’une obra', () => {
  it('la carte d’une obra ouvre sa fiche, en haut de l’écran, et « ‹ Obras » ramène à la liste', async () => {
    reseau()
    render(<Pointage langue="pt" />)
    fireEvent.click(await screen.findByRole('tab', { name: 'Obras' }))

    const carte = screen.getByRole('button', { name: /Moradia Silva/ })
    expect(carte).toHaveTextContent('Rua X 1, Porto')
    fireEvent.click(carte)

    expect(await screen.findByRole('heading', { level: 1, name: 'Moradia Silva' })).toBeInTheDocument()
    expect(await screen.findAllByText('Betonagem da laje')).toHaveLength(2)
    expect(appelsA('/api/btp/equipa/obra')).toEqual([
      ['/api/btp/equipa/obra', { requete: { obra: CHANTIER.id, fuseau: 'Europe/Lisbon', langue: 'pt' } }],
    ])
    expect(defilement).toHaveBeenCalledWith(0, 0)

    fireEvent.click(screen.getByRole('button', { name: '‹ Obras' }))
    expect(screen.getByRole('tab', { name: 'Obras' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('button', { name: /Armazém Norte/ })).toBeInTheDocument()
    expect(screen.queryByText('Betonagem da laje')).not.toBeInTheDocument()
  })

  it('l’onglet Horas garde ses cartes : seul « Entrada » s’y touche', async () => {
    reseau()
    render(<Pointage langue="pt" />)
    await screen.findByRole('tab', { name: 'Horas' })
    expect(screen.queryByRole('button', { name: /Moradia Silva/ })).not.toBeInTheDocument()
    expect(screen.getByText('Moradia Silva').tagName).toBe('P')
  })
})

describe('fiche d’une obra', () => {
  it('adresse, période, « Abrir no mapa » vers Plans, planning du jour et documents par catégorie', async () => {
    reseau()
    rendreFiche()
    await screen.findAllByText('Betonagem da laje')

    expect(screen.getByText('Rua X 1, Porto')).toBeInTheDocument()
    expect(screen.getByText('De 01/12/2026 a 15/01/2027')).toBeInTheDocument()
    const plans = screen.getByRole('link', { name: 'Abrir no mapa' })
    expect(plans).toHaveAttribute('href', 'https://maps.apple.com/?ll=41.15,-8.61&q=Rua%20X%201%2C%20Porto')
    expect(plans).toHaveAttribute('target', '_blank')
    expect(plans).toHaveAttribute('rel', 'noopener noreferrer')

    expect(screen.getAllByRole('heading', { level: 3 }).map(titre => titre.textContent)).toEqual([
      'Hoje',
      'Amanhã',
      'Materiais a comprar',
      'Fichas técnicas e modo de utilização',
    ])
    expect(screen.getAllByText('08:00 — 17:00')).toHaveLength(2)
    expect(screen.getAllByText('Responsável: Carlos')).toHaveLength(2)
    expect(screen.getAllByText('Avanço: 40%')).toHaveLength(2)

    const lista = screen.getByRole('button', { name: /Lista de compras/ })
    expect(lista).toHaveTextContent('PDF · 244 KB')
    expect(screen.getByRole('button', { name: /Cola de azulejo/ })).toHaveTextContent('Imagem · 1,1 MB')
  })

  it('un document s’ouvre par son adresse signée dans la feuille Safari, un seul à la fois', async () => {
    let livrer: (lien: LienDocumentObra) => void = () => undefined
    reseau({ lien: () => new Promise(resoudre => { livrer = resoudre }) })
    rendreFiche()
    const lista = await screen.findByRole('button', { name: /Lista de compras/ })
    const cola = screen.getByRole('button', { name: /Cola de azulejo/ })

    fireEvent.click(lista)
    expect(appelsA('/api/btp/documents-obra/doc-lista')).toEqual([
      ['/api/btp/documents-obra/doc-lista', { requete: { fuseau: 'Europe/Lisbon' } }],
    ])
    expect(lista).toHaveTextContent('A abrir...')
    expect(lista).toBeDisabled()
    expect(cola).toBeDisabled()
    fireEvent.click(cola)
    expect(appelsA('/api/btp/documents-obra/doc-cola')).toHaveLength(0)

    await act(async () => livrer(LIEN))
    expect(m.ouvrir).toHaveBeenCalledWith({ url: LIEN.url })
    await waitFor(() => expect(cola).toBeEnabled())
    expect(lista).toHaveTextContent('PDF · 244 KB')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it.each([
    ['un autre site', 'https://exemple.com/lista.pdf'],
    ['le stockage en clair (http)', `${STOCKAGE.replace('https:', 'http:')}/storage/v1/object/sign/x.pdf`],
    ['une adresse illisible', 'pas une adresse'],
  ])('une adresse hors du stockage de l’appli n’est jamais ouverte : %s', async (_cas, url) => {
    reseau({ lien: async () => ({ ...LIEN, url }) })
    rendreFiche()
    fireEvent.click(await screen.findByRole('button', { name: /Lista de compras/ }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível abrir este documento. Tente de novo.')
    expect(m.ouvrir).not.toHaveBeenCalled()
  })

  it('document retiré entre-temps : la fiche est relue, et le message le dit', async () => {
    let lectures = 0
    reseau({
      fiche: async () => (++lectures === 1 ? FICHE : { ...FICHE, documents: [COLA] }),
      lien: async () => {
        throw new ErreurApi(404, 'introuvable')
      },
    })
    rendreFiche()
    fireEvent.click(await screen.findByRole('button', { name: /Lista de compras/ }))

    expect(await screen.findByRole('alert')).toHaveTextContent('O documento “Lista de compras” já não está disponível.')
    // Le premier document a disparu de la liste relue : l'échec se dit à sa place, en tête des documents.
    expect(within(sectionDocuments()).getByRole('heading', { level: 2 }).nextElementSibling).toBe(screen.getByRole('alert'))
    expect(appelsA('/api/btp/equipa/obra')).toHaveLength(2)
    expect(screen.queryByRole('button', { name: /Lista de compras/ })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Cola de azulejo/ })).toBeEnabled()
    expect(m.ouvrir).not.toHaveBeenCalled()
  })

  it('document retiré au milieu d’une longue liste : le message prend sa place, sous le document d’avant', async () => {
    const fichas = Array.from({ length: 10 }, (_, i) => ({ ...COLA, id: `doc-ficha-${i + 1}`, titre: `Ficha ${i + 1}` }))
    const sansLaNeuvieme = fichas.filter(ficha => ficha.id !== 'doc-ficha-9')
    let lectures = 0
    reseau({
      fiche: async () => ({ ...FICHE, documents: ++lectures === 1 ? fichas : sansLaNeuvieme }),
      lien: async () => {
        throw new ErreurApi(404, 'introuvable')
      },
    })
    rendreFiche()
    fireEvent.click(await screen.findByRole('button', { name: /Ficha 9/ }))

    const alerte = await screen.findByRole('alert')
    expect(alerte).toHaveTextContent('O documento “Ficha 9” já não está disponível.')
    expect(screen.getByRole('button', { name: /Ficha 8/ }).nextElementSibling).toBe(alerte)
    expect(screen.queryByRole('button', { name: /Ficha 9/ })).not.toBeInTheDocument()
    expect(appelsA('/api/btp/equipa/obra')).toHaveLength(2)
  })

  it('document refusé, relecture sans réseau : la fiche reste, et l’échec se dit sous le document touché', async () => {
    let lectures = 0
    reseau({
      fiche: async () => {
        if (++lectures === 1) return FICHE
        throw new ErreurReseau()
      },
      lien: async () => {
        throw new ErreurApi(404, 'introuvable')
      },
    })
    rendreFiche()
    const cola = await screen.findByRole('button', { name: /Cola de azulejo/ })
    fireEvent.click(cola)

    const alerte = await screen.findByRole('alert')
    expect(alerte).toHaveTextContent('Sem ligação. Verifique a rede e tente de novo.')
    expect(cola.nextElementSibling).toBe(alerte)
    expect(screen.getAllByText('Betonagem da laje')).toHaveLength(2)
  })

  it('document d’une obra plus affectée : la relecture dit pourquoi, et la fiche gardée disparaît', async () => {
    let lectures = 0
    reseau({
      fiche: async () => {
        if (++lectures === 1) return FICHE
        throw new ErreurApi(404, 'chantier_non_affecte')
      },
      lien: async () => {
        throw new ErreurApi(404, 'introuvable')
      },
    })
    rendreFiche()
    fireEvent.click(await screen.findByRole('button', { name: /Lista de compras/ }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Esta obra não lhe está atribuída (ou já não está em curso).')
    expect(screen.getAllByRole('alert')).toHaveLength(1)
    expect(screen.queryByText('Betonagem da laje')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Lista de compras/ })).not.toBeInTheDocument()
    expect(m.ouvrir).not.toHaveBeenCalled()
  })

  it('un échec d’ouverture se dit sous le document touché, même au bas d’une longue liste', async () => {
    const fichas = Array.from({ length: 10 }, (_, i) => ({ ...COLA, id: `doc-ficha-${i + 1}`, titre: `Ficha ${i + 1}` }))
    reseau({
      fiche: async () => ({ ...FICHE, documents: fichas }),
      lien: async () => {
        throw new ErreurReseau()
      },
    })
    rendreFiche()
    const derniere = await screen.findByRole('button', { name: /Ficha 10/ })
    fireEvent.click(derniere)

    const alerte = await screen.findByRole('alert')
    expect(alerte).toHaveTextContent('Sem ligação. Verifique a rede e tente de novo.')
    expect(derniere.nextElementSibling).toBe(alerte)
    expect(screen.getAllByRole('alert')).toHaveLength(1)
    await waitFor(() => expect(derniere).toBeEnabled())
    expect(appelsA('/api/btp/equipa/obra')).toHaveLength(1)
  })

  it('fiche quittée pendant la demande d’adresse : rien ne s’ouvre par-dessus la liste des obras', async () => {
    let livrer: (lien: LienDocumentObra) => void = () => undefined
    reseau({ lien: () => new Promise(resoudre => { livrer = resoudre }) })
    render(<Pointage langue="pt" />)
    fireEvent.click(await screen.findByRole('tab', { name: 'Obras' }))
    fireEvent.click(screen.getByRole('button', { name: /Moradia Silva/ }))
    fireEvent.click(await screen.findByRole('button', { name: /Lista de compras/ }))
    expect(appelsA('/api/btp/documents-obra/doc-lista')).toHaveLength(1)

    fireEvent.click(screen.getByRole('button', { name: '‹ Obras' }))
    expect(screen.getByRole('button', { name: /Armazém Norte/ })).toBeInTheDocument()
    await act(async () => livrer(LIEN))
    expect(m.ouvrir).not.toHaveBeenCalled()
  })

  it('feuille Safari indisponible : le dire, sans rien ouvrir d’autre', async () => {
    reseau()
    m.ouvrir.mockRejectedValue(new Error('indisponible'))
    rendreFiche()
    fireEvent.click(await screen.findByRole('button', { name: /Lista de compras/ }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível abrir o navegador. Tente de novo.')
    expect(m.ouvrir).toHaveBeenCalledTimes(1)
  })

  it('obra plus affectée : le message du pointage, et la carte reste utilisable avec l’adresse connue', async () => {
    reseau({
      fiche: async () => {
        throw new ErreurApi(404, 'chantier_non_affecte')
      },
    })
    rendreFiche()
    expect(await screen.findByRole('alert')).toHaveTextContent('Esta obra não lhe está atribuída (ou já não está em curso).')
    expect(screen.getByRole('heading', { level: 1, name: 'Moradia Silva' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Abrir no mapa' })).toHaveAttribute(
      'href',
      'https://maps.apple.com/?ll=41.15,-8.61&q=Rua%20X%201%2C%20Porto',
    )
    expect(screen.queryByText('Planeamento')).not.toBeInTheDocument()
  })

  it('obra retirée depuis l’ouverture de la fiche : la relecture le dit, et la fiche gardée disparaît', async () => {
    let lectures = 0
    reseau({
      fiche: async () => {
        if (++lectures === 1) return FICHE
        throw new ErreurApi(404, 'chantier_non_affecte')
      },
    })
    rendreFiche()
    await screen.findAllByText('Betonagem da laje')
    fireEvent.click(screen.getByRole('button', { name: 'Atualizar' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Esta obra não lhe está atribuída (ou já não está em curso).')
    expect(screen.queryByText('Betonagem da laje')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Lista de compras/ })).not.toBeInTheDocument()
  })

  it.each([
    [401, 'non_authentifie', 'A sua sessão terminou. Entre de novo.', true],
    [429, 'trop_de_demandes', 'Demasiados pedidos seguidos. Aguarde um minuto e tente de novo.', false],
    [503, 'perimetre_illisible', 'O serviço não está disponível de momento. Tente de novo dentro de instantes.', false],
  ])('« Atualizar » refusé (%i %s) : la fiche reste, et l’échec se dit au-dessus du pied', async (statut, code, message, reconnexion) => {
    let lectures = 0
    reseau({
      fiche: async () => {
        if (++lectures === 1) return FICHE
        throw new ErreurApi(statut, code)
      },
    })
    rendreFiche()
    await screen.findAllByText('Betonagem da laje')
    fireEvent.click(screen.getByRole('button', { name: 'Atualizar' }))

    const alerte = await screen.findByRole('alert')
    expect(alerte).toHaveTextContent(message)
    expect(alerte.nextElementSibling?.tagName).toBe('FOOTER')
    expect(screen.getAllByText('Betonagem da laje')).toHaveLength(2)
    expect(screen.getByRole('button', { name: /Lista de compras/ })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Entrar de novo' }) !== null).toBe(reconnexion)
  })

  it('le lendemain, fiche gardée faute de réseau : utile hors ligne, avec ses dates au lieu de « Hoje » et « Amanhã »', async () => {
    let lectures = 0
    reseau({
      fiche: async () => {
        if (++lectures === 1) return FICHE
        throw new ErreurReseau()
      },
    })
    rendreFiche()
    expect(await screen.findByRole('heading', { level: 3, name: 'Hoje' })).toBeInTheDocument()

    vi.setSystemTime(new Date(2026, 11, 19, 7, 30))
    await act(async () => {
      window.dispatchEvent(new Event('online'))
    })
    const alerte = await screen.findByRole('alert')
    expect(alerte).toHaveTextContent('Sem ligação. Verifique a rede e tente de novo.')
    // Relecture automatique (retour du réseau) : l'échec se dit en haut, sous le titre.
    expect(alerte.previousElementSibling?.tagName).toBe('HEADER')
    expect(screen.getAllByRole('heading', { level: 3 }).map(titre => titre.textContent)).toEqual([
      dateLisible('2026-12-18', 'pt'),
      dateLisible('2026-12-19', 'pt'),
      'Materiais a comprar',
      'Fichas técnicas e modo de utilização',
    ])
    expect(screen.getByRole('button', { name: /Lista de compras/ })).toBeEnabled()
  })

  it('retour au premier plan sans réseau : la fiche reste, et l’échec se dit en haut', async () => {
    let lectures = 0
    reseau({
      fiche: async () => {
        if (++lectures === 1) return FICHE
        throw new ErreurReseau()
      },
    })
    rendreFiche()
    await screen.findAllByText('Betonagem da laje')

    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true })
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    const alerte = await screen.findByRole('alert')
    expect(alerte).toHaveTextContent('Sem ligação. Verifique a rede e tente de novo.')
    expect(alerte.previousElementSibling?.tagName).toBe('HEADER')
    expect(screen.getAllByText('Betonagem da laje')).toHaveLength(2)
    expect(appelsA('/api/btp/equipa/obra')).toHaveLength(2)
  })

  /** Réseau dont chaque lecture de la fiche attend qu'on la livre ou la fasse échouer : pour croiser deux relectures. */
  function lecturesEnAttente() {
    const lectures: Array<{ livrer: (fiche: FicheObraEquipa) => void; echouer: (cause: unknown) => void }> = []
    reseau({
      fiche: () =>
        new Promise((livrer, echouer) => {
          lectures.push({ livrer, echouer })
        }),
    })
    return lectures
  }

  it('deux relectures qui se croisent : la plus ancienne, finie après la dernière, ne change rien', async () => {
    const lectures = lecturesEnAttente()
    rendreFiche()
    await act(async () => lectures[0].livrer(FICHE))
    await screen.findAllByText('Betonagem da laje')

    // « Atualizar », puis le réseau revient : deux relectures en cours.
    fireEvent.click(screen.getByRole('button', { name: 'Atualizar' }))
    await act(async () => {
      window.dispatchEvent(new Event('online'))
    })
    expect(lectures).toHaveLength(3)

    // La dernière lancée rend la fiche à jour, sans « Lista de compras »…
    await act(async () => lectures[2].livrer({ ...FICHE, documents: [COLA] }))
    expect(screen.getByRole('button', { name: 'Atualizar' })).toBeEnabled()
    expect(screen.queryByRole('button', { name: /Lista de compras/ })).not.toBeInTheDocument()

    // … puis la plus ancienne finit, en retard : l'ancienne fiche ne revient pas.
    await act(async () => lectures[1].livrer(FICHE))
    expect(screen.queryByRole('button', { name: /Lista de compras/ })).not.toBeInTheDocument()
  })

  it('deux relectures qui se croisent : l’échec de la plus ancienne ne s’affiche pas, la dernière reste attendue', async () => {
    const lectures = lecturesEnAttente()
    rendreFiche()
    await act(async () => lectures[0].livrer(FICHE))
    await screen.findAllByText('Betonagem da laje')
    fireEvent.click(screen.getByRole('button', { name: 'Atualizar' }))
    await act(async () => {
      window.dispatchEvent(new Event('online'))
    })

    // La plus ancienne échoue pendant que la dernière est en cours : rien ne s'affiche, et la relecture continue.
    await act(async () => lectures[1].echouer(new ErreurReseau()))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'A atualizar...' })).toBeDisabled()

    await act(async () => lectures[2].livrer(FICHE))
    expect(screen.getByRole('button', { name: 'Atualizar' })).toBeEnabled()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('deux relectures qui se croisent : la fiche reçue de la plus ancienne reste, avec l’échec de la dernière', async () => {
    const lectures = lecturesEnAttente()
    rendreFiche()
    await act(async () => lectures[0].livrer(FICHE))
    await screen.findAllByText('Betonagem da laje')
    fireEvent.click(screen.getByRole('button', { name: 'Atualizar' }))
    await act(async () => {
      window.dispatchEvent(new Event('online'))
    })

    // La plus ancienne rend une fiche plus fraîche (« Lista de compras » retirée) : affichée, la dernière reste attendue.
    await act(async () => lectures[1].livrer({ ...FICHE, documents: [COLA] }))
    expect(screen.queryByRole('button', { name: /Lista de compras/ })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'A atualizar...' })).toBeDisabled()

    // La dernière échoue faute de réseau : son échec se dit, en haut, et la fiche reçue reste.
    await act(async () => lectures[2].echouer(new ErreurReseau()))
    const alerte = screen.getByRole('alert')
    expect(alerte).toHaveTextContent('Sem ligação. Verifique a rede e tente de novo.')
    expect(alerte.previousElementSibling?.tagName).toBe('HEADER')
    expect(screen.queryByRole('button', { name: /Lista de compras/ })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Cola de azulejo/ })).toBeEnabled()
  })

  it('deux relectures qui se croisent : après le refus définitif de la dernière, la plus ancienne ne remet pas la fiche', async () => {
    const lectures = lecturesEnAttente()
    rendreFiche()
    await act(async () => lectures[0].livrer(FICHE))
    await screen.findAllByText('Betonagem da laje')
    fireEvent.click(screen.getByRole('button', { name: 'Atualizar' }))
    await act(async () => {
      window.dispatchEvent(new Event('online'))
    })

    await act(async () => lectures[2].echouer(new ErreurApi(404, 'chantier_non_affecte')))
    expect(screen.getByRole('alert')).toHaveTextContent('Esta obra não lhe está atribuída (ou já não está em curso).')
    expect(screen.queryByText('Betonagem da laje')).not.toBeInTheDocument()

    await act(async () => lectures[1].livrer(FICHE))
    expect(screen.queryByText('Betonagem da laje')).not.toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent('Esta obra não lhe está atribuída (ou já não está em curso).')
  })

  it('deux relectures qui se croisent : le refus définitif de la plus ancienne, arrivé après la fiche de la dernière, ne la retire pas', async () => {
    const lectures = lecturesEnAttente()
    rendreFiche()
    await act(async () => lectures[0].livrer(FICHE))
    await screen.findAllByText('Betonagem da laje')
    fireEvent.click(screen.getByRole('button', { name: 'Atualizar' }))
    await act(async () => {
      window.dispatchEvent(new Event('online'))
    })

    // La dernière lancée rend la fiche à jour ; la plus ancienne est refusée ensuite (obra plus affectée, d'après elle).
    await act(async () => lectures[2].livrer({ ...FICHE, documents: [COLA] }))
    await act(async () => lectures[1].echouer(new ErreurApi(404, 'chantier_non_affecte')))
    expect(screen.getByRole('button', { name: /Cola de azulejo/ })).toBeEnabled()
    expect(screen.getAllByText('Betonagem da laje')).toHaveLength(2)
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Atualizar' })).toBeEnabled()
  })

  it('échec d’un document : une relecture lancée avant lui ne l’efface pas en réussissant, une lancée après, si', async () => {
    const lectures: Array<(fiche: FicheObraEquipa) => void> = []
    reseau({
      fiche: () =>
        new Promise(livrer => {
          lectures.push(livrer)
        }),
      lien: async () => {
        throw new ErreurApi(500, 'erreur_serveur')
      },
    })
    rendreFiche()
    await act(async () => lectures[0](FICHE))
    const cola = await screen.findByRole('button', { name: /Cola de azulejo/ })

    // Retour au premier plan : une relecture part ; pendant qu'elle attend, le salarié touche un document, qui échoue.
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true })
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    expect(lectures).toHaveLength(2)
    fireEvent.click(cola)
    const alerte = await screen.findByRole('alert')
    expect(alerte).toHaveTextContent('O serviço não está disponível de momento. Tente de novo dentro de instantes.')
    expect(cola.nextElementSibling).toBe(alerte)

    // La relecture réussit ensuite : le document ne s'est pas ouvert, son échec reste dit sous lui.
    await act(async () => lectures[1](FICHE))
    expect(screen.getByRole('button', { name: 'Atualizar' })).toBeEnabled()
    expect(screen.getByRole('alert')).toHaveTextContent('O serviço não está disponível de momento.')
    expect(screen.getByRole('button', { name: /Cola de azulejo/ }).nextElementSibling).toBe(screen.getByRole('alert'))
    expect(m.ouvrir).not.toHaveBeenCalled()

    // Une relecture lancée après l'échec, elle, l'efface en réussissant.
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await act(async () => lectures[2](FICHE))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('échec d’un document : une relecture lancée pendant la demande d’adresse ne l’efface pas', async () => {
    const lectures: Array<(fiche: FicheObraEquipa) => void> = []
    const liens: Array<(cause: unknown) => void> = []
    reseau({
      fiche: () =>
        new Promise(livrer => {
          lectures.push(livrer)
        }),
      lien: () =>
        new Promise((_, echouer) => {
          liens.push(echouer)
        }),
    })
    rendreFiche()
    await act(async () => lectures[0](FICHE))
    fireEvent.click(await screen.findByRole('button', { name: /Cola de azulejo/ }))
    await waitFor(() => expect(liens).toHaveLength(1))

    // Le réseau revient pendant la demande d'adresse : une relecture part, puis l'adresse échoue.
    await act(async () => {
      window.dispatchEvent(new Event('online'))
    })
    expect(lectures).toHaveLength(2)
    await act(async () => liens[0](new ErreurApi(500, 'erreur_serveur')))
    expect(screen.getByRole('button', { name: /Cola de azulejo/ }).nextElementSibling).toBe(screen.getByRole('alert'))

    // Cette relecture, lancée avant que l'échec se dise, ne l'efface pas en réussissant.
    await act(async () => lectures[1](FICHE))
    expect(screen.getByRole('alert')).toHaveTextContent('O serviço não está disponível de momento.')
    expect(screen.getByRole('button', { name: /Cola de azulejo/ }).nextElementSibling).toBe(screen.getByRole('alert'))
    expect(m.ouvrir).not.toHaveBeenCalled()
  })

  it('document disparu de la fiche relue : un échec qui ne le nomme pas se dit en tête des documents', async () => {
    const lectures: Array<(fiche: FicheObraEquipa) => void> = []
    reseau({
      fiche: () =>
        new Promise(livrer => {
          lectures.push(livrer)
        }),
      lien: async () => {
        throw new ErreurApi(500, 'erreur_serveur')
      },
    })
    rendreFiche()
    await act(async () => lectures[0](FICHE))
    const cola = await screen.findByRole('button', { name: /Cola de azulejo/ })
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true })
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    fireEvent.click(cola)
    expect(await screen.findByRole('alert')).toHaveTextContent('O serviço não está disponível de momento.')

    // La relecture, lancée avant l'échec, rend une fiche sans « Cola de azulejo » : le message, qui ne la nomme pas,
    // ne passe pas sous « Lista de compras », qu'il semblerait désigner.
    await act(async () => lectures[1]({ ...FICHE, documents: [LISTA] }))
    expect(screen.getByRole('alert')).toHaveTextContent('O serviço não está disponível de momento.')
    expect(within(sectionDocuments()).getByRole('heading', { level: 2 }).nextElementSibling).toBe(screen.getByRole('alert'))
  })

  it('document retiré, relecture sans réseau, puis fiche plus ancienne sans lui : l’échec se dit en tête des documents', async () => {
    const lectures: Array<{ livrer: (fiche: FicheObraEquipa) => void; echouer: (cause: unknown) => void }> = []
    reseau({
      fiche: () =>
        new Promise((livrer, echouer) => {
          lectures.push({ livrer, echouer })
        }),
      lien: async () => {
        throw new ErreurApi(404, 'introuvable')
      },
    })
    rendreFiche()
    await act(async () => lectures[0].livrer(FICHE))
    const cola = await screen.findByRole('button', { name: /Cola de azulejo/ })
    // Une relecture part (retour au premier plan) ; le salarié touche « Cola de azulejo », retirée : la fiche est relue.
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true })
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    fireEvent.click(cola)
    await waitFor(() => expect(lectures).toHaveLength(3))

    // Cette relecture échoue faute de réseau : l'échec se dit sous le document, encore affiché.
    await act(async () => lectures[2].echouer(new ErreurReseau()))
    expect(cola.nextElementSibling).toBe(screen.getByRole('alert'))

    // La relecture plus ancienne rend ensuite une fiche sans lui : « Sem ligação », qui ne le nomme pas, passe en tête.
    await act(async () => lectures[1].livrer({ ...FICHE, documents: [LISTA] }))
    expect(screen.getByRole('alert')).toHaveTextContent('Sem ligação. Verifique a rede e tente de novo.')
    expect(within(sectionDocuments()).getByRole('heading', { level: 2 }).nextElementSibling).toBe(screen.getByRole('alert'))
  })

  it('deux relectures qui se croisent : la plus ancienne, réussie après l’échec de la dernière, n’efface pas cet échec', async () => {
    const lectures = lecturesEnAttente()
    rendreFiche()
    await act(async () => lectures[0].livrer(FICHE))
    await screen.findAllByText('Betonagem da laje')
    fireEvent.click(screen.getByRole('button', { name: 'Atualizar' }))
    await act(async () => {
      window.dispatchEvent(new Event('online'))
    })

    await act(async () => lectures[2].echouer(new ErreurReseau()))
    await act(async () => lectures[1].livrer({ ...FICHE, documents: [COLA] }))
    // La fiche plus fraîche s'affiche ; l'échec reste celui de la dernière relecture lancée.
    expect(screen.queryByRole('button', { name: /Lista de compras/ })).not.toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent('Sem ligação. Verifique a rede e tente de novo.')
    expect(screen.getByRole('button', { name: 'Atualizar' })).toBeEnabled()
  })

  it('premier chargement doublé (retour du réseau) : la première fiche reçue s’affiche sans attendre la seconde', async () => {
    const lectures = lecturesEnAttente()
    rendreFiche()
    await act(async () => {
      window.dispatchEvent(new Event('online'))
    })
    expect(lectures).toHaveLength(2)

    await act(async () => lectures[0].livrer(FICHE))
    expect(screen.getAllByText('Betonagem da laje')).toHaveLength(2)
    expect(screen.queryByText('A carregar...')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'A atualizar...' })).toBeDisabled()

    await act(async () => lectures[1].livrer(FICHE))
    expect(screen.getByRole('button', { name: 'Atualizar' })).toBeEnabled()
  })

  it('étape sans horaire ni avancement, responsable avec un « $ » : affiché tel quel', async () => {
    const pintura = { ...ETAPE, id: 'etape-pintura', nom: 'Pintura', heureDebut: null, heureFin: null, responsable: 'Equipa $& Filhos', avancement: 0 }
    reseau({ fiche: async () => ({ ...FICHE, planning: [{ jour: '2026-12-18', taches: [pintura] }] }) })
    rendreFiche()
    expect(await screen.findByText('Responsável: Equipa $& Filhos')).toBeInTheDocument()
    expect(screen.queryByText(/Avanço/)).not.toBeInTheDocument()
    expect(screen.queryByText(/08:00/)).not.toBeInTheDocument()
  })

  it('session expirée : « Entrar de novo » déconnecte ce téléphone', async () => {
    reseau({
      fiche: async () => {
        throw new ErreurApi(401, 'non_authentifie')
      },
    })
    const { seDeconnecter } = rendreFiche()
    expect(await screen.findByRole('alert')).toHaveTextContent('A sua sessão terminou. Entre de novo.')
    expect(screen.queryByRole('button', { name: 'Atualizar' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Entrar de novo' }))
    expect(seDeconnecter).toHaveBeenCalledTimes(1)
  })

  it('rien de prévu : la période regardée par le serveur, et aucun document', async () => {
    reseau({ fiche: async () => ({ ...FICHE, planning: [], documents: [] }) })
    rendreFiche()
    expect(await screen.findByText('Nenhuma etapa prevista nos próximos 31 dias.')).toBeInTheDocument()
    expect(screen.getByText('Ainda não há documentos para esta obra.')).toBeInTheDocument()
  })

  it('« Atualizar » relit la fiche ; « ‹ Obras » revient à la liste', async () => {
    reseau()
    const { surRetour } = rendreFiche()
    await screen.findAllByText('Betonagem da laje')
    fireEvent.click(screen.getByRole('button', { name: 'Atualizar' }))
    await waitFor(() => expect(appelsA('/api/btp/equipa/obra')).toHaveLength(2))
    fireEvent.click(screen.getByRole('button', { name: '‹ Obras' }))
    expect(surRetour).toHaveBeenCalledTimes(1)
  })

  it('en français : Chantiers, Plans, Aujourd’hui, Demain, catégories et taille', async () => {
    reseau()
    rendreFiche('fr')
    await screen.findAllByText('Betonagem da laje')
    expect(screen.getByRole('button', { name: '‹ Chantiers' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Ouvrir dans Plans' })).toBeInTheDocument()
    expect(screen.getByText('Du 01/12/2026 au 15/01/2027')).toBeInTheDocument()
    const titres = screen.getAllByRole('heading', { level: 3 }).map(titre => titre.textContent)
    expect(titres).toEqual(['Aujourd’hui', 'Demain', 'Matériaux à acheter', 'Fiches techniques et mode d’emploi'])
    expect(screen.getAllByText('Avancement : 40 %')).toHaveLength(2)
    expect(within(screen.getByRole('button', { name: /Lista de compras/ })).getByText('PDF · 244 Ko')).toBeInTheDocument()
  })
})

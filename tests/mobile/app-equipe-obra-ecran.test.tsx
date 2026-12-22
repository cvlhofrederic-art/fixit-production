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
 * d'un document sous ce document (disparu de la fiche relue, le message qui le nomme prend sa place, un autre passe en
 * tête des documents), celui de « Atualizar » au-dessus du pied, celui d'une relecture automatique en haut, et aucun
 * n'efface l'autre ; un refus définitif retire la fiche gardée, une coupure de réseau, une session expirée, un 429 ou
 * un 5xx la gardent (avec ses dates, plus « Hoje », le lendemain) ; de deux relectures qui se croisent, la fiche
 * affichée n'est jamais remplacée ni retirée par une plus ancienne et seule la dernière lancée dit l'échec ; rien ne
 * s'ouvre une fois la fiche quittée ; au retour, la liste des obras est relue. L'horloge du téléphone est figée au 18/12/2026, le jour de la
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

    const retour = screen.getByRole('button', { name: 'Voltar às obras' })
    expect(retour).toHaveTextContent('‹ Obras')
    fireEvent.click(retour)
    expect(screen.getByRole('tab', { name: 'Obras' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('button', { name: /Armazém Norte/ })).toBeInTheDocument()
    expect(screen.queryByText('Betonagem da laje')).not.toBeInTheDocument()
  })

  it('obra retirée au salarié pendant qu’il ouvre sa fiche : au retour, la liste est relue et ne la propose plus', async () => {
    let affectee = true
    m.appelApi.mockImplementation(async (chemin: string) => {
      if (chemin === '/api/btp/pointage') return affectee ? CONTEXTE : { ...CONTEXTE, chantiers: [AUTRE] }
      throw new ErreurApi(404, 'chantier_non_affecte')
    })
    render(<Pointage langue="pt" />)
    fireEvent.click(await screen.findByRole('tab', { name: 'Obras' }))
    affectee = false
    fireEvent.click(screen.getByRole('button', { name: /Moradia Silva/ }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Esta obra não lhe está atribuída (ou já não está em curso).')

    fireEvent.click(screen.getByRole('button', { name: 'Voltar às obras' }))
    await waitFor(() => expect(screen.queryByRole('button', { name: /Moradia Silva/ })).not.toBeInTheDocument())
    expect(screen.getByRole('button', { name: /Armazém Norte/ })).toBeInTheDocument()
  })

  it('entrée en cours d’envoi : aucune fiche ne s’ouvre, et son refus se dit aussitôt sur la liste', async () => {
    let refuser: (cause: unknown) => void = () => undefined
    m.appelApi.mockImplementation((_chemin: string, options?: { methode?: string }) =>
      options?.methode === 'POST' ? new Promise((_, echouer) => { refuser = echouer }) : Promise.resolve(CONTEXTE),
    )
    render(<Pointage langue="pt" />)
    fireEvent.click((await screen.findAllByRole('button', { name: 'Registar entrada' }))[0])
    fireEvent.click(screen.getByRole('tab', { name: 'Obras' }))
    expect(screen.getByRole('button', { name: /Moradia Silva/ })).toBeDisabled()

    await act(async () => refuser(new ErreurApi(503, 'perimetre_illisible')))
    expect(screen.getByRole('alert')).toHaveTextContent('O serviço não está disponível de momento.')
    expect(screen.getByRole('button', { name: /Moradia Silva/ })).toBeEnabled()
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

    await waitFor(() => expect(screen.queryByRole('button', { name: /Lista de compras/ })).not.toBeInTheDocument())
    expect(screen.getByRole('alert')).toHaveTextContent('O documento « Lista de compras » já não está disponível.')
    // Le premier document a disparu de la liste relue : l'échec se dit à sa place, en tête des documents.
    expect(within(sectionDocuments()).getByRole('heading', { level: 2 }).nextElementSibling).toBe(screen.getByRole('alert'))
    expect(appelsA('/api/btp/equipa/obra')).toHaveLength(2)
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

    await waitFor(() => expect(screen.queryByRole('button', { name: /Ficha 9/ })).not.toBeInTheDocument())
    const alerte = screen.getByRole('alert')
    expect(alerte).toHaveTextContent('O documento « Ficha 9 » já não está disponível.')
    expect(screen.getByRole('button', { name: /Ficha 8/ }).nextElementSibling).toBe(alerte)
    expect(appelsA('/api/btp/equipa/obra')).toHaveLength(2)
  })

  it('document retiré, relecture sans réseau : la fiche reste, chaque échec se dit à sa place', async () => {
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

    await waitFor(() => expect(screen.getAllByRole('alert')).toHaveLength(2))
    const [enHaut, sousLeDocument] = screen.getAllByRole('alert')
    expect(enHaut).toHaveTextContent('Sem ligação. Verifique a rede e tente de novo.')
    expect(enHaut.previousElementSibling?.tagName).toBe('HEADER')
    expect(sousLeDocument).toHaveTextContent('O documento « Cola de azulejo » já não está disponível.')
    expect(cola.nextElementSibling).toBe(sousLeDocument)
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

    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Esta obra não lhe está atribuída (ou já não está em curso).'))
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

    fireEvent.click(screen.getByRole('button', { name: 'Voltar às obras' }))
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

    const alerte = await screen.findByRole('alert')
    expect(alerte).toHaveTextContent('Esta obra não lhe está atribuída (ou já não está em curso).')
    // Plus de fiche au-dessus du pied : le refus se dit en haut, même demandé par « Atualizar ».
    expect(alerte.previousElementSibling?.tagName).toBe('HEADER')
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
    await retourDuReseau()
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
    // Une relecture ne renvoie pas en haut le salarié qui lit le bas de la fiche : seule l'ouverture le fait.
    expect(defilement).toHaveBeenCalledTimes(1)
  })

  /** Le téléphone retrouve le réseau : l'écran relit la fiche. */
  const retourDuReseau = () =>
    act(async () => {
      window.dispatchEvent(new Event('online'))
    })

  /** Réseau dont chaque lecture de la fiche attend qu'on la livre ou la fasse échouer : pour croiser deux relectures. */
  function lecturesEnAttente(lien?: () => Promise<unknown>) {
    const lectures: Array<{ livrer: (fiche: FicheObraEquipa) => void; echouer: (cause: unknown) => void }> = []
    reseau({
      fiche: () =>
        new Promise((livrer, echouer) => {
          lectures.push({ livrer, echouer })
        }),
      lien,
    })
    return lectures
  }

  /** Fiche affichée, puis deux relectures en cours : « Atualizar » (lectures[1]), puis le retour du réseau (lectures[2]). */
  async function relecturesCroisees() {
    const lectures = lecturesEnAttente()
    rendreFiche()
    await act(async () => lectures[0].livrer(FICHE))
    fireEvent.click(await screen.findByRole('button', { name: 'Atualizar' }))
    await retourDuReseau()
    expect(lectures).toHaveLength(3)
    return lectures
  }

  it('deux relectures qui se croisent : la plus ancienne, finie après la dernière, ne change rien', async () => {
    const lectures = await relecturesCroisees()

    // La dernière lancée rend la fiche à jour, sans « Lista de compras »…
    await act(async () => lectures[2].livrer({ ...FICHE, documents: [COLA] }))
    expect(screen.getByRole('button', { name: 'Atualizar' })).toBeEnabled()
    expect(screen.queryByRole('button', { name: /Lista de compras/ })).not.toBeInTheDocument()

    // … puis la plus ancienne finit, en retard : l'ancienne fiche ne revient pas.
    await act(async () => lectures[1].livrer(FICHE))
    expect(screen.queryByRole('button', { name: /Lista de compras/ })).not.toBeInTheDocument()
  })

  it('deux relectures qui se croisent : l’échec de la plus ancienne ne s’affiche pas, la dernière reste attendue', async () => {
    const lectures = await relecturesCroisees()

    // La plus ancienne échoue pendant que la dernière est en cours : rien ne s'affiche, et la relecture continue.
    await act(async () => lectures[1].echouer(new ErreurReseau()))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'A atualizar...' })).toBeDisabled()

    await act(async () => lectures[2].livrer(FICHE))
    expect(screen.getByRole('button', { name: 'Atualizar' })).toBeEnabled()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('deux relectures qui se croisent : la fiche reçue de la plus ancienne reste, avec l’échec de la dernière', async () => {
    const lectures = await relecturesCroisees()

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
    const lectures = await relecturesCroisees()

    await act(async () => lectures[2].echouer(new ErreurApi(404, 'chantier_non_affecte')))
    expect(screen.getByRole('alert')).toHaveTextContent('Esta obra não lhe está atribuída (ou já não está em curso).')
    expect(screen.queryByText('Betonagem da laje')).not.toBeInTheDocument()

    await act(async () => lectures[1].livrer(FICHE))
    expect(screen.queryByText('Betonagem da laje')).not.toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent('Esta obra não lhe está atribuída (ou já não está em curso).')
  })

  it('deux relectures qui se croisent : le refus définitif de la plus ancienne, arrivé après la fiche de la dernière, ne la retire pas', async () => {
    const lectures = await relecturesCroisees()

    // La dernière lancée rend la fiche à jour ; la plus ancienne est refusée ensuite (obra plus affectée, d'après elle).
    await act(async () => lectures[2].livrer({ ...FICHE, documents: [COLA] }))
    await act(async () => lectures[1].echouer(new ErreurApi(404, 'chantier_non_affecte')))
    expect(screen.getByRole('button', { name: /Cola de azulejo/ })).toBeEnabled()
    expect(screen.getAllByText('Betonagem da laje')).toHaveLength(2)
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Atualizar' })).toBeEnabled()
  })

  it('deux relectures qui se croisent : la plus ancienne retire la fiche après l’échec de la dernière, et dit pourquoi', async () => {
    const lectures = await relecturesCroisees()
    await act(async () => lectures[2].echouer(new ErreurReseau()))
    expect(screen.getByRole('alert')).toHaveTextContent('Sem ligação. Verifique a rede e tente de novo.')

    // D'après la plus ancienne, l'obra n'est plus au salarié : la fiche part, avec son explication.
    await act(async () => lectures[1].echouer(new ErreurApi(404, 'chantier_non_affecte')))
    expect(screen.queryByText('Betonagem da laje')).not.toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent('Esta obra não lhe está atribuída (ou já não está em curso).')
  })

  /** Le serveur ne trouve plus le document touché : la direction vient de le retirer. */
  const retire = async () => {
    throw new ErreurApi(404, 'introuvable')
  }

  /** L'ouverture échoue sans que le document soit retiré. */
  const enPanne = async () => {
    throw new ErreurApi(500, 'erreur_serveur')
  }

  /**
   * Fiche affichée, puis « Cola de azulejo » touchée ; `avant` : ce qui arrive juste avant (une relecture qui part).
   * Rend les lectures et le bouton touché.
   */
  async function toucherCola(lien: () => Promise<unknown>, avant: () => Promise<void> = async () => undefined) {
    const lectures = lecturesEnAttente(lien)
    rendreFiche()
    await act(async () => lectures[0].livrer(FICHE))
    const cola = await screen.findByRole('button', { name: /Cola de azulejo/ })
    await avant()
    fireEvent.click(cola)
    return { lectures, cola }
  }

  it('échec d’un document : une relecture lancée avant lui ne l’efface pas en réussissant, une lancée après, si', async () => {
    // Le réseau revient : une relecture part ; pendant qu'elle attend, le salarié touche un document, qui échoue.
    const { lectures, cola } = await toucherCola(enPanne, retourDuReseau)
    const alerte = await screen.findByRole('alert')
    expect(alerte).toHaveTextContent('O serviço não está disponível de momento. Tente de novo dentro de instantes.')
    expect(cola.nextElementSibling).toBe(alerte)

    // La relecture réussit ensuite : le document ne s'est pas ouvert, son échec reste dit sous lui.
    expect(lectures).toHaveLength(2)
    await act(async () => lectures[1].livrer(FICHE))
    expect(screen.getByRole('button', { name: 'Atualizar' })).toBeEnabled()
    expect(screen.getByRole('button', { name: /Cola de azulejo/ }).nextElementSibling).toBe(screen.getByRole('alert'))
    expect(m.ouvrir).not.toHaveBeenCalled()

    // Une relecture lancée après l'échec, elle, l'efface en réussissant, même si ce document n'y est plus.
    await retourDuReseau()
    await act(async () => lectures[2].livrer({ ...FICHE, documents: [LISTA] }))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('échec d’un document : une relecture lancée pendant la demande d’adresse ne l’efface pas', async () => {
    let refuser: (cause: unknown) => void = () => undefined
    const { lectures, cola } = await toucherCola(() => new Promise((_, echouer) => { refuser = echouer }))

    // Le réseau revient pendant la demande d'adresse : une relecture part, puis l'adresse échoue.
    await retourDuReseau()
    expect(lectures).toHaveLength(2)
    await act(async () => refuser(new ErreurApi(500, 'erreur_serveur')))
    expect(cola.nextElementSibling).toBe(screen.getByRole('alert'))

    // Cette relecture, lancée avant que l'échec se dise, ne l'efface pas en réussissant.
    await act(async () => lectures[1].livrer(FICHE))
    expect(screen.getByRole('alert')).toHaveTextContent('O serviço não está disponível de momento.')
    expect(screen.getByRole('button', { name: /Cola de azulejo/ }).nextElementSibling).toBe(screen.getByRole('alert'))
    expect(m.ouvrir).not.toHaveBeenCalled()
  })

  it('document disparu de la fiche relue : un échec qui ne le nomme pas se dit en tête des documents', async () => {
    const { lectures } = await toucherCola(enPanne, retourDuReseau)
    await screen.findByRole('alert')

    // La relecture, lancée avant l'échec, rend une fiche sans « Cola de azulejo » : le message, qui ne la nomme pas,
    // ne passe pas sous « Lista de compras », qu'il semblerait désigner.
    await act(async () => lectures[1].livrer({ ...FICHE, documents: [LISTA] }))
    expect(screen.getByRole('alert')).toHaveTextContent('O serviço não está disponível de momento.')
    expect(within(sectionDocuments()).getByRole('heading', { level: 2 }).nextElementSibling).toBe(screen.getByRole('alert'))
  })

  it('échec d’un document, puis échec d’une relecture lancée avant lui : chacun se dit à sa place', async () => {
    const { lectures, cola } = await toucherCola(enPanne, retourDuReseau)
    await screen.findByRole('alert')

    await act(async () => lectures[1].echouer(new ErreurReseau()))
    const [enHaut, sousLeDocument] = screen.getAllByRole('alert')
    expect(enHaut).toHaveTextContent('Sem ligação. Verifique a rede e tente de novo.')
    expect(enHaut.previousElementSibling?.tagName).toBe('HEADER')
    expect(sousLeDocument).toHaveTextContent('O serviço não está disponível de momento.')
    expect(cola.nextElementSibling).toBe(sousLeDocument)
  })

  it('session expirée en ouvrant un document : dit sous lui, et le pied propose « Entrar de novo »', async () => {
    const { cola } = await toucherCola(async () => {
      throw new ErreurApi(401, 'non_authentifie')
    })
    const alerte = await screen.findByRole('alert')
    expect(alerte).toHaveTextContent('A sua sessão terminou. Entre de novo.')
    expect(cola.nextElementSibling).toBe(alerte)
    expect(screen.getByRole('button', { name: 'Entrar de novo' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Atualizar' })).not.toBeInTheDocument()
  })

  it('document retiré, relecture sans réseau, puis fiche plus ancienne sans lui : le message prend sa place', async () => {
    // Une relecture part (retour du réseau) ; le salarié touche « Cola de azulejo », retirée : la fiche est relue.
    const { lectures, cola } = await toucherCola(retire, retourDuReseau)
    await waitFor(() => expect(lectures).toHaveLength(3))

    // Cette relecture échoue faute de réseau : dit en haut. Le message du document reste sous lui, encore affiché.
    await act(async () => lectures[2].echouer(new ErreurReseau()))
    const [enHaut, sousLeDocument] = screen.getAllByRole('alert')
    expect(enHaut).toHaveTextContent('Sem ligação. Verifique a rede e tente de novo.')
    expect(cola.nextElementSibling).toBe(sousLeDocument)

    // La relecture plus ancienne rend ensuite une fiche sans lui : le message, qui le nomme, prend sa place.
    await act(async () => lectures[1].livrer({ ...FICHE, documents: [LISTA] }))
    expect(cola).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Lista de compras/ }).nextElementSibling).toHaveTextContent(
      'O documento « Cola de azulejo » já não está disponível.',
    )

    // Une lecture suivante réussit : « Sem ligação » s'efface, le document retiré reste dit.
    await retourDuReseau()
    await act(async () => lectures[3].livrer({ ...FICHE, documents: [LISTA] }))
    expect(screen.getByRole('alert')).toHaveTextContent('O documento « Cola de azulejo » já não está disponível.')
  })

  it.each([
    ['avant', [1, 2]],
    ['après', [2, 1]],
  ])('document retiré pendant qu’une autre relecture part : sa relecture finit %s l’autre, le message reste', async (_ordre, arrivees) => {
    const { lectures } = await toucherCola(retire)
    await waitFor(() => expect(lectures).toHaveLength(2))
    // Les autres documents se touchent sans attendre la fiche relue.
    await waitFor(() => expect(screen.getByRole('button', { name: /Lista de compras/ })).toBeEnabled())
    await retourDuReseau()
    expect(lectures).toHaveLength(3)

    for (const i of arrivees) await act(async () => lectures[i].livrer({ ...FICHE, documents: [LISTA] }))
    expect(screen.queryByRole('button', { name: /Cola de azulejo/ })).not.toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent('O documento « Cola de azulejo » já não está disponível.')
    expect(screen.getByRole('button', { name: /Lista de compras/ }).nextElementSibling).toBe(screen.getByRole('alert'))
  })

  it('document dit retiré, puis présent dans la fiche relue (obra rendue entre-temps) : le message s’efface', async () => {
    const { lectures } = await toucherCola(retire)
    expect(await screen.findByRole('alert')).toHaveTextContent('O documento « Cola de azulejo » já não está disponível.')
    await waitFor(() => expect(lectures).toHaveLength(2))
    await act(async () => lectures[1].livrer(FICHE))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('obra retirée, puis rendue au salarié : le message du document est parti avec la fiche, et ne revient pas', async () => {
    const { lectures } = await toucherCola(retire)
    await waitFor(() => expect(lectures).toHaveLength(2))
    await act(async () => lectures[1].echouer(new ErreurApi(404, 'chantier_non_affecte')))
    expect(screen.getByRole('alert')).toHaveTextContent('Esta obra não lhe está atribuída (ou já não está em curso).')

    await retourDuReseau()
    await act(async () => lectures[2].livrer({ ...FICHE, documents: [LISTA] }))
    expect(screen.getByRole('button', { name: /Lista de compras/ })).toBeEnabled()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('obra retirée pendant la demande d’un document, qui finit sur une session expirée : le pied garde « Atualizar »', async () => {
    let refuser: (cause: unknown) => void = () => undefined
    const { lectures } = await toucherCola(() => new Promise((_, echouer) => { refuser = echouer }))
    await retourDuReseau()
    await act(async () => lectures[1].echouer(new ErreurApi(404, 'chantier_non_affecte')))
    await act(async () => refuser(new ErreurApi(401, 'non_authentifie')))

    // Sans la fiche, l'échec du document n'est plus affiché : il ne change pas non plus les boutons du pied.
    expect(screen.getByRole('alert')).toHaveTextContent('Esta obra não lhe está atribuída (ou já não está em curso).')
    expect(screen.getByRole('button', { name: 'Atualizar' })).toBeEnabled()
  })

  it('le geste suivant efface l’échec d’un document et celui d’une lecture : « Atualizar », ou un autre document touché', async () => {
    const { lectures } = await toucherCola(retire)
    expect(await screen.findByRole('alert')).toHaveTextContent('O documento « Cola de azulejo » já não está disponível.')
    await act(async () => lectures[1].livrer({ ...FICHE, documents: [LISTA] }))

    fireEvent.click(screen.getByRole('button', { name: 'Atualizar' }))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    await act(async () => lectures[2].livrer(FICHE))

    // Un document retiré, puis une relecture sans réseau : deux messages, effacés par le document touché ensuite.
    fireEvent.click(screen.getByRole('button', { name: /Cola de azulejo/ }))
    await waitFor(() => expect(lectures).toHaveLength(4))
    await act(async () => lectures[3].echouer(new ErreurReseau()))
    expect(screen.getAllByRole('alert')).toHaveLength(2)
    m.appelApi.mockResolvedValue(LIEN)
    fireEvent.click(screen.getByRole('button', { name: /Lista de compras/ }))
    await waitFor(() => expect(m.ouvrir).toHaveBeenCalledTimes(1))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('deux relectures qui se croisent : la plus ancienne, réussie après l’échec de la dernière, n’efface pas cet échec', async () => {
    const lectures = await relecturesCroisees()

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
    await retourDuReseau()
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
    fireEvent.click(screen.getByRole('button', { name: 'Voltar às obras' }))
    expect(surRetour).toHaveBeenCalledTimes(1)
  })

  it('en français : Chantiers, Plans, Aujourd’hui, Demain, catégories et taille', async () => {
    reseau()
    rendreFiche('fr')
    await screen.findAllByText('Betonagem da laje')
    expect(screen.getByRole('button', { name: 'Retour aux chantiers' })).toHaveTextContent('‹ Chantiers')
    expect(screen.getByRole('link', { name: 'Ouvrir dans Plans' })).toBeInTheDocument()
    expect(screen.getByText('Du 01/12/2026 au 15/01/2027')).toBeInTheDocument()
    const titres = screen.getAllByRole('heading', { level: 3 }).map(titre => titre.textContent)
    expect(titres).toEqual(['Aujourd’hui', 'Demain', 'Matériaux à acheter', 'Fiches techniques et mode d’emploi'])
    expect(screen.getAllByText('Avancement : 40 %')).toHaveLength(2)
    expect(within(screen.getByRole('button', { name: /Lista de compras/ })).getByText('PDF · 244 Ko')).toBeInTheDocument()
  })
})

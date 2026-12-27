// @vitest-environment node
// tests/components/btp-documents-obra-api.test.ts — appels du navigateur aux routes des documents d'obra pour l'équipe
// (18/12/2026). Ce qui est promis : chaque fonction appelle sa route (/api/btp/documents-obra), avec la session et sans
// cache ; le dépôt envoie le fichier, l'obra, la catégorie, le titre rogné (absent s'il est vide) et la langue ;
// l'ouverture et le téléchargement reprennent ceux des documents des salariés sur la route des documents d'obra, sans
// changer la route des salariés ; un refus rend son code. Réseau simulé : aucune donnée réelle.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({ liens: [] as Array<{ url: string; nom: string }> }))

vi.mock('@/components/dashboard/btp/pointage/useContextePointage', () => ({
  enTetes: async () => ({ Authorization: 'Bearer jeton-de-test' }),
}))
vi.mock('@/lib/app-mobile', () => ({ estAppMobile: () => false }))
vi.mock('@/lib/pdf/apercu-pdf', () => ({
  DELAI_REVOCATION_TELECHARGEMENT_MS: 5_000,
  telechargerParLien: (url: string, nom: string) => { h.liens.push({ url, nom }) },
}))

const STOCKAGE = 'https://projet-test.supabase.co'
process.env.NEXT_PUBLIC_SUPABASE_URL = STOCKAGE

const api = await import('@/components/dashboard/btp/documents-obra/api-documents-obra')
const { telechargerDocument } = await import('@/components/dashboard/btp/espace-salarie/api-documents')

/** Adresse du stockage simulé : comparée par son origine exacte, jamais par son début. */
const duStockage = (url: string): boolean => URL.canParse(url) && new URL(url).origin === STOCKAGE
const SIGNEE = `${STOCKAGE}/storage/v1/object/sign/documents-obra/s/o_d.pdf?token=t`
const DOCUMENT = {
  id: 'd-1', chantierId: 'c-1', categorie: 'materiais', titre: 'Lista de materiais', nomFichier: 'lista.pdf',
  typeMime: 'application/pdf', taille: 2048, creeLe: '2026-12-18T09:00:00Z',
}

type Appel = { url: string; init: RequestInit }
let appels: Appel[] = []
let routeur: (url: string, init: RequestInit) => Response

beforeEach(() => {
  appels = []
  h.liens.length = 0
  routeur = (url) => {
    if (duStockage(url)) return new Response(new Blob(['%PDF-1.7']), { status: 200 })
    if (/\/api\/btp\/documents-(obra|salaries)\/[^/?]+/.test(url)) return Response.json({ url: SIGNEE, expiresInSeconds: 600, nom: 'lista.pdf', typeMime: 'application/pdf' })
    return Response.json({ documents: [DOCUMENT], disponible: true, document: DOCUMENT })
  }
  vi.stubGlobal('fetch', vi.fn(async (entree: string | URL, init: RequestInit = {}) => {
    const url = String(entree)
    appels.push({ url, init })
    return routeur(url, init)
  }))
  vi.stubGlobal('window', { open: vi.fn(() => null), location: { origin: 'https://vitfix.io' } })
  vi.spyOn(URL, 'createObjectURL').mockImplementation(() => 'blob:https://vitfix.io/1')
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined)
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const entetes = (appel: Appel) => appel.init.headers as Record<string, string>

describe('client des documents d’obra pour l’équipe', () => {
  it('liste : GET de la route de l’obra, avec la session, sans cache', async () => {
    const resultat = await api.listerDocumentsObra('c-1/x')
    expect(resultat).toEqual({ ok: true, documents: [DOCUMENT], disponible: true, document: DOCUMENT })
    expect(appels).toHaveLength(1)
    expect(appels[0].url).toBe('/api/btp/documents-obra?obra=c-1%2Fx')
    expect(appels[0].init.method).toBeUndefined()
    expect(appels[0].init.cache).toBe('no-store')
    expect(entetes(appels[0]).Authorization).toBe('Bearer jeton-de-test')
  })

  it('dépôt : POST du formulaire (fichier, obra, catégorie, titre rogné, langue)', async () => {
    const fichier = new File([new Uint8Array([0x25, 0x50, 0x44, 0x46])], 'lista.pdf', { type: 'application/pdf' })
    expect(await api.deposerDocumentObra({ chantierId: 'c-1', categorie: 'materiais', fichier, titre: '  Lista da semana  ', isPt: true }))
      .toMatchObject({ ok: true, document: DOCUMENT })
    const { url, init } = appels[0]
    expect(url).toBe('/api/btp/documents-obra')
    expect(init.method).toBe('POST')
    const corps = init.body as FormData
    expect((corps.get('fichier') as File).name).toBe('lista.pdf')
    expect(corps.get('obra')).toBe('c-1')
    expect(corps.get('categorie')).toBe('materiais')
    expect(corps.get('titre')).toBe('Lista da semana')
    expect(corps.get('langue')).toBe('pt')
    expect(entetes(appels[0]).Authorization).toBe('Bearer jeton-de-test')
  })

  it('dépôt sans titre (ou titre blanc) : aucun champ titre ; écran en français : langue fr', async () => {
    const fichier = new File(['x'], 'planning.png', { type: 'image/png' })
    await api.deposerDocumentObra({ chantierId: 'c-1', categorie: 'planeamento', fichier, titre: '   ', isPt: false })
    const corps = appels[0].init.body as FormData
    expect(corps.has('titre')).toBe(false)
    expect(corps.get('langue')).toBe('fr')
  })

  it('retrait : DELETE de la route, identifiant encodé', async () => {
    await api.retirerDocumentObra('d 1')
    expect(appels[0].url).toBe('/api/btp/documents-obra?id=d%201')
    expect(appels[0].init.method).toBe('DELETE')
  })

  it('refus : le code rendu par la route, jamais un succès', async () => {
    routeur = () => Response.json({ error: 'acces_refuse' }, { status: 403 })
    expect(await api.listerDocumentsObra('c-1')).toEqual({ ok: false, code: 'acces_refuse' })
    expect(await api.retirerDocumentObra('d-1')).toEqual({ ok: false, code: 'acces_refuse' })
  })

  it('télécharger : adresse signée lue sur la route des documents d’obra, puis le fichier enregistré sous son nom', async () => {
    expect(await api.telechargerDocumentObra('d-1')).toEqual({ ok: true })
    expect(appels.map(a => a.url)).toEqual(['/api/btp/documents-obra/d-1?telecharger=1', SIGNEE])
    expect(h.liens).toEqual([{ url: 'blob:https://vitfix.io/1', nom: 'lista.pdf' }])
  })

  it('ouvrir : adresse signée sans téléchargement forcé ; onglet bloqué → téléchargé à la place', async () => {
    expect(await api.ouvrirDocumentObra('d-1')).toEqual({ ok: true })
    expect(appels[0].url).toBe('/api/btp/documents-obra/d-1')
    expect(appels.slice(1).map(a => a.url)).toEqual(['/api/btp/documents-obra/d-1?telecharger=1', SIGNEE])
    expect(h.liens).toEqual([{ url: 'blob:https://vitfix.io/1', nom: 'lista.pdf' }])
  })

  it('les documents des salariés gardent leur route', async () => {
    await telechargerDocument('d-1')
    expect(appels[0].url).toBe('/api/btp/documents-salaries/d-1?telecharger=1')
  })
})

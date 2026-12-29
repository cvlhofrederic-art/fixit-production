// @vitest-environment node
// tests/components/btp-espace-salarie-telechargement.test.ts — « télécharger en un clic » dans Mon espace salarié
// (demande de Frédéric du 04/12/2026 : « qu'ils puissent télécharger en un clic »).
//
// Un clic sur « Télécharger » : le fichier est lu à son adresse signée puis enregistré par un lien cliqué par le code,
// sans fenêtre que le bloqueur pourrait arrêter. « Ouvrir » réserve son onglet AVANT toute attente réseau. « Tout
// télécharger » : une seule archive ZIP rangée par rubrique. Seule une adresse du stockage Supabase est suivie.

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { unzipSync } from 'fflate'

const h = vi.hoisted(() => ({
  appli: false,
  navigateur: [] as string[],
  liens: [] as Array<{ url: string; nom: string }>,
  blobs: new Map<string, Blob>(),
  ordre: [] as string[],
}))

vi.mock('@/components/dashboard/btp/pointage/useContextePointage', () => ({
  enTetes: async () => ({ Authorization: 'Bearer jeton-de-test' }),
}))
vi.mock('@/lib/app-mobile', () => ({ estAppMobile: () => h.appli }))
vi.mock('@capacitor/browser', () => ({ Browser: { open: async ({ url }: { url: string }) => { h.navigateur.push(url) } } }))
vi.mock('@/lib/pdf/apercu-pdf', () => ({
  DELAI_REVOCATION_TELECHARGEMENT_MS: 5_000,
  telechargerParLien: (url: string, nom: string) => { h.liens.push({ url, nom }) },
}))

const STOCKAGE = 'https://projet-test.supabase.co'
process.env.NEXT_PUBLIC_SUPABASE_URL = STOCKAGE

const { telechargerDocument, ouvrirDocument, telechargerDocuments, telechargerTout, toutTelechargerDisponible } = await import('@/components/dashboard/btp/espace-salarie/api-documents')

/** Adresse du stockage simulé : comparée par son origine exacte, jamais par son début. */
const duStockage = (url: string): boolean => URL.canParse(url) && new URL(url).origin === STOCKAGE
const SIGNEE = `${STOCKAGE}/storage/v1/object/sign/documents-salaries/s/m/d.pdf?token=t`
const PDF = new TextEncoder().encode('%PDF-1.7 contenu')

type Routeur = (url: string) => Response | Promise<Response>
function brancherFetch(routeur: Routeur) {
  vi.stubGlobal('fetch', vi.fn(async (entree: string | URL) => {
    const url = String(entree)
    h.ordre.push(`fetch ${duStockage(url) ? 'stockage' : url}`)
    return routeur(url)
  }))
}

let compteurBlob = 0
beforeEach(() => {
  h.appli = false
  h.navigateur.length = 0
  h.liens.length = 0
  h.blobs.clear()
  h.ordre.length = 0
  vi.stubGlobal('window', { open: vi.fn(() => null), location: { origin: 'https://vitfix.io' } })
  vi.spyOn(URL, 'createObjectURL').mockImplementation((blob: Blob | MediaSource) => {
    const url = `blob:https://vitfix.io/${(compteurBlob += 1)}`
    h.blobs.set(url, blob as Blob)
    return url
  })
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined)
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('Télécharger : un clic, le fichier est enregistré', () => {
  it('lit le fichier à son adresse signée et l’enregistre sous son nom, sans ouvrir de fenêtre', async () => {
    brancherFetch((url) => (duStockage(url)
      ? new Response(PDF)
      : Response.json({ url: SIGNEE, nom: 'Recibo novembro.pdf' })))
    expect(await telechargerDocument('doc-1')).toEqual({ ok: true })
    expect(h.ordre).toEqual(['fetch /api/btp/documents-salaries/doc-1?telecharger=1', 'fetch stockage'])
    expect(h.liens).toHaveLength(1)
    expect(h.liens[0].nom).toBe('Recibo novembro.pdf')
    expect(new Uint8Array(await h.blobs.get(h.liens[0].url)!.arrayBuffer())).toEqual(PDF)
    expect(window.open).not.toHaveBeenCalled()
  })

  it('fichier illisible par le navigateur : le lien signé lui-même est cliqué', async () => {
    brancherFetch((url) => (duStockage(url)
      ? Promise.reject(new TypeError('Failed to fetch'))
      : Response.json({ url: SIGNEE, nom: 'contrat.pdf' })))
    expect(await telechargerDocument('doc-1')).toEqual({ ok: true })
    expect(h.liens).toEqual([{ url: SIGNEE, nom: 'contrat.pdf' }])
  })

  it('une adresse hors du stockage Supabase n’est jamais suivie', async () => {
    brancherFetch(() => Response.json({ url: 'https://piege.example/recibo.pdf', nom: 'recibo.pdf' }))
    expect(await telechargerDocument('doc-1')).toEqual({ ok: false, code: 'serveur' })
    expect(h.liens).toHaveLength(0)
    expect(h.ordre).toHaveLength(1)
  })

  it('un refus du serveur rend son code, pour le message', async () => {
    brancherFetch(() => Response.json({ error: 'introuvable' }, { status: 404 }))
    expect(await telechargerDocument('doc-1')).toEqual({ ok: false, code: 'introuvable' })
  })
})

describe('Ouvrir', () => {
  it('réserve l’onglet dès le clic, avant l’attente réseau, puis y charge le document', async () => {
    const onglet = { closed: false, opener: {} as unknown, location: { replace: vi.fn() }, close: vi.fn() }
    vi.stubGlobal('window', {
      open: vi.fn(() => { h.ordre.push('window.open'); return onglet }),
      location: { origin: 'https://vitfix.io' },
    })
    brancherFetch(() => Response.json({ url: SIGNEE, nom: 'recibo.pdf' }))
    expect(await ouvrirDocument('doc-1')).toEqual({ ok: true })
    expect(h.ordre[0]).toBe('window.open')
    expect(onglet.opener).toBeNull()
    expect(onglet.location.replace).toHaveBeenCalledWith(SIGNEE)
    expect(h.liens).toHaveLength(0)
  })

  it('onglet bloqué : le document est téléchargé à la place', async () => {
    brancherFetch((url) => (duStockage(url) ? new Response(PDF) : Response.json({ url: SIGNEE, nom: 'recibo.pdf' })))
    expect(await ouvrirDocument('doc-1')).toEqual({ ok: true })
    expect(h.liens.map(l => l.nom)).toEqual(['recibo.pdf'])
  })

  it('refus du serveur : l’onglet réservé est refermé', async () => {
    const onglet = { closed: false, opener: {}, location: { replace: vi.fn() }, close: vi.fn() }
    vi.stubGlobal('window', { open: vi.fn(() => onglet), location: { origin: 'https://vitfix.io' } })
    brancherFetch(() => Response.json({ error: 'introuvable' }, { status: 404 }))
    expect(await ouvrirDocument('doc-1')).toEqual({ ok: false, code: 'introuvable' })
    expect(onglet.close).toHaveBeenCalled()
    expect(onglet.location.replace).not.toHaveBeenCalled()
  })
})

// La WebView de l'appli ne gère ni le lien <a download> ni une nouvelle fenêtre (relecture du 04/12/2026).
describe('appli Vitfix Pro (Android, iPhone)', () => {
  it('Télécharger et Ouvrir passent par le navigateur du téléphone, avec l’adresse signée', async () => {
    h.appli = true
    brancherFetch(() => Response.json({ url: SIGNEE, nom: 'recibo.pdf' }))
    expect(await telechargerDocument('doc-1')).toEqual({ ok: true })
    expect(await ouvrirDocument('doc-2')).toEqual({ ok: true })
    expect(h.navigateur).toEqual([SIGNEE, SIGNEE])
    expect(h.ordre).toEqual(['fetch /api/btp/documents-salaries/doc-1', 'fetch /api/btp/documents-salaries/doc-2'])
    expect(window.open).not.toHaveBeenCalled()
    expect(h.liens).toHaveLength(0)
  })

  it('adresse hors du stockage : rien n’est ouvert', async () => {
    h.appli = true
    brancherFetch(() => Response.json({ url: 'https://piege.example/x.pdf', nom: 'x.pdf' }))
    expect(await telechargerDocument('doc-1')).toEqual({ ok: false, code: 'serveur' })
    expect(h.navigateur).toHaveLength(0)
  })

  it('« Tout télécharger » n’y est pas proposé', () => {
    expect(toutTelechargerDisponible()).toBe(true)
    h.appli = true
    expect(toutTelechargerDisponible()).toBe(false)
  })
})

describe('Tout télécharger', () => {
  const doc = (id: string, champs: Record<string, unknown>) => ({
    id, membreId: 'm1', categorie: 'fiche_paie', titre: id, periode: null, nomFichier: `${id}.pdf`, typeMime: 'application/pdf',
    taille: 10, deposeParSalarie: false, consulteLe: null, creeLe: '2026-12-01T00:00:00Z', url: `${STOCKAGE}/s/${id}?token=t`, ...champs,
  })

  it('une seule archive, rangée par rubrique, avec les documents de l’entreprise', async () => {
    brancherFetch((url) => {
      if (url.includes('membre=m1&liens=1')) {
        return Response.json({ disponible: true, documents: [
          doc('paie-11', { titre: 'Fiche de paie — novembre 2026' }),
          doc('paie-10', { titre: 'Fiche de paie — octobre 2026' }),
          doc('contrat', { categorie: 'contrat', titre: 'Contrat de travail' }),
        ] })
      }
      if (url.includes('membre=entreprise&liens=1')) {
        return Response.json({ disponible: true, documents: [doc('reglement', { membreId: null, categorie: 'reglement', titre: 'Règlement intérieur' })] })
      }
      return new Response(new TextEncoder().encode(`%PDF ${url}`))
    })
    const progression: string[] = []
    const resultat = await telechargerTout(['m1', 'entreprise'], {
      nomArchive: 'Mes_documents_Joao_Silva_2026-12-04', isPt: false, onProgression: (f, t) => progression.push(`${f}/${t}`),
    })
    expect(resultat).toEqual({ ok: true, telecharges: 4, echecs: [] })
    expect(progression).toEqual(['1/4', '2/4', '3/4', '4/4'])
    expect(h.liens).toHaveLength(1)
    expect(h.liens[0].nom).toBe('Mes_documents_Joao_Silva_2026-12-04.zip')
    const archive = unzipSync(new Uint8Array(await h.blobs.get(h.liens[0].url)!.arrayBuffer()))
    // Fichiers de l'archive (fflate y ajoute aussi une entrée par dossier, « Fiches de paie/ »…).
    expect(Object.keys(archive).filter(n => !n.endsWith('/')).sort()).toEqual([
      'Contrat de travail/Contrat de travail.pdf',
      'Documents de l’entreprise/Règlement intérieur.pdf',
      'Fiches de paie/Fiche de paie — novembre 2026.pdf',
      'Fiches de paie/Fiche de paie — octobre 2026.pdf',
    ])
    expect(new TextDecoder().decode(archive['Fiches de paie/Fiche de paie — octobre 2026.pdf'])).toContain('/s/paie-10?')
  })

  it('un fichier illisible n’arrête pas les autres, et il est nommé', async () => {
    brancherFetch((url) => {
      if (url.includes('liens=1')) return Response.json({ disponible: true, documents: [doc('a', { titre: 'A' }), doc('b', { titre: 'B' }), doc('c', { titre: 'C', url: 'https://piege.example/c' })] })
      if (url.includes('/s/b?')) return new Response('absent', { status: 404 })
      return new Response(PDF)
    })
    const resultat = await telechargerTout(['m1'], { nomArchive: 'x', isPt: false })
    // Un seul fichier lu : lui seul, sans archive.
    expect(resultat).toEqual({ ok: true, telecharges: 1, echecs: ['B', 'C'] })
    expect(h.liens.map(l => l.nom)).toEqual(['A.pdf'])
  })

  it('rien à télécharger, ou migration absente', async () => {
    brancherFetch(() => Response.json({ disponible: true, documents: [] }))
    expect(await telechargerTout(['m1'], { nomArchive: 'x', isPt: true })).toEqual({ ok: true, telecharges: 0, echecs: [] })
    brancherFetch(() => Response.json({ disponible: false, documents: [] }))
    expect(await telechargerTout(['m1'], { nomArchive: 'x', isPt: true })).toEqual({ ok: false, code: 'migration_requise' })
    expect(h.liens).toHaveLength(0)
  })
})

describe('Télécharger une rubrique, document par document', () => {
  const doc = (id: string) => ({
    id, membreId: 'm1', categorie: 'fiche_paie' as const, titre: `Paie ${id}`, periode: null, nomFichier: `${id}.pdf`, typeMime: 'application/pdf',
    taille: 10, deposeParSalarie: false, consulteLe: null, creeLe: '2031-01-01T00:00:00Z',
  })
  const options = { nomArchive: 'Bulletins', isPt: false }
  const servir = (refuse = '') => brancherFetch((url) => {
    if (duStockage(url)) return new Response(PDF)
    return url.includes(`/${refuse}?`) ? Response.json({ error: 'introuvable' }, { status: 404 }) : Response.json({ url: SIGNEE, nom: 'x.pdf' })
  })

  it('une adresse par document : la fiche entière n’est jamais demandée ; un refus n’est pas annoncé comme pris', async () => {
    servir('b')
    const pris: string[] = []
    const progression: string[] = []
    const resultat = await telechargerDocuments([doc('a'), doc('b'), doc('c')], { ...options, onDemande: ({ id }) => pris.push(id), onProgression: (f, t) => progression.push(`${f}/${t}`) })
    expect(resultat).toEqual({ ok: true, telecharges: 2, echecs: ['Paie b'] })
    expect(pris).toEqual(['a', 'c'])
    expect(progression).toEqual(['1/3', '2/3', '3/3'])
    expect(h.ordre.filter((appel) => appel.includes('liens=1'))).toHaveLength(0)
    expect(h.liens.map(({ nom }) => nom)).toEqual(['Bulletins.zip'])
  })

  it('fichier illisible après son adresse : pris pour le serveur, donc annoncé, et nommé dans les échecs', async () => {
    brancherFetch((url) => (duStockage(url) ? new Response('absent', { status: 404 }) : Response.json({ url: SIGNEE, nom: 'x.pdf' })))
    const onDemande = vi.fn()
    expect(await telechargerDocuments([doc('a')], { ...options, onDemande })).toEqual({ ok: false, code: 'telechargement_impossible' })
    expect(onDemande).toHaveBeenCalledTimes(1)
  })

  /** Un module neuf (il se souvient des demandes de la dernière minute) et des minuteries simulées. */
  const surUneMinute = async (geste: (telecharger: typeof telechargerDocuments) => Promise<void>) => {
    vi.resetModules()
    const neuf = await import('@/components/dashboard/btp/espace-salarie/api-documents')
    vi.useFakeTimers()
    try { await geste(neuf.telechargerDocuments) } finally { vi.useRealTimers() }
  }
  const plusieurs = (nombre: number) => Array.from({ length: nombre }, (_, i) => doc(`d${i}`))
  const adressesDemandees = () => h.ordre.filter((appel) => appel.includes('telecharger=1')).length

  it('plus de cinquante, puis plus de cent : une minute de pause à chaque fois, la limite du serveur n’est jamais atteinte', async () => {
    servir()
    await surUneMinute(async (telecharger) => {
      const fin = telecharger(plusieurs(101), options)
      await vi.advanceTimersByTimeAsync(59_000)
      expect(adressesDemandees()).toBe(50)
      await vi.advanceTimersByTimeAsync(60_000)
      expect(adressesDemandees()).toBe(100)
      await vi.advanceTimersByTimeAsync(2_000)
      expect(await fin).toEqual({ ok: true, telecharges: 101, echecs: [] })
    })
  })

  it.each([['ensemble', 0], ['l’une après l’autre', 20_000]])('deux rubriques de trente prises %s : la même limite pour les deux, rien d’illisible', async (_cas, ecart) => {
    servir()
    await surUneMinute(async (telecharger) => {
      const premiere = telecharger(plusieurs(30), options)
      await vi.advanceTimersByTimeAsync(ecart)
      const seconde = telecharger(plusieurs(30), options)
      await vi.advanceTimersByTimeAsync(59_000 - ecart)
      expect(adressesDemandees()).toBe(50)
      await vi.advanceTimersByTimeAsync(62_000)
      expect([await premiere, await seconde]).toEqual([{ ok: true, telecharges: 30, echecs: [] }, { ok: true, telecharges: 30, echecs: [] }])
    })
  })

  it('la limite du serveur reste au-dessus de celle de l’écran', () => {
    const route = readFileSync('app/api/btp/documents-salaries/[id]/route.ts', 'utf8')
    expect(route).toContain('checkRateLimit(`btp_docs_salaries_url_${user.id}`, 60, 60_000)')
  })

  it('rien à télécharger : aucun appel', async () => {
    servir()
    expect(await telechargerDocuments([], options)).toEqual({ ok: true, telecharges: 0, echecs: [] })
    expect(h.ordre).toHaveLength(0)
  })
})

// avoirsEmisHorsBase et renvoyerAvoirsHorsBase (lib/document-sync.ts) — avoirs émis restés dans le navigateur,
// absents de la base. Jusqu'au 09/12/2026, chaque avoir BTP était refusé par la base (lien vers la facture absent) et
// ne vivait que dans le navigateur. Le tableau de bord d'une société BTP les relève avant la fusion avec la base, puis
// les renvoie en « création seulement ». Données fictives.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { SyncResult } from '@/lib/document-sync'

const captureMessage = vi.fn()
const captureException = vi.fn()
const getSession = vi.fn()
const mockFetch = vi.fn()
vi.stubGlobal('fetch', mockFetch)
vi.mock('@sentry/nextjs', () => ({
  captureException: (...a: unknown[]) => captureException(...a),
  captureMessage: (...a: unknown[]) => captureMessage(...a),
}))
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }))
vi.mock('@/lib/supabase', () => ({
  supabase: { auth: { getSession: (...a: unknown[]) => getSession(...a), refreshSession: vi.fn(), getUser: vi.fn() }, from: vi.fn() },
}))

const CLE = 'fiche-btp'
const FICHE = 'fiche-societe'

const avoir = (numero: string, sur: Record<string, unknown> = {}) => ({
  id: `id-${numero}`, docType: 'facture', factureSubType: 'avoir', docNumber: numero, status: 'envoye',
  parentInvoiceNumber: 'FACT-2026-101', lines: [{ priceHT: -100, qty: 1, tvaRate: 20 }], ...sur,
})

const poserNavigateur = (docs: unknown[]) => localStorage.setItem(`fixit_documents_${CLE}`, JSON.stringify(docs))
const reussite = vi.fn(async (_doc: Record<string, unknown>, _fiche: string): Promise<SyncResult> => ({ ok: true }))

beforeEach(() => {
  localStorage.clear()
  captureMessage.mockReset()
  captureException.mockReset()
  reussite.mockClear()
  mockFetch.mockReset()
})

describe('relevé des avoirs restés hors base', () => {
  it('seulement les avoirs émis, non annulés, dont le numéro manque dans la liste de la base, un par numéro', async () => {
    poserNavigateur([
      avoir('AV-2026-101'),
      avoir('AV-2026-102'),
      avoir('AV-2026-102', { id: 'copie' }), // même numéro en double dans le navigateur : un seul retenu
      avoir('AV-2026-103'), // déjà en base
      avoir('', { status: 'brouillon' }),
      avoir('AV-2026-104', { status: 'cancelled' }),
      { id: 'f', docType: 'facture', factureSubType: 'standard', docNumber: 'FACT-2026-112', status: 'envoye' },
      { id: 'a', docType: 'facture', factureSubType: 'acompte', docNumber: 'AC-2026-102', status: 'envoye' },
      { id: 'd', docType: 'devis', docNumber: 'DEV-2026-120', status: 'envoye' },
    ])
    const { avoirsEmisHorsBase } = await import('@/lib/document-sync')
    const releves = avoirsEmisHorsBase(CLE, [{ docNumber: 'AV-2026-103' }, { docNumber: 'FACT-2026-101' }])
    expect(releves.map((d) => [d.docNumber, d.id])).toEqual([['AV-2026-101', 'id-AV-2026-101'], ['AV-2026-102', 'id-AV-2026-102']])
  })

  it('navigateur vide ou illisible : aucun avoir', async () => {
    const { avoirsEmisHorsBase } = await import('@/lib/document-sync')
    expect(avoirsEmisHorsBase(CLE, [])).toEqual([])
    localStorage.setItem(`fixit_documents_${CLE}`, '{pas du json')
    const avertir = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    expect(avoirsEmisHorsBase(CLE, [])).toEqual([])
    avertir.mockRestore()
  })
})

describe('avoir émis dont seul le brouillon est en base (émission refusée)', () => {
  it('société BTP : gardé par la fusion, relevé à chaque chargement jusqu\'à son enregistrement', async () => {
    const ID = '00000000-0000-4000-8000-0000000000a1'
    // Une facture émise, en base et dans le navigateur : la fusion réécrit alors le cache du navigateur.
    const facture = { id: '00000000-0000-4000-8000-0000000000f1', docType: 'facture', docNumber: 'FACT-2026-101', status: 'pending' }
    poserNavigateur([facture, avoir('AV-2026-101', { id: ID })])
    const base = [
      { ...facture, _fromSupabase: true },
      { id: ID, docNumber: '', docType: 'facture', factureSubType: 'avoir', status: 'brouillon', _fromSupabase: true },
    ]
    const { avoirsEmisHorsBase, fusionnerDocumentsDeLaBase } = await import('@/lib/document-sync')
    for (const chargement of [1, 2]) {
      const locaux = JSON.parse(localStorage.getItem(`fixit_documents_${CLE}`) || '[]') as Array<Record<string, unknown>>
      expect(avoirsEmisHorsBase(CLE, base).map((d) => d.docNumber), `chargement ${chargement}`).toEqual(['AV-2026-101'])
      fusionnerDocumentsDeLaBase(CLE, locaux, base, { conserverIdsDistincts: true })
    }
  })
})

describe('message d\'un refus du serveur', () => {
  it('le champ error de la réponse JSON, sinon le début du corps brut', async () => {
    const { messageDuRefus } = await import('@/lib/document-sync')
    expect(messageDuRefus('{"error":"La facture FACT-2026-199 annulée par cet avoir n\'est pas enregistrée."}'))
      .toBe("La facture FACT-2026-199 annulée par cet avoir n'est pas enregistrée.")
    expect(messageDuRefus('Bad Request')).toBe('Bad Request')
    expect(messageDuRefus('{"details":[]}')).toBe('{"details":[]}')
    expect(messageDuRefus('')).toBe('')
  })
})

describe('renvoi des avoirs relevés', () => {
  it('chaque avoir est envoyé sous la fiche de la société ; le compte rendu est le nombre d\'avoirs acceptés', async () => {
    const { renvoyerAvoirsHorsBase } = await import('@/lib/document-sync')
    expect(await renvoyerAvoirsHorsBase([avoir('AV-2026-101'), avoir('AV-2026-102')], FICHE, reussite)).toBe(2)
    expect(reussite.mock.calls.map(([doc, fiche]) => [doc.docNumber, fiche])).toEqual([['AV-2026-101', FICHE], ['AV-2026-102', FICHE]])
  })

  it('refus du serveur : rien n\'est retiré du navigateur, Sentry est prévenu, l\'avoir n\'est pas compté', async () => {
    poserNavigateur([avoir('AV-2026-101')])
    const avant = localStorage.getItem(`fixit_documents_${CLE}`)
    const refus = vi.fn(async (_doc: Record<string, unknown>, _fiche: string): Promise<SyncResult> => ({ ok: false, status: 400, body: '{"error":"…"}', kind: 'validation' }))
    const { renvoyerAvoirsHorsBase } = await import('@/lib/document-sync')
    expect(await renvoyerAvoirsHorsBase([avoir('AV-2026-101')], FICHE, refus)).toBe(0)
    expect(localStorage.getItem(`fixit_documents_${CLE}`)).toBe(avant)
    expect(captureMessage).toHaveBeenCalledTimes(1)
    expect(captureMessage.mock.calls[0][1]).toMatchObject({ level: 'warning', extra: { numero: 'AV-2026-101' } })
  })

  it('un envoi qui lève (verrou de session abandonné) : signalé, les avoirs suivants partent quand même', async () => {
    const envoyer = vi.fn(async (doc: Record<string, unknown>, _fiche: string): Promise<SyncResult> => {
      if (doc.docNumber === 'AV-2026-101') throw new DOMException('Lock broken', 'AbortError')
      return { ok: true }
    })
    const { renvoyerAvoirsHorsBase } = await import('@/lib/document-sync')
    await expect(renvoyerAvoirsHorsBase([avoir('AV-2026-101'), avoir('AV-2026-102')], FICHE, envoyer)).resolves.toBe(1)
    expect(envoyer).toHaveBeenCalledTimes(2)
    expect(captureException).toHaveBeenCalledTimes(1)
  })

  it('envoi par défaut : POST /api/devis/sync en « création seulement », sous la fiche de la société', async () => {
    getSession.mockResolvedValue({ data: { session: { access_token: 'jeton', expires_at: 4102444800 /* 01/01/2100 : jamais à rafraîchir */ } } })
    mockFetch.mockResolvedValue({ status: 200, text: async () => '{"id":"id-AV-2026-101"}' })
    const { renvoyerAvoirsHorsBase } = await import('@/lib/document-sync')
    expect(await renvoyerAvoirsHorsBase([avoir('AV-2026-101')], FICHE)).toBe(1)
    expect(mockFetch).toHaveBeenCalledTimes(1)
    const [url, init] = mockFetch.mock.calls[0] as [string, { body: string }]
    expect(url).toBe('/api/devis/sync')
    expect(JSON.parse(init.body)).toMatchObject({ docType: 'facture', artisanId: FICHE, creationSeulement: true, doc: { docNumber: 'AV-2026-101' } })
  })
})

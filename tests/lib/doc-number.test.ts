// tests/lib/doc-number.test.ts
//
// Numérotation légale partagée (art. 242 nonies A I 2° CGI : séquence continue).
// fetchNextDocNumber : 3 niveaux de fallback (API /api/doc-number → RPC
// next_doc_number → compteur localStorage). localFallbackDocNumber : préfixes
// par série (DEV-/FACT-/AC-/AV-). Utilisé par le flux « Émettre l'acompte ».

import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/supabase', () => ({
  supabase: {
    auth: { getSession: vi.fn().mockResolvedValue({ data: { session: { access_token: 'tok', user: { id: 'uid-auth' } } } }) },
    rpc: vi.fn(),
  },
}))

import { fetchNextDocNumber, localFallbackDocNumber } from '../../lib/doc-number'
import { NumerotationIndisponibleError } from '../../lib/emission-hors-serveur'
import { fichePortugaise, prefixeSerie, prefixesSerie } from '../../lib/numerotation-prefixes'
import { supabase } from '@/lib/supabase'

const ART = 'art-1'
const YEAR = new Date().getFullYear()

beforeEach(() => {
  localStorage.clear()
  vi.clearAllMocks()
  ;(supabase.auth.getSession as ReturnType<typeof vi.fn>).mockResolvedValue({ data: { session: { access_token: 'tok', user: { id: 'uid-auth' } } } })
})

describe('localFallbackDocNumber', () => {
  it('préfixe AC- pour un acompte et démarre à 001', () => {
    expect(localFallbackDocNumber(ART, 'acompte')).toBe(`AC-${YEAR}-001`)
  })
  it('incrémente à partir du max existant (docs + brouillons)', () => {
    localStorage.setItem(`fixit_documents_${ART}`, JSON.stringify([{ docNumber: `AC-${YEAR}-004` }]))
    localStorage.setItem(`fixit_drafts_${ART}`, JSON.stringify([{ docNumber: `AC-${YEAR}-002` }]))
    expect(localFallbackDocNumber(ART, 'acompte')).toBe(`AC-${YEAR}-005`)
  })
  it('série dédiée par type (AC- ≠ FACT-)', () => {
    localStorage.setItem(`fixit_documents_${ART}`, JSON.stringify([{ docNumber: `FACT-${YEAR}-010` }]))
    expect(localFallbackDocNumber(ART, 'acompte')).toBe(`AC-${YEAR}-001`)
  })
  it('artisan à l’écran en portugais : ORC-, FT-, AD-, NC- comme le serveur (migrations 20261122b et 20261201)', () => {
    expect(localFallbackDocNumber(ART, 'devis', true)).toBe(`ORC-${YEAR}-001`)
    expect(localFallbackDocNumber(ART, 'facture', true)).toBe(`FT-${YEAR}-001`)
    expect(localFallbackDocNumber(ART, 'avoir', true)).toBe(`NC-${YEAR}-001`)
    localStorage.setItem(`fixit_documents_${ART}`, JSON.stringify([{ docNumber: `AD-${YEAR}-003` }, { docNumber: `AC-${YEAR}-009` }]))
    expect(localFallbackDocNumber(ART, 'acompte', true)).toBe(`AD-${YEAR}-004`)
    expect(localFallbackDocNumber(ART, 'acompte')).toBe(`AC-${YEAR}-010`)
  })
  it('fatura de adiantamento déjà émise en FA- (avant le 01/12/2026) : la série continue en AD-, comme le compteur du serveur', () => {
    localStorage.setItem(`fixit_documents_${ART}`, JSON.stringify([{ docNumber: `FA-${YEAR}-001` }, { docNumber: `FT-${YEAR}-007` }]))
    localStorage.setItem(`fixit_drafts_${ART}`, JSON.stringify([{ docNumber: `FA-${YEAR}-002` }]))
    expect(localFallbackDocNumber(ART, 'acompte', true)).toBe(`AD-${YEAR}-003`)
    // Série française : FA- n'en fait pas partie.
    expect(localFallbackDocNumber(ART, 'acompte')).toBe(`AC-${YEAR}-001`)
    expect(localFallbackDocNumber(ART, 'facture', true)).toBe(`FT-${YEAR}-008`)
  })
})

describe('préfixes des séries (lib/numerotation-prefixes)', () => {
  it('les mêmes que next_doc_number : ORC/FT/AD/NC pour le Portugal, DEV/FACT/AC/AV sinon', () => {
    expect((['devis', 'facture', 'acompte', 'avoir'] as const).map((t) => prefixeSerie(t, true))).toEqual(['ORC', 'FT', 'AD', 'NC'])
    expect((['devis', 'facture', 'acompte', 'avoir'] as const).map((t) => prefixeSerie(t, false))).toEqual(['DEV', 'FACT', 'AC', 'AV'])
  })
  it('ancien préfixe FA- relu dans la seule série portugaise des faturas de adiantamento', () => {
    expect(prefixesSerie('acompte', true)).toEqual(['AD', 'FA'])
    expect(prefixesSerie('acompte', false)).toEqual(['AC'])
    expect((['devis', 'facture', 'avoir'] as const).map((t) => prefixesSerie(t, true))).toEqual([['ORC'], ['FT'], ['NC']])
  })
  it('fiche portugaise : langue pt seulement ; fiche absente, sans langue ou en français → false', () => {
    expect(fichePortugaise({ language: 'pt' })).toBe(true)
    for (const f of [null, undefined, {}, { language: null }, { language: 'fr' }, { language: 'PT-pt' }]) {
      expect(fichePortugaise(f)).toBe(false)
    }
  })
})

describe('fetchNextDocNumber', () => {
  it('1) utilise /api/doc-number quand l\'API répond', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true, json: () => Promise.resolve({ number: `AC-${YEAR}-007` }),
    }))
    await expect(fetchNextDocNumber('acompte', ART)).resolves.toBe(`AC-${YEAR}-007`)
    vi.unstubAllGlobals()
  })

  it('2) bascule sur la RPC next_doc_number si l\'API échoue', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, json: () => Promise.resolve({}) }))
    ;(supabase.rpc as ReturnType<typeof vi.fn>).mockResolvedValue({ data: `AC-${YEAR}-008`, error: null })
    await expect(fetchNextDocNumber('acompte', ART)).resolves.toBe(`AC-${YEAR}-008`)
    vi.unstubAllGlobals()
  })

  it('2b) la RPC reçoit l\'auth uid (session.user.id), PAS l\'id profil passé pour le localStorage', async () => {
    // Bug cross-device : l'ancien code passait l'id PROFIL (artisan.id) au RPC
    // next_doc_number, qui exige auth.uid() = p_artisan_user_id → 'unauthorized'
    // systématique → fallback localStorage → collisions selon l'ordinateur.
    // L'uid d'auth doit venir de la session, l'id profil ne sert qu'à la clé localStorage.
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, json: () => Promise.resolve({}) }))
    ;(supabase.auth.getSession as ReturnType<typeof vi.fn>).mockResolvedValue({
      data: { session: { access_token: 'tok', user: { id: 'uid-auth' } } },
    })
    ;(supabase.rpc as ReturnType<typeof vi.fn>).mockResolvedValue({ data: `AC-${YEAR}-008`, error: null })
    await fetchNextDocNumber('acompte', 'profil-id-different')
    expect(supabase.rpc).toHaveBeenCalledWith('next_doc_number', expect.objectContaining({ p_artisan_user_id: 'uid-auth' }))
    vi.unstubAllGlobals()
  })

  it('3) fallback localStorage si API et RPC échouent (jamais de numéro vide)', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('network')))
    ;(supabase.rpc as ReturnType<typeof vi.fn>).mockResolvedValue({ data: null, error: { message: 'down' } })
    await expect(fetchNextDocNumber('acompte', ART)).resolves.toBe(`AC-${YEAR}-001`)
    await expect(fetchNextDocNumber('acompte', ART, { portugais: true })).resolves.toBe(`AD-${YEAR}-001`)
    vi.unstubAllGlobals()
  })

  // Compte invité dont l'équipe ou les droits sont momentanément illisibles (28/11/2026) : la route répond 503
  // `perimetre_illisible`. Avant, ce 503 passait au repli : la RPC tirait un numéro de la série (ou le navigateur le
  // sien) pour un compte dont les droits n'avaient pas pu être vérifiés.
  it.each([
    ['sans option', {}],
    ['société BTP (repliLocal: false, série de la société)', { repliLocal: false, uidSerie: 'uid-societe' }],
  ])('4) 503 perimetre_illisible, %s : NumerotationIndisponibleError, ni RPC ni numéro local', async (_cas, options) => {
    localStorage.setItem(`fixit_documents_${ART}`, JSON.stringify([{ docNumber: `AC-${YEAR}-004` }]))
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: false,
      status: 503,
      json: () => Promise.resolve({ error: "Votre accès à la société n'a pas pu être vérifié pour le moment.", code: 'perimetre_illisible' }),
    }))
    ;(supabase.rpc as ReturnType<typeof vi.fn>).mockResolvedValue({ data: `AC-${YEAR}-008`, error: null })
    await expect(fetchNextDocNumber('acompte', ART, options)).rejects.toBeInstanceOf(NumerotationIndisponibleError)
    expect(supabase.rpc).not.toHaveBeenCalled()
    vi.unstubAllGlobals()
  })

  it('5) 503 sans ce code (autre panne) : repli d’avant, RPC puis numéro local', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: false, status: 503, json: () => Promise.resolve({ error: 'Service indisponible' }),
    }))
    ;(supabase.rpc as ReturnType<typeof vi.fn>).mockResolvedValue({ data: `AC-${YEAR}-008`, error: null })
    await expect(fetchNextDocNumber('acompte', ART)).resolves.toBe(`AC-${YEAR}-008`)
    expect(supabase.rpc).toHaveBeenCalledWith('next_doc_number', expect.objectContaining({ p_artisan_user_id: 'uid-auth' }))

    // Corps illisible (page d'erreur HTML d'un intermédiaire) et RPC en échec : numéro du navigateur, comme avant.
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: false, status: 503, json: () => Promise.reject(new SyntaxError('Unexpected token < in JSON')),
    }))
    ;(supabase.rpc as ReturnType<typeof vi.fn>).mockResolvedValue({ data: null, error: { message: 'down' } })
    await expect(fetchNextDocNumber('acompte', ART)).resolves.toBe(`AC-${YEAR}-001`)
    vi.unstubAllGlobals()
  })
})

import { describe, it, expect, vi, beforeEach } from 'vitest'

// FR-V1 — Tests POST /api/document-cancel
// Vérifie : auth, validation Zod, ownership (via natural key), guard transition,
// soft cancel UPDATE, déjà annulé idempotent.

const mockUpdate = vi.fn()
const mockSelectByNumero = vi.fn()
const mockColonnes = vi.fn()
const mockFrom = vi.fn().mockImplementation(() => ({
  // SELECT chain : .select(...).eq('numero', X).eq('artisan_user_id', Y).maybeSingle() ; les colonnes lues sont notées.
  select: (colonnes: string) => {
    mockColonnes(colonnes)
    return {
      eq: () => ({
        eq: () => ({
          maybeSingle: () => mockSelectByNumero(),
        }),
      }),
    }
  },
  // UPDATE chain : .update(...).eq('id', X).eq('artisan_user_id', Y)
  update: (payload: unknown) => ({
    eq: () => ({
      eq: () => mockUpdate(payload),
    }),
  }),
}))

vi.mock('@/lib/supabase-server', () => ({
  supabaseAdmin: { from: mockFrom },
}))

const mockGetAuthUser = vi.fn()
vi.mock('@/lib/auth-helpers', async (io) => (await import('../helpers/mocks-routes-api')).authHelpersReels(io, () => mockGetAuthUser()))

const mockCheckRateLimit = vi.fn()
vi.mock('@/lib/rate-limit', () => ({
  checkRateLimit: (...args: unknown[]) => mockCheckRateLimit(...args),
  rateLimitResponse: () =>
    new Response(JSON.stringify({ error: 'Too many requests' }), { status: 429 }),
}))

vi.mock('@sentry/nextjs', () => ({
  captureException: vi.fn(),
  addBreadcrumb: vi.fn(),
}))

vi.mock('@/lib/logger', () => ({
  logger: { error: vi.fn(), info: vi.fn(), warn: vi.fn() },
}))

// Titulaire des documents : réel par défaut. Un test impose le refus d'un rôle sans droit d'écriture, tel que
// proprietairePourEcriture le rend (403 codé aucun_droit_modification depuis le 19/12/2026, lib/btp/titulaire-documents.ts).
const titulaire = vi.hoisted(() => ({
  refus: null as null | { ok: false; status: 403; message: string; code: 'aucun_droit_modification' },
}))
vi.mock('@/lib/btp/titulaire-documents', async (importOriginal) => {
  const reel = await importOriginal<typeof import('@/lib/btp/titulaire-documents')>()
  return {
    ...reel,
    proprietairePourEcriture: (...args: Parameters<typeof reel.proprietairePourEcriture>) =>
      titulaire.refus ? Promise.resolve(titulaire.refus) : reel.proprietairePourEcriture(...args),
  }
})

const ARTISAN_USER_ID = '00000000-0000-4000-8000-000000000001'

function makeRequest(body: unknown, withAuth = true): Request {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  if (withAuth) headers.Authorization = 'Bearer fake-token'
  return new Request('http://localhost:3000/api/document-cancel', {
    method: 'POST',
    body: JSON.stringify(body),
    headers,
  })
}

describe('POST /api/document-cancel', () => {
  beforeEach(() => {
    vi.resetModules()
    mockGetAuthUser.mockReset()
    mockCheckRateLimit.mockReset()
    mockUpdate.mockReset()
    mockSelectByNumero.mockReset()
    mockColonnes.mockReset()
    mockFrom.mockClear()
    titulaire.refus = null
  })

  it('returns 401 without auth', async () => {
    mockGetAuthUser.mockResolvedValue(null)
    const { POST } = await import('@/app/api/document-cancel/route')
    const res = await POST(makeRequest({ docType: 'devis', numero: 'DEV-2026-001', reason: 'Erreur de saisie client' }, false) as never)
    expect(res.status).toBe(401)
    // Refus en français avec un code : la fenêtre d'annulation l'affiche dans la langue de l'écran (avant : anglais).
    expect(await res.json()).toEqual({ error: 'Session expirée. Reconnectez-vous.', code: 'session_expiree' })
  })

  it('returns 429 when rate-limited', async () => {
    mockGetAuthUser.mockResolvedValue({ id: ARTISAN_USER_ID })
    mockCheckRateLimit.mockResolvedValue(false)
    const { POST } = await import('@/app/api/document-cancel/route')
    const res = await POST(makeRequest({ docType: 'devis', numero: 'DEV-2026-001', reason: 'Erreur de saisie client' }) as never)
    expect(res.status).toBe(429)
  })

  it('returns 400 on invalid Zod payload (reason too short)', async () => {
    mockGetAuthUser.mockResolvedValue({ id: ARTISAN_USER_ID })
    mockCheckRateLimit.mockResolvedValue(true)
    const { POST } = await import('@/app/api/document-cancel/route')
    const res = await POST(makeRequest({ docType: 'devis', numero: 'DEV-2026-001', reason: 'oops' }) as never)
    expect(res.status).toBe(400)
  })

  it('returns 400 on invalid docType', async () => {
    mockGetAuthUser.mockResolvedValue({ id: ARTISAN_USER_ID })
    mockCheckRateLimit.mockResolvedValue(true)
    const { POST } = await import('@/app/api/document-cancel/route')
    const res = await POST(makeRequest({ docType: 'avoir', numero: 'AV-2026-001', reason: 'Test bypass' }) as never)
    expect(res.status).toBe(400)
  })

  it('returns 404 when doc not found', async () => {
    mockGetAuthUser.mockResolvedValue({ id: ARTISAN_USER_ID })
    mockCheckRateLimit.mockResolvedValue(true)
    mockSelectByNumero.mockResolvedValue({ data: null, error: null })
    const { POST } = await import('@/app/api/document-cancel/route')
    const res = await POST(makeRequest({ docType: 'devis', numero: 'DEV-NONEXISTENT', reason: 'Cancel inexistant' }) as never)
    expect(res.status).toBe(404)
    expect(await res.json()).toEqual({
      error: expect.stringMatching(/^Ce document n'est pas encore enregistré en ligne : rien n'a été annulé\./),
      code: 'document_non_enregistre',
    })
  })

  it('returns 409 when doc already cancelled', async () => {
    mockGetAuthUser.mockResolvedValue({ id: ARTISAN_USER_ID })
    mockCheckRateLimit.mockResolvedValue(true)
    mockSelectByNumero.mockResolvedValue({
      data: {
        id: 'doc-uuid', status: 'cancelled', artisan_user_id: ARTISAN_USER_ID,
        numero: 'DEV-2026-001', cancelled_at: '2026-01-01T00:00:00Z',
      },
      error: null,
    })
    const { POST } = await import('@/app/api/document-cancel/route')
    const res = await POST(makeRequest({ docType: 'devis', numero: 'DEV-2026-001', reason: 'Tentative double cancel' }) as never)
    expect(res.status).toBe(409)
    expect(await res.json()).toEqual({
      error: 'Ce document est déjà annulé. Rechargez la page pour voir son état à jour.',
      code: 'document_deja_annule',
    })
    expect(mockUpdate).not.toHaveBeenCalled()
  })

  it('returns 409 when transition not allowed (cancelled → cancelled blocked even by guard)', async () => {
    mockGetAuthUser.mockResolvedValue({ id: ARTISAN_USER_ID })
    mockCheckRateLimit.mockResolvedValue(true)
    // Status terminal but cancelled_at not set (edge case) → canTransition refuses
    mockSelectByNumero.mockResolvedValue({
      data: {
        id: 'doc-uuid', status: 'expired', artisan_user_id: ARTISAN_USER_ID,
        numero: 'DEV-2026-001', cancelled_at: null,
      },
      error: null,
    })
    const { POST } = await import('@/app/api/document-cancel/route')
    const res = await POST(makeRequest({ docType: 'devis', numero: 'DEV-2026-001', reason: 'Annulation devis expiré' }) as never)
    expect(res.status).toBe(409)
    expect(await res.json()).toEqual({
      error: 'Ce document ne peut plus être annulé dans son état actuel.',
      code: 'annulation_statut_refuse',
      current: 'expired',
    })
    expect(mockUpdate).not.toHaveBeenCalled()
  })

  it('returns 200 + updates fields on happy path (sent → cancelled)', async () => {
    mockGetAuthUser.mockResolvedValue({ id: ARTISAN_USER_ID })
    mockCheckRateLimit.mockResolvedValue(true)
    mockSelectByNumero.mockResolvedValue({
      data: {
        id: 'doc-uuid', status: 'sent', artisan_user_id: ARTISAN_USER_ID,
        numero: 'DEV-2026-001', cancelled_at: null,
      },
      error: null,
    })
    mockUpdate.mockResolvedValue({ error: null })

    const { POST } = await import('@/app/api/document-cancel/route')
    const res = await POST(makeRequest({ docType: 'devis', numero: 'DEV-2026-001', reason: 'Erreur de client, à refaire' }) as never)
    expect(res.status).toBe(200)

    const json = await res.json()
    expect(json).toMatchObject({ id: 'doc-uuid', table: 'devis', numero: 'DEV-2026-001' })
    expect(json.cancelled_at).toMatch(/^\d{4}-\d{2}-\d{2}T/)

    // Vérifie que le payload UPDATE contient les bons champs
    const [payload] = mockUpdate.mock.calls[0]
    expect(payload).toMatchObject({
      status: 'cancelled',
      cancelled_reason: 'Erreur de client, à refaire',
      cancelled_by_user_id: ARTISAN_USER_ID,
    })
    expect(payload.cancelled_at).toMatch(/^\d{4}-\d{2}-\d{2}T/)
  })

  it('returns 200 on facture cancellation paid → cancelled', async () => {
    mockGetAuthUser.mockResolvedValue({ id: ARTISAN_USER_ID })
    mockCheckRateLimit.mockResolvedValue(true)
    mockSelectByNumero.mockResolvedValue({
      data: {
        id: 'fact-uuid', status: 'paid', artisan_user_id: ARTISAN_USER_ID,
        numero: 'FACT-2026-005', cancelled_at: null,
      },
      error: null,
    })
    mockUpdate.mockResolvedValue({ error: null })

    const { POST } = await import('@/app/api/document-cancel/route')
    const res = await POST(makeRequest({ docType: 'facture', numero: 'FACT-2026-005', reason: 'Avoir émis suite à correction' }) as never)
    expect(res.status).toBe(200)
  })

  it('returns 500 on UPDATE error', async () => {
    mockGetAuthUser.mockResolvedValue({ id: ARTISAN_USER_ID })
    mockCheckRateLimit.mockResolvedValue(true)
    mockSelectByNumero.mockResolvedValue({
      data: {
        id: 'doc-uuid', status: 'sent', artisan_user_id: ARTISAN_USER_ID,
        numero: 'DEV-2026-001', cancelled_at: null,
      },
      error: null,
    })
    mockUpdate.mockResolvedValue({ error: { message: 'connection failed' } })

    const { POST } = await import('@/app/api/document-cancel/route')
    const res = await POST(makeRequest({ docType: 'devis', numero: 'DEV-2026-001', reason: 'Test 500 error' }) as never)
    expect(res.status).toBe(500)
    expect(await res.json()).toEqual({
      error: "L'annulation n'a pas pu être enregistrée. Réessayez dans un instant.",
      code: 'annulation_impossible',
    })
  })

  it('returns 500 annulation_impossible when the lookup fails, nothing is updated', async () => {
    mockGetAuthUser.mockResolvedValue({ id: ARTISAN_USER_ID })
    mockCheckRateLimit.mockResolvedValue(true)
    mockSelectByNumero.mockResolvedValue({ data: null, error: { message: 'connection reset' } })
    const { POST } = await import('@/app/api/document-cancel/route')
    const res = await POST(makeRequest({ docType: 'facture', numero: 'FACT-2026-005', reason: 'Erreur de saisie client' }) as never)
    expect(res.status).toBe(500)
    expect(await res.json()).toEqual({
      error: "L'annulation n'a pas pu être enregistrée. Réessayez dans un instant.",
      code: 'annulation_impossible',
    })
    expect(mockUpdate).not.toHaveBeenCalled()
  })

  describe('identifiant du document envoyé par la liste (18/12/2026)', () => {
    // Facture artisan restée dans le navigateur avec un numéro déjà porté en base par une AUTRE facture : avant, la
    // route annulait celle de la base, trouvée par le seul numéro.
    const ID_LISTE = '6f1c2a34-0000-4000-8000-0000000000a1'
    const AUTRE = { id: '6f1c2a34-0000-4000-8000-0000000000b1', status: 'pending', artisan_user_id: ARTISAN_USER_ID, numero: 'FACT-2026-012', cancelled_at: null }
    const corps = (id: unknown) => ({ docType: 'facture', numero: 'FACT-2026-012', reason: 'Erreur de saisie client', id })

    it('la ligne trouvée par numéro est un autre document : 409 numero_autre_document, rien n\'est annulé', async () => {
      mockGetAuthUser.mockResolvedValue({ id: ARTISAN_USER_ID })
      mockCheckRateLimit.mockResolvedValue(true)
      mockSelectByNumero.mockResolvedValue({ data: { ...AUTRE, id_navigateur: AUTRE.id }, error: null })
      const { POST } = await import('@/app/api/document-cancel/route')
      const res = await POST(makeRequest(corps(ID_LISTE)) as never)
      expect(res.status).toBe(409)
      expect(await res.json()).toEqual({
        error: "Un autre document enregistré en ligne porte ce numéro : rien n'a été annulé. Contactez le support.",
        code: 'numero_autre_document',
      })
      expect(mockUpdate).not.toHaveBeenCalled()
    })

    it('autre document au numéro déjà annulé : refus « autre document », pas « déjà annulé »', async () => {
      mockGetAuthUser.mockResolvedValue({ id: ARTISAN_USER_ID })
      mockCheckRateLimit.mockResolvedValue(true)
      mockSelectByNumero.mockResolvedValue({ data: { ...AUTRE, status: 'cancelled', cancelled_at: '2026-12-01T00:00:00Z' }, error: null })
      const { POST } = await import('@/app/api/document-cancel/route')
      const res = await POST(makeRequest(corps(ID_LISTE)) as never)
      expect(res.status).toBe(409)
      expect((await res.json()).code).toBe('numero_autre_document')
    })

    it.each([
      ['identifiant en base', { id: ID_LISTE }],
      ['même identifiant en majuscules', { id: ID_LISTE.toUpperCase() }],
      ['identifiant du navigateur qui l\'a enregistrée (raw_data.id)', { id_navigateur: ID_LISTE }],
    ])('%s : la ligne est ce document, elle est annulée', async (_cas, identite) => {
      mockGetAuthUser.mockResolvedValue({ id: ARTISAN_USER_ID })
      mockCheckRateLimit.mockResolvedValue(true)
      mockSelectByNumero.mockResolvedValue({ data: { ...AUTRE, id_navigateur: null, ...identite }, error: null })
      mockUpdate.mockResolvedValue({ error: null })
      const { POST } = await import('@/app/api/document-cancel/route')
      const res = await POST(makeRequest(corps(ID_LISTE)) as never)
      expect(res.status).toBe(200)
      expect(mockUpdate).toHaveBeenCalledTimes(1)
    })

    // Identifiant historique (horodaté) : facture tirée d'un devis ou duplicata d'avant le 19/12/2026, document d'avant
    // les UUID. La synchro les retrouve par leur numéro et enregistre la copie du navigateur (raw_data) : seul
    // raw_data.id peut le porter. Jusqu'au 18/12/2026, la fenêtre ne l'envoyait pas, et la ligne de ce numéro était
    // annulée, quel que soit le document.
    const HORODATE = '1779539827817'

    it('identifiant historique porté par la copie enregistrée (raw_data.id) : la ligne est ce document, elle est annulée', async () => {
      mockGetAuthUser.mockResolvedValue({ id: ARTISAN_USER_ID })
      mockCheckRateLimit.mockResolvedValue(true)
      mockSelectByNumero.mockResolvedValue({ data: { ...AUTRE, id_navigateur: HORODATE }, error: null })
      mockUpdate.mockResolvedValue({ error: null })
      const { POST } = await import('@/app/api/document-cancel/route')
      const res = await POST(makeRequest(corps(HORODATE)) as never)
      expect(res.status).toBe(200)
      expect(mockUpdate).toHaveBeenCalledTimes(1)
      // La copie du navigateur est lue avec la ligne.
      expect(mockColonnes).toHaveBeenCalledWith(expect.stringContaining('id_navigateur:raw_data->>id'))
    })

    it('identifiant historique, la copie enregistrée est celle d’un autre document : 409 numero_autre_document, rien n’est annulé', async () => {
      mockGetAuthUser.mockResolvedValue({ id: ARTISAN_USER_ID })
      mockCheckRateLimit.mockResolvedValue(true)
      mockSelectByNumero.mockResolvedValue({ data: { ...AUTRE, id_navigateur: '1779539800000' }, error: null })
      const { POST } = await import('@/app/api/document-cancel/route')
      const res = await POST(makeRequest(corps(HORODATE)) as never)
      expect(res.status).toBe(409)
      expect((await res.json()).code).toBe('numero_autre_document')
      expect(mockUpdate).not.toHaveBeenCalled()
    })

    it('identifiant historique, ligne sans copie du navigateur (enregistrée avant raw_data) : désignée par son numéro, comme avant', async () => {
      mockGetAuthUser.mockResolvedValue({ id: ARTISAN_USER_ID })
      mockCheckRateLimit.mockResolvedValue(true)
      mockSelectByNumero.mockResolvedValue({ data: { ...AUTRE, id_navigateur: null }, error: null })
      mockUpdate.mockResolvedValue({ error: null })
      const { POST } = await import('@/app/api/document-cancel/route')
      const res = await POST(makeRequest(corps(HORODATE)) as never)
      expect(res.status).toBe(200)
      expect(mockUpdate).toHaveBeenCalledTimes(1)
    })

    it('identifiant d’un autre format : refusé par la validation, rien n’est annulé', async () => {
      mockGetAuthUser.mockResolvedValue({ id: ARTISAN_USER_ID })
      mockCheckRateLimit.mockResolvedValue(true)
      const { POST } = await import('@/app/api/document-cancel/route')
      const res = await POST(makeRequest(corps('facture-42')) as never)
      expect(res.status).toBe(400)
      expect(mockUpdate).not.toHaveBeenCalled()
    })
  })

  it('rôle sans droit d’écriture (salarié invité) : 403 aucun_droit_modification, même texte qu’avant, rien n’est lu ni annulé', async () => {
    // Avant le 18/12/2026 : 403 sans code, que la fenêtre affichait en français sur /pt.
    mockGetAuthUser.mockResolvedValue({ id: ARTISAN_USER_ID })
    mockCheckRateLimit.mockResolvedValue(true)
    titulaire.refus = {
      ok: false, status: 403, message: "Votre rôle dans l'entreprise ne permet pas de modifier ce document.", code: 'aucun_droit_modification',
    }
    const { POST } = await import('@/app/api/document-cancel/route')
    const res = await POST(makeRequest({ docType: 'facture', numero: 'FACT-2026-012', reason: 'Erreur de saisie client' }) as never)
    expect(res.status).toBe(403)
    expect(await res.json()).toEqual({ error: "Votre rôle dans l'entreprise ne permet pas de modifier ce document.", code: 'aucun_droit_modification' })
    expect(mockSelectByNumero).not.toHaveBeenCalled()
    expect(mockUpdate).not.toHaveBeenCalled()
  })

  it('compte invité dont la ligne d’équipe est illisible (panne) : 503 perimetre_illisible, rien n’est annulé', async () => {
    // Avant le 28/11/2026 : 409 « aucune société active », sans code, comme si le compte avait été retiré.
    mockGetAuthUser.mockResolvedValue({
      id: '00000000-0000-4000-8000-0000000000a1',
      app_metadata: { role: 'pro_societe', pro_team_role: 'SECRETAIRE', company_id: '00000000-0000-4000-8000-0000000000b1' },
    })
    mockCheckRateLimit.mockResolvedValue(true)
    // La même chaîne sert à lire la ligne d'équipe du compte (resolveCompanyId, puis la relecture) : elle échoue.
    mockSelectByNumero.mockResolvedValue({ data: null, error: { code: '57014', message: 'canceling statement due to statement timeout' } })
    const { POST } = await import('@/app/api/document-cancel/route')
    const res = await POST(makeRequest({ docType: 'devis', numero: 'DEV-2026-001', reason: 'Erreur de saisie client' }) as never)
    expect(res.status).toBe(503)
    expect(res.headers.get('Retry-After')).toBe('5')
    expect(await res.json()).toEqual({ error: expect.stringMatching(/pas pu être vérifié/i), code: 'perimetre_illisible' })
    expect(mockUpdate).not.toHaveBeenCalled()
  })
})

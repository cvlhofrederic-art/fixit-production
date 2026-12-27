// @vitest-environment node
// tests/api/facturx-taille-pdf.test.ts
//
// POST /api/facturx/generate — constat F21 du test d'intrusion simulé du 18/12/2026 : le PDF transmis en base64
// (pdfBase64) n'avait ni taille maximale ni contrôle de l'en-tête Content-Length, contrairement à
// /api/devis/send-email. Même plafond désormais (10 Mo de PDF) et même contrôle : un corps annoncé trop gros est refusé
// avant d'être lu. L'export du formulaire artisan (sans PDF transmis) et un PDF de 10 Mo passent comme avant.
// L'intégration Factur-X (pdf-lib) et le XML sont simulés ; données fictives.

import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'

/** Plafond du PDF transmis, en octets : 10 Mo, celui de /api/devis/send-email. */
const DIX_MO = 10 * 1024 * 1024
/** Borne du corps : le PDF de 10 Mo en base64, plus 64 Kio pour la facture. */
const TAILLE_MAX_CORPS = Math.ceil(DIX_MO / 3) * 4 + 64 * 1024

const h = vi.hoisted(() => ({
  user: null as null | { id: string },
  genererXml: vi.fn((): string => '<xml/>'),
  pdfsRecus: [] as Uint8Array[],
}))

vi.mock('@/lib/auth-helpers', async (io) => (await import('../helpers/mocks-routes-api')).authHelpersReels(io, () => h.user))
vi.mock('@/lib/rate-limit', async () => (await import('../helpers/mocks-routes-api')).rateLimitPermissif())
vi.mock('@/lib/logger', async () => (await import('../helpers/mocks-routes-api')).loggerSilencieux())
vi.mock('@/lib/facturx-mapper', () => ({ generateFacturXML: h.genererXml }))
vi.mock('@/lib/facturx', () => ({
  embedFacturX: vi.fn(async (pdf: Uint8Array) => { h.pdfsRecus.push(pdf); return pdf }),
}))

const { POST } = await import('@/app/api/facturx/generate/route')

/** La facture telle que le formulaire artisan l'envoie (components/DevisFactureForm.tsx), réduite à l'essentiel. */
const FACTURE = {
  docType: 'facture', docNumber: 'FACT-2026-001', companyName: 'Entreprise Exemple', companySiret: '00000000000000',
  companyAddress: '1 rue Exemple, 13000 Marseille', tvaEnabled: true, clientName: 'Marie Exemple',
  clientAddress: '2 rue Exemple, 13000 Marseille', docDate: '2026-11-14',
  lines: [{ id: 1, description: 'Pose', qty: 1, unit: 'u', priceHT: 100, tvaRate: 20, totalHT: 100 }],
}

/** PDF fictif de `taille` octets, en-tête « %PDF-1.3 » compris, en base64. */
const pdfBase64 = (taille: number) => {
  const enTete = Buffer.from('%PDF-1.3\n', 'latin1')
  return Buffer.concat([enTete, Buffer.alloc(taille - enTete.length)]).toString('base64')
}

/**
 * Requête POST. Le navigateur annonce la taille du corps dans l'en-tête Content-Length ; une requête construite dans un
 * test ne le porte pas : il est posé ici à la main quand `tailleAnnoncee` est donnée.
 */
const requete = (corps: string, tailleAnnoncee?: number) => new NextRequest('https://vitfix.io/api/facturx/generate', {
  method: 'POST',
  headers: {
    Authorization: 'Bearer jeton',
    'Content-Type': 'application/json',
    ...(tailleAnnoncee === undefined ? {} : { 'Content-Length': String(tailleAnnoncee) }),
  },
  body: corps,
})

beforeEach(() => {
  h.user = { id: '11111111-1111-4111-8111-111111111111' }
  h.genererXml.mockClear()
  h.pdfsRecus = []
})

describe('taille du corps et du PDF transmis', () => {
  it('corps annoncé au-delà de la borne (Content-Length) : 413 avec un message en français, corps jamais lu, rien de généré', async () => {
    const req = requete(JSON.stringify({ data: FACTURE }), TAILLE_MAX_CORPS + 1)
    const res = await POST(req)
    expect(res.status).toBe(413)
    expect((await res.json() as { error: string }).error).toBe('Le PDF dépasse 10 Mo.')
    expect(req.bodyUsed).toBe(false)
    expect(h.genererXml).not.toHaveBeenCalled()
    expect(h.pdfsRecus).toHaveLength(0)
  })

  it('PDF transmis de 10 Mo et 1 Kio (sans en-tête Content-Length) : 413, rien de généré', async () => {
    const res = await POST(requete(JSON.stringify({ data: FACTURE, pdfBase64: pdfBase64(DIX_MO + 1024) })))
    expect(res.status).toBe(413)
    expect((await res.json() as { error: string }).error).toBe('Le PDF dépasse 10 Mo.')
    expect(h.genererXml).not.toHaveBeenCalled()
    expect(h.pdfsRecus).toHaveLength(0)
  })

  it('PDF de 10 Mo tout juste, corps annoncé à sa taille réelle : 200, PDF transmis en entier à l’intégration Factur-X', async () => {
    const corps = JSON.stringify({ data: FACTURE, pdfBase64: pdfBase64(DIX_MO) })
    const res = await POST(requete(corps, Buffer.byteLength(corps, 'utf8')))
    expect(res.status).toBe(200)
    expect(res.headers.get('Content-Type')).toBe('application/pdf')
    expect(h.pdfsRecus).toHaveLength(1)
    expect(h.pdfsRecus[0]).toHaveLength(DIX_MO)
  })

  it('export du formulaire (sans PDF transmis), corps annoncé à sa taille réelle : 200, PDF produit par la route', async () => {
    const corps = JSON.stringify({ data: FACTURE })
    const res = await POST(requete(corps, Buffer.byteLength(corps, 'utf8')))
    expect(res.status).toBe(200)
    expect(res.headers.get('Content-Type')).toBe('application/pdf')
    expect(h.pdfsRecus).toHaveLength(1)
    expect(Buffer.from(h.pdfsRecus[0]).subarray(0, 5).toString('latin1')).toBe('%PDF-')
  })
})

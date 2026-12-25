// @vitest-environment node
// tests/api/send-kyc-email-echappement.test.ts — e-mail de décision KYC (POST /api/send-kyc-email), envoyé après
// « Approuver » ou « Rejeter » dans le panneau d'administration.
//
// Le nom et la raison sociale viennent de la fiche, que son titulaire modifie dans « Mon profil » ; le motif de rejet
// est saisi par l'administrateur. Ces valeurs étaient insérées telles quelles dans le HTML de l'e-mail : une balise
// qu'elles contenaient y était interprétée. Contrat vérifié ici, pour tous les dossiers (français et portugais) : dans
// le corps HTML, ces valeurs sont échappées ; l'objet de l'e-mail, en texte brut, les garde telles quelles. En fin de
// fichier : la langue de l'e-mail selon le marché KYC du dossier.

import { describe, it, expect, vi, beforeEach, afterAll } from 'vitest'
import { NextRequest } from 'next/server'
import { CONTACT_EMAIL } from '@/lib/constants'

vi.mock('@/lib/rate-limit', async () => (await import('../helpers/mocks-routes-api')).rateLimitPermissif())
vi.mock('@/lib/logger', async () => (await import('../helpers/mocks-routes-api')).loggerSilencieux())

vi.stubEnv('INTERNAL_API_SECRET', 'secret-de-test')
vi.stubEnv('RESEND_API_KEY', 'cle-de-test')
const { POST } = await import('@/app/api/send-kyc-email/route')

const fetchEnvoi = vi.fn()

beforeEach(() => {
  fetchEnvoi.mockReset().mockResolvedValue(new Response(JSON.stringify({ id: 'courriel-de-test' }), { status: 200 }))
  vi.stubGlobal('fetch', fetchEnvoi)
})

afterAll(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

/** Appelle la route et rend le message transmis au service d'envoi (objet et HTML). */
async function envoyer(corps: Record<string, unknown>) {
  const res = await POST(new NextRequest('https://vitfix.test/api/send-kyc-email', {
    method: 'POST',
    headers: { 'x-internal-secret': 'secret-de-test', 'content-type': 'application/json' },
    body: JSON.stringify(corps),
  }))
  expect(res.status).toBe(200)
  expect(fetchEnvoi).toHaveBeenCalledTimes(1)
  return JSON.parse(String((fetchEnvoi.mock.calls[0][1] as RequestInit).body)) as { subject: string; html: string }
}

const NOM = 'Paul <b>Exemple</b> & Fils'
const SOCIETE = 'Bâtiment <i>Exemple</i>'

describe('E-mail de décision KYC : valeurs échappées dans le HTML', () => {
  it('approbation : nom et raison sociale échappés dans le corps, gardés tels quels dans l’objet', async () => {
    const message = await envoyer({ to: 'contact@example.com', name: NOM, company: SOCIETE, action: 'approve', market: 'fr_btp' })

    expect(message.html).toContain('Paul &lt;b&gt;Exemple&lt;/b&gt; &amp; Fils')
    expect(message.html).toContain('Bâtiment &lt;i&gt;Exemple&lt;/i&gt;')
    expect(message.html).not.toContain('<b>Exemple</b>')
    expect(message.html).not.toContain('<i>Exemple</i>')
    expect(message.subject).toBe('Votre compte Bâtiment <i>Exemple</i> est activé sur Vitfix')
  })

  it('rejet : le motif est échappé', async () => {
    const message = await envoyer({
      to: 'contact@example.com', name: 'Paul Exemple', company: 'Bâtiment Exemple', action: 'reject',
      rejection_reason: 'Kbis <a href="https://example.com">illisible</a>', market: 'fr_btp',
    })

    expect(message.html).toContain('Kbis &lt;a href=&quot;https://example.com&quot;&gt;illisible&lt;/a&gt;')
    expect(message.html).not.toContain('<a href="https://example.com">')
  })

  it('dossier portugais : même échappement', async () => {
    const message = await envoyer({
      to: 'contacto@example.com', name: NOM, company: SOCIETE, action: 'reject',
      rejection_reason: 'Documento <u>ilegível</u>', market: 'pt_artisan',
    })

    expect(message.html).toContain('Paul &lt;b&gt;Exemple&lt;/b&gt; &amp; Fils')
    expect(message.html).toContain('Documento &lt;u&gt;ilegível&lt;/u&gt;')
    expect(message.html).not.toContain('<u>ilegível</u>')
  })

  it('valeurs sans balise : texte inchangé dans l’e-mail', async () => {
    const message = await envoyer({ to: 'contact@example.com', name: 'Paul Exemple', company: 'Bâtiment Exemple', action: 'approve' })

    expect(message.html).toContain('<h2>Félicitations Paul Exemple !</h2>')
    expect(message.html).toContain('<strong>Bâtiment Exemple</strong>')
  })
})

// Langue selon le marché KYC du dossier : pt_btp (société BTP inscrite en portugais, 22/11/2026) reçoit le modèle
// portugais de l'artisan portugais ; les sociétés françaises et les artisans gardent le leur.
describe('E-mail de décision KYC : langue selon le marché', () => {
  const SOCIETE_PT = 'Construções Exemplo, Lda'

  it.each([
    ['pt_btp', 'approve', `Conta verificada — ${SOCIETE_PT}`],
    ['pt_btp', 'reject', `Registo não validado — ${SOCIETE_PT}`],
    ['pt_artisan', 'approve', `Conta verificada — ${SOCIETE_PT}`],
    ['fr_btp', 'approve', `Votre compte ${SOCIETE_PT} est activé sur Vitfix`],
    ['fr_artisan', 'reject', `Inscription non validée — ${SOCIETE_PT}`],
  ])('marché %s, décision %s : objet « %s »', async (market, action, objet) => {
    const message = await envoyer({
      to: 'geral@example.com', name: SOCIETE_PT, company: SOCIETE_PT, action, rejection_reason: 'Certidão caducada', market,
    })

    expect(message.subject).toBe(objet)
  })

  it('société BTP portugaise : corps de l’e-mail en portugais, motif compris', async () => {
    const message = await envoyer({
      to: 'geral@example.com', name: SOCIETE_PT, company: SOCIETE_PT, action: 'reject', rejection_reason: 'Certidão caducada', market: 'pt_btp',
    })

    expect(message.html).toContain('<h2>Olá Construções Exemplo, Lda,</h2>')
    expect(message.html).toContain('<strong>Motivo:</strong> Certidão caducada')
    expect(message.html).not.toMatch(/Bonjour|Motif/)
  })
})

// Adresse pour joindre Vitfix dans l'e-mail de rejet : celle du site (lib/constants.ts), la même que l'écran Aide du
// tableau de bord (06/12/2026 ; avant, une autre adresse, support@).
describe('E-mail de rejet KYC : adresse de contact du site', () => {
  it.each(['fr_btp', 'fr_artisan', 'pt_btp', 'pt_artisan'])('marché %s', async (market) => {
    const message = await envoyer({
      to: 'contact@example.com', name: 'Paul Exemple', company: 'Bâtiment Exemple', action: 'reject', rejection_reason: 'Kbis illisible', market,
    })

    expect(message.html).toContain(`<a href="mailto:${CONTACT_EMAIL}">${CONTACT_EMAIL}</a>`)
    expect(message.html).not.toContain('support@')
  })
})

// tests/lib/vitfixsignal-email-constat.test.ts
//
// Constat Signal'Eau (plan du 09/12/2026, tâche 4) : invitation du syndic par e-mail, quand la fuite vient des parties
// communes. L'e-mail nomme le cabinet, la copropriété, le numéro du signalement et le résident, donne le lien et sa date
// d'expiration (jj/mm/aaaa, heure de Paris), et dit que le syndic remplit la partie B au nom du syndicat des
// copropriétaires et signe. Rien d'autre : aucune réponse du constat. Valeurs échappées, cadre commun des e-mails.
// Relecture du 10/12/2026 : vouvoiement (« Madame, Monsieur, », « Vous êtes invité… », formule de politesse finale),
// « l'envoie à <cabinet>, qui gère l'immeuble » : le cabinet n'est jamais appelé « syndic » (il peut être administrateur
// provisoire ; même règle que tests/lib/vitfixsignal-constat-dde-textes.test.ts).
// Envoi : un message par adresse (personne ne voit les autres), jamais sendEmail (qui écrit l'erreur brute du service
// dans la console) ; résultat et journal sans adresse ni lien. Données fictives.

import { beforeEach, describe, expect, it, vi } from 'vitest'

type Lot = Array<{ to: string | string[]; subject: string; html: string; replyTo?: string; tags?: Array<{ name: string; value: string }>; attachments?: unknown }>

const h = vi.hoisted(() => ({
  sendEmail: vi.fn(async () => ({ success: true, id: 'mail-1' })),
  sendBatchEmails: vi.fn<(lot: Lot) => Promise<{ sent: number; failed: number; errors: string[] }>>(async (lot) => ({ sent: lot.length, failed: 0, errors: [] })),
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}))
vi.mock('@/lib/email', () => ({ sendEmail: h.sendEmail, sendBatchEmails: h.sendBatchEmails }))
vi.mock('@/lib/logger', () => ({ logger: h.logger }))

import { envoyerInvitationSyndicConstatQr, templateInvitationSyndicConstatQr } from '@/lib/vitfixsignal/email-constat'

const JETON = 'ab'.repeat(32)
const LIEN = `https://vitfix.io/cabinet-exemple/constat/${JETON}/`
/** 8 janvier 2027 à 23 h 30 UTC : déjà le 9 janvier à Paris. */
const EXPIRE_LE = new Date('2027-01-08T23:30:00Z')

const parametres = (sur: Partial<Parameters<typeof templateInvitationSyndicConstatQr>[0]> = {}) => ({
  cabinetNom: 'Cabinet Exemple', coproprieteNom: 'Résidence Test', numeroSignalement: 'QR-0042',
  createurNom: 'Résident Exemple', lien: LIEN, expireLe: EXPIRE_LE, ...sur,
})
const ADRESSES = ['syndic.un@exemple.test', 'syndic.deux@exemple.test']

/**
 * Texte visible du HTML : balises retirées (lecture caractère par caractère, sans expression régulière : CodeQL),
 * blancs ramenés à une espace (le gabarit sépare ses blocs par des retours à la ligne).
 */
function texteVisible(html: string): string {
  let sortie = ''
  let dansBalise = false
  for (const c of html) {
    if (c === '<') dansBalise = true
    else if (c === '>') dansBalise = false
    else if (!dansBalise) sortie += c
  }
  return sortie.split(/\s+/).filter(Boolean).join(' ')
}

beforeEach(() => {
  h.sendEmail.mockClear()
  h.sendBatchEmails.mockClear()
  h.sendBatchEmails.mockImplementation(async (lot) => ({ sent: lot.length, failed: 0, errors: [] }))
  for (const f of Object.values(h.logger)) f.mockClear()
})

describe('templateInvitationSyndicConstatQr', () => {
  it('objet : « Constat amiable dégât des eaux à compléter – signalement <numéro> »', () => {
    expect(templateInvitationSyndicConstatQr(parametres()).subject).toBe('Constat amiable dégât des eaux à compléter – signalement QR-0042')
  })

  it('corps vouvoyé : formule d’appel, résident, signalement, copropriété, cabinet, parties communes, partie B au nom du syndicat, signature, expiration, formule de politesse', () => {
    const texte = texteVisible(templateInvitationSyndicConstatQr(parametres()).html)
    const corps = [
      'Madame, Monsieur,',
      'Résident Exemple a rempli la partie A d’un constat amiable dégât des eaux pour le signalement n° QR-0042 (copropriété Résidence Test) et l’envoie à Cabinet Exemple, qui gère l’immeuble.',
      'La fuite vient des parties communes. Vous êtes invité à remplir la partie B au nom du syndicat des copropriétaires et à signer le constat.',
      'Remplir la partie B',
      'Ce lien expire le 09/01/2027.',
      'Veuillez agréer, Madame, Monsieur, nos salutations distinguées.',
    ].join(' ')
    expect(texte).toContain(corps)
    expect(texte).not.toContain('Bonjour')
    expect(texte).not.toContain('l’adresse à')
  })

  it('le cabinet « gère l’immeuble » : jamais appelé « syndic » (il peut être administrateur provisoire), ni dans l’objet ni dans le corps', () => {
    const { subject, html } = templateInvitationSyndicConstatQr(parametres())
    // « syndicat des copropriétaires » reste : c'est la partie au nom de laquelle la partie B est remplie.
    for (const texte of [subject, texteVisible(html)]) expect(texte).not.toMatch(/\bsyndic\b/i)
  })

  it('date d’expiration au format jj/mm/aaaa, à l’heure de Paris (heure d’été comprise)', () => {
    const date = (iso: string) => texteVisible(templateInvitationSyndicConstatQr(parametres({ expireLe: new Date(iso) })).html)
    expect(date('2027-07-14T21:59:00Z')).toContain('Ce lien expire le 14/07/2027.')
    expect(date('2027-07-14T22:00:00Z')).toContain('Ce lien expire le 15/07/2027.')
    expect(date('2027-03-05T10:00:00Z')).toContain('Ce lien expire le 05/03/2027.')
  })

  it('le lien est le seul lien du message (bouton), en français, dans le cadre commun', () => {
    const { html } = templateInvitationSyndicConstatQr(parametres())
    expect(html.split('href="')).toHaveLength(2)
    expect(html).toContain(`href="${LIEN}"`)
    expect(html).toContain('<html lang="fr">')
    expect(html).toContain('aria-label="Vitfix Signal"')
    expect(html).not.toContain('<img')
  })

  it('valeurs échappées : un nom « <b>x</b> » apparaît en texte, jamais en balise', () => {
    for (const champ of ['cabinetNom', 'coproprieteNom', 'createurNom', 'numeroSignalement'] as const) {
      const { html } = templateInvitationSyndicConstatQr(parametres({ [champ]: '<b>x</b>' }))
      expect(html).toContain('&lt;b&gt;x&lt;/b&gt;')
      expect(html).not.toContain('<b>x</b>')
    }
    const { html } = templateInvitationSyndicConstatQr(parametres({ lien: 'https://vitfix.io/x/constat/a/?b=1&c="d"' }))
    expect(html).toContain('href="https://vitfix.io/x/constat/a/?b=1&amp;c=&quot;d&quot;"')
  })

  it('rien d’autre que ce qui est demandé : ni réponse du constat, ni adresse, ni téléphone, ni remerciement', () => {
    const texte = texteVisible(templateInvitationSyndicConstatQr(parametres()).html)
    expect(texte).not.toMatch(/merci|remerci/i)
    expect(texte).not.toMatch(/téléphone|adresse e-mail|assureur/i)
  })
})

describe('envoyerInvitationSyndicConstatQr', () => {
  it('un seul appel de sendBatchEmails, un message par adresse (un `to` chacun), même objet et même corps ; jamais sendEmail', async () => {
    const resultat = await envoyerInvitationSyndicConstatQr({ ...parametres(), destinataires: ADRESSES })
    expect(resultat).toEqual({ success: true })
    expect(h.sendEmail).not.toHaveBeenCalled()
    expect(h.sendBatchEmails).toHaveBeenCalledTimes(1)
    const lot = h.sendBatchEmails.mock.calls[0][0]
    const { subject, html } = templateInvitationSyndicConstatQr(parametres())
    expect(lot).toEqual(ADRESSES.map((to) => ({ to, subject, html, tags: [{ name: 'type', value: 'vitfixsignal-constat-syndic' }] })))
    expect(lot.every((m) => m.replyTo === undefined && m.attachments === undefined)).toBe(true)
  })

  it('aucune adresse : rien n’est envoyé, échec rendu', async () => {
    const resultat = await envoyerInvitationSyndicConstatQr({ ...parametres(), destinataires: [] })
    expect(resultat.success).toBe(false)
    expect(h.sendBatchEmails).not.toHaveBeenCalled()
  })

  it('tout refusé (lot puis un par un) : échec, erreur faite de nombres seulement, rien au journal qui nomme une adresse ou le lien', async () => {
    h.sendBatchEmails.mockImplementation(async (lot) => ({ sent: 0, failed: lot.length, errors: [`refus pour ${ADRESSES[0]}`] }))
    const resultat = await envoyerInvitationSyndicConstatQr({ ...parametres(), destinataires: ADRESSES })
    expect(resultat).toEqual({ success: false, error: '2 envoi(s) sur 2 refusé(s) par le service d’e-mail' })
    expect(h.sendBatchEmails).toHaveBeenCalledTimes(3)
    const journal = JSON.stringify([h.logger.error.mock.calls, h.logger.warn.mock.calls, h.logger.info.mock.calls])
    for (const secret of [...ADRESSES, LIEN, JETON]) expect(journal).not.toContain(secret)
  })

  it('refus partiel : réussite (le syndic a reçu le message), avertissement fait de nombres seulement', async () => {
    h.sendBatchEmails
      .mockResolvedValueOnce({ sent: 0, failed: 2, errors: ['refus'] })
      .mockResolvedValueOnce({ sent: 1, failed: 0, errors: [] })
      .mockResolvedValueOnce({ sent: 0, failed: 1, errors: ['refus'] })
    const resultat = await envoyerInvitationSyndicConstatQr({ ...parametres(), destinataires: ADRESSES })
    expect(resultat).toEqual({ success: true })
    expect(h.logger.warn).toHaveBeenCalledWith(expect.stringContaining('invitation du syndic'), { refuses: 1, total: 2 })
    const journal = JSON.stringify(h.logger.warn.mock.calls)
    for (const secret of [...ADRESSES, LIEN, JETON]) expect(journal).not.toContain(secret)
  })
})

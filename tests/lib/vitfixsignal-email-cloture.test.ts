// tests/lib/vitfixsignal-email-cloture.test.ts
//
// E-mail de clôture au déclarant (décision du 07/12/2026) : un texte pour « terminee » (traité), un autre pour
// « annulee » (« clôturé sans intervention », sans reproche : le gestionnaire, lui, lit « Classer sans suite » sur ses
// écrans), en français et en portugais selon la langue du signalement. Plusieurs signalements de la même boîte
// clôturés par la même demande : UN message, les autres numéros sont cités dans le corps.
// Présentation de l'accusé de réception : logo du cabinet (pièce jointe en ligne), copropriété, numéro, mention de la
// politique du cabinet s'il en a une. Le numéro est le fil conducteur du premier e-mail à la clôture : même graphie
// (« n° 5F2C9A1E », « n.º 5F2C9A1E ») dans l'objet et dans le corps ; un signalement rattaché garde SON numéro et le
// corps dit à quel numéro il était rattaché. Commentaire du gestionnaire : texte simple, échappé. Ni bouton, ni adresse
// de réponse, ni lien de désinscription, ni publicité : le seul lien possible est la politique du cabinet.
// Données fictives.

import { beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({
  sendEmail: vi.fn<(charge: Record<string, unknown>) => Promise<{ success: boolean; id?: string; error?: string }>>(async () => ({ success: true, id: 'mail-1' })),
  sendBatchEmails: vi.fn(async () => ({ sent: 0, failed: 0, errors: [] })),
}))
vi.mock('@/lib/email', () => ({ sendEmail: h.sendEmail, sendBatchEmails: h.sendBatchEmails }))

import { CID_LOGO_CABINET_QR, sujetConfirmationQr } from '@/lib/vitfixsignal/email'
import { TEXTES_CLOTURE_QR, envoyerClotureQr, sujetClotureQr, templateClotureQr } from '@/lib/vitfixsignal/email-cloture'
import type { LogoEmailCabinetQr, SignalementQr } from '@/lib/vitfixsignal/types'

const ID = '5f2c9a1e-1111-4222-8333-444444444444'
const ID_PREMIER = '1a2b3c4d-0000-4000-8000-000000000001'

function signalement(sur: Partial<SignalementQr> = {}): SignalementQr {
  return {
    id: ID, coproprieteId: 'c0000000-0000-4000-8000-000000000001', coproprieteNom: 'Parc Bois Fictif',
    prenom: 'Prénom', nom: 'Déclarant', telephone: '0600000000', email: 'declarant@exemple.test',
    batiment: 'B', etage: '4', numLot: '12', estPartieCommune: true, zoneSignalee: 'Hall d’entrée',
    typeIntervention: 'Plomberie (fuite, colonne, robinetterie)', description: 'Fuite au plafond du hall',
    priorite: 'urgente', statut: 'terminee', langue: 'fr', emailEnvoyeLe: null, emailErreur: null,
    confirmationEnvoyeeLe: null, confirmationErreur: null, qualiteDeclarant: 'proprietaire', adresseProposee: '', signalementLieId: null,
    creeLe: '2026-11-04T13:05:00.000Z', misAJourLe: '2026-12-07T09:00:00.000Z',
    ...sur,
  }
}

const copropriete = { nom: 'Parc Bois Fictif' }
const politique = { cabinet: 'Cabinet Exemple', url: 'https://cabinet-exemple.exemple.test/confidentialite' }
const logo: LogoEmailCabinetQr = { nom: 'Cabinet Exemple', png: new Uint8Array([137, 80, 78, 71]), version: 'a'.repeat(16), largeur: 480, hauteur: 128 }

const gabarit = (sur: Partial<Parameters<typeof templateClotureQr>[0]> = {}) =>
  templateClotureQr({ signalement: signalement(), copropriete, statut: 'terminee', ...sur })

/** Le HTML sans ses blocs <style> (recherche de texte, sans expression régulière à plusieurs caractères : CodeQL). */
const sansStyle = (html: string): string => {
  let sortie = ''
  let i = 0
  for (;;) {
    const debut = html.indexOf('<style', i)
    if (debut === -1) return sortie + html.slice(i)
    sortie += html.slice(i, debut)
    const fin = html.indexOf('</style>', debut)
    if (fin === -1) return sortie
    i = fin + '</style>'.length
  }
}

/** Texte visible du corps, sans balises (les entités restent) : chaque balise devient une espace, aucun chevron ne reste. */
const texte = (html: string): string => {
  let sortie = ''
  let dansBalise = false
  for (const c of sansStyle(html)) {
    if (c === '<') {
      dansBalise = true
      sortie += ' '
    } else if (c === '>') {
      if (!dansBalise) sortie += ' '
      dansBalise = false
    } else if (!dansBalise) {
      sortie += c
    }
  }
  return sortie.replace(/\s+/g, ' ')
}

beforeEach(() => {
  h.sendEmail.mockClear()
  h.sendEmail.mockImplementation(async () => ({ success: true, id: 'mail-1' }))
})

describe('objet : le numéro, fil conducteur du premier e-mail à la clôture', () => {
  it('terminee, FR : « Votre signalement n° 5F2C9A1E est traité — Parc Bois Fictif »', () => {
    expect(sujetClotureQr('5F2C9A1E', 'Parc Bois Fictif', 'terminee', 'fr')).toBe('Votre signalement n° 5F2C9A1E est traité — Parc Bois Fictif')
    expect(gabarit().subject).toBe('Votre signalement n° 5F2C9A1E est traité — Parc Bois Fictif')
  })

  it('annulee, FR : « clôturé sans intervention » (jamais « classé sans suite » pour le déclarant)', () => {
    expect(gabarit({ statut: 'annulee' }).subject).toBe('Votre signalement n° 5F2C9A1E est clôturé sans intervention — Parc Bois Fictif')
  })

  it('PT : « n.º », comme l’accusé de réception', () => {
    const s = signalement({ langue: 'pt' })
    expect(gabarit({ signalement: s }).subject).toBe('A sua ocorrência n.º 5F2C9A1E foi tratada — Parc Bois Fictif')
    expect(gabarit({ signalement: s, statut: 'annulee' }).subject).toBe('A sua ocorrência n.º 5F2C9A1E foi encerrada sem intervenção — Parc Bois Fictif')
  })

  it.each(['fr', 'pt'] as const)('%s : même graphie du numéro que l’objet de l’accusé de réception', (langue) => {
    const accuse = sujetConfirmationQr('5F2C9A1E', 'Parc Bois Fictif', langue)
    const graphie = langue === 'fr' ? 'n° 5F2C9A1E' : 'n.º 5F2C9A1E'
    expect(accuse).toContain(graphie)
    for (const statut of ['terminee', 'annulee'] as const) {
      const { subject, html } = gabarit({ signalement: signalement({ langue }), statut })
      expect(subject).toContain(graphie)
      expect(texte(html)).toContain(graphie)
    }
  })

  it('les deux textes ont les mêmes champs dans les deux langues, tous renseignés', () => {
    for (const langue of ['fr', 'pt'] as const) {
      for (const statut of ['terminee', 'annulee'] as const) {
        for (const valeur of Object.values(TEXTES_CLOTURE_QR[langue][statut])) expect(valeur.trim()).not.toBe('')
      }
      for (const [cle, valeur] of Object.entries(TEXTES_CLOTURE_QR[langue])) {
        if (typeof valeur === 'string') expect(valeur.trim(), cle).not.toBe('')
      }
    }
  })
})

describe('corps', () => {
  it('terminee : traité ; copropriété, numéro, type et date de dépôt ; nouveau signalement par le QR code si le problème revient', () => {
    const { html } = gabarit()
    const t = texte(html)
    expect(html).toContain('<html lang="fr">')
    expect(t).toContain('Votre signalement est traité')
    expect(t).toContain('Votre signalement n° 5F2C9A1E pour la copropriété Parc Bois Fictif a été traité')
    expect(t).toContain('Plomberie (fuite, colonne, robinetterie)')
    expect(t).toContain('4 novembre 2026')
    expect(t).toContain('Si le problème revient, vous pouvez déposer un nouveau signalement en scannant le QR code affiché dans l’immeuble.')
    expect(t).toContain('Message automatique : ne répondez pas à cet e-mail.')
    expect(t).not.toMatch(/sans intervention|sans suite/)
    // « persiste » ne vaut que pour un signalement clôturé sans intervention.
    expect(t).not.toMatch(/persiste/)
  })

  it('annulee : clôturé sans intervention, sans reproche (doublon ou erreur cités comme exemples, remerciement)', () => {
    const { subject, html } = gabarit({ statut: 'annulee' })
    const t = texte(html)
    expect(t).toContain('Votre signalement est clôturé sans intervention')
    expect(t).toContain('Votre signalement n° 5F2C9A1E pour la copropriété Parc Bois Fictif a été clôturé sans intervention')
    expect(`${subject} ${t}`).not.toMatch(/sans suite/)
    expect(t).toMatch(/par exemple/)
    expect(t).toMatch(/déjà été signalé/)
    expect(t).toMatch(/Merci/)
    expect(t).not.toMatch(/abus|injustifié|infondé|à tort|votre erreur|vous avez/i)
    expect(t).not.toMatch(/a été traité/)
    // Rien n'a été fait : le problème peut être encore là.
    expect(t).toContain('Si le problème persiste ou revient, vous pouvez déposer un nouveau signalement en scannant le QR code affiché dans l’immeuble.')
    expect(t).not.toContain('Si le problème revient')
  })

  it('PT : corps en portugais, « n.º »', () => {
    const s = signalement({ langue: 'pt' })
    const fini = gabarit({ signalement: s })
    expect(fini.html).toContain('<html lang="pt">')
    expect(texte(fini.html)).toContain('A sua ocorrência n.º 5F2C9A1E relativa ao condomínio Parc Bois Fictif foi tratada')
    expect(texte(fini.html)).toContain('Se o problema voltar, pode registar uma nova ocorrência lendo o código QR afixado no prédio.')
    expect(texte(fini.html)).not.toMatch(/persistir/)
    expect(texte(fini.html)).not.toMatch(/Votre signalement|Copropriété/)
    const classe = texte(gabarit({ signalement: s, statut: 'annulee' }).html)
    expect(classe).toContain('A sua ocorrência foi encerrada sem intervenção')
    expect(classe).toContain('relativa ao condomínio Parc Bois Fictif foi encerrada sem intervenção')
    expect(classe).not.toMatch(/arquivada|sem seguimento/)
    expect(classe).toContain('Se o problema persistir ou voltar, pode registar uma nova ocorrência lendo o código QR afixado no prédio.')
    expect(classe).toMatch(/Obrigad/)
  })

  it('signalement rattaché : SON numéro dans l’objet, « rattaché au n° » du premier dans le corps', () => {
    const { subject, html } = gabarit({ signalement: signalement({ signalementLieId: ID_PREMIER }) })
    expect(subject).toBe('Votre signalement n° 5F2C9A1E est traité — Parc Bois Fictif')
    expect(subject).not.toContain('1A2B3C4D')
    expect(texte(html)).toContain('rattaché au n° 1A2B3C4D')
    const pt = gabarit({ signalement: signalement({ signalementLieId: ID_PREMIER, langue: 'pt' }) })
    expect(texte(pt.html)).toContain('associada à ocorrência n.º 1A2B3C4D')
    expect(texte(gabarit().html)).not.toMatch(/rattaché au/)
  })

  it('même boîte, plusieurs signalements clôturés ensemble : un message, les autres numéros cités dans le corps (FR et PT)', () => {
    const un = gabarit({ autresSignalementsIds: ['6a7b8c9d-2222-4333-8444-555555555555'] })
    expect(un.subject).toBe('Votre signalement n° 5F2C9A1E est traité — Parc Bois Fictif')
    expect(texte(un.html)).toContain('Ce message vaut aussi pour votre signalement n° 6A7B8C9D, clôturé en même temps.')
    const trois = gabarit({ autresSignalementsIds: ['6a7b8c9d-2222-4333-8444-555555555555', '7b000000-0000-4000-8000-000000000001', '8c000000-0000-4000-8000-000000000001'] })
    expect(texte(trois.html)).toContain('Ce message vaut aussi pour vos signalements n° 6A7B8C9D, n° 7B000000 et n° 8C000000, clôturés en même temps.')
    const pt = signalement({ langue: 'pt' })
    expect(texte(gabarit({ signalement: pt, autresSignalementsIds: ['6a7b8c9d-2222-4333-8444-555555555555'] }).html))
      .toContain('Esta mensagem aplica-se também à sua ocorrência n.º 6A7B8C9D, encerrada ao mesmo tempo.')
    expect(texte(gabarit({ signalement: pt, autresSignalementsIds: ['6a7b8c9d-2222-4333-8444-555555555555', '7b000000-0000-4000-8000-000000000001'] }).html))
      .toContain('Esta mensagem aplica-se também às suas ocorrências n.º 6A7B8C9D e n.º 7B000000, encerradas ao mesmo tempo.')
    // Aucun autre numéro : aucune phrase ; un numéro répété ou celui du message lui-même n'est pas cité deux fois.
    expect(texte(gabarit().html)).not.toMatch(/vaut aussi/)
    expect(gabarit({ autresSignalementsIds: [] }).html).toBe(gabarit().html)
    const repete = texte(gabarit({ autresSignalementsIds: [ID, '6a7b8c9d-2222-4333-8444-555555555555', '6a7b8c9d-0000-4000-8000-000000000009'] }).html)
    expect(repete).toContain('Ce message vaut aussi pour votre signalement n° 6A7B8C9D, clôturé en même temps.')
  })

  it('nom de la copropriété et type échappés', () => {
    const { html, subject } = gabarit({ copropriete: { nom: 'Parc <b>Bois</b> & Fictif' }, signalement: signalement({ typeIntervention: '<i>Autre</i>' }) })
    expect(html).toContain('Parc &lt;b&gt;Bois&lt;/b&gt; &amp; Fictif')
    expect(html).toContain('&lt;i&gt;Autre&lt;/i&gt;')
    expect(html).not.toContain('<b>Bois</b>')
    expect(subject).toContain('Parc <b>Bois</b> & Fictif')   // objet : texte brut
  })

  it('ne reprend ni la description, ni le nom, ni le téléphone, ni l’adresse e-mail du déclarant', () => {
    const { html } = gabarit()
    expect(html).not.toContain('Fuite au plafond du hall')
    expect(html).not.toContain('Déclarant')
    expect(html).not.toContain('0600000000')
    expect(html).not.toContain('declarant@exemple.test')
  })
})

describe('commentaire du gestionnaire', () => {
  it('absent : aucun bloc de commentaire', () => {
    const { html } = gabarit()
    expect(html).not.toContain(TEXTES_CLOTURE_QR.fr.commentaire)
    expect(gabarit({ commentaire: '' }).html).toBe(html)
    expect(gabarit({ commentaire: null }).html).toBe(html)
  })

  it('présent : sous son intitulé, tel quel, retours à la ligne gardés', () => {
    const { html } = gabarit({ commentaire: 'La fuite est réparée.\nLe plombier est passé ce matin.' })
    expect(html).toContain(TEXTES_CLOTURE_QR.fr.commentaire)
    expect(html).toContain('La fuite est réparée.<br/>Le plombier est passé ce matin.')
  })

  it('texte simple : tout HTML saisi est échappé (aucune balise, aucun lien, aucune image du commentaire)', () => {
    const { html } = gabarit({ commentaire: '<script>alert(1)</script><a href="https://exemple.test">ici</a> <img src=x onerror=alert(1)> & "fin"' })
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;')
    expect(html).toContain('&lt;a href=&quot;https://exemple.test&quot;&gt;ici&lt;/a&gt;')
    expect(html).toContain('&amp; &quot;fin&quot;')
    expect(html).not.toMatch(/<script|<a\s|<img\s[^>]*onerror/i)
  })

  it('PT : intitulé en portugais', () => {
    const { html } = gabarit({ signalement: signalement({ langue: 'pt' }), commentaire: 'Reparado.' })
    expect(html).toContain(TEXTES_CLOTURE_QR.pt.commentaire)
    expect(html).toContain('Reparado.')
  })
})

describe('ni bouton, ni publicité, ni désinscription ; politique et logo du cabinet comme l’accusé', () => {
  it('sans politique ni logo : aucun lien, aucune image', () => {
    const { html } = gabarit({ commentaire: 'Réparé.' })
    expect(html).not.toMatch(/href=/)
    expect(html).not.toMatch(/<img/)
    expect(html).not.toMatch(/désinscri|desinscri|unsubscribe|ne plus recevoir/i)
  })

  it('politique du cabinet : la ligne d’information de l’accusé, seul lien du message', () => {
    const { html } = gabarit({ politique })
    expect(html.match(/href="/g)).toHaveLength(1)
    expect(html).toContain('href="https://cabinet-exemple.exemple.test/confidentialite"')
    expect(texte(html)).toContain('Vos coordonnées sont traitées par Cabinet Exemple :')
    expect(gabarit({ politique: { cabinet: 'Cabinet Exemple', url: 'http://exemple.test/non-https' } }).html).not.toMatch(/href=/)
  })

  it('logo du cabinet : une image appelée par cid (jamais une adresse distante), texte alternatif = nom du cabinet', () => {
    const { html } = gabarit({ logo })
    expect(html.match(/<img/g)).toHaveLength(1)
    expect(html).toContain(`src="cid:${CID_LOGO_CABINET_QR}"`)
    expect(html).toContain('alt="Cabinet Exemple"')
    expect(html).not.toMatch(/src="https?:/)
  })

  it('sans logo, le reste du message est identique', () => {
    const sans = gabarit({ politique }).html
    const avec = gabarit({ politique, logo }).html
    expect(avec.replace(/\s*<tr><td style="background:#FFFFFF;padding:24px 32px 20px;"><img[^>]*><\/td><\/tr>/, '')).toBe(sans)
  })
})

describe('envoyerClotureQr', () => {
  it('au seul déclarant, sans adresse de réponse ni copie, étiquette vitfixsignal-cloture', async () => {
    const r = await envoyerClotureQr({ signalement: signalement(), copropriete, statut: 'terminee', commentaire: 'Réparé.' })
    expect(r).toEqual({ success: true, id: 'mail-1' })
    expect(h.sendEmail).toHaveBeenCalledTimes(1)
    const charge = h.sendEmail.mock.calls[0][0]
    expect(Object.keys(charge).sort((a, b) => a.localeCompare(b))).toEqual(['html', 'subject', 'tags', 'to'])
    expect(charge.to).toEqual(['declarant@exemple.test'])
    expect(charge.subject).toBe('Votre signalement n° 5F2C9A1E est traité — Parc Bois Fictif')
    expect(charge.tags).toEqual([{ name: 'type', value: 'vitfixsignal-cloture' }])
    expect(h.sendBatchEmails).not.toHaveBeenCalled()
  })

  it('logo : pièce jointe en ligne (envoi unitaire)', async () => {
    await envoyerClotureQr({ signalement: signalement(), copropriete, statut: 'annulee', logo })
    const charge = h.sendEmail.mock.calls[0][0] as { attachments?: Array<{ contentId?: string; contentType?: string }> }
    expect(charge.attachments).toHaveLength(1)
    expect(charge.attachments?.[0]).toMatchObject({ contentId: CID_LOGO_CABINET_QR, contentType: 'image/png' })
  })

  it('refus du service : rendu tel quel, sans exception', async () => {
    h.sendEmail.mockImplementation(async () => ({ success: false, error: 'refus du service' }))
    expect(await envoyerClotureQr({ signalement: signalement(), copropriete, statut: 'terminee' })).toEqual({ success: false, error: 'refus du service' })
  })
})

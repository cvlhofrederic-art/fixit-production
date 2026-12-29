// tests/lib/vitfixsignal-email-constat.test.ts
//
// Constat Signal'Eau (plan du 09/12/2026, tâche 4) : invitation du syndic par e-mail, quand la fuite vient des parties
// communes. L'e-mail nomme le cabinet, la copropriété, le numéro du signalement et le résident, donne le lien et sa date
// d'expiration (jj/mm/aaaa, heure de Paris), et dit que le destinataire est invité à remplir la partie B au nom du
// syndicat des copropriétaires et à signer. Rien d'autre : aucune réponse du constat. Valeurs échappées, cadre commun.
// Vague de correction du lot 1 (10/12/2026) : le nom du résident, que personne n'a vérifié, est présenté comme « nom
// déclaré par cette personne » ; les caractères invisibles (règle de lib/vitfixsignal/regles-saisie.ts) sont retirés de ce
// que le résident a saisi, dans l'objet comme dans le corps. Dans ce fichier, ils sont tous écrits en \uXXXX.
// Relecture du 10/12/2026 : vouvoiement (« Madame, Monsieur, », formule de politesse finale), « <cabinet>, qui gère
// l'immeuble » : le cabinet n'est jamais appelé « syndic » (il peut être administrateur provisoire ; même règle que
// tests/lib/vitfixsignal-constat-dde-textes.test.ts).
// Relecture juridique de la tâche 16 (B5) : rien de ce que la personne déclare n'est donné comme un fait (« Elle indique
// que la fuite vient des parties communes »), personne n'a vérifié qu'elle habite l'immeuble (« une personne », jamais
// « un résident »), rien du constat n'est envoyé par cet e-mail (« Elle invite », jamais « l'envoie »), et le cabinet
// est libre (« Vous pouvez », « Rien ne vous y oblige »).
// Envoi : un message par adresse (personne ne voit les autres), jamais sendEmail (qui écrit l'erreur brute du service
// dans la console) ; résultat et journal sans adresse ni lien. Données fictives.
// Tâche 7 (demande de devis, décisions du 10/12/2026) : un message à l'adresse de contact de Vitfix, réponse au résident
// s'il a donné une adresse e-mail valide ; objet « Demande de devis – dégât des eaux – <ville ou adresse> » sur une
// ligne ; corps fait des seuls champs du formulaire et du numéro du signalement (ni preuve, ni cabinet, ni copropriété,
// ni donnée de l'autre partie) ; aucune pièce jointe ; journal sans nom, téléphone, adresse ni e-mail.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'

type Lot = Array<{ to: string | string[]; subject: string; html: string; replyTo?: string; tags?: Array<{ name: string; value: string }>; attachments?: unknown }>

const h = vi.hoisted(() => ({
  sendEmail: vi.fn(async () => ({ success: true, id: 'mail-1' })),
  sendBatchEmails: vi.fn<(lot: Lot) => Promise<{ sent: number; failed: number; errors: string[] }>>(async (lot) => ({ sent: lot.length, failed: 0, errors: [] })),
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}))
vi.mock('@/lib/email', () => ({ sendEmail: h.sendEmail, sendBatchEmails: h.sendBatchEmails }))
vi.mock('@/lib/logger', () => ({ logger: h.logger }))

import {
  ADRESSE_DEVIS_VITFIX_QR, envoyerDemandeDevisQr, envoyerInvitationSyndicConstatQr, lieuDemandeDevisQr, templateDemandeDevisQr,
  templateInvitationSyndicConstatQr,
} from '@/lib/vitfixsignal/email-constat'

const JETON = 'ab'.repeat(32)
const LIEN = `https://vitfix.io/cabinet-exemple/constat/#${JETON}`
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

describe('ce fichier de test', () => {
  // Point reporté de la tâche 7 (tâche 16) : un caractère invisible ou de sens d'écriture écrit en clair ne se voit ni à
  // la relecture ni dans un diff. Tous s'écrivent \uXXXX.
  it('aucun caractère invisible en clair : chacun est écrit par son code', () => {
    const source = readFileSync(join(process.cwd(), 'tests/lib/vitfixsignal-email-constat.test.ts'), 'utf8')
    expect(source.match(/[\p{Cf}\u00ad\u115f\u1160\u3164\u2028\u2029]/gu) ?? []).toEqual([])
  })
})

describe('templateInvitationSyndicConstatQr', () => {
  it('objet : « Constat amiable dégât des eaux à compléter – signalement <numéro> »', () => {
    expect(templateInvitationSyndicConstatQr(parametres()).subject).toBe('Constat amiable dégât des eaux à compléter – signalement QR-0042')
  })

  it('corps vouvoyé : formule d’appel, personne, signalement, copropriété, cabinet, parties communes selon elle, partie B au nom du syndicat, liberté de ne pas répondre, expiration, formule de politesse', () => {
    const texte = texteVisible(templateInvitationSyndicConstatQr(parametres()).html)
    const corps = [
      'Madame, Monsieur,',
      'Une personne a rempli la partie A d’un constat amiable dégât des eaux, à partir du signalement n° QR-0042 (copropriété Résidence Test). Elle invite Cabinet Exemple, qui gère l’immeuble, à remplir la partie B.',
      'Nom déclaré par cette personne : Résident Exemple.',
      'Elle indique que la fuite vient des parties communes. Vous pouvez remplir la partie B au nom du syndicat des copropriétaires et signer le constat. Rien ne vous y oblige : vous pouvez aussi lui demander un constat imprimé.',
      'Avant de signer, vous verrez ce qu’elle a déclaré. Vos réponses et votre signature lui seront remises.',
      'Remplir la partie B',
      'Ce lien expire le 09/01/2027.',
      'Veuillez agréer, Madame, Monsieur, nos salutations distinguées.',
    ].join(' ')
    expect(texte).toContain(corps)
    expect(texte).not.toContain('Bonjour')
    expect(texte).not.toContain('l’adresse à')
    // Jamais un fait à la place d'une déclaration, ni un envoi qui n'a pas lieu.
    expect(texte).not.toMatch(/Un résident|l’envoie|Vous êtes invité|(^|[.] )La fuite vient/)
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

  it('le nom du résident n’est jamais donné comme un fait : il suit « Nom déclaré par cette personne », et ne commence aucune phrase', () => {
    const texte = texteVisible(templateInvitationSyndicConstatQr(parametres({ createurNom: 'Le gardien de l’immeuble' })).html)
    expect(texte).toContain('Nom déclaré par cette personne : Le gardien de l’immeuble.')
    expect(texte.split('Le gardien de l’immeuble')).toHaveLength(2)
    expect(texte).not.toContain('Le gardien de l’immeuble a rempli')
  })

  it('caractères invisibles du nom déclaré : retirés du corps', () => {
    const { html, subject } = templateInvitationSyndicConstatQr(parametres({ createurNom: '\u202eRési\u200bdent Exemple\ufeff' }))
    expect(texteVisible(html)).toContain('Nom déclaré par cette personne : Résident Exemple.')
    for (const texte of [html, subject]) expect(texte).not.toMatch(/\p{Cf}/u)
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

// ── Tâche 7 : demande de devis adressée à Vitfix ──────────────────────────────

const DEVIS = {
  numeroSignalement: '5F000000',
  nom: 'Résident Exemple',
  telephone: '06 00 00 00 00',
  email: 'resident@exemple.test',
  adresse: '12 rue Fictive, 75000 Paris',
  dommages: 'Plafond de la cuisine taché.\nPeinture qui cloque.',
  assureur: 'Assurance Exemple',
  // Retiré de la demande (relecture juridique de la tâche 16, décision 59) : une propriété en trop n'entre jamais dans l'e-mail.
  contrat: 'CT-0042',
}
type ParametresDevis = Parameters<typeof templateDemandeDevisQr>[0]
const devis = (sur: Partial<ParametresDevis> = {}): ParametresDevis => ({ ...DEVIS, ...sur })
/** Données du résident qui ne doivent jamais entrer au journal. */
const DONNEES_RESIDENT = [DEVIS.nom, DEVIS.telephone, DEVIS.email, DEVIS.adresse, 'Plafond de la cuisine', DEVIS.assureur, DEVIS.contrat]
/** Longueur maximale du lieu dans l'objet (ville, ou adresse coupée). */
const LIEU_MAX = 80

describe('lieuDemandeDevisQr : ville ou adresse de l’objet', () => {
  it.each([
    ['12 rue Fictive, 75000 Paris', 'Paris'],
    ['Bâtiment B, 3 allée Exemple, 13001 Marseille', 'Marseille'],
    ['12 rue Fictive 69003 Lyon', 'Lyon'],
    ['12 rue Fictive,  33000   Bordeaux  ', 'Bordeaux'],
    ['5 chemin Fictif, 74400 Chamonix-Mont-Blanc', 'Chamonix-Mont-Blanc'],
    ['12 rue Fictive\n75000 Paris', 'Paris'],
  ])('« %s » → ville « %s » (code postal à cinq chiffres puis la ville, après la dernière virgule)', (adresse, ville) => {
    expect(lieuDemandeDevisQr(adresse)).toBe(ville)
  })

  it.each([
    ['12 rue Fictive', '12 rue Fictive'],
    ['12 rue Fictive, Paris', '12 rue Fictive, Paris'],
    ['12 rue Fictive, 75000', '12 rue Fictive, 75000'],
    ['75000 Paris, France', '75000 Paris, France'],
    ['12 rue Fictive, 7500 Paris', '12 rue Fictive, 7500 Paris'],
  ])('« %s » : ville incertaine → l’adresse entière', (adresse, lieu) => {
    expect(lieuDemandeDevisQr(adresse)).toBe(lieu)
  })

  it('sur une ligne : sauts de ligne, tabulations et caractères de contrôle deviennent une espace (aucune injection d’en-tête)', () => {
    const lieu = lieuDemandeDevisQr('12 rue Fictive\r\nBcc: espion@exemple.test\u2028\t\u0007Bâtiment B')
    expect(lieu).toBe('12 rue Fictive Bcc: espion@exemple.test Bâtiment B')
    const { subject } = templateDemandeDevisQr(devis({ adresse: '12 rue Fictive\r\nBcc: espion@exemple.test' }))
    expect(subject).toBe('Demande de devis – dégât des eaux – 12 rue Fictive Bcc: espion@exemple.test')
    expect(subject).not.toMatch(/[\r\n]/)
  })

  it('caractères de format (catégorie Unicode Cf) retirés : inversion bidirectionnelle, espace et liant sans chasse, BOM, isolats', () => {
    expect(lieuDemandeDevisQr('12 rue Fictive, 75000 Pa\u202eris\u200b')).toBe('Paris')
    expect(lieuDemandeDevisQr('\ufeffRésidence\u2066 Les\u200d Pins\u2069\u00ad')).toBe('Résidence Les Pins')
    const { subject } = templateDemandeDevisQr(devis({ adresse: '12 rue Fictive, 75000 \u202esira\u202cP' }))
    expect(subject).toBe('Demande de devis – dégât des eaux – siraP')
    expect(subject).not.toMatch(/\p{Cf}/u)
    // Adresse faite de ces seuls caractères (le schéma de la route la refuse ; le gabarit, lui, ne lève pas) : objet sans lieu.
    expect(templateDemandeDevisQr(devis({ adresse: '\u200b\u202e' })).subject).toBe('Demande de devis – dégât des eaux')
  })

  it('adresse longue : coupée à la fin d’un mot, « … » ajouté, 80 caractères au plus', () => {
    const adresse = `Résidence Exemple, ${'bâtiment des Tilleuls '.repeat(12)}escalier C`
    const lieu = lieuDemandeDevisQr(adresse)
    expect(Array.from(lieu).length).toBeLessThanOrEqual(LIEU_MAX)
    expect(lieu.endsWith('…')).toBe(true)
    const debut = lieu.slice(0, -1)
    expect(adresse.startsWith(debut)).toBe(true)
    expect(adresse[debut.length]).toBe(' ')
  })

  it('coupe juste après une virgule : la virgule finale est retirée', () => {
    expect(lieuDemandeDevisQr(`Résidence ${'x'.repeat(60)}, ${'y'.repeat(30)}`)).toBe(`Résidence ${'x'.repeat(60)}…`)
  })

  it('mot plus long que la borne, caractères hors du plan de base : coupe nette, jamais au milieu d’un caractère', () => {
    expect(lieuDemandeDevisQr('A'.repeat(200))).toBe(`${'A'.repeat(LIEU_MAX - 1)}…`)
    const emoji = lieuDemandeDevisQr('😀'.repeat(200))
    expect(Array.from(emoji)).toHaveLength(LIEU_MAX)
    expect(() => encodeURIComponent(emoji)).not.toThrow()
  })
})

describe('templateDemandeDevisQr', () => {
  it('caractères invisibles retirés de chaque champ du résident, dans l’objet comme dans le corps', () => {
    const { subject, html } = templateDemandeDevisQr(devis({
      nom: 'Rési\u202edent\u200b Exemple', telephone: '06\u200b 00 00 00 00', adresse: '12 rue Fictive,\u2066 75000 Pa\u202eris\u2069',
      dommages: 'Plafond\u200d taché\ufeff.', assureur: 'Assurance\u00ad Exemple', email: 'resident@exemple.test',
    }))
    expect(subject).toBe('Demande de devis – dégât des eaux – Paris')
    const texte = texteVisible(html)
    for (const ligne of ['Nom Résident Exemple', 'Téléphone 06 00 00 00 00', 'Adresse 12 rue Fictive, 75000 Paris', 'Assureur Assurance Exemple', 'Plafond taché.']) {
      expect(texte).toContain(ligne)
    }
    for (const sortie of [subject, html]) expect(sortie).not.toMatch(/[\p{Cf}\u3164]/u)
  })

  it('objet : « Demande de devis – dégât des eaux – <ville> »', () => {
    expect(templateDemandeDevisQr(devis()).subject).toBe('Demande de devis – dégât des eaux – Paris')
  })

  it('corps formel et sobre : formule d’appel, demande, numéro du signalement, champs, dommages, réponse, formule de politesse ; sans remerciement', () => {
    const { html } = templateDemandeDevisQr(devis())
    const texte = texteVisible(html)
    const debut = [
      'Madame, Monsieur,',
      'Un résident demande un devis pour réparer les dommages qu’un dégât des eaux a causés chez lui. Il a fait cette demande depuis le constat amiable de Vitfix Signal (signalement n° 5F000000).',
      'Nom Résident Exemple',
      'Téléphone 06 00 00 00 00',
      'E-mail resident@exemple.test',
      'Adresse 12 rue Fictive, 75000 Paris',
      'Assureur Assurance Exemple',
      'Dommages Plafond de la cuisine taché.',
    ].join(' ')
    const fin = [
      'Peinture qui cloque.',
      'Une réponse à cet e-mail est adressée directement au résident.',
      'Veuillez agréer, Madame, Monsieur, nos salutations distinguées.',
    ].join(' ')
    expect(texte).toContain(debut)
    expect(texte).toContain(fin)
    // Les deux lignes des dommages, séparées par un saut de ligne.
    expect(html).toContain('Plafond de la cuisine taché.<br/>Peinture qui cloque.')
    expect(texte.indexOf(debut)).toBeLessThan(texte.indexOf(fin))
    expect(html).toContain('<html lang="fr">')
    expect(texte).not.toMatch(/merci|remerci/i)
    expect(texte).not.toContain('Bonjour')
    // Le n° de contrat n'est plus demandé : même présent dans l'objet reçu, il n'est pas écrit.
    expect(html).not.toMatch(/contrat|CT-0042/i)
  })

  it('champs facultatifs absents : ni ligne E-mail, ni assureur ; la réponse passe par le téléphone', () => {
    const texte = texteVisible(templateDemandeDevisQr(devis({ email: undefined, assureur: undefined })).html)
    expect(texte).not.toMatch(/\bE-mail\b/)
    expect(texte).not.toContain('Assureur')
    expect(texte).not.toContain('N° de contrat')
    expect(texte).not.toContain('Une réponse à cet e-mail')
    expect(texte).toContain('Le résident n’a pas donné d’adresse e-mail : pour lui répondre, utilisez son numéro de téléphone.')
  })

  it('adresse sur plusieurs lignes : chaque ligne gardée dans le corps', () => {
    expect(templateDemandeDevisQr(devis({ adresse: '12 rue Fictive\n75000 Paris' })).html).toContain('12 rue Fictive<br/>75000 Paris')
  })

  it('valeurs échappées : « <b>x</b> » apparaît en texte, jamais en balise, quel que soit le champ', () => {
    for (const champ of ['numeroSignalement', 'nom', 'telephone', 'adresse', 'dommages', 'assureur'] as const) {
      const { html } = templateDemandeDevisQr(devis({ [champ]: '<b>x</b>' }))
      expect(html).toContain('&lt;b&gt;x&lt;/b&gt;')
      expect(html).not.toContain('<b>x</b>')
    }
    // Une adresse e-mail valide peut porter une apostrophe : échappée elle aussi.
    const { html } = templateDemandeDevisQr(devis({ email: "o'resident@exemple.test" }))
    expect(html).toContain('o&#39;resident@exemple.test')
    expect(html).not.toContain("o'resident")
  })

  it('adresse e-mail invalide : traitée comme absente (ni ligne, ni phrase de réponse)', () => {
    const texte = texteVisible(templateDemandeDevisQr(devis({ email: 'pas-une-adresse' })).html)
    expect(texte).not.toContain('pas-une-adresse')
    expect(texte).toContain('Le résident n’a pas donné d’adresse e-mail : pour lui répondre, utilisez son numéro de téléphone.')
  })

  it('seulement les champs du formulaire et le numéro : ni la preuve, ni une réponse de l’autre partie, ni cabinet, ni copropriété, ni lien, ni image', () => {
    const preuve = `${'5f000000-0000-4000-8000-000000000001'}.${'c0000000-0000-4000-8000-000000000001'}.1799999999.${'ab'.repeat(32)}`
    const enTrop = { ...devis(), preuve, b_nom: 'Voisin Exemple', b_tel: '07 11 11 11 11', cabinetNom: 'Cabinet Exemple', coproprieteNom: 'Résidence Test' }
    const { subject, html } = templateDemandeDevisQr(enTrop as ParametresDevis)
    for (const valeur of [preuve, 'ab'.repeat(32), 'Voisin Exemple', '07 11 11 11 11', 'Cabinet Exemple', 'Résidence Test']) {
      expect(subject).not.toContain(valeur)
      expect(html).not.toContain(valeur)
    }
    expect(html).not.toContain('href=')
    expect(html).not.toContain('<img')
  })
})

describe('envoyerDemandeDevisQr', () => {
  it('un seul message, à l’adresse de contact de Vitfix, réponse au résident ; ni pièce jointe, ni sendEmail', async () => {
    expect(ADRESSE_DEVIS_VITFIX_QR).toBe('contact@vitfix.io')
    const resultat = await envoyerDemandeDevisQr(devis())
    expect(resultat).toEqual({ success: true })
    expect(h.sendEmail).not.toHaveBeenCalled()
    expect(h.sendBatchEmails).toHaveBeenCalledTimes(1)
    const { subject, html } = templateDemandeDevisQr(devis())
    expect(h.sendBatchEmails.mock.calls[0][0]).toEqual([{
      to: 'contact@vitfix.io', subject, html, replyTo: 'resident@exemple.test', tags: [{ name: 'type', value: 'vitfixsignal-constat-devis' }],
    }])
  })

  it.each([
    ['absente', undefined],
    ['vide', ''],
    ['invalide', 'pas-une-adresse'],
    ['avec un saut de ligne', 'resident@exemple.test\r\nBcc: espion@exemple.test'],
  ])('adresse du résident %s : aucune adresse de réponse', async (_cas, email) => {
    await envoyerDemandeDevisQr(devis({ email }))
    const [message] = h.sendBatchEmails.mock.calls[0][0]
    expect(message.to).toBe('contact@vitfix.io')
    expect('replyTo' in message).toBe(false)
  })

  it('refus du service : échec fait de nombres, rien au journal qui nomme le résident', async () => {
    h.sendBatchEmails.mockImplementation(async (lot) => ({ sent: 0, failed: lot.length, errors: [`refus pour ${DEVIS.email}`] }))
    const resultat = await envoyerDemandeDevisQr(devis())
    expect(resultat).toEqual({ success: false, error: '1 envoi(s) sur 1 refusé(s) par le service d’e-mail' })
    const journal = JSON.stringify([h.logger.error.mock.calls, h.logger.warn.mock.calls, h.logger.info.mock.calls])
    for (const donnee of DONNEES_RESIDENT) expect(journal).not.toContain(donnee)
  })
})

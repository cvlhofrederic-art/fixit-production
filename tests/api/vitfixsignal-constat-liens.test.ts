// tests/api/vitfixsignal-constat-liens.test.ts
//
// POST /api/vitfixsignal/constat/liens — création d'un lien d'invitation de l'autre partie du constat Signal'Eau (plan
// du 09/12/2026, tâche 3). Route publique, sans session : seule la preuve de signalement rendue par le dépôt l'ouvre
// (le jeton du QR code ne suffit jamais) ; elle doit désigner un signalement existant de sa copropriété, dont le cabinet
// a activé le constat ET le lien. Base simulée (migration 20261209 appliquée sauf mention), données fictives.
//   - 201 { id, jeton, suivi } : une ligne, empreintes SHA-256 seulement, instantané sans la partie invitée,
//     expire_le = création + 30 jours (cree_le laissé à la base) ; syndic (parties communes) : ligne écrite, jeton non rendu ;
//   - 403 preuve_invalide | lien_inactif ; 400 invalide | role_refuse ; 409 trop_de_liens ; 413 trop_lourd ; 429 ;
//   - colonnes ou table du 09/12/2026 absentes : lien_inactif, repli journalisé une fois ; autre erreur : 500, code seul.
// Correction du 10/12/2026 (relecture, tour 1) : limite des trois liens sûre en cas de créations simultanées (compte
// relu après l'insertion, ligne retirée au-delà) ; 23514 distingué par le nom de la contrainte (taille → 413, durée →
// 500) ; expire_le comparé à l'heure de la requête.
// Tâche 4 (invitation du syndic par e-mail) : adresses lues AVANT toute écriture (adresses de la copropriété, valides et
// dédoublonnées, sans celles des fiches inactives ou contestées ; à défaut, l'adresse de contact du cabinet, comme pour
// un signalement) ; aucune → 409 syndic_injoignable sans ligne ; insertion et recompte inchangés ; puis un message par
// adresse avec le lien /<identifiant>/constat/<jeton>/ ; envoi refusé → ligne retirée, 502 envoi_impossible. Ni le
// jeton ni le lien ne reviennent au navigateur ; ni le lien, ni le jeton, ni une adresse au journal.
// Tâche 4, relecture du 10/12/2026 (tour 1) : plafonds des invitations (le budget d'e-mails des signalements ne les
// compte pas) — une par signalement (409 syndic_deja_invite), cinq par copropriété sur une heure glissante (429
// plafond_syndic), comptés avant l'insertion puis relus après (ligne retirée au-delà, avant tout envoi) ; fiches des
// gestionnaires illisibles → 500 (jamais d'envoi sans l'exclusion RG-06 bis) ; copropriété lue une fois ; refus partiel.

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { NextRequest } from 'next/server'

vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn(), withScope: vi.fn() }))
vi.mock('@/lib/supabase-server', async () => ({ supabaseAdmin: (await import('../helpers/vitfixsignal-base')).baseQr.client }))
vi.mock('@/lib/supabase-server-component', async () => (await import('../helpers/vitfixsignal-routes')).mockCookies())
vi.mock('@/lib/auth-helpers', async () => (await import('../helpers/vitfixsignal-routes')).mockAuth())
vi.mock('@/lib/rate-limit', async () => (await import('../helpers/vitfixsignal-routes')).mockLimites())
vi.mock('@/lib/email', async () => (await import('../helpers/vitfixsignal-routes')).mockEmail())
vi.mock('@/lib/logger', async () => (await import('../helpers/vitfixsignal-routes')).mockLogger())

const { baseQr } = await import('../helpers/vitfixsignal-base')
const { messagesEnvoyesQr, reinitialiserSimulQr, requeteQr, simulQr, texteJournalServeurQr } = await import('../helpers/vitfixsignal-routes')
const { POST } = await import('@/app/api/vitfixsignal/constat/liens/route')
const { reinitialiserReplisQr } = await import('@/lib/vitfixsignal/serveur')
const { MIGRATION_LIENS_CONSTAT_QR, reinitialiserReplisConstatDdeQr } = await import('@/lib/vitfixsignal/constat-dde/serveur')
const { TABLE_LIENS_CONSTAT_QR } = await import('@/lib/vitfixsignal/constat-dde/serveur-liens')
const { signerPreuveConstatQr } = await import('@/lib/vitfixsignal/constat-dde/preuve')
const { ANCIENS_NOMS_VARIABLES_QR } = await import('@/lib/vitfixsignal/ancien-nom')

const TABLE = 'signalements_qr_constat_liens'
const CLE = 'cle-de-test-pour-les-liens-du-constat-dde'
const CAB = 'ca000000-0000-4000-8000-000000000001'
const COPRO = 'c0000000-0000-4000-8000-000000000001'
const COPRO_AUTRE = 'c0000000-0000-4000-8000-000000000002'
const SIG = '5f000000-0000-4000-8000-000000000001'
const SIG_AUTRE = '5f000000-0000-4000-8000-000000000002'
const JETON_QR = '0123456789abcdef0123456789abcdef'
const DATE = '2026-12-07T10:00:00+00:00'
const JOUR = 86_400_000
const HEX_64 = /^[0-9a-f]{64}$/
const NOM = 'Résident Exemple'
const COLONNES_SIGNALEAU = ['constat_dde_couleur_principale', 'constat_dde_couleur_accent', 'constat_dde_lien_active_le']
/** Adresses de réception de la copropriété fictive (signalements_qr_coproprietes.emails_destinataires). */
const ADRESSES_SYNDIC = ['syndic.un@exemple.test', 'syndic.deux@exemple.test']
const CONTACT_CABINET = 'contact@cabinet-exemple.test'

/** Réponses du résident (partie A, fuite venue de chez le voisin), avec une réponse de B que le serveur doit retirer. */
const INSTANTANE = {
  s_adr: '12 rue Fictive', s_type: 'copro', origin: 'voisin', me: 'A', sig_date: '2026-12-09', c_orig: 'B',
  a_nom: NOM, a_meme: true, a_tel: '0600000000', n_infil: true, n_infil_t: ['toiture', 'facade'], b_nom: 'Voisin Exemple',
}
const INSTANTANE_SANS_B = Object.fromEntries(Object.entries(INSTANTANE).filter(([cle]) => !cle.startsWith('b_')))

let preuve = ''
const env = { VITFIXSIGNAL_CLE_LIENS_DIFFUSION: CLE }
const signer = async (signalementId: string, coproprieteId: string, maintenant?: number) =>
  (await signerPreuveConstatQr({ signalementId, coproprieteId, maintenant }, env)) ?? ''

const corps = (sur: Record<string, unknown> = {}) => ({ preuve, role: 'voisin', partie: 'B', createurNom: NOM, instantane: INSTANTANE, ...sur })
const creer = (c: unknown = corps()) => POST(requeteQr('/api/vitfixsignal/constat/liens', 'POST', c))
const lignes = () => baseQr.table(TABLE)
const cabinet = () => baseQr.table('signalements_qr_cabinets')[0]
const empreinte = async (valeur: string) =>
  Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(valeur))), (o) => o.toString(16).padStart(2, '0')).join('')
const lienExistant = (signalementId: string, n: number) => ({
  id: `d1000000-0000-4000-8000-${String(n).padStart(12, '0')}`, jeton_empreinte: 'a'.repeat(64), suivi_empreinte: 'b'.repeat(64),
  signalement_id: signalementId, copropriete_id: signalementId === SIG ? COPRO : COPRO_AUTRE, role: 'voisin', partie: 'B',
  createur_nom: 'Autre', instantane: {}, expire_le: DATE,
})

/** Requêtes d'une création sur la table des liens, dans l'ordre : compte (0), insertion, compte relu, retrait éventuel. */
const INSERTION = 1
const COMPTE_RELU = 2
const RETRAIT = 3
/**
 * Requêtes d'une invitation du syndic sur la table des liens : compte (0), invitations du signalement (1) et de l'heure
 * (2), insertion (3), compte relu (4), invitations relues du signalement (5) et de l'heure (6), retrait éventuel (7).
 */
const SYNDIC = { COMPTE_SIGNALEMENT: 1, COMPTE_HEURE: 2, COMPTE_RELU: 4, SIGNALEMENT_RELU: 5, HEURE_RELU: 6, RETRAIT: 7 } as const

/**
 * Appelle `avant(n)` juste avant la n-ième requête sur la table `nom` (0 = la première), le temps de poser une erreur
 * (consommée par cette requête) ou d'ajouter la ligne d'une création concurrente ; rend la fonction qui rétablit le
 * client.
 */
function surTable(nom: string, avant: (n: number) => void): () => void {
  const client = baseQr.client as unknown as { from: (table: string) => unknown }
  const origine = client.from
  let n = 0
  client.from = (table: string) => {
    if (table === nom) {
      avant(n)
      n += 1
    }
    return origine(table)
  }
  return () => { client.from = origine }
}

/** surTable sur la table des liens. */
const surLiens = (avant: (n: number) => void): (() => void) => surTable(TABLE, avant)

/** L'insertion dans la table des liens rend `erreur` (la base refuse la ligne). */
const refuserInsertion = (erreur: { code: string; message: string; details?: string }) =>
  surLiens((n) => { if (n === INSERTION) baseQr.etat.erreursPonctuelles[TABLE] = erreur })

/** Message de PostgreSQL pour une contrainte CHECK violée (le détail porte la ligne : jamais au journal). */
const violation = (contrainte: string) => ({
  code: '23514',
  message: `new row for relation "signalements_qr_constat_liens" violates check constraint "${contrainte}"`,
  details: `Failing row contains (${NOM}, 0600000000).`,
})

let retablir: (() => void) | null = null

beforeEach(async () => {
  reinitialiserSimulQr()
  simulQr.user = null
  reinitialiserReplisQr()
  reinitialiserReplisConstatDdeQr()
  baseQr.reinitialiser()
  vi.unstubAllEnvs()
  vi.stubEnv('VITFIXSIGNAL_CLE_LIENS_DIFFUSION', CLE)
  vi.stubEnv(ANCIENS_NOMS_VARIABLES_QR.VITFIXSIGNAL_CLE_LIENS_DIFFUSION, '')
  vi.stubEnv('NEXT_PUBLIC_APP_URL', 'https://vitfix.io')
  // Aucune fiche de gestionnaire pour ces copropriétés (ni destinataire, ni saisie à écarter).
  baseQr.etat.fonctions.signalements_qr_emails_gestionnaires = () => ({ data: [] })
  const t = baseQr.etat.tables
  t.signalements_qr_cabinets = [{
    id: CAB, nom: 'Cabinet Exemple', identifiant: 'cabinet-exemple', langue: 'fr',
    constat_dde_active_le: DATE, constat_dde_logo_le: null, constat_dde_adresse: '1 place Fictive, 75000 Paris',
    constat_dde_couleur_principale: null, constat_dde_couleur_accent: null, constat_dde_lien_active_le: DATE,
  }]
  t.signalements_qr_coproprietes = [
    { id: COPRO, nom: 'Résidence Test', adresse: '12 rue Fictive', jeton: JETON_QR, actif: true, cabinet_id: CAB, emails_destinataires: [...ADRESSES_SYNDIC] },
    { id: COPRO_AUTRE, nom: 'Résidence Deux', adresse: '3 rue Fictive', jeton: 'f'.repeat(32), actif: true, cabinet_id: CAB, emails_destinataires: [] },
  ]
  t.signalements_qr = [{ id: SIG, copropriete_id: COPRO }, { id: SIG_AUTRE, copropriete_id: COPRO_AUTRE }]
  t[TABLE] = []
  preuve = await signer(SIG, COPRO)
})

afterEach(() => {
  retablir?.()
  retablir = null
})

describe('POST /api/vitfixsignal/constat/liens : création', () => {
  it('preuve valable, constat et lien actifs → 201 ; une ligne, empreintes seulement, instantané sans la partie B, 30 jours', async () => {
    const avant = Date.now()
    const res = await creer()
    const apres = Date.now()
    expect(res.status).toBe(201)
    expect(res.headers.get('Cache-Control')).toBe('private, no-store')
    const rendu = await res.json()
    expect(rendu).toEqual({ id: expect.any(String), jeton: expect.stringMatching(HEX_64), suivi: expect.stringMatching(HEX_64) })
    expect(rendu.jeton).not.toBe(rendu.suivi)

    expect(lignes()).toHaveLength(1)
    const [ligne] = lignes()
    expect(ligne.id).toBe(rendu.id)
    expect(ligne.jeton_empreinte).not.toBe(rendu.jeton)
    expect(ligne.jeton_empreinte).toBe(await empreinte(rendu.jeton))
    expect(ligne.suivi_empreinte).toBe(await empreinte(rendu.suivi))
    expect(JSON.stringify(ligne)).not.toContain(rendu.jeton)
    expect(JSON.stringify(ligne)).not.toContain(rendu.suivi)
    expect(ligne).toMatchObject({ signalement_id: SIG, copropriete_id: COPRO, role: 'voisin', partie: 'B', createur_nom: NOM })
    expect(ligne.instantane).toEqual(INSTANTANE_SANS_B)

    // Colonnes écrites : ni cree_le (défaut now() de la base), ni réponse, ni dates d'état.
    const [ecriture] = baseQr.ecrituresDe(TABLE, 'insert')
    expect(Object.keys(ecriture.valeurs as Record<string, unknown>).sort((a, b) => a.localeCompare(b))).toEqual([
      'copropriete_id', 'createur_nom', 'expire_le', 'instantane', 'jeton_empreinte', 'partie', 'role', 'signalement_id', 'suivi_empreinte',
    ])
    // expire_le = heure de la requête + 30 jours - 1 minute ; cree_le, posé par la base, ne précède pas l'envoi de la
    // requête : la contrainte expire_le <= cree_le + 30 jours tient.
    const expire = Date.parse(String(ligne.expire_le))
    expect(expire).toBeGreaterThanOrEqual(avant + 30 * JOUR - 60_000)
    expect(expire).toBeLessThanOrEqual(apres + 30 * JOUR - 60_000)
    expect(expire).toBeLessThanOrEqual(avant + 30 * JOUR)
  })

  it('limite de débit par adresse IP, avant toute lecture ; refus → 429, rien lu ni écrit', async () => {
    await creer()
    expect(simulQr.limites).toEqual(['qr_constat_lien_203.0.113.7'])
    simulQr.refuser = ['qr_constat_lien_']
    baseQr.etat.lectures = []
    const res = await creer()
    expect(res.status).toBe(429)
    expect(baseQr.etat.lectures).toEqual([])
    expect(lignes()).toHaveLength(1)
  })

  it('deux créations : jetons et clés de suivi différents', async () => {
    const un = await (await creer()).json()
    const deux = await (await creer()).json()
    expect(new Set([un.jeton, un.suivi, deux.jeton, deux.suivi]).size).toBe(4)
    expect(lignes()).toHaveLength(2)
  })

  it('résident en partie B (fuite venue de chez lui) : la partie A est invitée, ses réponses « a_ » retirées', async () => {
    const instantane = { origin: 'chezmoi', me: 'B', c_orig: 'B', b_nom: NOM, a_nom: 'Voisin Exemple' }
    const res = await creer(corps({ partie: 'A', instantane }))
    expect(res.status).toBe(201)
    expect(lignes()[0]).toMatchObject({ partie: 'A', instantane: { origin: 'chezmoi', me: 'B', c_orig: 'B', b_nom: NOM } })
    expect(Object.keys(lignes()[0].instantane as object)).not.toContain('a_nom')
  })

  it('syndic, fuite venue des parties communes → 201 sans jeton rendu, ligne écrite', async () => {
    const res = await creer(corps({ role: 'syndic', instantane: { ...INSTANTANE, origin: 'communes' } }))
    expect(res.status).toBe(201)
    const rendu = await res.json()
    expect(rendu).toEqual({ id: expect.any(String), jeton: null, suivi: expect.stringMatching(HEX_64) })
    expect(lignes()).toHaveLength(1)
    expect(lignes()[0]).toMatchObject({ role: 'syndic', partie: 'B', jeton_empreinte: expect.stringMatching(HEX_64) })
  })

  it('rien de personnel au journal, ni jeton, ni clé de suivi, ni preuve', async () => {
    const rendu = await (await creer()).json()
    await creer(corps({ preuve: 'x' }))
    const texte = texteJournalServeurQr()
    for (const secret of [NOM, '0600000000', rendu.jeton, rendu.suivi, preuve]) expect(texte).not.toContain(secret)
  })
})

describe('POST …/constat/liens : invitation du syndic par e-mail (tâche 4)', () => {
  const syndic = () => corps({ role: 'syndic', instantane: { ...INSTANTANE, origin: 'communes' } })
  const copro = () => baseQr.table('signalements_qr_coproprietes')[0]
  const LIEN_CONSTAT = /href="https:\/\/vitfix\.io\/cabinet-exemple\/constat\/([0-9a-f]{64})\/"/
  const destinatairesEnvoyes = () => messagesEnvoyesQr().map((m) => m.to)
  const REFUS_ENVOI = { sent: 0, failed: 1, errors: ['refus du service pour syndic.un@exemple.test'] }
  /** Le service refuse tout : le lot, puis chaque renvoi un par un. */
  const refuserTousLesEnvois = () => { simulQr.resultatsLots = Array.from({ length: 5 }, () => ({ ...REFUS_ENVOI })) }

  it('201 sans jeton ni lien dans la réponse ; un message à chacune des deux adresses de la copropriété, lien /<identifiant>/constat/<64 hex>/ qui ouvre la ligne', async () => {
    const res = await creer(syndic())
    expect(res.status).toBe(201)
    const texte = await res.text()
    const rendu = JSON.parse(texte)
    expect(rendu).toEqual({ id: expect.any(String), jeton: null, suivi: expect.stringMatching(HEX_64) })

    // Un appel du service, un message par adresse (personne ne voit l'autre adresse) ; jamais sendEmail.
    expect(simulQr.lots).toHaveLength(1)
    expect(destinatairesEnvoyes()).toEqual(ADRESSES_SYNDIC)
    expect(simulQr.emailsSimples).toEqual([])
    const [premier, second] = messagesEnvoyesQr()
    expect(second.html).toBe(premier.html)
    expect(premier.subject).toBe('Constat amiable dégât des eaux à compléter – signalement 5F000000')
    expect(premier.replyTo).toBeUndefined()

    // Le lien porte le jeton de la ligne écrite (son empreinte), et ce jeton ne revient jamais au navigateur.
    const jeton = LIEN_CONSTAT.exec(premier.html)?.[1] ?? ''
    expect(jeton).toMatch(HEX_64)
    expect(lignes()).toHaveLength(1)
    expect(lignes()[0]).toMatchObject({ id: rendu.id, role: 'syndic', partie: 'B', jeton_empreinte: await empreinte(jeton) })
    expect(texte).not.toContain(jeton)
    expect(texte).not.toContain('/constat/')
  })

  it('e-mail : cabinet, copropriété, numéro, résident, expiration (jj/mm/aaaa) ; aucune réponse du constat', async () => {
    await creer(syndic())
    const [{ html }] = messagesEnvoyesQr()
    for (const attendu of ['Cabinet Exemple', 'Résidence Test', 'n° 5F000000', NOM, 'au nom du syndicat des copropriétaires']) expect(html).toContain(attendu)
    const [jour, mois, annee] = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', day: '2-digit', month: '2-digit', year: 'numeric' })
      .formatToParts(new Date(String(lignes()[0].expire_le))).filter((p) => p.type !== 'literal').map((p) => p.value)
    expect(html).toContain(`Ce lien expire le ${jour}/${mois}/${annee}.`)
    for (const reponse of ['0600000000', '12 rue Fictive', 'toiture', 'facade', 'Voisin Exemple', '2026-12-09']) expect(html).not.toContain(reponse)
  })

  it('journal : ni lien, ni jeton, ni adresse, ni nom, réussite comme échec', async () => {
    await creer(syndic())
    const [{ html }] = messagesEnvoyesQr()
    const jeton = LIEN_CONSTAT.exec(html)?.[1] ?? 'jeton-absent'
    lignes().splice(0) // une seule invitation par signalement : la première est oubliée
    refuserTousLesEnvois()
    expect((await creer(syndic())).status).toBe(502)
    const texte = texteJournalServeurQr()
    for (const secret of [jeton, '/constat/', ...ADRESSES_SYNDIC, NOM]) expect(texte).not.toContain(secret)
  })

  it('voisin : aucun e-mail', async () => {
    expect((await creer()).status).toBe(201)
    expect(simulQr.lots).toEqual([])
    expect(simulQr.emailsSimples).toEqual([])
  })

  it('copropriété sans adresse, cabinet sans adresse de contact → 409 syndic_injoignable ; ni compte, ni ligne, ni envoi', async () => {
    copro().emails_destinataires = []
    const res = await creer(syndic())
    expect(res.status).toBe(409)
    expect(await res.json()).toEqual({ error: 'syndic_injoignable' })
    expect(baseQr.etat.lectures.filter((l) => l.table === TABLE)).toEqual([])
    expect(baseQr.etat.ecritures.filter((e) => e.table === TABLE)).toEqual([])
    expect(lignes()).toEqual([])
    expect(simulQr.lots).toEqual([])
  })

  it('adresses nettoyées : invalides écartées, doublons (casse, blancs) envoyés une fois ; aucune valide → 409', async () => {
    copro().emails_destinataires = ['pas-une-adresse', ' Syndic.Un@Exemple.test ', 'syndic.un@exemple.test', 'a@b.test, c@d.test', ADRESSES_SYNDIC[1]]
    expect((await creer(syndic())).status).toBe(201)
    expect(destinatairesEnvoyes()).toEqual(ADRESSES_SYNDIC)

    simulQr.lots = []
    copro().emails_destinataires = ['pas-une-adresse', 'a@b.test, c@d.test']
    const res = await creer(syndic())
    expect(res.status).toBe(409)
    expect(await res.json()).toEqual({ error: 'syndic_injoignable' })
    expect(simulQr.lots).toEqual([])
    expect(lignes()).toHaveLength(1)
  })

  it('adresse d’une fiche inactive ou contestée restée dans les saisies (comme pour un signalement) : jamais invitée ; seule → 409', async () => {
    baseQr.etat.fonctions.signalements_qr_emails_gestionnaires = () => ({
      data: [{ gestionnaire_id: 'a1000000-0000-4000-8000-000000000001', email: ADRESSES_SYNDIC[0], acces_ouvert: false, exclu: true }],
    })
    expect((await creer(syndic())).status).toBe(201)
    expect(destinatairesEnvoyes()).toEqual([ADRESSES_SYNDIC[1]])

    copro().emails_destinataires = [ADRESSES_SYNDIC[0]]
    const res = await creer(syndic())
    expect(res.status).toBe(409)
    expect(await res.json()).toEqual({ error: 'syndic_injoignable' })
    expect(lignes()).toHaveLength(1)
  })

  it('gestionnaire actif de la copropriété absent des saisies : pas invité (adresses de la copropriété seulement)', async () => {
    baseQr.etat.fonctions.signalements_qr_emails_gestionnaires = () => ({
      data: [{ gestionnaire_id: 'a1000000-0000-4000-8000-000000000002', email: 'gestionnaire@exemple.test', acces_ouvert: true, exclu: false }],
    })
    expect((await creer(syndic())).status).toBe(201)
    expect(destinatairesEnvoyes()).toEqual(ADRESSES_SYNDIC)
  })

  it('copropriété sans adresse, cabinet avec une adresse de contact (repli des signalements) → invitation à cette adresse seule', async () => {
    copro().emails_destinataires = []
    cabinet().diffusion_contact_email = CONTACT_CABINET
    expect((await creer(syndic())).status).toBe(201)
    expect(destinatairesEnvoyes()).toEqual([CONTACT_CABINET])
  })

  it('copropriété avec adresses : l’adresse de contact du cabinet n’est pas ajoutée', async () => {
    cabinet().diffusion_contact_email = CONTACT_CABINET
    expect((await creer(syndic())).status).toBe(201)
    expect(destinatairesEnvoyes()).toEqual(ADRESSES_SYNDIC)
    expect(baseQr.etat.lectures.some((l) => l.colonnes.includes('diffusion_contact_email'))).toBe(false)
  })

  it('copropriété lue une seule fois (état du lien, nom et adresses ensemble) quand elle a des adresses', async () => {
    expect((await creer(syndic())).status).toBe(201)
    const lectures = baseQr.etat.lectures.filter((l) => l.table === 'signalements_qr_coproprietes')
    expect(lectures).toHaveLength(1)
    for (const colonne of ['cabinet_id', 'actif', 'nom', 'emails_destinataires']) expect(lectures[0].colonnes).toContain(colonne)
  })

  it.each([
    ['nom et identifiant du cabinet', 'signalements_qr_cabinets', 1, false],
    ['cabinet de la copropriété (copropriété sans adresse)', 'signalements_qr_coproprietes', 1, true],
    ['adresse de contact du cabinet (copropriété sans adresse)', 'signalements_qr_cabinets', 2, true],
  ])('lecture impossible (%s) → 500 serveur, code seul au journal ; ni ligne ni envoi', async (_cas, table, rang, sansAdresse) => {
    if (sansAdresse) copro().emails_destinataires = []
    retablir = surTable(table, (n) => {
      if (n === rang) baseQr.etat.erreursPonctuelles[table] = { code: 'XX000', message: 'panne simulée : syndic.un@exemple.test' }
    })
    const res = await creer(syndic())
    expect(res.status).toBe(500)
    expect(await res.json()).toEqual({ error: 'serveur' })
    expect(lignes()).toEqual([])
    expect(simulQr.lots).toEqual([])
    expect(simulQr.logger.error.mock.calls.some((c) => (c[1] as { code?: string } | undefined)?.code === 'XX000')).toBe(true)
    expect(texteJournalServeurQr()).not.toMatch(/panne simulée|syndic\.un@exemple/)
  })

  it('cabinet sans identifiant lisible → 500 serveur, ni ligne ni envoi', async () => {
    cabinet().identifiant = 'Pas Un Identifiant'
    const res = await creer(syndic())
    expect(res.status).toBe(500)
    expect(await res.json()).toEqual({ error: 'serveur' })
    expect(lignes()).toEqual([])
    expect(simulQr.lots).toEqual([])
  })

  it('limite dépassée au recompte → 409 trop_de_liens, aucun e-mail (l’envoi suit le recompte)', async () => {
    baseQr.table(TABLE).push(lienExistant(SIG, 1), lienExistant(SIG, 2))
    retablir = surLiens((n) => { if (n === SYNDIC.COMPTE_RELU) baseQr.table(TABLE).push(lienExistant(SIG, 3)) })
    const res = await creer(syndic())
    expect(res.status).toBe(409)
    expect(await res.json()).toEqual({ error: 'trop_de_liens' })
    expect(simulQr.lots).toEqual([])
  })

  it('envoi refusé → 502 envoi_impossible ; sa ligne est retirée (par son identifiant), aucune ne reste', async () => {
    refuserTousLesEnvois()
    const res = await creer(syndic())
    expect(res.status).toBe(502)
    expect(await res.json()).toEqual({ error: 'envoi_impossible' })
    expect(baseQr.ecrituresDe(TABLE, 'insert')).toHaveLength(1)
    const retraits = baseQr.ecrituresDe(TABLE, 'delete')
    expect(retraits).toHaveLength(1)
    expect(retraits[0].filtres).toEqual([expect.stringMatching(/^id=eq\.[0-9a-f-]{36}$/)])
    expect(lignes()).toEqual([])
    expect(texteJournalServeurQr()).not.toMatch(/refus du service|syndic\.un@exemple/)
  })

  it('envoi refusé puis retrait impossible → 502 envoi_impossible ; code et identifiant de la ligne au journal', async () => {
    refuserTousLesEnvois()
    retablir = surLiens((n) => {
      if (n === SYNDIC.RETRAIT) baseQr.etat.erreursPonctuelles[TABLE] = { code: 'XX000', message: 'panne simulée' }
    })
    const res = await creer(syndic())
    expect(res.status).toBe(502)
    expect(await res.json()).toEqual({ error: 'envoi_impossible' })
    expect(lignes()).toHaveLength(1)
    const id = lignes()[0].id
    expect(simulQr.logger.error.mock.calls.some((c) => {
      const contexte = c[1] as { code?: string; id?: string } | undefined
      return contexte?.code === 'XX000' && contexte.id === id
    })).toBe(true)
  })

  it('refus partiel (une adresse refuse, l’autre accepte) → 201, ligne gardée ; avertissement fait de nombres seulement', async () => {
    const refus = { sent: 0, failed: 1, errors: ['refus du service pour syndic.deux@exemple.test'] }
    // Le lot est refusé, puis renvoi un par un : la première adresse accepte, la seconde refuse.
    simulQr.resultatsLots = [{ sent: 0, failed: 2, errors: refus.errors }, { sent: 1, failed: 0, errors: [] }, refus]
    const res = await creer(syndic())
    expect(res.status).toBe(201)
    expect(lignes()).toHaveLength(1)
    expect(baseQr.ecrituresDe(TABLE, 'delete')).toEqual([])
    expect(simulQr.lots).toHaveLength(3)
    expect(simulQr.logger.warn).toHaveBeenCalledWith(expect.stringContaining('invitation du syndic'), { refuses: 1, total: 2 })
    expect(texteJournalServeurQr()).not.toMatch(/refus du service|syndic\.(un|deux)@exemple|\/constat\//)
  })
})

describe('POST …/constat/liens : plafonds des invitations du syndic (tâche 4, tour 1)', () => {
  const syndic = () => corps({ role: 'syndic', instantane: { ...INSTANTANE, origin: 'communes' } })
  const MINUTE = 60_000
  const HEURE = 60 * MINUTE
  /** Invitation du syndic déjà créée il y a `minutes` minutes, sur un autre signalement de la copropriété fictive. */
  const invitationExistante = (n: number, minutes: number, sur: Record<string, unknown> = {}) => ({
    ...lienExistant(SIG, 10 + n), signalement_id: `5f000000-0000-4000-8000-${String(100 + n).padStart(12, '0')}`, role: 'syndic',
    cree_le: new Date(Date.now() - minutes * MINUTE).toISOString(), ...sur,
  })
  /** cree_le : la base le pose (défaut now()), pas le simulateur ; la ligne de la création le reçoit ici. */
  const dater = () => { for (const l of lignes()) l.cree_le ??= new Date().toISOString() }
  const PANNE = { code: 'XX000', message: 'panne simulée : syndic.un@exemple.test' }

  it('une invitation par signalement : la deuxième → 409 syndic_deja_invite ; ni ligne, ni e-mail (un lien voisin ne compte pas)', async () => {
    baseQr.table(TABLE).push(lienExistant(SIG, 1))
    expect((await creer(syndic())).status).toBe(201)
    expect(simulQr.lots).toHaveLength(1)
    const res = await creer(syndic())
    expect(res.status).toBe(409)
    expect(await res.json()).toEqual({ error: 'syndic_deja_invite' })
    expect(baseQr.ecrituresDe(TABLE, 'insert')).toHaveLength(1)
    expect(lignes()).toHaveLength(2)
    expect(simulQr.lots).toHaveLength(1)
  })

  it.each([
    ['quatre dans l’heure : la cinquième passe', 4, 59, {}, 201],
    ['cinq dans l’heure', 5, 59, {}, 429],
    ['cinq de plus d’une heure', 5, 61, {}, 201],
    ['cinq d’une autre copropriété', 5, 10, { copropriete_id: COPRO_AUTRE }, 201],
    ['cinq liens voisin', 5, 10, { role: 'voisin' }, 201],
  ])('plafond de cinq invitations par copropriété sur une heure glissante — %s', async (_cas, nombre, minutes, sur, statut) => {
    baseQr.table(TABLE).push(...Array.from({ length: nombre }, (_, i) => invitationExistante(i + 1, minutes, sur)))
    const res = await creer(syndic())
    expect(res.status).toBe(statut)
    if (statut === 201) {
      expect(simulQr.lots).toHaveLength(1)
      return
    }
    expect(await res.json()).toEqual({ error: 'plafond_syndic' })
    expect(baseQr.ecrituresDe(TABLE, 'insert')).toEqual([])
    expect(lignes()).toHaveLength(nombre)
    expect(simulQr.lots).toEqual([])
    expect(simulQr.logger.warn).toHaveBeenCalledWith(expect.stringContaining('plafond'), { copropriete: COPRO })
  })

  it('heure glissante comptée en base : copropriété, rôle syndic, cree_le postérieur à « maintenant moins une heure »', async () => {
    const avant = Date.now()
    await creer(syndic())
    const apres = Date.now()
    const heure = baseQr.etat.lectures.filter((l) => l.table === TABLE && l.filtres.some((f) => f.startsWith('cree_le=gt.')))
    expect(heure).toHaveLength(2) // avant l'insertion, puis relu après
    for (const lecture of heure) {
      expect(lecture.filtres).toEqual(expect.arrayContaining([`copropriete_id=eq.${COPRO}`, 'role=eq.syndic']))
      const depuis = Date.parse(lecture.filtres.find((f) => f.startsWith('cree_le=gt.'))?.slice('cree_le=gt.'.length) ?? '')
      expect(depuis).toBeGreaterThanOrEqual(avant - HEURE)
      expect(depuis).toBeLessThanOrEqual(apres - HEURE)
    }
  })

  it('plafond franchi au recompte (créations simultanées) → 429 plafond_syndic ; sa ligne retirée, aucun e-mail', async () => {
    baseQr.table(TABLE).push(...[1, 2, 3, 4].map((n) => invitationExistante(n, 30)))
    retablir = surLiens((n) => {
      if (n !== SYNDIC.HEURE_RELU) return
      dater()
      baseQr.table(TABLE).push(invitationExistante(5, 0))
    })
    const res = await creer(syndic())
    expect(res.status).toBe(429)
    expect(await res.json()).toEqual({ error: 'plafond_syndic' })
    expect(baseQr.ecrituresDe(TABLE, 'insert')).toHaveLength(1)
    expect(baseQr.ecrituresDe(TABLE, 'delete')).toHaveLength(1)
    expect(lignes()).toHaveLength(5)
    expect(lignes().some((l) => l.signalement_id === SIG)).toBe(false)
    expect(simulQr.lots).toEqual([])
  })

  it('deuxième invitation du même signalement vue au recompte → 409 syndic_deja_invite ; sa ligne retirée, aucun e-mail', async () => {
    const concurrente = { ...lienExistant(SIG, 1), role: 'syndic' }
    retablir = surLiens((n) => { if (n === SYNDIC.SIGNALEMENT_RELU) baseQr.table(TABLE).push(concurrente) })
    const res = await creer(syndic())
    expect(res.status).toBe(409)
    expect(await res.json()).toEqual({ error: 'syndic_deja_invite' })
    expect(lignes()).toEqual([concurrente])
    expect(simulQr.lots).toEqual([])
  })

  it.each([
    ['invitations du signalement, avant l’insertion', SYNDIC.COMPTE_SIGNALEMENT, 0],
    ['invitations de l’heure, avant l’insertion', SYNDIC.COMPTE_HEURE, 0],
    ['invitations du signalement, relues', SYNDIC.SIGNALEMENT_RELU, 1],
    ['invitations de l’heure, relues', SYNDIC.HEURE_RELU, 1],
  ])('compte illisible (%s) → 500 serveur, code seul au journal ; aucune ligne ne reste, aucun e-mail', async (_cas, rang, retraits) => {
    retablir = surLiens((n) => { if (n === rang) baseQr.etat.erreursPonctuelles[TABLE] = { ...PANNE } })
    const res = await creer(syndic())
    expect(res.status).toBe(500)
    expect(await res.json()).toEqual({ error: 'serveur' })
    expect(baseQr.ecrituresDe(TABLE, 'insert')).toHaveLength(retraits)
    expect(baseQr.ecrituresDe(TABLE, 'delete')).toHaveLength(retraits)
    expect(lignes()).toEqual([])
    expect(simulQr.lots).toEqual([])
    expect(simulQr.logger.error.mock.calls.some((c) => (c[1] as { code?: string } | undefined)?.code === 'XX000')).toBe(true)
    expect(texteJournalServeurQr()).not.toMatch(/panne simulée|syndic\.un@exemple/)
  })

  it('fiches des gestionnaires illisibles (erreur de la base) → 500 serveur, code seul au journal ; jamais d’envoi sans l’exclusion RG-06 bis', async () => {
    baseQr.etat.fonctions.signalements_qr_emails_gestionnaires = () => ({ error: { ...PANNE } })
    const res = await creer(syndic())
    expect(res.status).toBe(500)
    expect(await res.json()).toEqual({ error: 'serveur' })
    expect(lignes()).toEqual([])
    expect(simulQr.lots).toEqual([])
    expect(simulQr.logger.error.mock.calls.some((c) => (c[1] as { code?: string } | undefined)?.code === 'XX000')).toBe(true)
    expect(texteJournalServeurQr()).not.toMatch(/panne simulée|syndic\.un@exemple/)
  })

  it('fonction des fiches absente (migration du 11/11/2026 non appliquée) : aucune fiche à écarter, invitation envoyée', async () => {
    delete baseQr.etat.fonctions.signalements_qr_emails_gestionnaires
    expect((await creer(syndic())).status).toBe(201)
    expect(messagesEnvoyesQr().map((m) => m.to)).toEqual(ADRESSES_SYNDIC)
  })
})

describe('POST …/constat/liens : refus', () => {
  it.each([
    ['texte quelconque', async () => 'pas-une-preuve'],
    ['jeton du QR code seul', async () => JETON_QR],
    ['preuve signée par une autre clé', async () => (await signerPreuveConstatQr({ signalementId: SIG, coproprieteId: COPRO }, {
      VITFIXSIGNAL_CLE_LIENS_DIFFUSION: 'autre-cle-de-test-pour-les-liens-du-constat',
    })) ?? ''],
    ['preuve expirée (dépôt d’il y a 31 jours)', async () => signer(SIG, COPRO, Date.now() - 31 * JOUR)],
    ['signalement inconnu', async () => signer('5f000000-0000-4000-8000-0000000000ff', COPRO)],
    ['signalement d’une autre copropriété', async () => signer(SIG_AUTRE, COPRO)],
  ])('preuve invalide (%s) → 403 preuve_invalide, rien écrit', async (_cas, fabriquer) => {
    const res = await creer(corps({ preuve: await fabriquer() }))
    expect(res.status).toBe(403)
    expect(await res.json()).toEqual({ error: 'preuve_invalide' })
    expect(lignes()).toEqual([])
  })

  it.each([
    ['lien éteint au cabinet', () => { cabinet().constat_dde_lien_active_le = null }],
    ['constat inactif au cabinet (lien resté allumé)', () => { cabinet().constat_dde_active_le = null }],
    ['copropriété désactivée', () => { baseQr.table('signalements_qr_coproprietes')[0].actif = false }],
    ['copropriété sans cabinet', () => { baseQr.table('signalements_qr_coproprietes')[0].cabinet_id = null }],
  ])('%s → 403 lien_inactif, rien écrit', async (_cas, poser) => {
    poser()
    const res = await creer()
    expect(res.status).toBe(403)
    expect(await res.json()).toEqual({ error: 'lien_inactif' })
    expect(lignes()).toEqual([])
  })

  it('quatrième lien du même signalement → 409 trop_de_liens ; les liens d’un autre signalement ne comptent pas', async () => {
    baseQr.table(TABLE).push(lienExistant(SIG_AUTRE, 1), lienExistant(SIG_AUTRE, 2), lienExistant(SIG_AUTRE, 3))
    for (let i = 0; i < 3; i += 1) expect((await creer()).status).toBe(201)
    const res = await creer()
    expect(res.status).toBe(409)
    expect(await res.json()).toEqual({ error: 'trop_de_liens' })
    expect(lignes().filter((l) => l.signalement_id === SIG)).toHaveLength(3)
  })

  it('créations simultanées : compte relu à 4 après l’insertion → 409 trop_de_liens, sa propre ligne retirée', async () => {
    baseQr.table(TABLE).push(lienExistant(SIG, 1), lienExistant(SIG, 2))
    // Une autre création (autre adresse IP) insère sa ligne entre le premier compte (2) et le compte relu.
    retablir = surLiens((n) => { if (n === COMPTE_RELU) baseQr.table(TABLE).push(lienExistant(SIG, 3)) })
    const res = await creer()
    expect(res.status).toBe(409)
    expect(await res.json()).toEqual({ error: 'trop_de_liens' })
    expect(baseQr.ecrituresDe(TABLE, 'insert')).toHaveLength(1)
    // Retrait de SA ligne seulement, désignée par son identifiant.
    const retraits = baseQr.ecrituresDe(TABLE, 'delete')
    expect(retraits).toHaveLength(1)
    expect(retraits[0].filtres).toEqual([expect.stringMatching(/^id=eq\.[0-9a-f-]{36}$/)])
    expect(lignes().map((l) => l.id).sort((a, b) => String(a).localeCompare(String(b)))).toEqual(
      [lienExistant(SIG, 1).id, lienExistant(SIG, 2).id, lienExistant(SIG, 3).id],
    )
    expect(lignes().some((l) => l.createur_nom === NOM)).toBe(false)
  })

  it('compte relu à 3 (limite atteinte, pas dépassée) → 201, la ligne reste', async () => {
    baseQr.table(TABLE).push(lienExistant(SIG, 1))
    retablir = surLiens((n) => { if (n === COMPTE_RELU) baseQr.table(TABLE).push(lienExistant(SIG, 2)) })
    expect((await creer()).status).toBe(201)
    expect(baseQr.ecrituresDe(TABLE, 'delete')).toEqual([])
    expect(lignes().filter((l) => l.createur_nom === NOM)).toHaveLength(1)
  })

  it('retrait de sa ligne en trop impossible → 500 serveur, code seul au journal', async () => {
    baseQr.table(TABLE).push(lienExistant(SIG, 1), lienExistant(SIG, 2))
    retablir = surLiens((n) => {
      if (n === COMPTE_RELU) baseQr.table(TABLE).push(lienExistant(SIG, 3))
      if (n === RETRAIT) baseQr.etat.erreursPonctuelles[TABLE] = { code: 'XX000', message: 'panne simulée : declarant@exemple.test' }
    })
    const res = await creer()
    expect(res.status).toBe(500)
    expect(await res.json()).toEqual({ error: 'serveur' })
    expect(simulQr.logger.error.mock.calls.some((c) => (c[1] as { code?: string } | undefined)?.code === 'XX000')).toBe(true)
    expect(texteJournalServeurQr()).not.toMatch(/panne simulée|declarant@exemple/)
  })

  it('compte relu illisible → 500 serveur ; sa ligne est retirée (jamais un lien au-delà de la limite)', async () => {
    retablir = surLiens((n) => {
      if (n === COMPTE_RELU) baseQr.etat.erreursPonctuelles[TABLE] = { code: 'XX000', message: 'panne simulée' }
    })
    const res = await creer()
    expect(res.status).toBe(500)
    expect(await res.json()).toEqual({ error: 'serveur' })
    expect(baseQr.ecrituresDe(TABLE, 'delete')).toHaveLength(1)
    expect(lignes()).toEqual([])
  })

  it('syndic alors que la fuite vient de chez le voisin → 400 role_refuse, rien écrit', async () => {
    const res = await creer(corps({ role: 'syndic' }))
    expect(res.status).toBe(400)
    expect(await res.json()).toEqual({ error: 'role_refuse' })
    expect(lignes()).toEqual([])
  })

  it('syndic, parties communes, mais résident en partie B (le syndic serait la partie A) → 400 role_refuse', async () => {
    const res = await creer(corps({ role: 'syndic', partie: 'A', instantane: { origin: 'communes', me: 'B', b_nom: NOM } }))
    expect(res.status).toBe(400)
    expect(await res.json()).toEqual({ error: 'role_refuse' })
    expect(lignes()).toEqual([])
  })

  /** Instantané (ASCII) dont le texte du jsonb fait exactement `taille` octets, écrit ici sans le module testé. */
  function instantaneDeTaille(taille: number): Record<string, string> {
    const valeurs: Record<string, string> = { me: 'A', origin: 'voisin' }
    for (let i = 0; i < 9; i += 1) valeurs[`p${i}`] = 'x'.repeat(1990)
    const texte = (v: Record<string, string>) => `{${Object.entries(v).map(([c, x]) => `"${c}": "${x}"`).join(', ')}}`
    const manque = taille - Buffer.byteLength(texte({ ...valeurs, p9: '' }))
    valeurs.p9 = 'x'.repeat(manque)
    expect(Buffer.byteLength(texte(valeurs))).toBe(taille)
    return valeurs
  }

  it('instantané de 20 001 octets (texte du jsonb) → 413 trop_lourd, rien écrit ; 20 000 octets → 201', async () => {
    const res = await creer(corps({ instantane: instantaneDeTaille(20_001) }))
    expect(res.status).toBe(413)
    expect(await res.json()).toEqual({ error: 'trop_lourd' })
    expect(lignes()).toEqual([])
    expect((await creer(corps({ instantane: instantaneDeTaille(20_000) }))).status).toBe(201)
  })

  it('taille refusée par la base (23514, contrainte de taille) → 413 trop_lourd, jamais 500 ; rien de la ligne au journal', async () => {
    retablir = refuserInsertion(violation('signalements_qr_constat_liens_instantane_taille'))
    const res = await creer()
    expect(res.status).toBe(413)
    expect(await res.json()).toEqual({ error: 'trop_lourd' })
    expect(lignes()).toEqual([])
    expect(texteJournalServeurQr()).not.toMatch(/Résident Exemple|0600000000|Failing row|new row/)
  })

  it.each([
    ['durée (expire_le au-delà de cree_le + 30 jours)', 'signalements_qr_constat_liens_duree'],
    ['autre contrainte', 'signalements_qr_constat_liens_role_valeurs'],
  ])('23514 sur la contrainte %s → 500 serveur, journalisé avec son nom, rien de la ligne', async (_cas, contrainte) => {
    retablir = refuserInsertion(violation(contrainte))
    const res = await creer()
    expect(res.status).toBe(500)
    expect(await res.json()).toEqual({ error: 'serveur' })
    expect(lignes()).toEqual([])
    expect(simulQr.logger.error.mock.calls.some((c) => {
      const contexte = c[1] as { code?: string; contrainte?: string } | undefined
      return contexte?.code === '23514' && contexte.contrainte === contrainte
    })).toBe(true)
    expect(texteJournalServeurQr()).not.toMatch(/Résident Exemple|0600000000|Failing row|new row/)
  })

  it('23514 sans nom de contrainte reconnu → 500 serveur, contrainte « inconnue » au journal', async () => {
    retablir = refuserInsertion({ code: '23514', message: 'violation inattendue Résident Exemple' })
    const res = await creer()
    expect(res.status).toBe(500)
    expect(simulQr.logger.error.mock.calls.some((c) => (c[1] as { contrainte?: string } | undefined)?.contrainte === 'inconnue')).toBe(true)
    expect(texteJournalServeurQr()).not.toContain(NOM)
  })

  it('corps annoncé trop lourd → 413 trop_lourd sans lecture', async () => {
    const requete = new NextRequest('https://vitfix.io/api/vitfixsignal/constat/liens', {
      method: 'POST', headers: { 'content-type': 'application/json', 'content-length': String(70 * 1024) }, body: JSON.stringify(corps()),
    })
    const res = await POST(requete)
    expect(res.status).toBe(413)
    expect(await res.json()).toEqual({ error: 'trop_lourd' })
    expect(baseQr.etat.lectures).toEqual([])
  })

  it.each([
    ['corps non JSON', 'pas du json'],
    ['partie invitée = celle du résident', corps({ partie: 'A' })],
    ['signature dans l’instantané', corps({ instantane: { ...INSTANTANE, a_signature: 'data:image/png;base64,AAAA' } })],
    ['photo dans l’instantané', corps({ instantane: { ...INSTANTANE, photos: ['x'] } })],
    ['nom du résident de 121 caractères', corps({ createurNom: 'x'.repeat(121) })],
    ['clé inconnue', corps({ copropriete: COPRO })],
    ['rôle inconnu', corps({ role: 'gardien' })],
  ])('%s → 400 invalide, rien lu ni écrit', async (_cas, c) => {
    const requete = typeof c === 'string'
      ? new NextRequest('https://vitfix.io/api/vitfixsignal/constat/liens', { method: 'POST', body: c })
      : requeteQr('/api/vitfixsignal/constat/liens', 'POST', c)
    const res = await POST(requete)
    expect(res.status).toBe(400)
    expect((await res.json()).error).toBe('invalide')
    expect(baseQr.etat.lectures).toEqual([])
    expect(lignes()).toEqual([])
  })
})

describe('POST …/constat/liens : base sans la migration du 09/12/2026, autres erreurs', () => {
  it('colonnes du cabinet absentes (42703) → 403 lien_inactif, repli journalisé une fois', async () => {
    baseQr.etat.colonnesAbsentes.signalements_qr_cabinets = COLONNES_SIGNALEAU
    for (let i = 0; i < 2; i += 1) {
      const res = await creer()
      expect(res.status).toBe(403)
      expect(await res.json()).toEqual({ error: 'lien_inactif' })
    }
    expect(lignes()).toEqual([])
    const replis = simulQr.logger.warn.mock.calls.filter((c) => String(c[0]).includes('migration du 09/12/2026 absente'))
    expect(replis).toHaveLength(1)
    expect(replis[0][1]).toEqual({ migration: MIGRATION_LIENS_CONSTAT_QR, code: '42703' })
  })

  it('table des liens absente (PGRST205) → 403 lien_inactif, repli journalisé', async () => {
    baseQr.etat.tablesAbsentes = [TABLE]
    baseQr.etat.codeTableAbsente = 'PGRST205'
    const res = await creer()
    expect(res.status).toBe(403)
    expect(await res.json()).toEqual({ error: 'lien_inactif' })
    expect(baseQr.etat.tablesAbsentesLues).toContain(TABLE)
    expect(simulQr.logger.warn.mock.calls.some((c) => String(c[0]).includes('migration du 09/12/2026 absente'))).toBe(true)
  })

  it.each([
    ['lecture du signalement', 'signalements_qr'],
    ['lecture de la copropriété', 'signalements_qr_coproprietes'],
    ['lecture du réglage', 'signalements_qr_cabinets'],
    ['compte des liens', TABLE],
  ])('autre erreur de la base (%s) → 500 serveur, code seul au journal', async (_cas, table) => {
    baseQr.etat.erreursPonctuelles[table] = { code: 'XX000', message: 'panne simulée : declarant@exemple.test' }
    const res = await creer()
    expect(res.status).toBe(500)
    expect(await res.json()).toEqual({ error: 'serveur' })
    expect(lignes()).toEqual([])
    expect(simulQr.logger.error.mock.calls.some((c) => (c[1] as { code?: string } | undefined)?.code === 'XX000')).toBe(true)
    expect(texteJournalServeurQr()).not.toMatch(/panne simulée|declarant@exemple/)
  })

  it('insertion refusée pour une autre raison → 500 serveur, code seul', async () => {
    retablir = refuserInsertion({ code: '57014', message: 'canceling statement due to statement timeout' })
    const res = await creer()
    expect(res.status).toBe(500)
    expect(await res.json()).toEqual({ error: 'serveur' })
    expect(texteJournalServeurQr()).not.toContain('canceling statement')
  })

  it('nom de la table des liens : celui de la migration', () => {
    expect(TABLE_LIENS_CONSTAT_QR).toBe(TABLE)
    expect(MIGRATION_LIENS_CONSTAT_QR).toBe('20261209_signalements_qr_constat_liens.sql')
  })
})

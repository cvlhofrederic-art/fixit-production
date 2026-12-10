// tests/api/vitfixsignal-constat-liens.test.ts
//
// POST /api/vitfixsignal/constat/liens — création d'un lien d'invitation de l'autre partie du constat Signal'Eau (plan
// du 09/12/2026, tâche 3). Route publique, sans session : seule la preuve de signalement rendue par le dépôt l'ouvre
// (le jeton du QR code ne suffit jamais) ; elle doit désigner un signalement existant de sa copropriété, dont le cabinet
// a activé le constat ET le lien. Base simulée (migration 20261209 appliquée sauf mention), données fictives.
//   - 201 { id, jeton, suivi, expireLe } (expireLe : l'échéance écrite, tâche 16) : une ligne, empreintes SHA-256 seulement, instantané sans la partie invitée,
//     expire_le = création + 30 jours (cree_le laissé à la base) ; syndic (parties communes) : ligne écrite, jeton non rendu ;
//   - 403 preuve_invalide | lien_inactif ; 400 invalide | role_refuse ; 409 trop_de_liens ; 413 trop_lourd ; 429 ;
//   - colonnes ou table du 09/12/2026 absentes : lien_inactif, repli journalisé une fois ; autre erreur : 500, code seul.
// Correction du 10/12/2026 (relecture, tour 1) : limite des trois liens sûre en cas de créations simultanées (compte
// relu après l'insertion, ligne retirée au-delà) ; 23514 distingué par le nom de la contrainte (taille → 413, durée →
// 500) ; expire_le comparé à l'heure de la requête.
// Tâche 4 (invitation du syndic par e-mail) : adresses lues AVANT toute écriture (adresses de la copropriété, valides et
// dédoublonnées, sans celles des fiches inactives ou contestées ; à défaut, l'adresse de contact du cabinet, comme pour
// un signalement) ; aucune → 409 syndic_injoignable sans ligne ; insertion et recompte inchangés ; puis un message par
// adresse avec le lien /<identifiant>/constat/#<jeton> ; envoi refusé → ligne retirée, 502 envoi_impossible. Ni le
// jeton ni le lien ne reviennent au navigateur ; ni le lien, ni le jeton, ni une adresse au journal.
// Tâche 4, relecture du 10/12/2026 (tour 1) : plafonds des invitations (le budget d'e-mails des signalements ne les
// compte pas) — une par signalement (409 syndic_deja_invite), cinq par copropriété sur une heure glissante (429
// plafond_syndic), comptés avant l'insertion puis relus après (ligne retirée au-delà, avant tout envoi) ; fiches des
// gestionnaires illisibles → 500 (jamais d'envoi sans l'exclusion RG-06 bis) ; copropriété lue une fois ; refus partiel.
// Vague de correction du lot 1 (10/12/2026), plafonds de volume : 30 liens par copropriété sur 24 heures glissantes
// (comptés en base avant l'insertion, relus après) et 500 par jour pour tout le service (429 plafond_liens) ;
// 20 invitations par cabinet et par heure (429 plafond_syndic) ; adresse
// IPv6 ramenée à son préfixe /64 dans la clé de débit ; invitation envoyée aux mêmes adresses qu'un signalement
// (adresses de la copropriété ET gestionnaires actifs, moins RG-06 bis ; à défaut le contact du cabinet).
// Tour 2 du lot 1 (10/12/2026) : une invitation du syndic par signalement, garantie par la base (index unique partiel :
// le 23505 de l'insertion → 409 syndic_deja_invite ; plus de 409 reessayer, les invitations du signalement ne sont plus
// relues après l'insertion) ; nom du résident vidé à l'annulation et à la reprise ; nom qui porte une adresse web →
// 400 ; plafond de la copropriété ou du service atteint : avertissement à Sentry, le nom du plafond seul ; en
// production sans stockage partagé des débits, l'invitation du syndic → 503 indisponible (le lien du voisin reste servi).
// Tâche 5 (lecture et réponse de l'invité, sans compte), adresses de la vague de correction du lot 1 (10/12/2026) : le
// jeton n'est plus dans aucun chemin — POST /api/vitfixsignal/constat/liens/lire, corps { jeton, identifiant }, et POST
// …/constat/liens/reponse, corps { jeton, identifiant, reponse } (identifiant : celui du chemin de la page ; un lien n'est
// servi qu'à la page de son cabinet, sinon 404 introuvable, avec la même suite de lectures qu'un jeton inconnu :
// correction du tour 1 de la tâche 14). Lecture : 200 avec ce que l'écran de l'invité affiche, rien d'autre (aucun identifiant interne,
// instantané sans clé de la partie invitée) ; 404 introuvable (jeton hors forme : sans requête ; cabinet qui a éteint le
// constat ou le lien, copropriété désactivée) ; 410 expire | annule | utilise, sans donnée. Réponse : une seule
// (mise à jour conditionnelle, ligne relue si rien n'est écrit) ; seules les clés des champs de la partie invitée sont
// gardées ; 201 / 404 / 409 utilise / 410 / 413 trop_lourd. Une seule lecture de la table des liens, par l'empreinte du
// jeton. En-têtes private, no-store et no-referrer sur toute réponse. Débit : 30 lectures et 5 réponses par IP et par
// 10 minutes. Journal : ni jeton, ni empreinte, ni réponse, ni nom, ni signature.
// Tâche 6 (suivi par le résident, décisions du 10/12/2026) : POST /api/vitfixsignal/constat/suivi, corps { id, suivi,
// action: lire | reprise | annuler } (2 Kio au plus). Une lecture de la table des liens, par l'identifiant ; la clé
// comparée à son empreinte à temps constant ; identifiant inconnu ou mauvaise clé → 404 { etat: introuvable }, la même
// réponse. Sinon 200 { etat, reponse? } : annule > repris > expire > repondu > en_attente, la réponse rendue dans l'état
// repondu seulement. Reprise : repris_le posé et reponse effacée, sous condition (répondu, ni repris, ni annulé, pas
// expiré) ; annulation : annule_le posé et reponse effacée, sous condition (ni annulé, ni repris) ; rien d'écrit → ligne
// relue, état courant rendu. 400 invalide · 413 trop_lourd · 429 (60 par IP et par 10 minutes) · 500 serveur ;
// private, no-store sur toute réponse. Journal : ni clé, ni empreinte, ni réponse.

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { NextRequest } from 'next/server'

vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn(), withScope: vi.fn(), captureMessage: vi.fn() }))
vi.mock('@/lib/supabase-server', async () => ({ supabaseAdmin: (await import('../helpers/vitfixsignal-base')).baseQr.client }))
vi.mock('@/lib/supabase-server-component', async () => (await import('../helpers/vitfixsignal-routes')).mockCookies())
vi.mock('@/lib/auth-helpers', async () => (await import('../helpers/vitfixsignal-routes')).mockAuth())
vi.mock('@/lib/rate-limit', async () => (await import('../helpers/vitfixsignal-routes')).mockLimites())
vi.mock('@/lib/email', async () => (await import('../helpers/vitfixsignal-routes')).mockEmail())
vi.mock('@/lib/logger', async () => (await import('../helpers/vitfixsignal-routes')).mockLogger())

const { baseQr } = await import('../helpers/vitfixsignal-base')
const { messagesEnvoyesQr, reinitialiserSimulQr, requeteQr, simulQr, texteJournalServeurQr } = await import('../helpers/vitfixsignal-routes')
const { POST } = await import('@/app/api/vitfixsignal/constat/liens/route')
const { POST: LIRE } = await import('@/app/api/vitfixsignal/constat/liens/lire/route')
const { POST: REPONDRE } = await import('@/app/api/vitfixsignal/constat/liens/reponse/route')
const { POST: SUIVRE } = await import('@/app/api/vitfixsignal/constat/suivi/route')
const { checkRateLimit, getClientIP } = await import('@/lib/rate-limit')
const { reinitialiserReplisQr } = await import('@/lib/vitfixsignal/serveur')
const { MIGRATION_LIENS_CONSTAT_QR, reinitialiserReplisConstatDdeQr } = await import('@/lib/vitfixsignal/constat-dde/serveur')
const { TABLE_LIENS_CONSTAT_QR } = await import('@/lib/vitfixsignal/constat-dde/serveur-liens')
const { signerPreuveConstatQr } = await import('@/lib/vitfixsignal/constat-dde/preuve')
const { reinitialiserPlafondsConstatQr } = await import('@/lib/vitfixsignal/constat-dde/plafonds')
const { ANCIENS_NOMS_VARIABLES_QR } = await import('@/lib/vitfixsignal/ancien-nom')
const Sentry = await import('@sentry/nextjs')
/** Avertissements envoyés à Sentry (message, options). */
const alertes = () => vi.mocked(Sentry.captureMessage).mock.calls
const alerte = (plafond: string) => [
  `Vitfix Signal, constat : plafond atteint (${plafond})`, { level: 'warning', tags: { module: 'vitfixsignal-constat', plafond } },
]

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
const POLITIQUE_CABINET = 'https://cabinet-exemple.test/confidentialite'

/**
 * Réponses du résident (partie A, fuite venue de chez le voisin), avec ce que le serveur doit retirer : une réponse de B,
 * et « Le » (sig_date), que l'invité ne voit pas.
 */
const INSTANTANE = {
  s_adr: '12 rue Fictive', s_type: 'copro', origin: 'voisin', me: 'A', sig_date: '2026-12-09', c_orig: 'B',
  a_nom: NOM, a_meme: true, a_tel: '0600000000', n_infil: true, n_infil_t: ['toiture', 'facade'], b_nom: 'Voisin Exemple',
}
/** Ce que le serveur garde et rend : ce que l'invité voit (la projection), l'origine et la partie du résident. */
const INSTANTANE_SANS_B = Object.fromEntries(Object.entries(INSTANTANE).filter(([cle]) => !cle.startsWith('b_') && cle !== 'sig_date'))
/** Réponses masquées (leur question n'est pas affichée), « Fait à » et « Le » : l'invité ne les voit pas (audit du lot 2, M3). */
const REPONSES_MASQUEES = {
  a_qual: 'proprietaire', a_pr_nom: 'Propriétaire Exemple', a_pr_adr: '9 rue Fictive', a_pr_tel: '0622222222', a_adr: 'Ancienne adresse',
  t_oui: 'non', t_pq: 'Motif masqué', t_nom: 'Entreprise Exemple', t_adr: '5 rue Fictive', sig_lieu: 'Ville Exemple', sig_date: '2026-12-09',
}
const CLES_MASQUEES = ['a_pr_nom', 'a_pr_adr', 'a_pr_tel', 'a_adr', 't_pq', 't_nom', 't_adr', 'sig_lieu', 'sig_date']
const TEXTES_MASQUES = ['Propriétaire Exemple', '9 rue Fictive', '0622222222', 'Ancienne adresse', 'Motif masqué', 'Entreprise Exemple', '5 rue Fictive', 'Ville Exemple']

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

/**
 * Requêtes d'une création sur la table des liens, dans l'ordre : compte du signalement (0), compte de la copropriété
 * sur 24 heures (1), insertion (2), compte relu du signalement (3) ; au-delà de la limite, retrait (4) ; sinon compte
 * relu de la copropriété (4) et, au-delà du plafond, retrait (5).
 */
const COMPTE_COPRO = 1
const INSERTION = 2
const COMPTE_RELU = 3
const RETRAIT = 4
const COPRO_RELU = 4
const RETRAIT_APRES_COPRO = 5
/**
 * Requêtes d'une invitation du syndic sur la table des liens : compte du signalement (0) et de la copropriété (1),
 * invitations du signalement (2) et de l'heure (3), insertion (4), comptes relus du signalement (5) et de la copropriété
 * (6), invitations relues de l'heure (7), retrait éventuel (8). Les invitations du signalement ne sont pas relues :
 * l'index unique de la base en garantit une seule (tour 2 du lot 1).
 */
const SYNDIC = { COMPTE_SIGNALEMENT: 2, COMPTE_HEURE: 3, INSERTION: 4, COMPTE_RELU: 5, HEURE_RELU: 7, RETRAIT: 8 } as const
/** Index unique partiel de la migration 20261209 : une invitation du syndic par signalement. */
const INDEX_SYNDIC_UNIQUE = 'idx_signalements_qr_constat_liens_syndic_unique'
/** Message de PostgreSQL pour une clé en double (le détail porte la clé : jamais au journal). */
const doublon = (contrainte: string) => ({
  code: '23505',
  message: `duplicate key value violates unique constraint "${contrainte}"`,
  details: `Key (signalement_id)=(${SIG}) already exists.`,
})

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

/**
 * Requête POST dont le corps part par morceaux de 16 Kio, SANS Content-Length (envoi « chunked ») ; morceauxTires compte
 * les morceaux que la route a demandés au flux (un lecteur borné s'arrête peu après la limite).
 */
function requeteParMorceaux(chemin: string, texte: string): { requete: NextRequest; morceauxTires: () => number } {
  const octets = new TextEncoder().encode(texte)
  const MORCEAU = 16 * 1024
  let position = 0
  let tires = 0
  const flux = new ReadableStream<Uint8Array>({
    pull(controleur) {
      if (position >= octets.byteLength) {
        controleur.close()
        return
      }
      controleur.enqueue(octets.slice(position, position + MORCEAU))
      position += MORCEAU
      tires += 1
    },
  })
  // duplex : exigé par Request (undici) pour un corps en flux ; absent du type RequestInit de TypeScript.
  const init = { method: 'POST', headers: { 'content-type': 'application/json' }, body: flux, duplex: 'half' }
  const requete = new NextRequest(`https://vitfix.io${chemin}`, init as ConstructorParameters<typeof NextRequest>[1])
  expect(requete.headers.get('content-length')).toBeNull()
  return { requete, morceauxTires: () => tires }
}

/** Un Mio de texte dans un champ : bien au-delà de toute limite de corps des routes du lien. */
const UN_MIO = 'x'.repeat(1024 * 1024)

let retablir: (() => void) | null = null

beforeEach(async () => {
  reinitialiserSimulQr()
  simulQr.user = null
  reinitialiserReplisQr()
  reinitialiserReplisConstatDdeQr()
  reinitialiserPlafondsConstatQr()
  vi.mocked(Sentry.captureMessage).mockClear()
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
    // Exigés pour activer le lien (route du réglage) : la page de l'invité les affiche.
    diffusion_contact_email: CONTACT_CABINET, diffusion_politique_url: POLITIQUE_CABINET,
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
    expect(rendu).toEqual({ id: expect.any(String), jeton: expect.stringMatching(HEX_64), suivi: expect.stringMatching(HEX_64), expireLe: expect.any(String) })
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
    // L'échéance rendue est celle de la ligne : l'écran du résident n'a plus à l'estimer (tâche 16).
    expect(rendu.expireLe).toBe(ligne.expire_le)
    expect(expire).toBeGreaterThanOrEqual(avant + 30 * JOUR - 60_000)
    expect(expire).toBeLessThanOrEqual(apres + 30 * JOUR - 60_000)
    expect(expire).toBeLessThanOrEqual(avant + 30 * JOUR)
  })

  it('limite de débit par adresse IP, avant toute lecture ; refus → 429, rien lu ni écrit', async () => {
    await creer()
    expect(simulQr.limites).toEqual(['qr_constat_lien_203.0.113.7', 'qr_constat_liens_global'])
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

  it('réponse masquée, « Fait à » et « Le » : jamais écrits en base (audit du lot 2, M3) ; les réponses affichées le sont', async () => {
    expect((await creer(corps({ instantane: { ...INSTANTANE, ...REPONSES_MASQUEES } }))).status).toBe(201)
    const garde = lignes()[0].instantane as Record<string, unknown>
    expect(garde).toEqual({ ...INSTANTANE_SANS_B, a_qual: 'proprietaire', t_oui: 'non' })
    for (const cle of CLES_MASQUEES) expect(garde).not.toHaveProperty(cle)
    for (const texte of TEXTES_MASQUES) expect(JSON.stringify(lignes()[0])).not.toContain(texte)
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
    expect(rendu).toEqual({ id: expect.any(String), jeton: null, suivi: expect.stringMatching(HEX_64), expireLe: expect.any(String) })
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
  const LIEN_CONSTAT = /href="https:\/\/vitfix\.io\/cabinet-exemple\/constat\/#([0-9a-f]{64})"/
  const destinatairesEnvoyes = () => messagesEnvoyesQr().map((m) => m.to)
  const REFUS_ENVOI = { sent: 0, failed: 1, errors: ['refus du service pour syndic.un@exemple.test'] }
  /** Le service refuse tout : le lot, puis chaque renvoi un par un. */
  const refuserTousLesEnvois = () => { simulQr.resultatsLots = Array.from({ length: 5 }, () => ({ ...REFUS_ENVOI })) }

  it('201 sans jeton ni lien dans la réponse ; un message à chacune des deux adresses de la copropriété, lien /<identifiant>/constat/#<64 hex> qui ouvre la ligne', async () => {
    const res = await creer(syndic())
    expect(res.status).toBe(201)
    const texte = await res.text()
    const rendu = JSON.parse(texte)
    expect(rendu).toEqual({ id: expect.any(String), jeton: null, suivi: expect.stringMatching(HEX_64), expireLe: expect.any(String) })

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
    // Jeton après le « # » : ni dans le chemin ni dans la requête de l'adresse (jamais envoyé au serveur, ni au Referer).
    const adresse = new URL(/href="([^"]+\/constat\/[^"]*)"/.exec(premier.html)?.[1] ?? 'https://absent.test/')
    expect(adresse.pathname).toBe('/cabinet-exemple/constat/')
    expect(adresse.search).toBe('')
    expect(adresse.hash).toBe(`#${jeton}`)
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
    cabinet().diffusion_contact_email = null
    const res = await creer(syndic())
    expect(res.status).toBe(409)
    expect(await res.json()).toEqual({ error: 'syndic_injoignable' })
    expect(baseQr.etat.lectures.filter((l) => l.table === TABLE)).toEqual([])
    expect(baseQr.etat.ecritures.filter((e) => e.table === TABLE)).toEqual([])
    expect(lignes()).toEqual([])
    expect(simulQr.lots).toEqual([])
  })

  it('adresses nettoyées : invalides écartées, doublons (casse, blancs) envoyés une fois ; aucune valide → 409', async () => {
    cabinet().diffusion_contact_email = null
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
    cabinet().diffusion_contact_email = null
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

  // Ruling 29 (10/12/2026) : l'invitation part aux mêmes adresses qu'un signalement de la copropriété.
  it('gestionnaire actif de la copropriété absent des saisies : invité aussi, après les adresses saisies (comme pour un signalement)', async () => {
    baseQr.etat.fonctions.signalements_qr_emails_gestionnaires = () => ({
      data: [{ gestionnaire_id: 'a1000000-0000-4000-8000-000000000002', email: 'gestionnaire@exemple.test', acces_ouvert: true, exclu: false }],
    })
    expect((await creer(syndic())).status).toBe(201)
    expect(destinatairesEnvoyes()).toEqual([...ADRESSES_SYNDIC, 'gestionnaire@exemple.test'])
  })

  it('copropriété sans adresse saisie mais avec un gestionnaire actif : invitation au gestionnaire seul, contact du cabinet ni lu ni ajouté', async () => {
    copro().emails_destinataires = []
    cabinet().diffusion_contact_email = CONTACT_CABINET
    baseQr.etat.fonctions.signalements_qr_emails_gestionnaires = () => ({
      data: [{ gestionnaire_id: 'a1000000-0000-4000-8000-000000000002', email: 'Gestionnaire@Exemple.test', acces_ouvert: true, exclu: false }],
    })
    expect((await creer(syndic())).status).toBe(201)
    expect(destinatairesEnvoyes()).toEqual(['gestionnaire@exemple.test'])
    expect(baseQr.etat.lectures.some((l) => l.colonnes.includes('diffusion_contact_email'))).toBe(false)
  })

  it('gestionnaire actif dont l’adresse est aussi saisie : un seul message ; fiche contestée : ni sa saisie ni sa fiche', async () => {
    baseQr.etat.fonctions.signalements_qr_emails_gestionnaires = () => ({
      data: [
        { gestionnaire_id: 'a1000000-0000-4000-8000-000000000002', email: ADRESSES_SYNDIC[1], acces_ouvert: true, exclu: false },
        { gestionnaire_id: 'a1000000-0000-4000-8000-000000000001', email: ADRESSES_SYNDIC[0], acces_ouvert: false, exclu: true },
      ],
    })
    expect((await creer(syndic())).status).toBe(201)
    expect(destinatairesEnvoyes()).toEqual([ADRESSES_SYNDIC[1]])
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
    const heure = baseQr.etat.lectures
      .filter((l) => l.table === TABLE && l.filtres.includes('role=eq.syndic') && l.filtres.some((f) => f.startsWith('cree_le=gt.')))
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

  // Double appui (tour 2 du lot 1) : la base tranche. L'index unique partiel de la migration 20261209 ne laisse entrer
  // qu'une invitation du syndic par signalement : l'insertion de la seconde échoue (23505), rien n'est à retirer.
  it('double appui : l’insertion refusée par l’index unique (23505) → 409 syndic_deja_invite ; ni ligne, ni e-mail, clé hors du journal', async () => {
    retablir = surLiens((n) => { if (n === SYNDIC.INSERTION) baseQr.etat.erreursPonctuelles[TABLE] = doublon(INDEX_SYNDIC_UNIQUE) })
    const res = await creer(syndic())
    expect(res.status).toBe(409)
    expect(await res.json()).toEqual({ error: 'syndic_deja_invite' })
    expect(lignes()).toEqual([])
    expect(baseQr.ecrituresDe(TABLE, 'delete')).toEqual([])
    expect(simulQr.lots).toEqual([])
    expect(simulQr.logger.error).not.toHaveBeenCalled()
    expect(texteJournalServeurQr()).not.toMatch(/already exists|duplicate key/)
  })

  it('clé en double sur une autre contrainte (empreinte du jeton) → 500 serveur, code seul au journal', async () => {
    retablir = surLiens((n) => { if (n === SYNDIC.INSERTION) baseQr.etat.erreursPonctuelles[TABLE] = doublon('signalements_qr_constat_liens_jeton_unique') })
    const res = await creer(syndic())
    expect(res.status).toBe(500)
    expect(await res.json()).toEqual({ error: 'serveur' })
    expect(simulQr.lots).toEqual([])
    expect(simulQr.logger.error.mock.calls.some((c) => (c[1] as { code?: string } | undefined)?.code === '23505')).toBe(true)
    expect(texteJournalServeurQr()).not.toMatch(/already exists|duplicate key/)
  })

  it('les invitations du signalement sont comptées avant l’insertion, jamais relues après : l’index unique en répond', async () => {
    expect((await creer(syndic())).status).toBe(201)
    const duSignalement = baseQr.etat.lectures
      .filter((l) => l.table === TABLE && l.filtres.includes('role=eq.syndic') && l.filtres.includes(`signalement_id=eq.${SIG}`))
    expect(duSignalement).toHaveLength(1)
  })

  it('invitation déjà enregistrée (ligne présente avant la création) → 409 syndic_deja_invite, inchangé', async () => {
    baseQr.table(TABLE).push({ ...lienExistant(SIG, 1), role: 'syndic' })
    const res = await creer(syndic())
    expect(res.status).toBe(409)
    expect(await res.json()).toEqual({ error: 'syndic_deja_invite' })
    expect(baseQr.ecrituresDe(TABLE, 'insert')).toEqual([])
  })

  // Budget RG-06 ter écarté (il compte les signalements créés depuis une heure et écrit sur eux) : plafond propre aux
  // invitations, 20 par cabinet et par heure, pris juste avant l'insertion.
  it('plafond de 20 invitations par cabinet et par heure : pris avant l’insertion ; atteint → 429 plafond_syndic, ni ligne ni e-mail', async () => {
    expect((await creer(syndic())).status).toBe(201)
    expect(checkRateLimit).toHaveBeenCalledWith(`qr_constat_invitations_cabinet_${CAB}`, 20, HEURE)
    lignes().splice(0)
    simulQr.lots = []
    simulQr.limites = []
    simulQr.refuser = ['qr_constat_invitations_cabinet_']
    const res = await creer(syndic())
    expect(res.status).toBe(429)
    expect(await res.json()).toEqual({ error: 'plafond_syndic' })
    expect(baseQr.ecrituresDe(TABLE, 'insert')).toHaveLength(1)
    expect(lignes()).toEqual([])
    expect(simulQr.lots).toEqual([])
    // Le plafond global n'est pas entamé par une invitation refusée.
    expect(simulQr.limites).toEqual(['qr_constat_lien_203.0.113.7', `qr_constat_invitations_cabinet_${CAB}`])
    expect(simulQr.logger.warn).toHaveBeenCalledWith(expect.stringContaining('plafond'), { cabinet: CAB })
  })

  it('lien du voisin : le plafond des invitations du cabinet n’est ni lu ni entamé', async () => {
    expect((await creer()).status).toBe(201)
    expect(simulQr.limites.some((cle) => cle.startsWith('qr_constat_invitations_cabinet_'))).toBe(false)
  })

  it('invitation refusée par un plafond de la base (déjà invité) : aucun budget entamé', async () => {
    baseQr.table(TABLE).push({ ...lienExistant(SIG, 1), role: 'syndic' })
    expect((await creer(syndic())).status).toBe(409)
    expect(simulQr.limites).toEqual(['qr_constat_lien_203.0.113.7'])
  })

  it.each([
    ['invitations du signalement, avant l’insertion', SYNDIC.COMPTE_SIGNALEMENT, 0],
    ['invitations de l’heure, avant l’insertion', SYNDIC.COMPTE_HEURE, 0],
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

  it('plafond horaire de la copropriété atteint → avertissement à Sentry : le nom du plafond, aucun identifiant', async () => {
    baseQr.table(TABLE).push(...Array.from({ length: 5 }, (_, i) => invitationExistante(i + 1, 10)))
    expect((await creer(syndic())).status).toBe(429)
    expect(alertes()).toEqual([alerte('invitations_copropriete')])
    const texte = JSON.stringify(alertes())
    for (const identifiant of [COPRO, SIG, CAB, NOM, ...ADRESSES_SYNDIC]) expect(texte).not.toContain(identifiant)
  })

  it('invitation déjà enregistrée ou envoyée : aucune alerte', async () => {
    expect((await creer(syndic())).status).toBe(201)
    expect((await creer(syndic())).status).toBe(409)
    expect(alertes()).toEqual([])
  })
})

describe('POST …/constat/liens : stockage partagé des débits absent en production (tour 2 du lot 1)', () => {
  const syndic = () => corps({ role: 'syndic', instantane: { ...INSTANTANE, origin: 'communes' } })
  /** Worker de production : NODE_ENV production, variables du stockage partagé des débits telles que données. */
  const enProduction = (adresse: string, jeton: string) => {
    vi.stubEnv('NODE_ENV', 'production')
    vi.stubEnv('UPSTASH_REDIS_REST_URL', adresse)
    vi.stubEnv('UPSTASH_REDIS_REST_TOKEN', jeton)
  }
  const ADRESSE_STOCKAGE = 'https://stockage.exemple.test'
  const JETON_STOCKAGE = 'jeton-fictif'

  it.each([
    ['aucune variable', '', ''],
    ['adresse seule', ADRESSE_STOCKAGE, ''],
    ['jeton seul', '', JETON_STOCKAGE],
  ])('invitation du syndic, %s → 503 indisponible ; rien lu en base, rien écrit, aucun e-mail, aucun budget entamé', async (_cas, adresse, jeton) => {
    enProduction(adresse, jeton)
    baseQr.etat.lectures = []
    const res = await creer(syndic())
    expect(res.status).toBe(503)
    expect(await res.json()).toEqual({ error: 'indisponible' })
    expect(res.headers.get('Cache-Control')).toBe('private, no-store')
    expect(baseQr.etat.lectures).toEqual([])
    expect(lignes()).toEqual([])
    expect(simulQr.lots).toEqual([])
    expect(simulQr.limites).toEqual(['qr_constat_lien_203.0.113.7'])
    expect(simulQr.logger.error).toHaveBeenCalledWith(expect.stringContaining('stockage partagé des débits'))
    const journal = texteJournalServeurQr()
    for (const donnee of [NOM, ADRESSE_STOCKAGE, JETON_STOCKAGE, ...ADRESSES_SYNDIC]) expect(journal).not.toContain(donnee)
  })

  it('invitation du syndic, preuve fausse → 403 preuve_invalide, comme hors production', async () => {
    enProduction('', '')
    const res = await creer({ ...syndic(), preuve: 'x' })
    expect(res.status).toBe(403)
    expect(await res.json()).toEqual({ error: 'preuve_invalide' })
  })

  it('lien du voisin : toujours servi (ses limites sont comptées en base, il n’envoie aucun e-mail)', async () => {
    enProduction('', '')
    expect((await creer()).status).toBe(201)
    expect(lignes()).toHaveLength(1)
  })

  it('stockage partagé configuré : invitation du syndic envoyée', async () => {
    enProduction(ADRESSE_STOCKAGE, JETON_STOCKAGE)
    expect((await creer(syndic())).status).toBe(201)
    expect(simulQr.lots).toHaveLength(1)
  })

  it('hors production, sans stockage partagé : invitation du syndic envoyée, rien ne change', async () => {
    vi.stubEnv('UPSTASH_REDIS_REST_URL', '')
    vi.stubEnv('UPSTASH_REDIS_REST_TOKEN', '')
    expect((await creer(syndic())).status).toBe(201)
    expect(simulQr.lots).toHaveLength(1)
    expect(simulQr.logger.error).not.toHaveBeenCalled()
  })
})

describe('POST …/constat/liens : plafonds de volume (vague de correction du lot 1)', () => {
  const HEURE = 3_600_000
  /** Lien déjà créé il y a `heures` heures sur un autre signalement de la copropriété fictive (rôle et état quelconques). */
  const lienDeCopro = (n: number, heures: number, sur: Record<string, unknown> = {}) => ({
    ...lienExistant(SIG, 100 + n), signalement_id: `5f000000-0000-4000-8000-${String(200 + n).padStart(12, '0')}`,
    cree_le: new Date(Date.now() - heures * HEURE).toISOString(), ...sur,
  })
  const liensDeCopro = (nombre: number, heures: number, sur: Record<string, unknown> = {}) =>
    Array.from({ length: nombre }, (_, i) => lienDeCopro(i + 1, heures, sur))
  /** cree_le : la base le pose (défaut now()), pas le simulateur ; la ligne de la création le reçoit ici. */
  const dater = () => { for (const l of lignes()) l.cree_le ??= new Date().toISOString() }
  const PANNE = { code: 'XX000', message: 'panne simulée : declarant@exemple.test' }

  it.each([
    ['29 dans les 24 heures : le trentième passe', 29, 23, {}, 201],
    ['30 dans les 24 heures', 30, 23, {}, 429],
    ['30 de plus de 24 heures', 30, 25, {}, 201],
    ['30 d’une autre copropriété', 30, 1, { copropriete_id: COPRO_AUTRE }, 201],
    ['30 dans les 24 heures, annulés, repris ou du syndic : comptés jusqu’à leur purge', 30, 1, { annule_le: DATE, role: 'syndic' }, 429],
  ])('plafond de 30 liens par copropriété sur 24 heures glissantes — %s', async (_cas, nombre, heures, sur, statut) => {
    baseQr.table(TABLE).push(...liensDeCopro(nombre, heures, sur))
    const res = await creer()
    expect(res.status).toBe(statut)
    if (statut === 201) return
    expect(await res.json()).toEqual({ error: 'plafond_liens' })
    expect(baseQr.ecrituresDe(TABLE, 'insert')).toEqual([])
    expect(lignes()).toHaveLength(nombre)
    expect(simulQr.logger.warn).toHaveBeenCalledWith(expect.stringContaining('plafond'), { copropriete: COPRO })
    // Refusé par la base : le plafond global n'est pas entamé.
    expect(simulQr.limites).toEqual(['qr_constat_lien_203.0.113.7'])
  })

  it('compté en base : copropriété, cree_le postérieur à « maintenant moins 24 heures », tous rôles ; avant l’insertion puis relu après', async () => {
    const avant = Date.now()
    expect((await creer()).status).toBe(201)
    const apres = Date.now()
    const comptes = baseQr.etat.lectures.filter((l) => l.table === TABLE && l.filtres.some((f) => f.startsWith('cree_le=gt.')))
    expect(comptes).toHaveLength(2)
    for (const lecture of comptes) {
      expect(lecture.filtres).toHaveLength(2)
      expect(lecture.filtres).toContain(`copropriete_id=eq.${COPRO}`)
      const depuis = Date.parse(lecture.filtres.find((f) => f.startsWith('cree_le=gt.'))?.slice('cree_le=gt.'.length) ?? '')
      expect(depuis).toBeGreaterThanOrEqual(avant - 24 * HEURE)
      expect(depuis).toBeLessThanOrEqual(apres - 24 * HEURE)
    }
    // L'insertion est entre les deux comptes.
    expect(baseQr.ecrituresDe(TABLE, 'insert')).toHaveLength(1)
  })

  it('plafond franchi au recompte (créations simultanées) → 429 plafond_liens ; sa ligne retirée (par son identifiant)', async () => {
    baseQr.table(TABLE).push(...liensDeCopro(29, 2))
    retablir = surLiens((n) => {
      if (n !== COPRO_RELU) return
      dater()
      baseQr.table(TABLE).push(lienDeCopro(30, 0))
    })
    const res = await creer()
    expect(res.status).toBe(429)
    expect(await res.json()).toEqual({ error: 'plafond_liens' })
    expect(baseQr.ecrituresDe(TABLE, 'insert')).toHaveLength(1)
    const retraits = baseQr.ecrituresDe(TABLE, 'delete')
    expect(retraits).toHaveLength(1)
    expect(retraits[0].filtres).toEqual([expect.stringMatching(/^id=eq\.[0-9a-f-]{36}$/)])
    expect(lignes()).toHaveLength(30)
    expect(lignes().some((l) => l.signalement_id === SIG)).toBe(false)
  })

  it('recompte à 30 (plafond atteint, pas dépassé) → 201, la ligne reste', async () => {
    baseQr.table(TABLE).push(...liensDeCopro(29, 2))
    retablir = surLiens((n) => { if (n === COPRO_RELU) dater() })
    expect((await creer()).status).toBe(201)
    expect(baseQr.ecrituresDe(TABLE, 'delete')).toEqual([])
    expect(lignes()).toHaveLength(30)
  })

  it.each([
    ['avant l’insertion', COMPTE_COPRO, 0],
    ['relu après l’insertion', COPRO_RELU, 1],
  ])('compte de la copropriété illisible (%s) → 500 serveur, code seul au journal ; aucune ligne ne reste', async (_cas, rang, ecritures) => {
    retablir = surLiens((n) => { if (n === rang) baseQr.etat.erreursPonctuelles[TABLE] = { ...PANNE } })
    const res = await creer()
    expect(res.status).toBe(500)
    expect(await res.json()).toEqual({ error: 'serveur' })
    expect(baseQr.ecrituresDe(TABLE, 'insert')).toHaveLength(ecritures)
    expect(baseQr.ecrituresDe(TABLE, 'delete')).toHaveLength(ecritures)
    expect(lignes()).toEqual([])
    expect(simulQr.logger.error.mock.calls.some((c) => (c[1] as { code?: string } | undefined)?.code === 'XX000')).toBe(true)
    expect(texteJournalServeurQr()).not.toMatch(/panne simulée|declarant@exemple/)
  })

  it('retrait impossible après le recompte de la copropriété → 500 serveur, code seul au journal', async () => {
    baseQr.table(TABLE).push(...liensDeCopro(29, 2))
    retablir = surLiens((n) => {
      if (n === COPRO_RELU) {
        dater()
        baseQr.table(TABLE).push(lienDeCopro(30, 0))
      }
      if (n === RETRAIT_APRES_COPRO) baseQr.etat.erreursPonctuelles[TABLE] = { ...PANNE }
    })
    const res = await creer()
    expect(res.status).toBe(500)
    expect(await res.json()).toEqual({ error: 'serveur' })
    expect(texteJournalServeurQr()).not.toMatch(/panne simulée|declarant@exemple/)
  })

  it('plafond global : 500 liens par jour pour tout le service, pris juste avant l’insertion ; atteint → 429 plafond_liens, rien écrit', async () => {
    expect((await creer()).status).toBe(201)
    expect(checkRateLimit).toHaveBeenCalledWith('qr_constat_liens_global', 500, 24 * HEURE)
    simulQr.refuser = ['qr_constat_liens_global']
    const res = await creer()
    expect(res.status).toBe(429)
    expect(await res.json()).toEqual({ error: 'plafond_liens' })
    expect(baseQr.ecrituresDe(TABLE, 'insert')).toHaveLength(1)
    expect(lignes()).toHaveLength(1)
    expect(simulQr.logger.warn).toHaveBeenCalledWith(expect.stringContaining('plafond'))
    // Tour 2 du lot 1 : le nom du plafond part à Sentry, sans identifiant.
    expect(alertes()).toEqual([alerte('liens_service')])
  })

  it('plafond de la copropriété atteint → avertissement à Sentry (liens_copropriete), une fois, sans identifiant', async () => {
    baseQr.table(TABLE).push(...liensDeCopro(30, 1))
    for (let i = 0; i < 3; i += 1) expect((await creer()).status).toBe(429)
    expect(alertes()).toEqual([alerte('liens_copropriete')])
    const texte = JSON.stringify(alertes())
    for (const identifiant of [COPRO, SIG, CAB, NOM]) expect(texte).not.toContain(identifiant)
  })

  it('limite par signalement ou par adresse IP, création réussie : aucune alerte', async () => {
    expect((await creer()).status).toBe(201)
    baseQr.table(TABLE).push(lienExistant(SIG, 1), lienExistant(SIG, 2))
    expect((await creer()).status).toBe(409)
    simulQr.refuser = ['qr_constat_lien_']
    expect((await creer()).status).toBe(429)
    expect(alertes()).toEqual([])
  })

  it.each([
    ['preuve invalide', () => corps({ preuve: 'x' }), 403],
    ['rôle refusé', () => corps({ role: 'syndic' }), 400],
  ])('création refusée plus tôt (%s) : le plafond global n’est pas entamé', async (_cas, fabriquer, statut) => {
    expect((await creer(fabriquer())).status).toBe(statut)
    expect(simulQr.limites).toEqual(['qr_constat_lien_203.0.113.7'])
  })

  it('limite du signalement atteinte : ni compte de la copropriété, ni plafond global', async () => {
    baseQr.table(TABLE).push(lienExistant(SIG, 1), lienExistant(SIG, 2), lienExistant(SIG, 3))
    baseQr.etat.lectures = []
    expect(await (await creer()).json()).toEqual({ error: 'trop_de_liens' })
    expect(baseQr.etat.lectures.filter((l) => l.table === TABLE)).toHaveLength(1)
    expect(simulQr.limites).toEqual(['qr_constat_lien_203.0.113.7'])
  })
})

describe('routes publiques du constat : clé de débit par adresse IP (IPv6 ramenée à son préfixe /64)', () => {
  const IPV6 = '2001:db8:aaaa:bbbb:1:2:3:4'
  const PREFIXE = '2001:db8:aaaa:bbbb::/64'
  const jetonQuelconque = 'c'.repeat(64)
  const APPELS: ReadonlyArray<readonly [string, string, () => Promise<Response>]> = [
    ['création du lien', 'qr_constat_lien_', () => creer()],
    ['lecture par l’invité', 'qr_constat_lecture_', () => LIRE(requeteQr('/api/vitfixsignal/constat/liens/lire', 'POST', { jeton: jetonQuelconque, identifiant: 'cabinet-exemple' }))],
    ['réponse de l’invité', 'qr_constat_reponse_', () => REPONDRE(requeteQr('/api/vitfixsignal/constat/liens/reponse', 'POST', { jeton: jetonQuelconque, identifiant: 'cabinet-exemple', reponse: {} }))],
    ['suivi par le résident', 'qr_constat_suivi_', () => SUIVRE(requeteQr('/api/vitfixsignal/constat/suivi', 'POST', {}))],
  ]

  it.each(APPELS)('%s : IPv6 → préfixe /64 ; une autre adresse du même /64 partage la limite', async (_cas, prefixeCle, appeler) => {
    vi.mocked(getClientIP).mockReturnValueOnce(IPV6)
    await appeler()
    vi.mocked(getClientIP).mockReturnValueOnce('2001:0DB8:AAAA:BBBB:ffff:ffff:ffff:ffff')
    await appeler()
    expect(simulQr.limites.filter((cle) => cle.startsWith(prefixeCle))).toEqual([`${prefixeCle}${PREFIXE}`, `${prefixeCle}${PREFIXE}`])
  })

  it.each(APPELS)('%s : IPv4 inchangée', async (_cas, prefixeCle, appeler) => {
    await appeler()
    expect(simulQr.limites.filter((cle) => cle.startsWith(prefixeCle))).toEqual([`${prefixeCle}203.0.113.7`])
  })

  it('aucune route publique du constat ne lit l’adresse IP sans passer par l’aide du préfixe /64', async () => {
    const { readFileSync, readdirSync } = await import('fs')
    const { join } = await import('path')
    const racine = join(process.cwd(), 'app/api/vitfixsignal/constat')
    const routes = (dossier: string): string[] => readdirSync(dossier, { withFileTypes: true })
      .flatMap((e) => (e.isDirectory() ? routes(join(dossier, e.name)) : e.name === 'route.ts' ? [join(dossier, e.name)] : []))
    const fichiers = routes(racine)
    expect(fichiers).toHaveLength(5)
    for (const fichier of fichiers) {
      const source = readFileSync(fichier, 'utf-8')
      expect(source, fichier).not.toContain('getClientIP')
      expect(source, fichier).toContain('ipDebitConstatQr(request)')
    }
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
    // Dix réponses que l'invité voit (questions toujours affichées) : seules celles-là sont gardées, donc mesurées.
    const [derniere, ...cles] = ['a_tel', 's_adr', 's_cp', 's_ville', 'syn_nom', 'syn_adr', 'syn_tel', 'a_nom', 'a_bat', 'a_etage']
    const valeurs: Record<string, string> = { me: 'A', origin: 'voisin' }
    for (const cle of cles) valeurs[cle] = 'x'.repeat(1990)
    const texte = (v: Record<string, string>) => `{${Object.entries(v).map(([c, x]) => `"${c}": "${x}"`).join(', ')}}`
    const manque = taille - Buffer.byteLength(texte({ ...valeurs, [derniere]: '' }))
    valeurs[derniere] = 'x'.repeat(manque)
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

  it('corps envoyé par morceaux, sans Content-Length, au-delà de 64 Kio → 413 trop_lourd sans lecture en base ; lecture arrêtée', async () => {
    const { requete, morceauxTires } = requeteParMorceaux('/api/vitfixsignal/constat/liens', JSON.stringify(corps({ createurNom: UN_MIO })))
    const res = await POST(requete)
    expect(res.status).toBe(413)
    expect(await res.json()).toEqual({ error: 'trop_lourd' })
    expect(baseQr.etat.lectures).toEqual([])
    expect(lignes()).toEqual([])
    // 64 morceaux de 16 Kio envoyés : la lecture s'arrête au cinquième (64 Kio dépassés), à un morceau d'avance près.
    expect(morceauxTires()).toBeLessThanOrEqual(7)
  })

  it('corps valable envoyé par morceaux, sans Content-Length → 201, la ligne est écrite', async () => {
    const { requete } = requeteParMorceaux('/api/vitfixsignal/constat/liens', JSON.stringify(corps()))
    const res = await POST(requete)
    expect(res.status).toBe(201)
    expect(lignes()).toHaveLength(1)
  })

  it.each([
    ['corps non JSON', 'pas du json'],
    ['partie invitée = celle du résident', corps({ partie: 'A' })],
    ['signature dans l’instantané', corps({ instantane: { ...INSTANTANE, a_signature: 'data:image/png;base64,AAAA' } })],
    ['photo dans l’instantané', corps({ instantane: { ...INSTANTANE, photos: ['x'] } })],
    ['adresse web dans une réponse de l’instantané (B5)', corps({ instantane: { ...INSTANTANE, s_adr: '12 rue Fictive, voir https://exemple.test' } })],
    ['« www. » dans une liste de l’instantané (B5)', corps({ instantane: { ...INSTANTANE, n_infil_t: ['toiture', 'WWW.exemple.test'] } })],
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

// ── Tâche 5 : lecture et réponse de l'invité ─────────────────────────────────

const SIGNATURE = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='
/** En-tête PNG et bloc IHDR d'une image de 60 000 pixels de côté (RVBA, 8 bits) : la forme d'une bombe de décompression. */
const PNG_TROP_GRAND = `data:image/png;base64,${Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 0, 0xea, 0x60, 0, 0, 0xea, 0x60, 8, 6, 0, 0, 0, 0, 0, 0, 0, 1, 2, 3,
]).toString('base64')}`
const VALEURS_B = { b_nom: 'Voisin Exemple', b_meme: true, b_tel: '0611111111', b_qual: 'locataire' }
const DIX_MINUTES = 600_000
const CHEMIN_LIRE = '/api/vitfixsignal/constat/liens/lire'
const CHEMIN_REPONDRE = '/api/vitfixsignal/constat/liens/reponse'
/** Identifiant public du cabinet fictif : celui du chemin de la page de l'invité (/<identifiant>/constat/#<jeton>). */
const IDENTIFIANT = 'cabinet-exemple'
const lireLien = (jeton: string, identifiant = IDENTIFIANT) => LIRE(requeteQr(CHEMIN_LIRE, 'POST', { jeton, identifiant }))
const reponseB = (sur: Record<string, unknown> = {}) => ({ valeurs: VALEURS_B, signature: SIGNATURE, ...sur })
const repondre = (jeton: string, c: unknown = reponseB(), identifiant = IDENTIFIANT) =>
  REPONDRE(requeteQr(CHEMIN_REPONDRE, 'POST', { jeton, identifiant, reponse: c }))
/** Un second cabinet, constat et lien actifs : un lien du premier ne s'ouvre pas sur sa page. */
const AUTRE_IDENTIFIANT = 'autre-cabinet'
function ajouterAutreCabinet(): void {
  baseQr.table('signalements_qr_cabinets').push({ ...cabinet(), id: 'ca000000-0000-4000-8000-000000000002', nom: 'Autre Cabinet', identifiant: AUTRE_IDENTIFIANT })
}
/** Pages d'où un lien du cabinet fictif ne s'ouvre pas : celle d'un autre cabinet, celle d'un identifiant que nul ne porte. */
const AUTRES_PAGES: ReadonlyArray<readonly [string, string]> = [['d’un autre cabinet', AUTRE_IDENTIFIANT], ['d’un identifiant que nul cabinet ne porte', 'cabinet-inconnu']]
/** Statut, corps et tables lues (dans l'ordre) d'un appel : ce qui pourrait distinguer deux réponses, durée comprise. */
async function traceAppel(appel: () => Promise<Response>): Promise<[number, unknown, string[]]> {
  baseQr.etat.lectures = []
  const res = await appel()
  return [res.status, await res.json(), baseQr.etat.lectures.map((l) => l.table)]
}
/** Lien du voisin créé par la route de création (une ligne de plus) : ce que la route rend (identifiant, jeton, clé de suivi). */
const creerLienRendu = async (c: unknown = corps()): Promise<{ id: string; jeton: string; suivi: string }> => {
  const res = await creer(c)
  expect(res.status).toBe(201)
  return res.json()
}
/** Lien du voisin créé par la route de création (une ligne de plus) : son jeton. */
const creerLien = async (c: unknown = corps()): Promise<string> => (await creerLienRendu(c)).jeton
const ligneLien = () => lignes()[0]
const ilYA = (ms: number) => new Date(Date.now() - ms).toISOString()

/** Tables nommées par chaque requête (from) ; rend la fonction qui rétablit le client. */
function suivreRequetes(tables: string[]): () => void {
  const client = baseQr.client as unknown as { from: (table: string) => unknown }
  const origine = client.from
  client.from = (table: string) => {
    tables.push(table)
    return origine(table)
  }
  return () => { client.from = origine }
}

/** En-têtes de toute réponse des routes de l'invité. */
function expectEntetesInvite(res: Response): void {
  expect(res.headers.get('Cache-Control')).toBe('private, no-store')
  expect(res.headers.get('Referrer-Policy')).toBe('no-referrer')
}

/** États d'un lien qui n'est plus valable, posés sur sa ligne. */
const ETATS_FINIS: ReadonlyArray<readonly [string, () => void, string]> = [
  ['expiré', () => { ligneLien().expire_le = ilYA(1000) }, 'expire'],
  ['annulé', () => { ligneLien().annule_le = ilYA(1000) }, 'annule'],
  ['répondu', () => { Object.assign(ligneLien(), { repondu_le: ilYA(1000), reponse: { valeurs: { b_nom: 'Premier' }, signature: SIGNATURE } }) }, 'utilise'],
  ['repris par le résident', () => { Object.assign(ligneLien(), { repondu_le: ilYA(2000), repris_le: ilYA(1000), reponse: null }) }, 'utilise'],
]

/**
 * Le cabinet ne propose plus le lien, ou la copropriété n'est plus servie. Correction du tour 1 de la tâche 16 (S4) :
 * un cabinet dont l'adresse de contact ou la politique de confidentialité manque (retirée après l'activation, ou hors
 * de sa forme) ne peut plus donner à l'invité l'information qui lui est due : son lien est traité comme éteint.
 */
const CABINET_INACTIF: ReadonlyArray<readonly [string, () => void]> = [
  ['lien éteint au cabinet', () => { cabinet().constat_dde_lien_active_le = null }],
  ['adresse de contact du cabinet vidée depuis l’activation', () => { cabinet().diffusion_contact_email = null }],
  ['politique de confidentialité du cabinet vidée depuis l’activation', () => { cabinet().diffusion_politique_url = null }],
  ['adresse de contact du cabinet hors de sa forme', () => { cabinet().diffusion_contact_email = 'Contact <contact@cabinet-exemple.test>' }],
  ['politique de confidentialité du cabinet qui n’est pas une adresse https', () => { cabinet().diffusion_politique_url = 'http://cabinet-exemple.test/confidentialite' }],
  ['colonnes du contact absentes de la ligne', () => { Reflect.deleteProperty(cabinet(), 'diffusion_contact_email'); Reflect.deleteProperty(cabinet(), 'diffusion_politique_url') }],
  ['constat éteint au cabinet', () => { cabinet().constat_dde_active_le = null }],
  ['copropriété désactivée', () => { baseQr.table('signalements_qr_coproprietes')[0].actif = false }],
]

describe('routes de l’invité : le jeton n’est dans aucun chemin (vague de correction du lot 1)', () => {
  it('aucune route du constat n’a de segment dynamique : ni liens/[jeton], ni liens/[jeton]/reponse', async () => {
    const { existsSync, readdirSync } = await import('fs')
    const { join } = await import('path')
    const racine = join(process.cwd(), 'app/api/vitfixsignal/constat')
    const dossiers = (dossier: string): string[] => readdirSync(dossier, { withFileTypes: true })
      .filter((e) => e.isDirectory()).flatMap((e) => [join(dossier, e.name), ...dossiers(join(dossier, e.name))])
    expect(dossiers(racine).filter((d) => d.includes('['))).toEqual([])
    for (const route of ['liens/lire/route.ts', 'liens/reponse/route.ts']) expect(existsSync(join(racine, route)), route).toBe(true)
  })

  it('le jeton d’un lien valable n’apparaît dans l’adresse d’aucune requête de l’invité', async () => {
    const jeton = await creerLien()
    const lecture = requeteQr(CHEMIN_LIRE, 'POST', { jeton, identifiant: IDENTIFIANT })
    const reponse = requeteQr(CHEMIN_REPONDRE, 'POST', { jeton, identifiant: IDENTIFIANT, reponse: reponseB() })
    for (const requete of [lecture, reponse]) expect(requete.url).not.toContain(jeton)
    expect((await LIRE(lecture)).status).toBe(200)
    expect((await REPONDRE(reponse)).status).toBe(201)
  })
})

describe('POST /api/vitfixsignal/constat/liens/lire : lecture par l’invité (tâche 5)', () => {
  it('lien valable → 200 ; ce que l’écran affiche seulement, instantané sans clé de la partie invitée, aucun identifiant interne', async () => {
    const jeton = await creerLien()
    // Une clé de la partie invitée glissée dans la ligne n'en sort pas non plus ; ni, pour une ligne écrite avant la
    // réduction de l'instantané (audit du lot 2, M3), une réponse masquée, « Fait à » ou « Le ».
    ligneLien().instantane = { ...INSTANTANE_SANS_B, b_tel: '0633333333', ...REPONSES_MASQUEES, a_qual: 'locataire', t_oui: 'oui' }
    Object.assign(cabinet(), { constat_dde_couleur_principale: '#1565c0', constat_dde_couleur_accent: '#e65100' })
    const res = await lireLien(jeton)
    expect(res.status).toBe(200)
    expectEntetesInvite(res)
    const texte = await res.text()
    expect(JSON.parse(texte)).toEqual({
      partie: 'B', role: 'voisin', createurNom: NOM,
      // Locataire, tiers en cause : le propriétaire et le tiers sont affichés ; l'ancienne adresse, « Fait à » et « Le », jamais.
      instantane: {
        ...INSTANTANE_SANS_B, a_qual: 'locataire', a_pr_nom: 'Propriétaire Exemple', a_pr_adr: '9 rue Fictive', a_pr_tel: '0622222222',
        t_oui: 'oui', t_pq: 'Motif masqué', t_nom: 'Entreprise Exemple', t_adr: '5 rue Fictive',
      },
      expireLe: new Date(String(ligneLien().expire_le)).toISOString(),
      habillage: { couleurPrincipale: '#1565c0', couleurAccent: '#e65100' }, cabinetNom: 'Cabinet Exemple', logo: false,
      contact: CONTACT_CABINET, politiqueUrl: POLITIQUE_CABINET,
    })
    for (const interne of [String(ligneLien().id), SIG, COPRO, CAB, String(ligneLien().jeton_empreinte), '0633333333', 'Ancienne adresse', 'Ville Exemple', 'sig_']) {
      expect(texte).not.toContain(interne)
    }
  })

  it('réponse masquée, « Fait à » et « Le » : jamais rendus à l’invité, créés ainsi ou gardés par une ligne d’avant (audit du lot 2, M3)', async () => {
    const jeton = await creerLien(corps({ instantane: { ...INSTANTANE, ...REPONSES_MASQUEES } }))
    const texteCree = await (await lireLien(jeton)).text()
    ligneLien().instantane = { ...INSTANTANE_SANS_B, ...REPONSES_MASQUEES }
    const texteAncien = await (await lireLien(jeton)).text()
    for (const texte of [texteCree, texteAncien]) {
      expect(JSON.parse(texte).instantane).toEqual({ ...INSTANTANE_SANS_B, a_qual: 'proprietaire', t_oui: 'non' })
      for (const masque of [...TEXTES_MASQUES, 'sig_lieu', 'sig_date']) expect(texte).not.toContain(masque)
    }
  })

  // Relecture juridique de la tâche 16 (B1) : l'information due à l'invité (RGPD, art. 13) nomme le contact du cabinet
  // et renvoie à sa politique de confidentialité ; la lecture les rend, jamais une valeur hors de leur forme.
  it('contact et politique de confidentialité du cabinet rendus à l’invité ; valeur hors forme : lien traité comme éteint, rien de rendu', async () => {
    const jeton = await creerLien()
    expect(await (await lireLien(jeton)).json()).toMatchObject({ contact: CONTACT_CABINET, politiqueUrl: POLITIQUE_CABINET })
    Object.assign(cabinet(), { diffusion_contact_email: 'autre@cabinet-exemple.test', diffusion_politique_url: 'https://cabinet-exemple.test/donnees' })
    expect(await (await lireLien(jeton)).json()).toMatchObject({ contact: 'autre@cabinet-exemple.test', politiqueUrl: 'https://cabinet-exemple.test/donnees' })
    for (const sur of [
      { diffusion_contact_email: 'Contact <contact@cabinet-exemple.test>', diffusion_politique_url: 'javascript:alert(1)' },
      { diffusion_contact_email: 3, diffusion_politique_url: 'http://cabinet-exemple.test/confidentialite' },
    ]) {
      Object.assign(cabinet(), sur)
      const res = await lireLien(jeton)
      expect(res.status).toBe(404)
      expect(await res.json()).toEqual({ error: 'introuvable' })
    }
  })

  // Correction du tour 1 de la tâche 16 (S4, décision 63) : rien ne distingue ce cas d'un lien éteint par le cabinet.
  it('contact vidé après l’activation : même statut, même corps, mêmes lectures que lorsque le cabinet a éteint le lien ; rétabli : le lien se lit de nouveau', async () => {
    const jeton = await creerLien()
    cabinet().constat_dde_lien_active_le = null
    const eteint = await traceAppel(() => lireLien(jeton))
    cabinet().constat_dde_lien_active_le = DATE
    cabinet().diffusion_contact_email = null
    expect(await traceAppel(() => lireLien(jeton))).toEqual(eteint)
    expect(eteint.slice(0, 2)).toEqual([404, { error: 'introuvable' }])
    cabinet().diffusion_contact_email = CONTACT_CABINET
    expect((await lireLien(jeton)).status).toBe(200)
  })

  it('une seule lecture de la table des liens, par l’empreinte du jeton', async () => {
    const jeton = await creerLien()
    baseQr.etat.lectures = []
    expect((await lireLien(jeton)).status).toBe(200)
    const lectures = baseQr.etat.lectures.filter((l) => l.table === TABLE)
    expect(lectures).toHaveLength(1)
    expect(lectures[0].filtres).toEqual([`jeton_empreinte=eq.${await empreinte(jeton)}`])
  })

  it('résident en partie B : la partie A invitée lit les réponses du résident, sans aucune clé « a_ »', async () => {
    const jeton = await creerLien(corps({ partie: 'A', instantane: { origin: 'chezmoi', me: 'B', c_orig: 'B', b_nom: NOM, a_nom: 'Voisin Exemple' } }))
    const rendu = await (await lireLien(jeton)).json()
    expect(rendu).toMatchObject({ partie: 'A', instantane: { origin: 'chezmoi', me: 'B', c_orig: 'B', b_nom: NOM } })
    expect(Object.keys(rendu.instantane).filter((cle) => cle.startsWith('a_'))).toEqual([])
  })

  it.each(ETATS_FINIS)('lien %s → 410, son statut seul, aucune donnée', async (_cas, poser, statut) => {
    const jeton = await creerLien()
    poser()
    const res = await lireLien(jeton)
    expect(res.status).toBe(410)
    expectEntetesInvite(res)
    expect(await res.json()).toEqual({ error: statut })
  })

  it.each(CABINET_INACTIF)('%s → 404 introuvable, aucune donnée', async (_cas, poser) => {
    const jeton = await creerLien()
    poser()
    const res = await lireLien(jeton)
    expect(res.status).toBe(404)
    expect(await res.json()).toEqual({ error: 'introuvable' })
  })

  it.each([
    ['logo et accord du cabinet → vrai', true, true, true],
    ['accord sans logo → faux', true, false, false],
    ['logo sans accord → faux', false, true, false],
  ])('logo : %s (comme la page du QR code)', async (_cas, accord, avecLogo, attendu) => {
    const jeton = await creerLien()
    cabinet().constat_dde_logo_le = accord ? DATE : null
    if (avecLogo) Object.assign(cabinet(), { logo_version: '0123456789abcdef', logo_largeur: 200, logo_hauteur: 100 })
    expect((await (await lireLien(jeton)).json()).logo).toBe(attendu)
  })

  it.each(['xyz', 'A'.repeat(64), 'a'.repeat(63), `${'a'.repeat(64)}0`, 'a'.repeat(200)])('jeton hors forme (%s) → 404 introuvable, aucune requête à la base', async (jeton) => {
    const tables: string[] = []
    retablir = suivreRequetes(tables)
    const res = await lireLien(jeton)
    expect(res.status).toBe(404)
    expectEntetesInvite(res)
    expect(await res.json()).toEqual({ error: 'introuvable' })
    expect(tables).toEqual([])
    expect(baseQr.etat.appelsRpc).toEqual([])
  })

  it('jeton bien formé mais inconnu → 404 introuvable, une lecture, mêmes en-têtes', async () => {
    const res = await lireLien('c'.repeat(64))
    expect(res.status).toBe(404)
    expectEntetesInvite(res)
    expect(await res.json()).toEqual({ error: 'introuvable' })
    expect(baseQr.etat.lectures.filter((l) => l.table === TABLE)).toHaveLength(1)
  })

  it.each(AUTRES_PAGES)('jeton valable lu depuis la page %s → 404 introuvable, aucune donnée ; depuis la page de son cabinet → 200', async (_cas, identifiant) => {
    ajouterAutreCabinet()
    const jeton = await creerLien()
    const res = await lireLien(jeton, identifiant)
    expect(res.status).toBe(404)
    expectEntetesInvite(res)
    expect(await res.json()).toEqual({ error: 'introuvable' })
    expect((await lireLien(jeton)).status).toBe(200)
  })

  it.each(ETATS_FINIS)('lien %s lu depuis la page d’un autre cabinet → 404 introuvable, jamais son statut', async (_cas, poser) => {
    ajouterAutreCabinet()
    const jeton = await creerLien()
    poser()
    const res = await lireLien(jeton, AUTRE_IDENTIFIANT)
    expect(res.status).toBe(404)
    expect(await res.json()).toEqual({ error: 'introuvable' })
  })

  it.each(AUTRES_PAGES)('jeton valable depuis la page %s, et jeton inconnu : même statut, même corps, mêmes lectures en base, dans le même ordre', async (_cas, identifiant) => {
    ajouterAutreCabinet()
    const jeton = await creerLien()
    const ecart = await traceAppel(() => lireLien(jeton, identifiant))
    expect(ecart).toEqual(await traceAppel(() => lireLien('c'.repeat(64), identifiant)))
    expect(ecart).toEqual(await traceAppel(() => lireLien('c'.repeat(64))))
    expect(ecart[0]).toBe(404)
  })

  it.each(['Pas_Valable', 'ab', 'vitfixsignal', 'a'.repeat(41)])('identifiant hors forme ou réservé (%s) → 404 introuvable, aucune requête à la base', async (identifiant) => {
    const jeton = await creerLien()
    const tables: string[] = []
    retablir = suivreRequetes(tables)
    const res = await lireLien(jeton, identifiant)
    expect(res.status).toBe(404)
    expect(await res.json()).toEqual({ error: 'introuvable' })
    expect(tables).toEqual([])
  })

  it.each([
    ['corps non JSON', 'pas du json'],
    ['corps vide', ''],
    ['jeton absent', { identifiant: 'cabinet-exemple' }],
    ['jeton qui n’est pas un texte', { jeton: 12, identifiant: 'cabinet-exemple' }],
    ['jeton de 201 caractères', { jeton: 'a'.repeat(201), identifiant: 'cabinet-exemple' }],
    ['identifiant absent (corps d’avant le 10/12/2026)', { jeton: 'c'.repeat(64) }],
    ['identifiant qui n’est pas un texte', { jeton: 'c'.repeat(64), identifiant: 12 }],
    ['identifiant de 101 caractères', { jeton: 'c'.repeat(64), identifiant: 'a'.repeat(101) }],
    ['clé inconnue', { jeton: 'c'.repeat(64), identifiant: 'cabinet-exemple', autre: 1 }],
    ['liste', ['c'.repeat(64)]],
  ])('%s → 400 invalide, aucune requête à la base, mêmes en-têtes', async (_cas, c) => {
    const tables: string[] = []
    retablir = suivreRequetes(tables)
    const requete = typeof c === 'string' ? new NextRequest(`https://vitfix.io${CHEMIN_LIRE}`, { method: 'POST', body: c }) : requeteQr(CHEMIN_LIRE, 'POST', c)
    const res = await LIRE(requete)
    expect(res.status).toBe(400)
    expectEntetesInvite(res)
    expect((await res.json()).error).toBe('invalide')
    expect(tables).toEqual([])
  })

  it('corps de plus de 1 Kio (annoncé, ou envoyé par morceaux) → 413 trop_lourd, aucune requête à la base', async () => {
    const tables: string[] = []
    retablir = suivreRequetes(tables)
    const annonce = new NextRequest(`https://vitfix.io${CHEMIN_LIRE}`, {
      method: 'POST', headers: { 'content-type': 'application/json', 'content-length': String(4096) }, body: JSON.stringify({ jeton: 'c'.repeat(64) }),
    })
    const { requete } = requeteParMorceaux(CHEMIN_LIRE, JSON.stringify({ jeton: UN_MIO }))
    for (const r of [annonce, requete]) {
      const res = await LIRE(r)
      expect(res.status).toBe(413)
      expectEntetesInvite(res)
      expect(await res.json()).toEqual({ error: 'trop_lourd' })
    }
    expect(tables).toEqual([])
  })

  it('limite de 30 lectures par adresse IP et par 10 minutes ; refus → 429 sans lecture, mêmes en-têtes', async () => {
    const jeton = await creerLien()
    await lireLien(jeton)
    expect(checkRateLimit).toHaveBeenCalledWith('qr_constat_lecture_203.0.113.7', 30, DIX_MINUTES)
    simulQr.refuser = ['qr_constat_lecture_']
    baseQr.etat.lectures = []
    const res = await lireLien(jeton)
    expect(res.status).toBe(429)
    expectEntetesInvite(res)
    expect(baseQr.etat.lectures).toEqual([])
  })

  it('table des liens absente → 404 introuvable, repli journalisé', async () => {
    baseQr.etat.tablesAbsentes = [TABLE]
    baseQr.etat.codeTableAbsente = 'PGRST205'
    const res = await lireLien('c'.repeat(64))
    expect(res.status).toBe(404)
    expect(simulQr.logger.warn.mock.calls.some((c) => String(c[0]).includes('migration du 09/12/2026 absente'))).toBe(true)
  })

  it('autre erreur de la base → 500 serveur, code seul au journal : ni jeton, ni empreinte', async () => {
    const jeton = await creerLien()
    baseQr.etat.erreursPonctuelles[TABLE] = { code: 'XX000', message: `panne simulée ${NOM}` }
    const res = await lireLien(jeton)
    expect(res.status).toBe(500)
    expectEntetesInvite(res)
    expect(await res.json()).toEqual({ error: 'serveur' })
    expect(simulQr.logger.error.mock.calls.some((c) => (c[1] as { code?: string } | undefined)?.code === 'XX000')).toBe(true)
    const texte = texteJournalServeurQr()
    for (const secret of [jeton, await empreinte(jeton), NOM, 'panne simulée']) expect(texte).not.toContain(secret)
  })
})

describe('POST /api/vitfixsignal/constat/liens/reponse : réponse de l’invité (tâche 5)', () => {
  it('réponse → 201 ; une seconde → 409 utilise, la première gardée ; le lien se lit ensuite 410 utilise', async () => {
    const jeton = await creerLien()
    const avant = Date.now()
    const res = await repondre(jeton)
    expect(res.status).toBe(201)
    expectEntetesInvite(res)
    expect(await res.json()).toEqual({ statut: 'ok' })
    expect(ligneLien().reponse).toEqual({ valeurs: VALEURS_B, signature: SIGNATURE })
    expect(Date.parse(String(ligneLien().repondu_le))).toBeGreaterThanOrEqual(avant)

    const seconde = await repondre(jeton, reponseB({ valeurs: { b_nom: 'Autre Personne' } }))
    expect(seconde.status).toBe(409)
    expectEntetesInvite(seconde)
    expect(await seconde.json()).toEqual({ error: 'utilise' })
    expect(ligneLien().reponse).toEqual({ valeurs: VALEURS_B, signature: SIGNATURE })
    expect(baseQr.ecrituresDe(TABLE, 'update')).toHaveLength(1)
    expect((await lireLien(jeton)).status).toBe(410)
  })

  it('réponse portant a_nom (et d’autres clés hors de la partie B) → 201, la ligne garde les seules clés de la partie B', async () => {
    const jeton = await creerLien()
    const valeurs = { ...VALEURS_B, a_nom: 'Autre Nom', s_adr: '1 rue Ailleurs', origin: 'chezmoi', b_inconnue: 'x', c_orig: 'A' }
    expect((await repondre(jeton, reponseB({ valeurs }))).status).toBe(201)
    const gardees = (ligneLien().reponse as { valeurs: Record<string, unknown> }).valeurs
    expect(gardees).toEqual(VALEURS_B)
    expect(Object.keys(gardees)).not.toContain('a_nom')
  })

  it('partie A invitée (résident en partie B) : seules ses clés « a_ » sont gardées', async () => {
    const jeton = await creerLien(corps({ partie: 'A', instantane: { origin: 'chezmoi', me: 'B', b_nom: NOM } }))
    const valeurs = { a_nom: 'Voisin Exemple', a_ass: 'Assureur Fictif', b_nom: 'Autre Nom' }
    expect((await repondre(jeton, reponseB({ valeurs }))).status).toBe(201)
    expect(ligneLien().reponse).toEqual({ valeurs: { a_nom: 'Voisin Exemple', a_ass: 'Assureur Fictif' }, signature: SIGNATURE })
  })

  it('une lecture par l’empreinte, puis une mise à jour conditionnelle de la ligne (reponse et repondu_le seulement)', async () => {
    const jeton = await creerLien()
    baseQr.etat.lectures = []
    const avant = Date.now()
    await repondre(jeton)
    const apres = Date.now()
    const lectures = baseQr.etat.lectures.filter((l) => l.table === TABLE)
    expect(lectures).toHaveLength(1)
    expect(lectures[0].filtres).toEqual([`jeton_empreinte=eq.${await empreinte(jeton)}`])
    const [ecriture] = baseQr.ecrituresDe(TABLE, 'update')
    expect(Object.keys(ecriture.valeurs as Record<string, unknown>).sort((a, b) => a.localeCompare(b))).toEqual(['repondu_le', 'reponse'])
    expect(ecriture.filtres).toEqual(expect.arrayContaining([`id=eq.${String(ligneLien().id)}`, 'repondu_le=is.null', 'annule_le=is.null']))
    const echeance = Date.parse(ecriture.filtres.find((f) => f.startsWith('expire_le=gt.'))?.slice('expire_le=gt.'.length) ?? '')
    expect(echeance).toBeGreaterThanOrEqual(avant)
    expect(echeance).toBeLessThanOrEqual(apres)
  })

  it.each([
    ['répondue (double appui, deux onglets)', 409, 'utilise', () => { Object.assign(ligneLien(), { repondu_le: new Date().toISOString(), reponse: { valeurs: { b_nom: 'Premier' }, signature: SIGNATURE } }) }],
    ['annulée', 410, 'annule', () => { ligneLien().annule_le = new Date().toISOString() }],
    // Une seconde, pas une milliseconde : l'instant « maintenant » de la route est pris avant cette écriture.
    ['expirée', 410, 'expire', () => { ligneLien().expire_le = ilYA(1000) }],
  ])('ligne %s entre la lecture et l’écriture : rien écrit, ligne relue → %s %s', async (_cas, status, statut, poser) => {
    const jeton = await creerLien()
    baseQr.etat.lectures = []
    // Requêtes de la réponse sur la table des liens : lecture (0), mise à jour (1), relecture (2).
    retablir = surLiens((n) => { if (n === 1) poser() })
    const res = await repondre(jeton)
    expect(res.status).toBe(status)
    expect(await res.json()).toEqual({ error: statut })
    expect(ligneLien().reponse).not.toEqual({ valeurs: VALEURS_B, signature: SIGNATURE })
    expect(baseQr.ecrituresDe(TABLE, 'update')).toHaveLength(1)
    expect(baseQr.etat.lectures.filter((l) => l.table === TABLE)).toHaveLength(2)
  })

  it('rien d’écrit alors que la ligne relue est encore valable → 500 serveur, mêmes en-têtes ; journal sans jeton ni réponse', async () => {
    const jeton = await creerLien()
    const id = ligneLien().id
    // La mise à jour (requête 1) ne trouve pas la ligne (identifiant changé le temps de cette requête) ; la relecture (2),
    // par l'empreinte, la trouve toujours valable : ni répondue, ni annulée, ni expirée.
    retablir = surLiens((n) => {
      if (n === 1) ligneLien().id = 'e0000000-0000-4000-8000-000000000099'
      if (n === 2) ligneLien().id = id
    })
    const res = await repondre(jeton)
    expect(res.status).toBe(500)
    expectEntetesInvite(res)
    expect(await res.json()).toEqual({ error: 'serveur' })
    expect(ligneLien().repondu_le ?? null).toBeNull()
    expect(ligneLien().reponse ?? null).toBeNull()
    expect(simulQr.logger.error.mock.calls.some((c) => String(c[0]).includes('rien d’écrit'))).toBe(true)
    const journal = texteJournalServeurQr()
    expect(journal).not.toContain(jeton)
    expect(journal).not.toContain(await empreinte(jeton))
    expect(journal).not.toContain(VALEURS_B.b_nom)
  })

  it('jeton bien formé mais inconnu → 404 introuvable, mêmes en-têtes, rien écrit', async () => {
    const res = await repondre('c'.repeat(64))
    expect(res.status).toBe(404)
    expectEntetesInvite(res)
    expect(await res.json()).toEqual({ error: 'introuvable' })
    expect(baseQr.ecrituresDe(TABLE, 'update')).toEqual([])
  })

  it.each(ETATS_FINIS)('lien %s → statut rendu, rien écrit', async (_cas, poser, statut) => {
    const jeton = await creerLien()
    poser()
    const res = await repondre(jeton)
    expect(res.status).toBe(statut === 'utilise' ? 409 : 410)
    expect(await res.json()).toEqual({ error: statut })
    expect(baseQr.ecrituresDe(TABLE, 'update')).toEqual([])
  })

  it.each(CABINET_INACTIF)('%s → 404 introuvable, rien écrit', async (_cas, poser) => {
    const jeton = await creerLien()
    poser()
    const res = await repondre(jeton)
    expect(res.status).toBe(404)
    expect(await res.json()).toEqual({ error: 'introuvable' })
    expect(baseQr.ecrituresDe(TABLE, 'update')).toEqual([])
  })

  it.each(AUTRES_PAGES)('réponse envoyée depuis la page %s → 404 introuvable, rien écrit ; depuis la page de son cabinet → 201', async (_cas, identifiant) => {
    ajouterAutreCabinet()
    const jeton = await creerLien()
    const res = await repondre(jeton, reponseB(), identifiant)
    expect(res.status).toBe(404)
    expectEntetesInvite(res)
    expect(await res.json()).toEqual({ error: 'introuvable' })
    expect(baseQr.ecrituresDe(TABLE, 'update')).toEqual([])
    expect(ligneLien().reponse ?? null).toBeNull()
    expect((await repondre(jeton)).status).toBe(201)
  })

  it('lien déjà répondu, réponse depuis la page d’un autre cabinet → 404 introuvable, jamais « utilise »', async () => {
    ajouterAutreCabinet()
    const jeton = await creerLien()
    expect((await repondre(jeton)).status).toBe(201)
    const res = await repondre(jeton, reponseB(), AUTRE_IDENTIFIANT)
    expect(res.status).toBe(404)
    expect(await res.json()).toEqual({ error: 'introuvable' })
  })

  it.each(AUTRES_PAGES)('réponse depuis la page %s, et jeton inconnu : même statut, même corps, mêmes lectures en base, dans le même ordre', async (_cas, identifiant) => {
    ajouterAutreCabinet()
    const jeton = await creerLien()
    const ecart = await traceAppel(() => repondre(jeton, reponseB(), identifiant))
    expect(ecart).toEqual(await traceAppel(() => repondre('c'.repeat(64), reponseB(), identifiant)))
    expect(ecart).toEqual(await traceAppel(() => repondre('c'.repeat(64))))
    expect(ecart[0]).toBe(404)
  })

  /** Réponse dont le texte du jsonb gardé fait exactement `taille` octets, écrit ici sans le module testé. */
  function reponseDeTaille(taille: number) {
    // Un PNG entier : l'en-tête et le bloc IHDR d'un vrai PNG (33 octets), un bloc IDAT de remplissage (le contrôle de
    // l'image lit les blocs sans rien décompresser), puis le bloc IEND. Le base64 avance de 4 caractères pour 3 octets :
    // le nom absorbe le reste (0 à 3 caractères).
    const debut = Buffer.from(SIGNATURE.slice('data:image/png;base64,'.length), 'base64').subarray(0, 33)
    const bloc = (nom: string, octets: number) => Buffer.concat([Buffer.from([(octets >>> 24) & 255, (octets >>> 16) & 255, (octets >>> 8) & 255, octets & 255]), Buffer.from(nom, 'latin1'), Buffer.alloc(octets + 4)])
    const png = (triplets: number) => `data:image/png;base64,${Buffer.concat([debut, bloc('IDAT', 3 * triplets), bloc('IEND', 0)]).toString('base64')}`
    const texte = (nom: string, signature: string) => `{"valeurs": {"b_nom": "${nom}"}, "signature": "${signature}"}`
    const reste = taille - Buffer.byteLength(texte('Voisin Exemple', png(0)))
    const nom = `Voisin Exemple${'x'.repeat(reste % 4)}`
    const signature = png(Math.floor(reste / 4))
    expect(Buffer.byteLength(texte(nom, signature))).toBe(taille)
    return { valeurs: { b_nom: nom }, signature }
  }

  it('réponse de 80 001 octets (texte du jsonb) → 413 trop_lourd, rien écrit ; 80 000 octets → 201', async () => {
    const jeton = await creerLien()
    const res = await repondre(jeton, reponseDeTaille(80_001))
    expect(res.status).toBe(413)
    expectEntetesInvite(res)
    expect(await res.json()).toEqual({ error: 'trop_lourd' })
    expect(baseQr.ecrituresDe(TABLE, 'update')).toEqual([])
    expect((await repondre(jeton, reponseDeTaille(80_000))).status).toBe(201)
  })

  it('clés écartées avant la mesure : une réponse lourde de clés hors de la partie B passe', async () => {
    const jeton = await creerLien()
    const horsPartie = Object.fromEntries(Array.from({ length: 45 }, (_, i) => [`x_${i}`, 'x'.repeat(2000)]))
    const res = await repondre(jeton, { valeurs: { b_nom: 'Voisin Exemple', ...horsPartie }, signature: SIGNATURE })
    expect(res.status).toBe(201)
    expect(ligneLien().reponse).toEqual({ valeurs: { b_nom: 'Voisin Exemple' }, signature: SIGNATURE })
  })

  it('taille refusée par la base (23514, contrainte de la réponse) → 413 trop_lourd ; rien de la ligne au journal', async () => {
    const jeton = await creerLien()
    retablir = surLiens((n) => { if (n === 1) baseQr.etat.erreursPonctuelles[TABLE] = violation('signalements_qr_constat_liens_reponse_taille') })
    const res = await repondre(jeton)
    expect(res.status).toBe(413)
    expect(await res.json()).toEqual({ error: 'trop_lourd' })
    expect(texteJournalServeurQr()).not.toMatch(/Résident Exemple|0600000000|Failing row|new row/)
  })

  it('autre contrainte, ou autre erreur de la base → 500 serveur, code seul', async () => {
    const jeton = await creerLien()
    retablir = surLiens((n) => { if (n === 1) baseQr.etat.erreursPonctuelles[TABLE] = violation('signalements_qr_constat_liens_duree') })
    expect((await repondre(jeton)).status).toBe(500)
    retablir()
    retablir = surLiens((n) => { if (n === 0) baseQr.etat.erreursPonctuelles[TABLE] = { code: 'XX000', message: 'panne simulée' } })
    const res = await repondre(jeton)
    expect(res.status).toBe(500)
    expect(await res.json()).toEqual({ error: 'serveur' })
    expect(simulQr.logger.error.mock.calls.some((c) => (c[1] as { code?: string } | undefined)?.code === 'XX000')).toBe(true)
  })

  it('journal : ni jeton, ni empreinte, ni réponse, ni nom, ni signature', async () => {
    const jeton = await creerLien()
    retablir = surLiens((n) => { if (n === 1) baseQr.etat.erreursPonctuelles[TABLE] = violation('signalements_qr_constat_liens_reponse_taille') })
    await repondre(jeton)
    retablir()
    retablir = null
    await repondre(jeton)
    await repondre(jeton)
    const texte = texteJournalServeurQr()
    for (const secret of [jeton, await empreinte(jeton), NOM, 'Voisin Exemple', '0611111111', SIGNATURE.slice(-24)]) expect(texte).not.toContain(secret)
  })

  it.each(['xyz', 'A'.repeat(64), 'a'.repeat(200)])('jeton hors forme (%s) → 404 introuvable, aucune requête à la base', async (jeton) => {
    const tables: string[] = []
    retablir = suivreRequetes(tables)
    const res = await repondre(jeton)
    expect(res.status).toBe(404)
    expectEntetesInvite(res)
    expect(await res.json()).toEqual({ error: 'introuvable' })
    expect(tables).toEqual([])
  })

  it('limite de 5 réponses par adresse IP et par 10 minutes ; refus → 429 sans lecture', async () => {
    const jeton = await creerLien()
    await repondre(jeton)
    expect(checkRateLimit).toHaveBeenCalledWith('qr_constat_reponse_203.0.113.7', 5, DIX_MINUTES)
    simulQr.refuser = ['qr_constat_reponse_']
    baseQr.etat.lectures = []
    const res = await repondre(jeton)
    expect(res.status).toBe(429)
    expectEntetesInvite(res)
    expect(baseQr.etat.lectures).toEqual([])
  })

  it.each([
    ['corps non JSON', () => 'pas du json'],
    ['signature absente', (jeton: string) => ({ jeton, identifiant: IDENTIFIANT, reponse: { valeurs: VALEURS_B } })],
    ['signature JPEG', (jeton: string) => ({ jeton, identifiant: IDENTIFIANT, reponse: reponseB({ signature: 'data:image/jpeg;base64,AAAA' }) })],
    ['faux PNG : un autre contenu sous l’étiquette « image/png » (B4)', (jeton: string) => ({ jeton, identifiant: IDENTIFIANT, reponse: reponseB({ signature: `data:image/png;base64,${Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>x</script></svg>').toString('base64')}` }) })],
    ['PNG plus grand que la zone de signature (B4)', (jeton: string) => ({ jeton, identifiant: IDENTIFIANT, reponse: reponseB({ signature: PNG_TROP_GRAND }) })],
    ['signature dans les réponses', (jeton: string) => ({ jeton, identifiant: IDENTIFIANT, reponse: reponseB({ valeurs: { ...VALEURS_B, b_sig: SIGNATURE } }) })],
    ['clé inconnue dans la réponse', (jeton: string) => ({ jeton, identifiant: IDENTIFIANT, reponse: reponseB({ partie: 'B' }) })],
    ['clé inconnue à côté du jeton', (jeton: string) => ({ jeton, identifiant: IDENTIFIANT, reponse: reponseB(), partie: 'B' })],
    ['jeton absent (réponse seule, comme avant le 10/12/2026)', () => reponseB()],
    ['réponse absente', (jeton: string) => ({ jeton, identifiant: IDENTIFIANT })],
    ['identifiant absent (corps d’avant le 10/12/2026)', (jeton: string) => ({ jeton, reponse: reponseB() })],
    ['identifiant qui n’est pas un texte', (jeton: string) => ({ jeton, identifiant: ['cabinet-exemple'], reponse: reponseB() })],
    ['jeton qui n’est pas un texte', () => ({ jeton: 12, identifiant: IDENTIFIANT, reponse: reponseB() })],
    ['jeton de 201 caractères', () => ({ jeton: 'a'.repeat(201), identifiant: IDENTIFIANT, reponse: reponseB() })],
  ])('%s → 400 invalide, rien lu ni écrit', async (_cas, fabriquer) => {
    const jeton = await creerLien()
    baseQr.etat.lectures = []
    const c = fabriquer(jeton)
    const requete = typeof c === 'string' ? new NextRequest(`https://vitfix.io${CHEMIN_REPONDRE}`, { method: 'POST', body: c }) : requeteQr(CHEMIN_REPONDRE, 'POST', c)
    const res = await REPONDRE(requete)
    expect(res.status).toBe(400)
    expectEntetesInvite(res)
    expect((await res.json()).error).toBe('invalide')
    expect(baseQr.etat.lectures).toEqual([])
    expect(baseQr.ecrituresDe(TABLE, 'update')).toEqual([])
  })

  it('corps annoncé trop lourd → 413 trop_lourd sans lecture', async () => {
    const jeton = await creerLien()
    baseQr.etat.lectures = []
    const requete = new NextRequest(`https://vitfix.io${CHEMIN_REPONDRE}`, {
      method: 'POST', headers: { 'content-type': 'application/json', 'content-length': String(200 * 1024) }, body: JSON.stringify({ jeton, reponse: reponseB() }),
    })
    const res = await REPONDRE(requete)
    expect(res.status).toBe(413)
    expectEntetesInvite(res)
    expect(await res.json()).toEqual({ error: 'trop_lourd' })
    expect(baseQr.etat.lectures).toEqual([])
  })

  it('corps envoyé par morceaux, sans Content-Length, au-delà de 96 Kio → 413 trop_lourd sans lecture en base ; lecture arrêtée', async () => {
    const jeton = await creerLien()
    baseQr.etat.lectures = []
    const texte = JSON.stringify({ jeton, reponse: reponseB({ valeurs: { ...VALEURS_B, b_obs: UN_MIO } }) })
    const { requete, morceauxTires } = requeteParMorceaux(CHEMIN_REPONDRE, texte)
    const res = await REPONDRE(requete)
    expect(res.status).toBe(413)
    expectEntetesInvite(res)
    expect(await res.json()).toEqual({ error: 'trop_lourd' })
    expect(baseQr.etat.lectures).toEqual([])
    expect(baseQr.ecrituresDe(TABLE, 'update')).toEqual([])
    // 64 morceaux de 16 Kio envoyés : la lecture s'arrête au septième (96 Kio dépassés), à un morceau d'avance près.
    expect(morceauxTires()).toBeLessThanOrEqual(9)
  })

  it('réponse valable envoyée par morceaux, sans Content-Length → 201, réponse gardée', async () => {
    const jeton = await creerLien()
    const { requete } = requeteParMorceaux(CHEMIN_REPONDRE, JSON.stringify({ jeton, identifiant: IDENTIFIANT, reponse: reponseB() }))
    const res = await REPONDRE(requete)
    expect(res.status).toBe(201)
    expectEntetesInvite(res)
    expect(ligneLien().reponse).toEqual({ valeurs: VALEURS_B, signature: SIGNATURE })
  })
})

// ── Tâche 6 : suivi du lien par le résident ──────────────────────────────────

const CHEMIN_SUIVI = '/api/vitfixsignal/constat/suivi'
/** Identifiant de lien qu'aucune ligne ne porte (les lignes simulées reçoivent d0000000-…). */
const ID_INCONNU = 'e6000000-0000-4000-8000-000000000001'
const CLE_FICTIVE = 'b'.repeat(64)
type LienRenduQr = { id: string; jeton: string; suivi: string }
type CibleSuiviQr = Pick<LienRenduQr, 'id' | 'suivi'>
const suivreLien = (lien: CibleSuiviQr, action: string) => SUIVRE(requeteQr(CHEMIN_SUIVI, 'POST', { id: lien.id, suivi: lien.suivi, action }))
/** Statut et corps d'un suivi ; toute réponse de la route porte private, no-store. */
async function suiviRendu(lien: CibleSuiviQr, action: string): Promise<{ status: number; corps: unknown }> {
  const res = await suivreLien(lien, action)
  expect(res.headers.get('Cache-Control')).toBe('private, no-store')
  return { status: res.status, corps: await res.json() }
}
const REPONSE_GARDEE = { valeurs: VALEURS_B, signature: SIGNATURE }
/** Lien du voisin créé, puis la réponse de l'invité reçue. */
async function lienRepondu(): Promise<LienRenduQr> {
  const lien = await creerLienRendu()
  expect((await repondre(lien.jeton)).status).toBe(201)
  return lien
}
const lecturesLiens = () => baseQr.etat.lectures.filter((l) => l.table === TABLE)
/** Filtres d'une mise à jour, sans ordre. */
const filtresTries = (filtres: readonly string[]) => [...filtres].sort((a, b) => a.localeCompare(b))
const PANNE_BASE = { code: 'XX000', message: `panne simulée ${NOM}` }
const aJournaliseLeCode = (code: string) => simulQr.logger.error.mock.calls.some((c) => (c[1] as { code?: string } | undefined)?.code === code)

describe('POST /api/vitfixsignal/constat/suivi : lecture par le résident (tâche 6)', () => {
  it('avant la réponse de l’invité → 200 { etat: en_attente }, sans réponse ; private, no-store', async () => {
    const lien = await creerLienRendu()
    expect(await suiviRendu(lien, 'lire')).toEqual({ status: 200, corps: { etat: 'en_attente' } })
  })

  it('après la réponse de l’invité → 200 { etat: repondu, reponse } : ses réponses et sa signature, rien d’autre', async () => {
    const lien = await lienRepondu()
    const res = await suivreLien(lien, 'lire')
    expect(res.status).toBe(200)
    const texte = await res.text()
    expect(JSON.parse(texte)).toEqual({ etat: 'repondu', reponse: REPONSE_GARDEE })
    for (const interne of [String(ligneLien().jeton_empreinte), String(ligneLien().suivi_empreinte), SIG, COPRO, NOM]) expect(texte).not.toContain(interne)
  })

  it('une seule lecture de la table des liens, par l’identifiant : ni la clé ni son empreinte ne partent à la base ; rien écrit', async () => {
    const lien = await lienRepondu()
    // Ce que la création et la réponse de l'invité ont lu et écrit est oublié : seul le suivi compte ici.
    baseQr.etat.lectures = []
    baseQr.etat.ecritures = []
    await suivreLien(lien, 'lire')
    expect(lecturesLiens()).toHaveLength(1)
    expect(lecturesLiens()[0].filtres).toEqual([`id=eq.${lien.id}`])
    const requetes = JSON.stringify(baseQr.etat.lectures)
    expect(requetes).not.toContain(lien.suivi)
    expect(requetes).not.toContain(await empreinte(lien.suivi))
    expect(baseQr.etat.ecritures).toEqual([])
  })

  it.each([
    ['annulé, après une réponse, expiré', 'annule', () => ({ annule_le: ilYA(1000), repondu_le: ilYA(2000), reponse: REPONSE_GARDEE, expire_le: ilYA(500) })],
    ['annulé et repris', 'annule', () => ({ annule_le: ilYA(1000), repondu_le: ilYA(3000), repris_le: ilYA(2000), reponse: null })],
    ['repris, puis expiré', 'repris', () => ({ repondu_le: ilYA(2000), repris_le: ilYA(1000), reponse: null, expire_le: ilYA(500) })],
    ['expiré après une réponse', 'expire', () => ({ repondu_le: ilYA(2000), reponse: REPONSE_GARDEE, expire_le: ilYA(500) })],
    ['expiré sans réponse', 'expire', () => ({ expire_le: ilYA(500) })],
  ])('lien %s → 200 { etat: %s }, sans réponse (annule > repris > expire > repondu > en_attente)', async (_cas, attendu, poser) => {
    const lien = await creerLienRendu()
    Object.assign(ligneLien(), poser())
    expect(await suiviRendu(lien, 'lire')).toEqual({ status: 200, corps: { etat: attendu } })
  })

  it.each([
    ['mauvaise clé', (lien: LienRenduQr) => ({ id: lien.id, suivi: 'c'.repeat(64) })],
    ['jeton de l’invité à la place de la clé', (lien: LienRenduQr) => ({ id: lien.id, suivi: lien.jeton })],
    ['identifiant inconnu, bonne clé', (lien: LienRenduQr) => ({ id: ID_INCONNU, suivi: lien.suivi })],
  ])('%s → 404 { etat: introuvable }, la même réponse pour chaque action ; rien écrit', async (_cas, cible) => {
    const lien = await lienRepondu()
    const avant = structuredClone(ligneLien())
    for (const action of ['lire', 'reprise', 'annuler']) {
      expect(await suiviRendu(cible(lien), action)).toEqual({ status: 404, corps: { etat: 'introuvable' } })
    }
    expect(baseQr.ecrituresDe(TABLE, 'update')).toHaveLength(1) // la réponse de l'invité, seule
    expect(ligneLien()).toEqual(avant)
  })

  it('limite de 60 suivis par adresse IP et par 10 minutes ; refus → 429 sans lecture, private, no-store', async () => {
    const lien = await creerLienRendu()
    await suivreLien(lien, 'lire')
    expect(checkRateLimit).toHaveBeenCalledWith('qr_constat_suivi_203.0.113.7', 60, DIX_MINUTES)
    simulQr.refuser = ['qr_constat_suivi_']
    baseQr.etat.lectures = []
    const res = await suivreLien(lien, 'lire')
    expect(res.status).toBe(429)
    expect(res.headers.get('Cache-Control')).toBe('private, no-store')
    expect(baseQr.etat.lectures).toEqual([])
  })

  it.each([
    ['corps non JSON', 'pas du json'],
    ['action inconnue', { id: ID_INCONNU, suivi: CLE_FICTIVE, action: 'supprimer' }],
    ['action absente', { id: ID_INCONNU, suivi: CLE_FICTIVE }],
    ['identifiant hors forme', { id: 'lien-1', suivi: CLE_FICTIVE, action: 'lire' }],
    ['clé en majuscules', { id: ID_INCONNU, suivi: 'B'.repeat(64), action: 'lire' }],
    ['clé trop courte', { id: ID_INCONNU, suivi: 'b'.repeat(63), action: 'lire' }],
    ['clé inconnue du corps', { id: ID_INCONNU, suivi: CLE_FICTIVE, action: 'lire', jeton: 'c'.repeat(64) }],
  ])('%s → 400 invalide, rien lu ni écrit, private, no-store', async (_cas, c) => {
    const requete = typeof c === 'string'
      ? new NextRequest(`https://vitfix.io${CHEMIN_SUIVI}`, { method: 'POST', body: c })
      : requeteQr(CHEMIN_SUIVI, 'POST', c)
    const res = await SUIVRE(requete)
    expect(res.status).toBe(400)
    expect(res.headers.get('Cache-Control')).toBe('private, no-store')
    expect((await res.json()).error).toBe('invalide')
    expect(baseQr.etat.lectures).toEqual([])
    expect(baseQr.etat.ecritures).toEqual([])
  })

  it('corps de plus de 2 Kio, annoncé ou envoyé par morceaux → 413 trop_lourd sans lecture, private, no-store', async () => {
    const annonce = new NextRequest(`https://vitfix.io${CHEMIN_SUIVI}`, {
      method: 'POST', headers: { 'content-type': 'application/json', 'content-length': String(2 * 1024 + 1) },
      body: JSON.stringify({ id: ID_INCONNU, suivi: CLE_FICTIVE, action: 'lire' }),
    })
    const parMorceaux = requeteParMorceaux(CHEMIN_SUIVI, JSON.stringify({ id: ID_INCONNU, suivi: CLE_FICTIVE, action: 'lire', x: UN_MIO }))
    for (const requete of [annonce, parMorceaux.requete]) {
      const res = await SUIVRE(requete)
      expect(res.status).toBe(413)
      expect(res.headers.get('Cache-Control')).toBe('private, no-store')
      expect(await res.json()).toEqual({ error: 'trop_lourd' })
    }
    expect(parMorceaux.morceauxTires()).toBeLessThanOrEqual(2)
    expect(baseQr.etat.lectures).toEqual([])
  })

  it('table des liens absente → 404 introuvable, repli journalisé une fois', async () => {
    baseQr.etat.tablesAbsentes = [TABLE]
    baseQr.etat.codeTableAbsente = 'PGRST205'
    for (let i = 0; i < 2; i++) {
      expect(await suiviRendu({ id: ID_INCONNU, suivi: CLE_FICTIVE }, 'lire')).toEqual({ status: 404, corps: { etat: 'introuvable' } })
    }
    const replis = simulQr.logger.warn.mock.calls.map((c) => String(c[0])).filter((m) => m.includes('migration du 09/12/2026 absente'))
    expect(replis).toHaveLength(1)
    expect(simulQr.logger.error).not.toHaveBeenCalled()
  })

  it('erreur de la base à la lecture → 500 serveur, code seul au journal : ni clé, ni empreinte, ni message', async () => {
    const lien = await lienRepondu()
    baseQr.etat.erreursPonctuelles[TABLE] = PANNE_BASE
    expect(await suiviRendu(lien, 'lire')).toEqual({ status: 500, corps: { error: 'serveur' } })
    expect(aJournaliseLeCode('XX000')).toBe(true)
    const texte = texteJournalServeurQr()
    for (const secret of [lien.suivi, await empreinte(lien.suivi), NOM, 'panne simulée']) expect(texte).not.toContain(secret)
  })

  it('réponse gardée illisible (sans signature) → 500 serveur, rien de la ligne au journal', async () => {
    const lien = await lienRepondu()
    ligneLien().reponse = { valeurs: VALEURS_B }
    expect(await suiviRendu(lien, 'lire')).toEqual({ status: 500, corps: { error: 'serveur' } })
    expect(texteJournalServeurQr()).not.toContain(VALEURS_B.b_nom)
  })
})

describe('POST /api/vitfixsignal/constat/suivi : reprise de la réponse (tâche 6)', () => {
  it('reprise → 200 { etat: repris } ; reponse nulle et instantané vidé en base, repris_le posé ; lire rend ensuite repris, sans réponse ; l’invité lit 410 utilise', async () => {
    const lien = await lienRepondu()
    const avant = Date.now()
    expect(ligneLien().instantane).not.toEqual({})
    expect(await suiviRendu(lien, 'reprise')).toEqual({ status: 200, corps: { etat: 'repris' } })
    expect(ligneLien().reponse).toBeNull()
    // Minimisation (vague de correction du lot 1) : la ligne reste jusqu'à son expiration, sans les réponses du résident.
    expect(ligneLien().instantane).toEqual({})
    // Ni son nom (tour 2 du lot 1).
    expect(ligneLien().createur_nom).toBe('')
    expect(Date.parse(String(ligneLien().repris_le))).toBeGreaterThanOrEqual(avant)
    expect(await suiviRendu(lien, 'lire')).toEqual({ status: 200, corps: { etat: 'repris' } })
    const invite = await lireLien(lien.jeton)
    expect(invite.status).toBe(410)
    expect(await invite.json()).toEqual({ error: 'utilise' })
  })

  it('une lecture par l’identifiant, puis une mise à jour conditionnelle : repris_le et reponse ; répondu, ni repris, ni annulé, pas expiré', async () => {
    const lien = await lienRepondu()
    baseQr.etat.lectures = []
    const avant = Date.now()
    await suivreLien(lien, 'reprise')
    const apres = Date.now()
    expect(lecturesLiens()).toHaveLength(1)
    expect(lecturesLiens()[0].filtres).toEqual([`id=eq.${lien.id}`])
    const [, ecriture] = baseQr.ecrituresDe(TABLE, 'update') // la première : la réponse de l'invité
    expect(ecriture.valeurs).toEqual({ repris_le: expect.any(String), reponse: null, instantane: {}, createur_nom: '' })
    const echeance = ecriture.filtres.find((f) => f.startsWith('expire_le=gt.')) ?? ''
    expect(filtresTries(ecriture.filtres)).toEqual(filtresTries([
      `id=eq.${lien.id}`, 'repondu_le=not.is.null', 'repris_le=is.null', 'annule_le=is.null', echeance,
    ]))
    const instant = Date.parse(echeance.slice('expire_le=gt.'.length))
    expect(instant).toBeGreaterThanOrEqual(avant)
    expect(instant).toBeLessThanOrEqual(apres)
  })

  it.each([
    ['avant toute réponse', 'en_attente', () => ({})],
    ['déjà repris', 'repris', () => ({ repondu_le: ilYA(2000), repris_le: ilYA(1000), reponse: null })],
    ['annulé', 'annule', () => ({ annule_le: ilYA(1000) })],
    ['expiré après une réponse (gardée jusqu’à la purge)', 'expire', () => ({ repondu_le: ilYA(2000), reponse: REPONSE_GARDEE, expire_le: ilYA(500) })],
  ])('reprise d’un lien %s → rien écrit, ligne relue : 200 { etat: %s }', async (_cas, attendu, poser) => {
    const lien = await creerLienRendu()
    Object.assign(ligneLien(), poser())
    const avant = structuredClone(ligneLien())
    baseQr.etat.lectures = []
    expect(await suiviRendu(lien, 'reprise')).toEqual({ status: 200, corps: { etat: attendu } })
    expect(ligneLien()).toEqual(avant)
    expect(lecturesLiens()).toHaveLength(2)
  })

  it('annulation entre la lecture et l’écriture : rien écrit par la reprise, ligne relue → 200 { etat: annule }', async () => {
    const lien = await lienRepondu()
    // Requêtes du suivi sur la table des liens : lecture (0), mise à jour (1), relecture (2).
    retablir = surLiens((n) => { if (n === 1) Object.assign(ligneLien(), { annule_le: new Date().toISOString(), reponse: null }) })
    expect(await suiviRendu(lien, 'reprise')).toEqual({ status: 200, corps: { etat: 'annule' } })
    expect(ligneLien().repris_le ?? null).toBeNull()
  })

  it('erreur de la base à l’écriture → 500 serveur, code seul ; la réponse reste', async () => {
    const lien = await lienRepondu()
    retablir = surLiens((n) => { if (n === 1) baseQr.etat.erreursPonctuelles[TABLE] = PANNE_BASE })
    expect(await suiviRendu(lien, 'reprise')).toEqual({ status: 500, corps: { error: 'serveur' } })
    expect(ligneLien().reponse).toEqual(REPONSE_GARDEE)
    expect(aJournaliseLeCode('XX000')).toBe(true)
    expect(texteJournalServeurQr()).not.toContain('panne simulée')
  })
})

describe('POST /api/vitfixsignal/constat/suivi : annulation du lien (tâche 6)', () => {
  it('annuler → 200 { etat: annule } ; annule_le posé ; l’invité lit ensuite 410 annule et ne peut plus répondre', async () => {
    const lien = await creerLienRendu()
    const avant = Date.now()
    expect(await suiviRendu(lien, 'annuler')).toEqual({ status: 200, corps: { etat: 'annule' } })
    expect(Date.parse(String(ligneLien().annule_le))).toBeGreaterThanOrEqual(avant)
    const invite = await lireLien(lien.jeton)
    expect(invite.status).toBe(410)
    expect(await invite.json()).toEqual({ error: 'annule' })
    expect((await repondre(lien.jeton)).status).toBe(410)
    expect(await suiviRendu(lien, 'lire')).toEqual({ status: 200, corps: { etat: 'annule' } })
  })

  it('annuler après la réponse de l’invité : la réponse effacée et l’instantané vidé (minimisation) ; lire rend annule, sans réponse', async () => {
    const lien = await lienRepondu()
    expect(await suiviRendu(lien, 'annuler')).toEqual({ status: 200, corps: { etat: 'annule' } })
    expect(ligneLien().reponse).toBeNull()
    expect(ligneLien().instantane).toEqual({})
    expect(ligneLien().createur_nom).toBe('')
    expect(await suiviRendu(lien, 'lire')).toEqual({ status: 200, corps: { etat: 'annule' } })
  })

  it('annuler avant toute réponse : l’instantané vidé aussi ; la ligne reste, datée, jusqu’à son expiration', async () => {
    const lien = await creerLienRendu()
    expect(await suiviRendu(lien, 'annuler')).toEqual({ status: 200, corps: { etat: 'annule' } })
    expect(lignes()).toHaveLength(1)
    expect(ligneLien()).toMatchObject({ id: lien.id, reponse: null, createur_nom: '' })
    expect(ligneLien().instantane).toEqual({})
  })

  // La ligne annulée reste comptée (la purge ne supprime plus que les liens expirés) : annuler ne rend pas un lien.
  it('annuler ne rend ni un lien ni l’invitation au signalement : trois liens dont un annulé → 409 trop_de_liens', async () => {
    const premier = await creerLienRendu()
    await creerLienRendu()
    await creerLienRendu()
    expect((await suiviRendu(premier, 'annuler')).corps).toEqual({ etat: 'annule' })
    const res = await creer()
    expect(res.status).toBe(409)
    expect(await res.json()).toEqual({ error: 'trop_de_liens' })
  })

  it('invitation du syndic annulée : une nouvelle invitation du même signalement → 409 syndic_deja_invite', async () => {
    const invitation = corps({ role: 'syndic', instantane: { ...INSTANTANE, origin: 'communes' } })
    const lien = await creerLienRendu(invitation)
    expect((await suiviRendu(lien, 'annuler')).corps).toEqual({ etat: 'annule' })
    const res = await creer(invitation)
    expect(res.status).toBe(409)
    expect(await res.json()).toEqual({ error: 'syndic_deja_invite' })
  })

  it('une mise à jour conditionnelle : annule_le et reponse ; ni annulé, ni repris', async () => {
    const lien = await creerLienRendu()
    await suivreLien(lien, 'annuler')
    const [ecriture] = baseQr.ecrituresDe(TABLE, 'update')
    expect(ecriture.valeurs).toEqual({ annule_le: expect.any(String), reponse: null, instantane: {}, createur_nom: '' })
    expect(filtresTries(ecriture.filtres)).toEqual(filtresTries([`id=eq.${lien.id}`, 'annule_le=is.null', 'repris_le=is.null']))
  })

  it.each([
    ['déjà annulé', 'annule', () => ({ annule_le: ilYA(1000) })],
    ['repris par le résident', 'repris', () => ({ repondu_le: ilYA(2000), repris_le: ilYA(1000), reponse: null })],
  ])('annuler un lien %s → rien écrit, ligne relue : 200 { etat: %s }', async (_cas, attendu, poser) => {
    const lien = await creerLienRendu()
    Object.assign(ligneLien(), poser())
    const avant = structuredClone(ligneLien())
    expect(await suiviRendu(lien, 'annuler')).toEqual({ status: 200, corps: { etat: attendu } })
    expect(ligneLien()).toEqual(avant)
  })

  it('ligne purgée entre la lecture et l’écriture → 404 { etat: introuvable }', async () => {
    const lien = await creerLienRendu()
    retablir = surLiens((n) => { if (n === 1) lignes().splice(0) })
    expect(await suiviRendu(lien, 'annuler')).toEqual({ status: 404, corps: { etat: 'introuvable' } })
  })

  it('journal : ni clé de suivi, ni son empreinte, ni jeton, ni réponse, quelle que soit l’action', async () => {
    const lien = await lienRepondu()
    retablir = surLiens((n) => { if (n === 0) baseQr.etat.erreursPonctuelles[TABLE] = PANNE_BASE })
    for (const action of ['lire', 'reprise', 'annuler']) await suivreLien(lien, action)
    const texte = texteJournalServeurQr()
    for (const secret of [lien.suivi, await empreinte(lien.suivi), lien.jeton, VALEURS_B.b_nom, SIGNATURE.slice(-24)]) expect(texte).not.toContain(secret)
  })
})

describe('saisie : caractères invisibles retirés (vague de correction du lot 1)', () => {
  const INVISIBLE = /[\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff\u00ad\u3164]/

  it('nom du résident : invisibles retirés avant d’être gardé, puis montré à l’invité', async () => {
    const jeton = await creerLien(corps({ createurNom: '\u202eRési\u200bdent Exemple\ufeff' }))
    expect(ligneLien().createur_nom).toBe('Résident Exemple')
    expect((await (await lireLien(jeton)).json()).createurNom).toBe('Résident Exemple')
  })

  it('nom fait de ces seuls caractères → 400 invalide, rien lu ni écrit', async () => {
    baseQr.etat.lectures = []
    const res = await creer(corps({ createurNom: ' \u200b\u202e\ufeff ' }))
    expect(res.status).toBe(400)
    expect((await res.json()).error).toBe('invalide')
    expect(baseQr.etat.lectures).toEqual([])
    expect(lignes()).toEqual([])
  })

  // Le nom est montré à l'invité et écrit dans l'e-mail au syndic : il ne doit pas y porter un lien (tour 2 du lot 1).
  it.each([
    ['« :// »', 'Voir https://exemple.test'],
    ['« www. »', 'Résident www.exemple.test'],
    ['« WWW. » en capitales', 'Résident WWW.EXEMPLE.TEST'],
    ['« www. » coupé par un caractère invisible', `Résident w${String.fromCodePoint(0x200b)}ww.exemple.test`],
  ])('nom du résident qui porte une adresse web (%s) → 400 invalide sur le champ, rien lu ni écrit', async (_cas, createurNom) => {
    baseQr.etat.lectures = []
    const res = await creer(corps({ createurNom }))
    expect(res.status).toBe(400)
    const rendu = await res.json()
    expect(rendu.error).toBe('invalide')
    expect(rendu.details).toMatch(/^createurNom: /)
    expect(baseQr.etat.lectures).toEqual([])
    expect(lignes()).toEqual([])
  })

  it('longueur comptée après le retrait : 120 caractères visibles et des invisibles → 201 ; 121 visibles → 400', async () => {
    expect((await creer(corps({ createurNom: `${'n'.repeat(60)}\u200b${'n'.repeat(60)}\u202e` }))).status).toBe(201)
    expect(ligneLien().createur_nom).toBe('n'.repeat(120))
    expect((await creer(corps({ createurNom: 'n'.repeat(121) }))).status).toBe(400)
  })

  it('réponses du résident (instantané) : textes et choix sans invisibles en base et chez l’invité', async () => {
    const jeton = await creerLien(corps({
      instantane: { ...INSTANTANE, s_adr: '12 rue\u202e Fictive\u200b', n_infil_t: ['toi\u200bture', 'facade\u2066'] },
    }))
    const garde = ligneLien().instantane as Record<string, unknown>
    expect(garde.s_adr).toBe('12 rue Fictive')
    expect(garde.n_infil_t).toEqual(['toiture', 'facade'])
    expect(JSON.stringify(garde)).not.toMatch(INVISIBLE)
    expect(JSON.stringify(await (await lireLien(jeton)).json())).not.toMatch(INVISIBLE)
  })

  it('réponse de l’invité : textes sans invisibles en base, puis chez le résident ; la signature n’est pas touchée', async () => {
    const lien = await creerLienRendu()
    expect((await repondre(lien.jeton, reponseB({ valeurs: { ...VALEURS_B, b_nom: 'Voi\u202esin\u200b Exemple' } }))).status).toBe(201)
    const garde = ligneLien().reponse as { valeurs: Record<string, unknown>; signature: string }
    expect(garde.valeurs.b_nom).toBe('Voisin Exemple')
    expect(garde.signature).toBe(SIGNATURE)
    const suivi = await (await suivreLien(lien, 'lire')).json()
    expect(suivi.reponse.valeurs.b_nom).toBe('Voisin Exemple')
  })

  it('invitation du syndic : le nom écrit dans l’e-mail est sans invisibles, et présenté comme déclaré par la personne qui invite', async () => {
    const res = await creer(corps({ role: 'syndic', createurNom: 'Rési\u202edent\u200b Exemple', instantane: { ...INSTANTANE, origin: 'communes' } }))
    expect(res.status).toBe(201)
    const [message] = messagesEnvoyesQr()
    expect(message.html).not.toMatch(INVISIBLE)
    expect(message.html).toContain('Nom déclaré par cette personne')
    expect(message.html).toContain('Résident Exemple')
  })
})

describe('preuve d’un signalement annulé (vague de correction du lot 1)', () => {
  const signalement = () => baseQr.table('signalements_qr')[0]

  it('signalement au statut « annulee » → 403 preuve_invalide, rien écrit, aucun plafond entamé', async () => {
    signalement().statut = 'annulee'
    const res = await creer()
    expect(res.status).toBe(403)
    expect(await res.json()).toEqual({ error: 'preuve_invalide' })
    expect(lignes()).toEqual([])
    expect(baseQr.etat.lectures.filter((l) => l.table === TABLE)).toEqual([])
    expect(simulQr.limites).toEqual(['qr_constat_lien_203.0.113.7'])
  })

  it.each(['en_attente', 'acceptee', 'en_cours', 'terminee'])('signalement au statut « %s » → 201', async (statut) => {
    signalement().statut = statut
    expect((await creer()).status).toBe(201)
  })

  it('le statut est lu avec le signalement, en une requête', async () => {
    baseQr.etat.lectures = []
    await creer()
    const lectures = baseQr.etat.lectures.filter((l) => l.table === 'signalements_qr')
    expect(lectures).toHaveLength(1)
    expect(lectures[0].colonnes).toBe('id, copropriete_id, statut')
  })

  it('le résident garde le suivi d’un lien créé avant l’annulation du signalement', async () => {
    const lien = await creerLienRendu()
    signalement().statut = 'annulee'
    expect(await suiviRendu(lien, 'lire')).toEqual({ status: 200, corps: { etat: 'en_attente' } })
  })
})

describe('POST …/constat/liens : aucune réponse en cache, erreurs comprises (vague de correction du lot 1)', () => {
  const PRIVE = 'private, no-store'
  const CAS: ReadonlyArray<readonly [string, number, () => Promise<Response>]> = [
    ['création', 201, () => creer()],
    ['corps invalide', 400, () => creer({ preuve })],
    ['rôle refusé', 400, () => creer(corps({ role: 'syndic' }))],
    ['preuve invalide', 403, () => creer(corps({ preuve: 'x' }))],
    ['lien éteint au cabinet', 403, () => { cabinet().constat_dde_lien_active_le = null; return creer() }],
    ['trois liens déjà créés', 409, () => { baseQr.table(TABLE).push(lienExistant(SIG, 1), lienExistant(SIG, 2), lienExistant(SIG, 3)); return creer() }],
    ['corps trop lourd', 413, () => POST(new NextRequest('https://vitfix.io/api/vitfixsignal/constat/liens', {
      method: 'POST', headers: { 'content-length': String(65 * 1024) }, body: '{}',
    }))],
    ['limite par adresse IP', 429, () => { simulQr.refuser = ['qr_constat_lien_']; return creer() }],
    ['plafond global', 429, () => { simulQr.refuser = ['qr_constat_liens_global']; return creer() }],
    ['base en panne', 500, () => { baseQr.etat.erreursPonctuelles.signalements_qr = { code: 'XX000', message: 'panne simulée' }; return creer() }],
  ]

  it.each(CAS)('%s (%i) : Cache-Control private, no-store', async (_cas, statut, appeler) => {
    const res = await appeler()
    expect(res.status).toBe(statut)
    expect(res.headers.get('Cache-Control')).toBe(PRIVE)
  })

  it('exception inattendue → 500, private, no-store', async () => {
    vi.mocked(checkRateLimit).mockRejectedValueOnce(new Error('limiteur en panne'))
    const res = await creer()
    expect(res.status).toBe(500)
    expect(res.headers.get('Cache-Control')).toBe(PRIVE)
  })
})

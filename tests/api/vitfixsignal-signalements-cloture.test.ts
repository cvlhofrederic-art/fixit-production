// tests/api/vitfixsignal-signalements-cloture.test.ts
//
// Clôture d'un signalement (décision du 07/12/2026) — PATCH /api/vitfixsignal/signalements/[id] vers « terminee » ou
// « annulee », et GET /api/vitfixsignal/signalements/[id]/rattaches :
//   - e-mail au déclarant si le gestionnaire le demande (prevenirDeclarant), un texte par statut, commentaire échappé ;
//   - « terminee » : signalements rattachés (signalement_lie_id) encore ouverts clôturés avec lui, chacun sa ligne de
//     journal ; déjà clos ou sans lien : intouchés. « annulee » n'emporte aucun rattaché ;
//   - UN e-mail par adresse et par clôture (adresses identiques à la casse et aux espaces près ; une variante « + »
//     est une autre adresse, à laquelle on écrit telle quelle) : les autres numéros sont cités dans le corps ;
//   - portée du gestionnaire appliquée à chaque niveau de rattachement ; cycle, profondeur et plafond de 50 ;
//   - aucun double envoi : l'e-mail ne suit qu'une écriture conditionnée par le statut attendu, qui ne réussit qu'une
//     fois ; une demande rejouée ne fait RIEN (ni trace, ni journal, ni rattaché, ni e-mail) ; passer d'une clôture
//     à l'autre sans rouvrir : 409 deja_cloture ;
//   - limites d'envoi par boîte (10 par heure, variantes « + » comprises) PUIS par signalement (3 par 24 h),
//     consommées juste avant l'envoi : un refus par boîte ne consomme rien des signalements ;
//   - débit du service : deux envois de front au plus, une reprise après une pause sur « limite de débit » ;
//   - le commentaire n'est enregistré que si l'e-mail est parti, et seulement sur la ligne de CETTE clôture ;
//   - colonnes de la migration 20261207 absentes : le statut change, l'e-mail part, rien n'est enregistré de l'envoi ;
//     absence retenue dix minutes (une seule tentative vouée à l'échec) ;
//   - l'échec d'un e-mail ne bloque jamais le changement de statut ; aucune adresse au journal serveur ;
//   - conservation : purge planifiée APRÈS la réponse, au plus une fois par jour, jeton pris après une purge
//     réussie seulement, migration absente tolérée ;
//   - la réponse ne porte que des nombres et des booléens.
// Données fictives.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

type ResultatEnvoiSimule = { success: boolean; id?: string; error?: string; limite?: true }

const envoi = vi.hoisted(() => ({
  /** Résultat forcé du prochain sendEmail (puis des suivants) ; null : accepté. 'exception' : le service lève. */
  resultat: null as null | { success: boolean; error?: string; limite?: true } | 'exception',
  /** Résultats des prochains appels, dans l'ordre (avant `resultat`) : un 429 puis un succès, par exemple. */
  file: [] as Array<{ success: boolean; id?: string; error?: string; limite?: true }>,
  /** Adresses refusées par le service (les autres sont acceptées). */
  refusees: [] as string[],
  /** Envois en cours au même instant, et leur plus grand nombre. */
  enCours: 0,
  maxDeFront: 0,
  /** Appelé pendant un envoi (ce qui arrive à la base entre l'écriture du statut et la trace de l'envoi). */
  pendant: null as null | (() => void),
  /** Durée d'un envoi (null : un tour de boucle). Un test du débit la fixe : le chevauchement ne dépend plus de la machine. */
  duree: null as null | (() => Promise<void>),
}))

/** after() de next/server : tâches gardées (en production, lancées après l'envoi de la réponse), exécutées à la demande. */
const apres = vi.hoisted(() => ({
  taches: [] as Array<() => unknown>,
  /** Hors d'une requête Next, after() lève. */
  indisponible: false,
}))

vi.mock('next/server', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/server')>()),
  after: (tache: () => unknown) => {
    if (apres.indisponible) throw new Error('after() appelé hors d’une requête')
    apres.taches.push(tache)
  },
}))
vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn(), withScope: vi.fn() }))
vi.mock('@/lib/supabase-server', async () => ({ supabaseAdmin: (await import('../helpers/vitfixsignal-base')).baseQr.client }))
vi.mock('@/lib/supabase-server-component', async () => (await import('../helpers/vitfixsignal-routes')).mockCookies())
vi.mock('@/lib/auth-helpers', async () => (await import('../helpers/vitfixsignal-routes')).mockAuth())
vi.mock('@/lib/rate-limit', async () => (await import('../helpers/vitfixsignal-routes')).mockLimites())
vi.mock('@/lib/logger', async () => (await import('../helpers/vitfixsignal-routes')).mockLogger())
vi.mock('@/lib/email', async () => {
  const routes = await import('../helpers/vitfixsignal-routes')
  return {
    ...routes.mockEmail(),
    sendEmail: vi.fn(async (m: import('../helpers/vitfixsignal-routes').MessageSimule): Promise<ResultatEnvoiSimule> => {
      routes.simulQr.emailsSimples.push(m)
      envoi.enCours++
      envoi.maxDeFront = Math.max(envoi.maxDeFront, envoi.enCours)
      try {
        // Un envoi prend du temps : deux envois lancés ensemble se chevauchent.
        await (envoi.duree ? envoi.duree() : new Promise<void>((resoudre) => { setImmediate(resoudre) }))
        envoi.pendant?.()
        if (envoi.resultat === 'exception') throw new Error('panne du service pour declarant@exemple.test')
        const prevu = envoi.file.shift()
        if (prevu) return prevu
        const adresse = Array.isArray(m.to) ? m.to[0] : m.to
        if (envoi.refusees.includes(adresse)) return { success: false, error: `adresse refusée : ${adresse}` }
        return envoi.resultat ?? { success: true, id: 'mail-simple' }
      } finally {
        envoi.enCours--
      }
    }),
  }
})

const { baseQr, simulerProductionAvant1111Qr } = await import('../helpers/vitfixsignal-base')
const { ADMIN_QR, contexteQr, reinitialiserSimulQr, requeteQr, simulQr, texteJournalServeurQr } = await import('../helpers/vitfixsignal-routes')
const A = await import('../helpers/vitfixsignal-acces')
const { PATCH } = await import('@/app/api/vitfixsignal/signalements/[id]/route')
const { GET: RATTACHES } = await import('@/app/api/vitfixsignal/signalements/[id]/rattaches/route')
const { reinitialiserReplisQr } = await import('@/lib/vitfixsignal/serveur')
const { changerStatutSignalementQr, compterRattachesOuvertsQr } = await import('@/lib/vitfixsignal/api')
const { COLONNES_CLOTURE_QR, ERREURS_EMAIL_CLOTURE_QR } = await import('@/lib/vitfixsignal/cloture')
const {
  PAUSE_APRES_LIMITE_DEBIT_MS, cleLimiteClotureBoiteQr, colonneNommeeQr, purgerCloturesQr, purgerCloturesSiBesoinQr,
} = await import('@/lib/vitfixsignal/serveur-cloture')
const { MEMOIRE_MIGRATION_CLOTURE_ABSENTE_MS } = await import('@/lib/vitfixsignal/serveur')
const limiteur = vi.mocked((await import('@/lib/rate-limit')).checkRateLimit)
const limiteurSimule = limiteur.getMockImplementation()
const jetonLu = vi.mocked((await import('@/lib/rate-limit')).rateLimitDisponible)
const jetonLuSimule = jetonLu.getMockImplementation()

// Signalement clôturé (S1, copropriété C1 du premier cabinet) et ses rattachés.
const S = A.S1                                          // 5F000000
const R_OUVERT = '6a000000-0000-4000-8000-000000000001'  // rattaché à S, en attente, en portugais
const R_CLOS = '6a000000-0000-4000-8000-000000000002'    // rattaché à S, déjà classé sans suite
const R_CHAINE = '6a000000-0000-4000-8000-000000000003'  // rattaché à R_OUVERT (de proche en proche)
const R_AILLEURS = '6a000000-0000-4000-8000-000000000004' // rattaché à S, mais dans une copropriété d'un autre cabinet
const LIBRE = '6a000000-0000-4000-8000-000000000005'     // même copropriété, sans lien
const POLITIQUE = 'https://cabinet-exemple.exemple.test/confidentialite'

const ligne = (id: string) => baseQr.table('signalements_qr').find((l) => l.id === id) as Record<string, unknown>
const cloturer = (id: string, corps: unknown) => PATCH(requeteQr(`/api/vitfixsignal/signalements/${id}`, 'PATCH', corps), contexteQr(id))
const compter = (id: string) => RATTACHES(requeteQr(`/api/vitfixsignal/signalements/${id}/rattaches`), contexteQr(id))
const ecritures = (id: string) => baseQr.ecrituresDe('signalements_qr', 'update').filter((e) => e.filtres.includes(`id=eq.${id}`))
const journal = () => baseQr.table('signalements_qr_journal')
const destinataires = () => simulQr.emailsSimples.map((m) => (Array.isArray(m.to) ? m.to[0] : m.to))
const messagePour = (adresse: string) => simulQr.emailsSimples.find((m) => (Array.isArray(m.to) ? m.to[0] : m.to) === adresse)

function poserRattaches(): void {
  baseQr.table('signalements_qr').push(
    A.ligneSignalementQr(R_OUVERT, A.C1, 11, { signalement_lie_id: S, email: 'voisin@exemple.test', langue: 'pt' }),
    A.ligneSignalementQr(R_CLOS, A.C1, 12, { signalement_lie_id: S, email: 'ancien@exemple.test', statut: 'annulee' }),
    A.ligneSignalementQr(R_CHAINE, A.C1, 13, { signalement_lie_id: R_OUVERT, email: 'troisieme@exemple.test', statut: 'acceptee' }),
    A.ligneSignalementQr(LIBRE, A.C1, 14, { email: 'sans-lien@exemple.test' }),
  )
}

/**
 * Limiteur qui compte vraiment (limite reçue en argument), à la place du simulacre « tout passe sauf simulQr.refuser » ;
 * la lecture sans consommation (rateLimitDisponible) lit les mêmes compteurs.
 */
function compterLesLimites(): Map<string, number> {
  const compteurs = new Map<string, number>()
  limiteur.mockImplementation(async (cle: string, limite = 20) => {
    const n = (compteurs.get(cle) ?? 0) + 1
    compteurs.set(cle, n)
    return n <= limite
  })
  jetonLu.mockImplementation(async (cle: string, limite = 20) => (compteurs.get(cle) ?? 0) < limite)
  return compteurs
}

/** Tâches planifiées par after() : ce que la plateforme lance une fois la réponse envoyée. */
async function executerApres(): Promise<void> {
  for (const tache of apres.taches.splice(0)) await tache()
}

type RequeteSimulee = ReturnType<typeof baseQr.client.from>
const fromReel = baseQr.client.from

/** Observe (ou modifie) chaque requête sur signalements_qr avant qu'elle parte ; à défaire par mockRestore(). */
function surSignalements(observer: (q: RequeteSimulee) => void) {
  return vi.spyOn(baseQr.client, 'from').mockImplementation((table: string, rappel?: () => void) => {
    const q = fromReel(table, rappel)
    if (table === 'signalements_qr') observer(q)
    return q
  })
}

/** Valeurs de chaque UPDATE tenté sur signalements_qr, refusés compris (ecrituresDe ne garde que ceux qui ont abouti). */
function tentativesEcriture(): { valeurs: Array<Record<string, unknown>>; fin: () => void } {
  const valeurs: Array<Record<string, unknown>> = []
  const espion = surSignalements((q) => {
    const update = q.update as (v: Record<string, unknown>) => unknown
    q.update = (v: Record<string, unknown>) => { valeurs.push(v); return update(v) }
  })
  return { valeurs, fin: () => espion.mockRestore() }
}

/** Horloge de Date.now() avancée à la demande (mémoire de dix minutes de la migration absente). */
function horloge(): { avancer: (ms: number) => void; fin: () => void } {
  const depart = Date.now()
  let decalage = 0
  const espion = vi.spyOn(Date, 'now').mockImplementation(() => depart + decalage)
  return { avancer: (ms) => { decalage += ms }, fin: () => espion.mockRestore() }
}

/** La pause d'avant la reprise d'un envoi ne dure pas pendant les tests ; rend les pauses demandées. */
function sansAttendreLaPause(): { pauses: number[]; fin: () => void } {
  const pauses: number[] = []
  const reel = globalThis.setTimeout
  const espion = vi.spyOn(globalThis, 'setTimeout').mockImplementation(((f: () => void, ms?: number, ...reste: unknown[]) => {
    if (ms !== PAUSE_APRES_LIMITE_DEBIT_MS) return reel(f, ms, ...reste)
    pauses.push(ms)
    return reel(f, 0)
  }) as unknown as typeof setTimeout)
  return { pauses, fin: () => espion.mockRestore() }
}

beforeEach(() => {
  envoi.resultat = null
  envoi.file = []
  envoi.refusees = []
  envoi.enCours = 0
  envoi.maxDeFront = 0
  envoi.pendant = null
  envoi.duree = null
  apres.taches = []
  apres.indisponible = false
  limiteur.mockClear()
  if (limiteurSimule) limiteur.mockImplementation(limiteurSimule)
  jetonLu.mockClear()
  if (jetonLuSimule) jetonLu.mockImplementation(jetonLuSimule)
  reinitialiserSimulQr()
  reinitialiserReplisQr()
  baseQr.reinitialiser()
  A.poserJeuAccesQr()
  // Fonction de purge de la migration 20261207 (rien à effacer) ; les tests de la conservation la remplacent.
  baseQr.etat.fonctions.signalements_qr_cloture_purger = () => ({ data: 0 })
  // Le signalement clôturé : en cours, copropriété « Parc Bois Fictif » du Cabinet Exemple (qui a une politique).
  Object.assign(ligne(S), { statut: 'en_cours', email: 'declarant@exemple.test' })
  Object.assign(baseQr.table('signalements_qr_coproprietes').find((c) => c.id === A.C1) as Record<string, unknown>, { nom: 'Parc Bois Fictif' })
  Object.assign(baseQr.table('signalements_qr_cabinets').find((c) => c.id === A.CAB) as Record<string, unknown>, { diffusion_politique_url: POLITIQUE })
})

describe('clôture avec e-mail au déclarant', () => {
  it('terminee : statut écrit sous condition du statut lu, commentaire enregistré, un e-mail « traité », état de l’envoi, journal', async () => {
    const res = await cloturer(S, { statut: 'terminee', statutAttendu: 'en_cours', prevenirDeclarant: true, commentaire: 'La fuite est réparée.\n<b>Merci</b> de votre patience.' })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({
      signalement: { id: S, statut: 'terminee', misAJourLe: expect.any(String), statutModifieLe: expect.any(String) },
      cloture: { declarantPrevenu: true, rattaches: 0, rattachesPrevenus: 0 },
    })
    const [statut, etat] = ecritures(S)
    expect(statut.filtres).toEqual([`id=eq.${S}`, `copropriete_id=eq.${A.C1}`, 'statut=eq.en_cours'])
    // Le commentaire n'entre dans la ligne qu'avec la trace de l'envoi : l'écriture du statut le laisse à NULL.
    expect(statut.valeurs).toEqual({
      statut: 'terminee', statut_modifie_le: expect.any(String), statut_modifie_par: ADMIN_QR.id, statut_modifie_profil: 'super_admin',
      cloture_le: expect.any(String), cloture_commentaire: null, cloture_email_envoye_le: null, cloture_email_erreur: null,
    })
    expect(etat.valeurs).toEqual({
      cloture_commentaire: 'La fuite est réparée.\n<b>Merci</b> de votre patience.', cloture_email_envoye_le: expect.any(String), cloture_email_erreur: null,
    })
    // La trace de l'envoi ne s'écrit que sur la ligne qui porte encore la date de CETTE clôture.
    expect(etat.filtres).toEqual([`id=eq.${S}`, `cloture_le=eq.${String((statut.valeurs as { cloture_le: string }).cloture_le)}`])
    expect(ligne(S)).toMatchObject({
      statut: 'terminee', cloture_le: expect.any(String), cloture_commentaire: 'La fuite est réparée.\n<b>Merci</b> de votre patience.',
      cloture_email_envoye_le: expect.any(String), cloture_email_erreur: null,
    })

    expect(simulQr.emailsSimples).toHaveLength(1)
    const message = simulQr.emailsSimples[0]
    expect(message.to).toEqual(['declarant@exemple.test'])
    expect(message.subject).toBe('Votre signalement n° 5F000000 est traité — Parc Bois Fictif')
    expect(message.html).toContain('La fuite est réparée.<br/>&lt;b&gt;Merci&lt;/b&gt; de votre patience.')
    expect(message.html).not.toContain('<b>Merci</b>')
    expect(message.html).toContain(`href="${POLITIQUE}"`)
    expect(message.replyTo).toBeUndefined()
    expect(message.tags).toEqual([{ name: 'type', value: 'vitfixsignal-cloture' }])
    expect(simulQr.lots).toEqual([])

    expect(journal()).toEqual([expect.objectContaining({
      action: 'signalement.statut', signalement_id: S, copropriete_id: A.C1, cabinet_id: A.CAB, acteur_id: ADMIN_QR.id,
      details: { de: 'en_cours', vers: 'terminee', prevenirDeclarant: true, commentaire: true },
    })])
  })

  it('annulee : l’autre texte (« clôturé sans intervention », jamais « classé sans suite »), sans commentaire', async () => {
    const res = await cloturer(S, { statut: 'annulee', statutAttendu: 'en_cours', prevenirDeclarant: true })
    expect(res.status).toBe(200)
    expect(simulQr.emailsSimples[0].subject).toBe('Votre signalement n° 5F000000 est clôturé sans intervention — Parc Bois Fictif')
    expect(simulQr.emailsSimples[0].html).toContain('clôturé sans intervention')
    expect(simulQr.emailsSimples[0].html).not.toContain('sans suite')
    expect(ecritures(S)[0].valeurs).toMatchObject({ statut: 'annulee', cloture_commentaire: null })
    expect(ligne(S).cloture_commentaire).toBeNull()
    expect(journal()[0].details).toEqual({ de: 'en_cours', vers: 'annulee', prevenirDeclarant: true, commentaire: false })
  })

  it('signalement en portugais : e-mail en portugais', async () => {
    ligne(S).langue = 'pt'
    await cloturer(S, { statut: 'terminee', statutAttendu: 'en_cours', prevenirDeclarant: true })
    expect(simulQr.emailsSimples[0].subject).toBe('A sua ocorrência n.º 5F000000 foi tratada — Parc Bois Fictif')
    expect(simulQr.emailsSimples[0].html).toContain('<html lang="pt">')
  })

  it('case décochée : statut changé, aucun e-mail, aucun commentaire enregistré', async () => {
    const res = await cloturer(S, { statut: 'terminee', statutAttendu: 'en_cours', prevenirDeclarant: false })
    expect(res.status).toBe(200)
    expect((await res.json()).cloture).toEqual({ declarantPrevenu: false, rattaches: 0, rattachesPrevenus: 0 })
    expect(simulQr.emailsSimples).toEqual([])
    expect(ecritures(S)).toHaveLength(1)
    expect(ligne(S)).toMatchObject({ statut: 'terminee', cloture_commentaire: null, cloture_email_envoye_le: null, cloture_email_erreur: null })
    expect(journal()[0].details).toEqual({ de: 'en_cours', vers: 'terminee', prevenirDeclarant: false, commentaire: false })
  })

  it('corps d’avant ({ statut } seul, { statut, statutAttendu }) : clôture sans e-mail, comme avant', async () => {
    expect((await cloturer(S, { statut: 'terminee' })).status).toBe(200)
    expect(simulQr.emailsSimples).toEqual([])
    expect(ligne(S).statut).toBe('terminee')
  })

  it('commentaire sans e-mail, ou champs de clôture sur un autre statut : 400, rien écrit', async () => {
    expect((await cloturer(S, { statut: 'terminee', statutAttendu: 'en_cours', commentaire: 'Réparé.' })).status).toBe(400)
    expect((await cloturer(S, { statut: 'acceptee', statutAttendu: 'en_cours', prevenirDeclarant: true })).status).toBe(400)
    expect((await cloturer(S, { statut: 'terminee', prevenirDeclarant: true, commentaire: 'a'.repeat(1001) })).status).toBe(400)
    expect(baseQr.ecrituresDe('signalements_qr')).toEqual([])
    expect(simulQr.emailsSimples).toEqual([])
  })

  it('les autres statuts ne changent pas : ni condition ajoutée, ni colonne de clôture, ni e-mail, ni « cloture » dans la réponse', async () => {
    const res = await cloturer(S, { statut: 'acceptee' })
    expect(await res.json()).toEqual({ signalement: { id: S, statut: 'acceptee', misAJourLe: expect.any(String), statutModifieLe: expect.any(String) } })
    expect(ecritures(S)).toHaveLength(1)
    expect(ecritures(S)[0].filtres).toEqual([`id=eq.${S}`, `copropriete_id=eq.${A.C1}`])
    expect(Object.keys(ecritures(S)[0].valeurs as object).filter((c) => c.startsWith('cloture_'))).toEqual([])
    expect(journal()[0].details).toEqual({ de: 'en_cours', vers: 'acceptee' })
    expect(simulQr.emailsSimples).toEqual([])
  })
})

describe('signalements rattachés', () => {
  beforeEach(poserRattaches)

  it('terminee — encore ouverts : clôturés avec le même statut, de proche en proche ; déjà clos et sans lien : intouchés', async () => {
    const res = await cloturer(S, { statut: 'terminee', statutAttendu: 'en_cours', prevenirDeclarant: true, commentaire: 'Réparé ce matin.' })
    expect(res.status).toBe(200)
    expect((await res.json()).cloture).toEqual({ declarantPrevenu: true, rattaches: 2, rattachesPrevenus: 2 })
    expect(ligne(R_OUVERT)).toMatchObject({ statut: 'terminee', cloture_commentaire: 'Réparé ce matin.', statut_modifie_par: ADMIN_QR.id })
    expect(ligne(R_CHAINE)).toMatchObject({ statut: 'terminee', cloture_commentaire: 'Réparé ce matin.' })
    expect(ligne(R_CLOS)).toMatchObject({ statut: 'annulee' })
    expect(ligne(R_CLOS).cloture_commentaire).toBeUndefined()
    expect(ligne(LIBRE).statut).toBe('en_attente')
    // Chaque écriture d'un rattaché est conditionnée par SON statut lu et par sa copropriété.
    expect(ecritures(R_OUVERT)[0].filtres).toEqual([`id=eq.${R_OUVERT}`, `copropriete_id=eq.${A.C1}`, 'statut=eq.en_attente'])
    expect(ecritures(R_CHAINE)[0].filtres).toEqual([`id=eq.${R_CHAINE}`, `copropriete_id=eq.${A.C1}`, 'statut=eq.acceptee'])
    expect(ecritures(R_CLOS)).toEqual([])
    expect(ecritures(LIBRE)).toEqual([])
  })

  it('chaque déclarant reçoit le même e-mail avec SON numéro ; le corps dit à quel numéro il était rattaché ; langue de chacun', async () => {
    await cloturer(S, { statut: 'terminee', statutAttendu: 'en_cours', prevenirDeclarant: true, commentaire: 'Réparé ce matin.' })
    expect([...destinataires()].sort((a, b) => a.localeCompare(b))).toEqual(['declarant@exemple.test', 'troisieme@exemple.test', 'voisin@exemple.test'])
    expect(messagePour('declarant@exemple.test')?.subject).toBe('Votre signalement n° 5F000000 est traité — Parc Bois Fictif')
    expect(messagePour('declarant@exemple.test')?.html).not.toMatch(/rattaché au/)
    // Rattaché en portugais : son numéro (6A000000) dans l'objet, le numéro du premier dans le corps.
    const voisin = messagePour('voisin@exemple.test')
    expect(voisin?.subject).toBe('A sua ocorrência n.º 6A000000 foi tratada — Parc Bois Fictif')
    expect(voisin?.html).toMatch(/associada à ocorrência n\.º 5F000000/)
    expect(voisin?.html).toContain('Réparé ce matin.')
    const troisieme = messagePour('troisieme@exemple.test')
    expect(troisieme?.subject).toBe('Votre signalement n° 6A000000 est traité — Parc Bois Fictif')
    expect(troisieme?.html).toMatch(/rattaché au n° 6A000000/)
    for (const m of simulQr.emailsSimples) expect(m.to).toHaveLength(1)
    for (const id of [S, R_OUVERT, R_CHAINE]) expect(ligne(id).cloture_email_envoye_le).toEqual(expect.any(String))
  })

  it('chaque changement entre au journal, le rattaché avec le signalement qui l’a emporté', async () => {
    await cloturer(S, { statut: 'terminee', statutAttendu: 'en_cours', prevenirDeclarant: false })
    expect(journal().map((l) => [l.signalement_id, l.details])).toEqual([
      [S, { de: 'en_cours', vers: 'terminee', prevenirDeclarant: false, commentaire: false }],
      [R_OUVERT, { de: 'en_attente', vers: 'terminee', prevenirDeclarant: false, commentaire: false, clotureAvec: S }],
      [R_CHAINE, { de: 'acceptee', vers: 'terminee', prevenirDeclarant: false, commentaire: false, clotureAvec: S }],
    ])
    for (const l of journal()) expect(l).toMatchObject({ action: 'signalement.statut', copropriete_id: A.C1, cabinet_id: A.CAB, acteur_id: ADMIN_QR.id })
    expect(simulQr.emailsSimples).toEqual([])
  })

  it('annulee (décision du 07/12/2026) : aucun rattaché n’est emporté — ils restent ouverts, sans e-mail ni journal', async () => {
    const res = await cloturer(S, { statut: 'annulee', statutAttendu: 'en_cours', prevenirDeclarant: true, commentaire: 'Déjà signalé par un voisin.' })
    expect(res.status).toBe(200)
    expect((await res.json()).cloture).toEqual({ declarantPrevenu: true, rattaches: 0, rattachesPrevenus: 0 })
    expect(ligne(S).statut).toBe('annulee')
    expect(ligne(R_OUVERT).statut).toBe('en_attente')
    expect(ligne(R_CHAINE).statut).toBe('acceptee')
    expect(ecritures(R_OUVERT)).toEqual([])
    expect(ecritures(R_CHAINE)).toEqual([])
    expect(destinataires()).toEqual(['declarant@exemple.test'])
    expect(journal().map((l) => l.signalement_id)).toEqual([S])
    // Les rattachés ne sont même pas lus.
    expect(baseQr.etat.lectures.filter((l) => l.filtres.some((f) => f.startsWith('signalement_lie_id=')))).toEqual([])
  })

  it('GET rattaches : le nombre de ceux qui seront clôturés aussi (ouverts, de proche en proche)', async () => {
    const res = await compter(S)
    expect(res.status).toBe(200)
    expect((await res.json()).ouverts).toBe(2)
    expect(await (await compter(LIBRE)).json()).toEqual({ ouverts: 0, rattaches: [] })
    expect(baseQr.ecrituresDe('signalements_qr')).toEqual([])
  })

  it('GET rattaches : signalement inconnu ou identifiant mal formé 404, sans session 401', async () => {
    expect((await compter('6a000000-0000-4000-8000-00000000dead')).status).toBe(404)
    expect((await compter('pas-un-uuid')).status).toBe(404)
    simulQr.user = null
    expect((await compter(S)).status).toBe(401)
  })

  it('un rattaché qui change de statut entre la lecture et l’écriture n’est ni clôturé ni prévenu ; les autres le sont', async () => {
    const from = baseQr.client.from
    const espion = vi.spyOn(baseQr.client, 'from').mockImplementation((table: string, rappel?: () => void) => {
      const q = from(table, rappel)
      if (table !== 'signalements_qr') return q
      const update = q.update as (v: Record<string, unknown>) => unknown
      q.update = (v: Record<string, unknown>) => {
        // Un collègue classe R_OUVERT sans suite juste avant l'écriture de la clôture en cascade.
        if (v.statut === 'terminee' && ligne(S).statut === 'terminee' && ligne(R_OUVERT).statut === 'en_attente') ligne(R_OUVERT).statut = 'annulee'
        return update(v)
      }
      return q
    })
    try {
      const res = await cloturer(S, { statut: 'terminee', statutAttendu: 'en_cours', prevenirDeclarant: true })
      expect((await res.json()).cloture).toEqual({ declarantPrevenu: true, rattaches: 1, rattachesPrevenus: 1 })
    } finally {
      espion.mockRestore()
    }
    expect(ligne(R_OUVERT).statut).toBe('annulee')
    expect(destinataires()).not.toContain('voisin@exemple.test')
    expect(journal().map((l) => l.signalement_id)).toEqual([S, R_CHAINE])
  })
})

describe('portée du gestionnaire', () => {
  beforeEach(() => {
    poserRattaches()
    // Un signalement rattaché à S mais rangé dans une copropriété d'un autre cabinet (donnée incohérente : la base ne
    // l'interdit pas) : hors de la portée de G1.
    baseQr.table('signalements_qr').push(A.ligneSignalementQr(R_AILLEURS, A.C3, 15, { signalement_lie_id: S, email: 'ailleurs@exemple.test' }))
    A.connecterQr(A.COMPTE_G1)
  })

  it('G1 clôture dans sa portée : trace et journal du gestionnaire ; le rattaché hors de sa portée n’est ni clôturé ni prévenu', async () => {
    const res = await cloturer(S, { statut: 'terminee', statutAttendu: 'en_cours', prevenirDeclarant: true })
    expect(res.status).toBe(200)
    expect((await res.json()).cloture).toEqual({ declarantPrevenu: true, rattaches: 2, rattachesPrevenus: 2 })
    expect(ligne(R_AILLEURS).statut).toBe('en_attente')
    expect(ecritures(R_AILLEURS)).toEqual([])
    expect(destinataires()).not.toContain('ailleurs@exemple.test')
    expect(journal().map((l) => l.signalement_id)).toEqual([S, R_OUVERT, R_CHAINE])
    for (const l of journal()) expect(l).toMatchObject({ acteur_profil: 'gestionnaire', acteur_id: A.U1, acteur_gestionnaire_id: A.G1, cabinet_id: A.CAB })
    expect(ligne(R_OUVERT)).toMatchObject({ statut_modifie_par: A.U1, statut_modifie_profil: 'gestionnaire' })
  })

  it('le super admin, lui, clôture aussi ce rattaché', async () => {
    simulQr.user = ADMIN_QR
    const res = await cloturer(S, { statut: 'terminee', statutAttendu: 'en_cours', prevenirDeclarant: false })
    expect((await res.json()).cloture.rattaches).toBe(3)
    expect(ligne(R_AILLEURS).statut).toBe('terminee')
  })

  it('GET rattaches pour G1 : seulement ceux de sa portée', async () => {
    expect((await (await compter(S)).json()).ouverts).toBe(2)
  })

  it('G3 (autre cabinet) : 404 sur la clôture et sur le nombre, rien écrit, aucun e-mail', async () => {
    A.connecterQr(A.COMPTE_G3)
    const res = await cloturer(S, { statut: 'terminee', statutAttendu: 'en_cours', prevenirDeclarant: true, commentaire: 'Réparé.' })
    expect(res.status).toBe(404)
    expect(await res.json()).toEqual({ error: 'introuvable' })
    expect((await compter(S)).status).toBe(404)
    expect(baseQr.ecrituresDe('signalements_qr')).toEqual([])
    expect(journal()).toEqual([])
    expect(simulQr.emailsSimples).toEqual([])
  })

  it('un gestionnaire doit toujours envoyer statutAttendu', async () => {
    expect((await cloturer(S, { statut: 'terminee', prevenirDeclarant: true })).status).toBe(400)
    expect(simulQr.emailsSimples).toEqual([])
  })
})

describe('aucun double envoi', () => {
  beforeEach(poserRattaches)

  it('la même demande rejouée (écran) : 409, aucun second e-mail, rien de plus au journal', async () => {
    const corps = { statut: 'terminee', statutAttendu: 'en_cours', prevenirDeclarant: true, commentaire: 'Réparé.' }
    expect((await cloturer(S, corps)).status).toBe(200)
    expect(simulQr.emailsSimples).toHaveLength(3)
    const lignesJournal = journal().length
    const rejeu = await cloturer(S, corps)
    expect(rejeu.status).toBe(409)
    expect(await rejeu.json()).toEqual({ error: 'conflit_statut' })
    expect(simulQr.emailsSimples).toHaveLength(3)
    expect(journal()).toHaveLength(lignesJournal)
  })

  it('rejeu sans statutAttendu sur un signalement déjà clos : 200, rien n’est écrit — ni trace du statut, ni journal « terminee → terminee », ni e-mail', async () => {
    await cloturer(S, { statut: 'terminee', prevenirDeclarant: true, commentaire: 'Premier message.' })
    expect(simulQr.emailsSimples).toHaveLength(3)
    const avant = { ...ligne(S) }
    const ecrituresAvant = ecritures(S).length
    const journalAvant = journal().map((l) => ({ ...l }))
    const res = await cloturer(S, { statut: 'terminee', prevenirDeclarant: true, commentaire: 'Second message.' })
    expect(res.status).toBe(200)
    // Pas de « cloture » : cette demande n'a rien clôturé (l'écran n'annonce pas un e-mail « non envoyé »).
    expect(await res.json()).toEqual({
      signalement: { id: S, statut: 'terminee', misAJourLe: avant.updated_at, statutModifieLe: avant.statut_modifie_le },
    })
    expect(simulQr.emailsSimples).toHaveLength(3)
    expect(ecritures(S)).toHaveLength(ecrituresAvant)
    expect(ligne(S)).toEqual(avant)
    expect(journal()).toEqual(journalAvant)
    expect(journal().filter((l) => (l.details as { de?: string }).de === 'terminee')).toEqual([])
  })

  it.each([
    ['avec statutAttendu', { statut: 'terminee', statutAttendu: 'terminee', prevenirDeclarant: true, commentaire: 'Encore.' }],
    ['sans statutAttendu', { statut: 'terminee', prevenirDeclarant: true, commentaire: 'Encore.' }],
  ])('rejeu %s après la réouverture d’un rattaché : il reste ouvert — aucun rattaché n’est lu, rien n’est écrit, aucun e-mail', async (_cas, rejeu) => {
    await cloturer(S, { statut: 'terminee', statutAttendu: 'en_cours', prevenirDeclarant: true, commentaire: 'Réparé.' })
    expect(ligne(R_OUVERT).statut).toBe('terminee')
    // Le problème du voisin n'était pas réglé : son signalement est rouvert.
    expect((await cloturer(R_OUVERT, { statut: 'en_attente', statutAttendu: 'terminee' })).status).toBe(200)
    simulQr.emailsSimples = []
    simulQr.limites = []
    baseQr.etat.lectures = []
    const ecrituresAvant = baseQr.ecrituresDe('signalements_qr').length
    const journalAvant = journal().length

    const res = await cloturer(S, rejeu)
    expect(res.status).toBe(200)
    expect(Object.keys(await res.json())).toEqual(['signalement'])
    expect(ligne(R_OUVERT).statut).toBe('en_attente')
    expect(baseQr.etat.lectures.filter((l) => l.filtres.some((f) => f.startsWith('signalement_lie_id=')))).toEqual([])
    expect(baseQr.ecrituresDe('signalements_qr')).toHaveLength(ecrituresAvant)
    expect(journal()).toHaveLength(journalAvant)
    expect(simulQr.emailsSimples).toEqual([])
    expect(simulQr.limites.filter((c) => c.startsWith('qr_cloture_'))).toEqual([])
  })

  it.each([
    ['terminee', 'annulee'],
    ['annulee', 'terminee'],
  ] as const)('d’une clôture à l’autre (%s → %s) sans rouvrir : 409 deja_cloture, rien écrit, aucun rattaché touché, aucun e-mail', async (de, vers) => {
    ligne(S).statut = de
    for (const corps of [{ statut: vers, statutAttendu: de, prevenirDeclarant: true, commentaire: 'Autre clôture.' }, { statut: vers, prevenirDeclarant: true }]) {
      const res = await cloturer(S, corps)
      expect(res.status).toBe(409)
      expect(await res.json()).toEqual({ error: 'deja_cloture' })
    }
    expect(ligne(S).statut).toBe(de)
    expect(ligne(R_OUVERT).statut).toBe('en_attente')
    expect(baseQr.ecrituresDe('signalements_qr')).toEqual([])
    expect(baseQr.etat.lectures.filter((l) => l.filtres.some((f) => f.startsWith('signalement_lie_id=')))).toEqual([])
    expect(journal()).toEqual([])
    expect(simulQr.emailsSimples).toEqual([])
    // Rouvert d'abord, il se clôture autrement.
    expect((await cloturer(S, { statut: 'en_cours', statutAttendu: de })).status).toBe(200)
    expect((await cloturer(S, { statut: vers, statutAttendu: 'en_cours', prevenirDeclarant: false })).status).toBe(200)
    expect(ligne(S).statut).toBe(vers)
  })

  it('statutAttendu = l’autre clôture alors que le signalement n’y est pas : 409 conflit_statut (l’écran est en retard), rien écrit', async () => {
    const res = await cloturer(S, { statut: 'annulee', statutAttendu: 'terminee', prevenirDeclarant: true })
    expect(res.status).toBe(409)
    expect(await res.json()).toEqual({ error: 'conflit_statut' })
    expect(baseQr.ecrituresDe('signalements_qr')).toEqual([])
    expect(simulQr.emailsSimples).toEqual([])
  })

  it('statutAttendu égal au statut demandé alors que le signalement n’y est pas : 409, rien écrit', async () => {
    const res = await cloturer(S, { statut: 'terminee', statutAttendu: 'terminee', prevenirDeclarant: true })
    expect(res.status).toBe(409)
    expect(await res.json()).toEqual({ error: 'conflit_statut' })
    expect(baseQr.ecrituresDe('signalements_qr')).toEqual([])
    expect(simulQr.emailsSimples).toEqual([])
    expect(journal()).toEqual([])
  })

  it('la clôture se décide sur la condition écrite — lu « terminee », attendu « en_cours », rouvert entre-temps : c’est une clôture, l’e-mail part', async () => {
    Object.assign(ligne(S), { statut: 'terminee' })
    const from = baseQr.client.from
    let fait = false
    const espion = vi.spyOn(baseQr.client, 'from').mockImplementation((table: string, rappel?: () => void) => {
      const q = from(table, rappel)
      if (table !== 'signalements_qr') return q
      const update = q.update as (v: Record<string, unknown>) => unknown
      q.update = (v: Record<string, unknown>) => {
        // Entre la lecture (terminee) et l'écriture, un collègue rouvre le signalement : il est de nouveau « en_cours ».
        if (!fait) { fait = true; ligne(S).statut = 'en_cours' }
        return update(v)
      }
      return q
    })
    try {
      const res = await cloturer(S, { statut: 'terminee', statutAttendu: 'en_cours', prevenirDeclarant: true, commentaire: 'Réparé.' })
      expect(res.status).toBe(200)
      expect((await res.json()).cloture.declarantPrevenu).toBe(true)
    } finally {
      espion.mockRestore()
    }
    expect(destinataires()).toContain('declarant@exemple.test')
    expect(ligne(S)).toMatchObject({ statut: 'terminee', cloture_commentaire: 'Réparé.', cloture_email_envoye_le: expect.any(String) })
    expect(journal()[0].details).toEqual({ de: 'en_cours', vers: 'terminee', prevenirDeclarant: true, commentaire: true })
  })

  it('… et dans l’autre sens — lu « en_cours », attendu « terminee », clos par un autre entre-temps : rien n’est écrit, aucun second e-mail', async () => {
    const from = baseQr.client.from
    const espion = vi.spyOn(baseQr.client, 'from').mockImplementation((table: string, rappel?: () => void) => {
      const q = from(table, rappel)
      if (table !== 'signalements_qr') return q
      const update = q.update as (v: Record<string, unknown>) => unknown
      q.update = (v: Record<string, unknown>) => {
        // Une autre demande a clos le signalement (et prévenu le déclarant) juste avant une écriture de celle-ci.
        ligne(S).statut = 'terminee'
        return update(v)
      }
      return q
    })
    try {
      const res = await cloturer(S, { statut: 'terminee', statutAttendu: 'terminee', prevenirDeclarant: true })
      expect(res.status).toBe(409)
    } finally {
      espion.mockRestore()
    }
    expect(ligne(S).statut).toBe('en_cours')
    expect(simulQr.emailsSimples).toEqual([])
    expect(journal()).toEqual([])
  })

  it('deux clôtures concurrentes : celle qui écrit en second ne trouve plus le statut lu → 409, un seul e-mail', async () => {
    const from = baseQr.client.from
    let fait = false
    const espion = vi.spyOn(baseQr.client, 'from').mockImplementation((table: string, rappel?: () => void) => {
      const q = from(table, rappel)
      if (table !== 'signalements_qr') return q
      const update = q.update as (v: Record<string, unknown>) => unknown
      q.update = (v: Record<string, unknown>) => {
        // Entre la lecture et l'écriture de cette demande, une autre a déjà clos le signalement.
        if (!fait) { fait = true; ligne(S).statut = 'annulee' }
        return update(v)
      }
      return q
    })
    try {
      const res = await cloturer(S, { statut: 'terminee', prevenirDeclarant: true })
      expect(res.status).toBe(409)
      expect(await res.json()).toEqual({ error: 'conflit_statut' })
    } finally {
      espion.mockRestore()
    }
    expect(ligne(S).statut).toBe('annulee')
    expect(simulQr.emailsSimples).toEqual([])
    expect(journal()).toEqual([])
  })

  it('rouvert puis clôturé de nouveau : c’est une nouvelle clôture, un nouvel e-mail, avec son commentaire', async () => {
    await cloturer(S, { statut: 'terminee', statutAttendu: 'en_cours', prevenirDeclarant: true, commentaire: 'Premier message.' })
    await cloturer(S, { statut: 'en_attente', statutAttendu: 'terminee' })
    expect(ligne(S)).toMatchObject({ statut: 'en_attente', cloture_commentaire: 'Premier message.' })
    simulQr.emailsSimples = []
    await cloturer(S, { statut: 'annulee', statutAttendu: 'en_attente', prevenirDeclarant: true })
    expect(destinataires()).toEqual(['declarant@exemple.test'])
    expect(simulQr.emailsSimples[0].subject).toContain('clôturé sans intervention')
    expect(simulQr.emailsSimples[0].html).not.toContain('Premier message.')
    expect(ligne(S)).toMatchObject({ statut: 'annulee', cloture_commentaire: null })
  })

  it('limite par signalement atteinte : le statut change sans e-mail pour lui, raison enregistrée, commentaire non enregistré ; les rattachés sont prévenus', async () => {
    simulQr.refuser = [`qr_cloture_email_${S}`]
    const res = await cloturer(S, { statut: 'terminee', statutAttendu: 'en_cours', prevenirDeclarant: true, commentaire: 'Réparé.' })
    expect(res.status).toBe(200)
    expect((await res.json()).cloture).toEqual({ declarantPrevenu: false, rattaches: 2, rattachesPrevenus: 2 })
    expect(destinataires()).not.toContain('declarant@exemple.test')
    expect(ligne(S)).toMatchObject({
      statut: 'terminee', cloture_commentaire: null, cloture_email_envoye_le: null, cloture_email_erreur: ERREURS_EMAIL_CLOTURE_QR.limite,
    })
    expect(ligne(R_OUVERT).cloture_commentaire).toBe('Réparé.')
  })
})

describe('limites d’envoi : par boîte puis par signalement, consommées juste avant l’envoi', () => {
  it('au plus 3 e-mails de clôture par signalement et par 24 heures : la quatrième clôture change le statut sans e-mail', async () => {
    const compteurs = compterLesLimites()
    for (let tour = 1; tour <= 4; tour++) {
      // Une boîte différente à chaque tour : seule la limite PAR SIGNALEMENT peut jouer.
      Object.assign(ligne(S), { statut: 'en_cours', email: `declarant${tour}@exemple.test` })
      const res = await cloturer(S, { statut: 'terminee', statutAttendu: 'en_cours', prevenirDeclarant: true })
      expect(res.status).toBe(200)
      expect((await res.json()).cloture.declarantPrevenu).toBe(tour <= 3)
    }
    expect(destinataires()).toEqual(['declarant1@exemple.test', 'declarant2@exemple.test', 'declarant3@exemple.test'])
    expect(ligne(S)).toMatchObject({ statut: 'terminee', cloture_email_envoye_le: null, cloture_email_erreur: ERREURS_EMAIL_CLOTURE_QR.limite })
    // La règle elle-même : 3 par signalement, fenêtre de 24 heures.
    const appels = limiteur.mock.calls.filter(([cle]) => cle === `qr_cloture_email_${S}`)
    expect(appels).toHaveLength(4)
    for (const appel of appels) expect(appel).toEqual([`qr_cloture_email_${S}`, 3, 24 * 60 * 60 * 1000])
    expect(compteurs.get(`qr_cloture_email_${S}`)).toBe(4)
  })

  it('au plus 10 e-mails de clôture par boîte et par heure (variantes « + » comprises), quel que soit le signalement', async () => {
    compterLesLimites()
    // Onze signalements d'une même personne (un gardien, un membre du conseil syndical), clos un par un.
    const ids = Array.from({ length: 11 }, (_, n) => `7${n.toString(16)}000000-0000-4000-8000-000000000001`)
    const adresses = ids.map((_, n) => (n === 0 ? 'tiers@exemple.test' : n === 2 ? 'Tiers+b@Exemple.test' : `tiers+${n}@exemple.test`))
    ids.forEach((id, i) => baseQr.table('signalements_qr').push(A.ligneSignalementQr(id, A.C1, 20 + i, { email: adresses[i] })))
    const prevenus: boolean[] = []
    for (const id of ids) {
      const res = await cloturer(id, { statut: 'terminee', statutAttendu: 'en_attente', prevenirDeclarant: true })
      prevenus.push((await res.json()).cloture.declarantPrevenu)
    }
    expect(prevenus).toEqual([...Array.from({ length: 10 }, () => true), false])
    // Chacun reçoit son e-mail à l'adresse qu'il a saisie.
    expect(destinataires()).toEqual(adresses.slice(0, 10))
    expect(ligne(ids[10])).toMatchObject({ statut: 'terminee', cloture_email_erreur: ERREURS_EMAIL_CLOTURE_QR.limite })
    // Une seule clé pour les onze adresses, qui n'en porte aucune ; 10 par heure.
    const cle = await cleLimiteClotureBoiteQr('tiers@exemple.test')
    expect(cle).toMatch(/^qr_cloture_boite_[0-9a-f]{64}$/)
    expect(await cleLimiteClotureBoiteQr('Tiers+b@Exemple.test')).toBe(cle)
    const appels = limiteur.mock.calls.filter(([c]) => String(c).startsWith('qr_cloture_boite_'))
    expect(appels).toHaveLength(11)
    for (const appel of appels) expect(appel).toEqual([cle, 10, 60 * 60 * 1000])
    expect(JSON.stringify(limiteur.mock.calls)).not.toContain('tiers')
    // Le refus par boîte n'a rien consommé du onzième signalement.
    expect(limiteur.mock.calls.map(([c]) => c)).not.toContain(`qr_cloture_email_${ids[10]}`)
  })

  it('boîte d’abord, signalement ensuite : un refus par boîte ne consomme AUCUNE limite par signalement', async () => {
    poserRattaches()
    simulQr.refuser = ['qr_cloture_boite_']
    const res = await cloturer(S, { statut: 'terminee', statutAttendu: 'en_cours', prevenirDeclarant: true, commentaire: 'Réparé.' })
    expect((await res.json()).cloture).toEqual({ declarantPrevenu: false, rattaches: 2, rattachesPrevenus: 0 })
    expect(simulQr.emailsSimples).toEqual([])
    for (const id of [S, R_OUVERT, R_CHAINE]) {
      expect(ligne(id)).toMatchObject({ statut: 'terminee', cloture_commentaire: null, cloture_email_erreur: ERREURS_EMAIL_CLOTURE_QR.limite })
    }
    const consommees = simulQr.limites.filter((c) => c.startsWith('qr_cloture_'))
    expect(consommees).toHaveLength(3)
    expect(consommees.filter((c) => c.startsWith('qr_cloture_email_'))).toEqual([])
  })

  it('déclarant sans adresse, ou copropriété illisible : aucune limite n’est consommée', async () => {
    ligne(S).email = ''
    await cloturer(S, { statut: 'terminee', statutAttendu: 'en_cours', prevenirDeclarant: true })
    expect(ligne(S).cloture_email_erreur).toBe(ERREURS_EMAIL_CLOTURE_QR.adresse)
    expect(simulQr.limites.filter((c) => c.startsWith('qr_cloture_'))).toEqual([])

    Object.assign(ligne(S), { statut: 'en_cours', email: 'declarant@exemple.test' })
    Object.assign(baseQr.table('signalements_qr_coproprietes').find((c) => c.id === A.C1) as Record<string, unknown>, { nom: '' })
    await cloturer(S, { statut: 'terminee', statutAttendu: 'en_cours', prevenirDeclarant: true })
    expect(ligne(S).cloture_email_erreur).toBe(ERREURS_EMAIL_CLOTURE_QR.copropriete)
    expect(simulQr.limites.filter((c) => c.startsWith('qr_cloture_'))).toEqual([])
    expect(simulQr.emailsSimples).toEqual([])
  })

  it('un envoi tenté consomme chaque limite une fois — la boîte, puis le signalement —, même si le service le refuse', async () => {
    envoi.resultat = { success: false, error: 'refus du service' }
    await cloturer(S, { statut: 'terminee', statutAttendu: 'en_cours', prevenirDeclarant: true })
    expect(simulQr.limites.filter((c) => c.startsWith('qr_cloture_'))).toEqual([await cleLimiteClotureBoiteQr('declarant@exemple.test'), `qr_cloture_email_${S}`])
  })
})

describe('débit du service d’envoi : deux envois de front au plus, une reprise après une pause', () => {
  let pause: ReturnType<typeof sansAttendreLaPause>
  beforeEach(() => { pause = sansAttendreLaPause() })
  afterEach(() => { pause.fin() })

  it('« limite de débit » (429) puis succès : l’e-mail est repris une fois, après la pause, et compté comme envoyé', async () => {
    envoi.file = [{ success: false, error: 'Too many requests', limite: true }]
    const res = await cloturer(S, { statut: 'terminee', statutAttendu: 'en_cours', prevenirDeclarant: true, commentaire: 'Réparé.' })
    expect(res.status).toBe(200)
    expect((await res.json()).cloture).toEqual({ declarantPrevenu: true, rattaches: 0, rattachesPrevenus: 0 })
    expect(destinataires()).toEqual(['declarant@exemple.test', 'declarant@exemple.test'])
    expect(pause.pauses).toEqual([PAUSE_APRES_LIMITE_DEBIT_MS])
    expect(ligne(S)).toMatchObject({ statut: 'terminee', cloture_commentaire: 'Réparé.', cloture_email_envoye_le: expect.any(String), cloture_email_erreur: null })
    expect(simulQr.logger.error).not.toHaveBeenCalled()
    // La reprise ne consomme pas une seconde fois les limites d'envoi.
    expect(simulQr.limites.filter((c) => c.startsWith('qr_cloture_'))).toHaveLength(2)
  })

  it('« limite de débit » deux fois : UNE reprise seulement, puis l’e-mail est « non envoyé », raison enregistrée', async () => {
    envoi.resultat = { success: false, error: 'Too many requests', limite: true }
    const res = await cloturer(S, { statut: 'terminee', statutAttendu: 'en_cours', prevenirDeclarant: true, commentaire: 'Réparé.' })
    expect(res.status).toBe(200)
    expect((await res.json()).cloture.declarantPrevenu).toBe(false)
    expect(simulQr.emailsSimples).toHaveLength(2)
    expect(pause.pauses).toHaveLength(1)
    expect(ligne(S)).toMatchObject({ statut: 'terminee', cloture_commentaire: null, cloture_email_envoye_le: null, cloture_email_erreur: 'Too many requests' })
  })

  it('un autre refus (adresse invalide) n’est pas repris', async () => {
    envoi.resultat = { success: false, error: 'adresse invalide' }
    await cloturer(S, { statut: 'terminee', statutAttendu: 'en_cours', prevenirDeclarant: true })
    expect(simulQr.emailsSimples).toHaveLength(1)
    expect(pause.pauses).toEqual([])
  })

  it('sept adresses à prévenir : jamais plus de deux envois en même temps', async () => {
    for (let n = 0; n < 6; n++) {
      const id = `c${n}000000-0000-4000-8000-000000000001`
      baseQr.table('signalements_qr').push(A.ligneSignalementQr(id, A.C1, 40 + n, { signalement_lie_id: S, email: `voisin${n}@exemple.test` }))
    }
    // Avant d'écrire, chaque adresse calcule l'empreinte de sa boîte (crypto.subtle, hors de la boucle d'événements) :
    // sur une machine lente, un envoi d'un tour de boucle finissait avant que le second ne commence (CI du 08/12/2026).
    // Un envoi dure donc jusqu'à ce qu'un second soit en cours (200 ms au plus : le dernier lot n'a qu'une adresse), puis
    // 30 ms encore, le temps qu'un troisième commence si le plafond venait à céder.
    const attendre = (ms: number) => new Promise<void>((resoudre) => { setTimeout(resoudre, ms) })
    envoi.duree = async () => {
      const fin = Date.now() + 200
      while (envoi.enCours < 2 && Date.now() < fin) await attendre(1)
      await attendre(30)
    }
    const res = await cloturer(S, { statut: 'terminee', statutAttendu: 'en_cours', prevenirDeclarant: true })
    expect((await res.json()).cloture).toEqual({ declarantPrevenu: true, rattaches: 6, rattachesPrevenus: 6 })
    expect(simulQr.emailsSimples).toHaveLength(7)
    expect(envoi.maxDeFront).toBe(2)
  })
})

describe('un e-mail par adresse et par clôture', () => {
  const R_A = '6b000000-0000-4000-8000-000000000001'
  const R_B = '6c000000-0000-4000-8000-000000000001'
  const R_C = '6d000000-0000-4000-8000-000000000001'

  beforeEach(() => {
    baseQr.table('signalements_qr').push(
      A.ligneSignalementQr(R_B, A.C1, 22, { signalement_lie_id: S, email: 'tiers+lot2@exemple.test' }),
      A.ligneSignalementQr(R_A, A.C1, 21, { signalement_lie_id: S, email: 'tiers@exemple.test' }),
      A.ligneSignalementQr(R_C, A.C1, 23, { signalement_lie_id: S, email: ' Tiers@Exemple.test ', statut: 'acceptee' }),
    )
  })

  it('même adresse à la casse et aux espaces près : UN e-mail, au numéro du plus ancien, qui cite l’autre ; la variante « + » reçoit le sien, à SON adresse', async () => {
    const res = await cloturer(S, { statut: 'terminee', statutAttendu: 'en_cours', prevenirDeclarant: true, commentaire: 'Réparé ce matin.' })
    expect((await res.json()).cloture).toEqual({ declarantPrevenu: true, rattaches: 3, rattachesPrevenus: 3 })
    expect([...destinataires()].sort((a, b) => a.localeCompare(b))).toEqual(['declarant@exemple.test', 'tiers@exemple.test', 'tiers+lot2@exemple.test'].sort((a, b) => a.localeCompare(b)))
    const message = messagePour('tiers@exemple.test')
    expect(message?.subject).toBe('Votre signalement n° 6B000000 est traité — Parc Bois Fictif')
    expect(message?.html).toContain('Ce message vaut aussi pour votre signalement n° 6D000000, clôturé en même temps.')
    expect(message?.html).not.toContain('6C000000')
    // Le « + » n'est pas un alias partout : on écrit à l'adresse saisie, pour son seul signalement.
    const variante = messagePour('tiers+lot2@exemple.test')
    expect(variante?.subject).toBe('Votre signalement n° 6C000000 est traité — Parc Bois Fictif')
    expect(variante?.html).not.toMatch(/vaut aussi/)
    expect(messagePour('declarant@exemple.test')?.html).not.toMatch(/vaut aussi/)
    // Chaque signalement garde la trace de l'envoi et du commentaire adressé.
    for (const id of [R_A, R_B, R_C]) expect(ligne(id)).toMatchObject({ statut: 'terminee', cloture_email_envoye_le: expect.any(String), cloture_commentaire: 'Réparé ce matin.' })
  })

  it('vingt rattachés déposés aux variantes « + » d’un tiers : chacun à son adresse, mais sa boîte n’en reçoit pas plus de 10 par heure', async () => {
    compterLesLimites()
    const victimes = Array.from({ length: 20 }, (_, n) => ({ id: `8${String(n).padStart(2, '0')}00000-0000-4000-8000-000000000001`, email: `victime+${n}@exemple.test` }))
    victimes.forEach((v, n) => baseQr.table('signalements_qr').push(A.ligneSignalementQr(v.id, A.C1, 30 + n, { signalement_lie_id: S, email: v.email })))
    const res = await cloturer(S, { statut: 'terminee', statutAttendu: 'en_cours', prevenirDeclarant: true })
    expect((await res.json()).cloture).toEqual({ declarantPrevenu: true, rattaches: 23, rattachesPrevenus: 13 })
    const recus = destinataires().filter((a) => a.startsWith('victime'))
    expect(recus).toHaveLength(10)
    expect(new Set(recus).size).toBe(10)
    const ecartees = victimes.filter((v) => !recus.includes(v.email))
    expect(ecartees).toHaveLength(10)
    for (const v of ecartees) {
      expect(ligne(v.id)).toMatchObject({ statut: 'terminee', cloture_email_envoye_le: null, cloture_email_erreur: ERREURS_EMAIL_CLOTURE_QR.limite })
    }
    // Les dix refus par boîte n'ont consommé aucune limite par signalement.
    const consommees = limiteur.mock.calls.map(([c]) => String(c))
    for (const v of ecartees) expect(consommees).not.toContain(`qr_cloture_email_${v.id}`)
  })

  it('le signalement demandé est de la même adresse (à la casse près) : l’objet porte SON numéro, le corps cite les rattachés de cette adresse', async () => {
    ligne(S).email = 'TIERS@exemple.test'
    const res = await cloturer(S, { statut: 'terminee', statutAttendu: 'en_cours', prevenirDeclarant: true })
    expect((await res.json()).cloture).toEqual({ declarantPrevenu: true, rattaches: 3, rattachesPrevenus: 3 })
    expect(destinataires()).toHaveLength(2)
    const message = messagePour('TIERS@exemple.test')
    expect(message?.subject).toBe('Votre signalement n° 5F000000 est traité — Parc Bois Fictif')
    expect(message?.html).toContain('Ce message vaut aussi pour vos signalements n° 6B000000 et n° 6D000000, clôturés en même temps.')
    expect(messagePour('tiers+lot2@exemple.test')?.subject).toBe('Votre signalement n° 6C000000 est traité — Parc Bois Fictif')
  })

  it('refus du service pour cette adresse : chacun de ses signalements le dit, sans commentaire enregistré ; la variante « + », elle, est prévenue', async () => {
    envoi.refusees = ['tiers@exemple.test']
    const res = await cloturer(S, { statut: 'terminee', statutAttendu: 'en_cours', prevenirDeclarant: true, commentaire: 'Réparé.' })
    expect((await res.json()).cloture).toEqual({ declarantPrevenu: true, rattaches: 3, rattachesPrevenus: 1 })
    for (const id of [R_A, R_C]) {
      expect(ligne(id)).toMatchObject({ statut: 'terminee', cloture_commentaire: null, cloture_email_envoye_le: null, cloture_email_erreur: 'adresse refusée : [e-mail]' })
    }
    expect(ligne(R_B)).toMatchObject({ statut: 'terminee', cloture_commentaire: 'Réparé.', cloture_email_envoye_le: expect.any(String) })
    expect(ligne(S).cloture_commentaire).toBe('Réparé.')
  })
})

describe('trace de l’envoi : seulement sur la ligne de CETTE clôture', () => {
  it('rouvert puis clôturé de nouveau pendant l’envoi : l’état de la première clôture n’est pas écrit sur la seconde', async () => {
    const SECONDE = '2026-12-07T10:00:00.000+00:00'
    // Pendant l'envoi de l'e-mail, un collègue rouvre le signalement puis le clôture autrement : autre date de clôture.
    envoi.pendant = () => { Object.assign(ligne(S), { statut: 'annulee', cloture_le: SECONDE, cloture_commentaire: null, cloture_email_envoye_le: null, cloture_email_erreur: null }) }
    const res = await cloturer(S, { statut: 'terminee', statutAttendu: 'en_cours', prevenirDeclarant: true, commentaire: 'Première clôture.' })
    expect(res.status).toBe(200)
    expect((await res.json()).cloture.declarantPrevenu).toBe(true)
    expect(simulQr.emailsSimples).toHaveLength(1)
    expect(ligne(S)).toMatchObject({ statut: 'annulee', cloture_le: SECONDE, cloture_commentaire: null, cloture_email_envoye_le: null, cloture_email_erreur: null })
  })
})

describe('rattachements : portée à chaque niveau, cycle, profondeur, plafond', () => {
  const chaine = (n: number) => `9${n}000000-0000-4000-8000-000000000001`

  it('cycle de rattachements : chaque signalement n’est clôturé qu’une fois, la demande se termine', async () => {
    // S ← 1 ← 2 ← 3, et S lui-même rattaché à 3 : la boucle est fermée.
    for (let n = 1; n <= 3; n++) {
      baseQr.table('signalements_qr').push(A.ligneSignalementQr(chaine(n), A.C1, 20 + n, { signalement_lie_id: n === 1 ? S : chaine(n - 1), email: `boucle${n}@exemple.test` }))
    }
    ligne(S).signalement_lie_id = chaine(3)
    expect((await (await compter(S)).json()).ouverts).toBe(3)
    const res = await cloturer(S, { statut: 'terminee', statutAttendu: 'en_cours', prevenirDeclarant: false })
    expect((await res.json()).cloture.rattaches).toBe(3)
    for (const id of [S, chaine(1), chaine(2), chaine(3)]) expect(ecritures(id)).toHaveLength(1)
    expect(journal()).toHaveLength(4)
  })

  it('profondeur : cinq niveaux suivis, le sixième reste ouvert', async () => {
    for (let n = 1; n <= 6; n++) {
      baseQr.table('signalements_qr').push(A.ligneSignalementQr(chaine(n), A.C1, 20 + n, { signalement_lie_id: n === 1 ? S : chaine(n - 1), email: `niveau${n}@exemple.test` }))
    }
    expect((await (await compter(S)).json()).ouverts).toBe(5)
    const res = await cloturer(S, { statut: 'terminee', statutAttendu: 'en_cours', prevenirDeclarant: false })
    expect((await res.json()).cloture.rattaches).toBe(5)
    expect(ligne(chaine(5)).statut).toBe('terminee')
    expect(ligne(chaine(6)).statut).toBe('en_attente')
  })

  it('plafond : 50 rattachés par demande, les suivants restent ouverts', async () => {
    for (let n = 0; n < 60; n++) {
      const id = `a${String(n).padStart(3, '0')}0000-0000-4000-8000-000000000001`
      baseQr.table('signalements_qr').push(A.ligneSignalementQr(id, A.C1, n, { signalement_lie_id: S, email: `voisin${n}@exemple.test`, created_at: `2026-11-11T10:${String(n).padStart(2, '0')}:00+00:00` }))
    }
    expect((await (await compter(S)).json()).ouverts).toBe(50)
    const res = await cloturer(S, { statut: 'terminee', statutAttendu: 'en_cours', prevenirDeclarant: false })
    expect((await res.json()).cloture.rattaches).toBe(50)
    expect(baseQr.table('signalements_qr').filter((l) => l.signalement_lie_id === S && l.statut === 'en_attente')).toHaveLength(10)
  })

  describe('gestionnaire G1', () => {
    const HORS = '9a000000-0000-4000-8000-000000000001'
    const DESSOUS = '9b000000-0000-4000-8000-000000000001'

    beforeEach(() => { A.connecterQr(A.COMPTE_G1) })

    it('rattaché hors de sa portée avec, dessous, un rattaché dans sa portée : ni l’un ni l’autre (on ne traverse pas ce qu’il ne voit pas)', async () => {
      baseQr.table('signalements_qr').push(
        A.ligneSignalementQr(HORS, A.C3, 21, { signalement_lie_id: S, email: 'ailleurs@exemple.test' }),
        A.ligneSignalementQr(DESSOUS, A.C1, 22, { signalement_lie_id: HORS, email: 'dessous@exemple.test' }),
      )
      expect((await (await compter(S)).json()).ouverts).toBe(0)
      const res = await cloturer(S, { statut: 'terminee', statutAttendu: 'en_cours', prevenirDeclarant: true })
      expect((await res.json()).cloture).toEqual({ declarantPrevenu: true, rattaches: 0, rattachesPrevenus: 0 })
      expect(ligne(HORS).statut).toBe('en_attente')
      expect(ligne(DESSOUS).statut).toBe('en_attente')
      expect(destinataires()).toEqual(['declarant@exemple.test'])
      // Le super admin, lui, verrait les deux.
      simulQr.user = ADMIN_QR
      expect((await (await compter(S)).json()).ouverts).toBe(2)
    })

    it('le plafond de 50 s’applique après le filtre de la portée : 60 rattachés hors portée, plus anciens, ne cachent pas les siens', async () => {
      for (let n = 0; n < 60; n++) {
        const id = `b${String(n).padStart(3, '0')}0000-0000-4000-8000-000000000001`
        baseQr.table('signalements_qr').push(A.ligneSignalementQr(id, A.C3, n, { signalement_lie_id: S, email: `ailleurs${n}@exemple.test`, created_at: `2026-11-01T10:${String(n).padStart(2, '0')}:00+00:00` }))
      }
      baseQr.table('signalements_qr').push(
        A.ligneSignalementQr(HORS, A.C1, 21, { signalement_lie_id: S, email: 'sien1@exemple.test' }),
        A.ligneSignalementQr(DESSOUS, A.C1, 22, { signalement_lie_id: S, email: 'sien2@exemple.test' }),
      )
      expect((await (await compter(S)).json()).ouverts).toBe(2)
      const res = await cloturer(S, { statut: 'terminee', statutAttendu: 'en_cours', prevenirDeclarant: false })
      expect((await res.json()).cloture.rattaches).toBe(2)
      expect(baseQr.table('signalements_qr').filter((l) => l.copropriete_id === A.C3 && l.statut === 'terminee')).toEqual([])
    })
  })
})

describe('l’échec d’un e-mail ne bloque jamais le changement de statut', () => {
  it('refus du service : 200, statut changé, raison enregistrée sans adresse, rien de l’adresse au journal serveur', async () => {
    envoi.resultat = { success: false, error: 'boîte refusée : declarant@exemple.test' }
    const res = await cloturer(S, { statut: 'terminee', statutAttendu: 'en_cours', prevenirDeclarant: true, commentaire: 'Réparé.' })
    expect(res.status).toBe(200)
    const corps = await res.json()
    expect(corps.cloture).toEqual({ declarantPrevenu: false, rattaches: 0, rattachesPrevenus: 0 })
    // L'e-mail n'est pas parti : le commentaire n'est pas enregistré (il n'a été adressé à personne).
    expect(ligne(S)).toMatchObject({ statut: 'terminee', cloture_commentaire: null, cloture_email_envoye_le: null, cloture_email_erreur: 'boîte refusée : [e-mail]' })
    expect(ecritures(S).map((e) => (e.valeurs as { cloture_commentaire?: unknown }).cloture_commentaire)).toEqual([null, null])
    expect(simulQr.logger.error).toHaveBeenCalledTimes(1)
    expect(texteJournalServeurQr()).not.toContain('declarant@exemple.test')
    expect(JSON.stringify(corps)).not.toMatch(/refus|exemple.test|Réparé/)
    expect(journal()).toHaveLength(1)
  })

  it('exception du service : 200, statut changé, erreur générique enregistrée', async () => {
    envoi.resultat = 'exception'
    const res = await cloturer(S, { statut: 'annulee', statutAttendu: 'en_cours', prevenirDeclarant: true })
    expect(res.status).toBe(200)
    expect((await res.json()).cloture.declarantPrevenu).toBe(false)
    expect(ligne(S)).toMatchObject({ statut: 'annulee', cloture_email_erreur: ERREURS_EMAIL_CLOTURE_QR.interne })
    expect(texteJournalServeurQr()).not.toContain('declarant@exemple.test')
  })

  it('un rattaché refusé par le service : les autres e-mails partent, le bilan le dit', async () => {
    poserRattaches()
    envoi.refusees = ['voisin@exemple.test']
    const res = await cloturer(S, { statut: 'terminee', statutAttendu: 'en_cours', prevenirDeclarant: true })
    expect((await res.json()).cloture).toEqual({ declarantPrevenu: true, rattaches: 2, rattachesPrevenus: 1 })
    expect(ligne(R_OUVERT)).toMatchObject({ statut: 'terminee', cloture_email_envoye_le: null, cloture_email_erreur: 'adresse refusée : [e-mail]' })
    expect(ligne(R_CHAINE).cloture_email_envoye_le).toEqual(expect.any(String))
  })

  it('déclarant sans adresse : aucun envoi tenté, raison enregistrée', async () => {
    ligne(S).email = ''
    const res = await cloturer(S, { statut: 'terminee', statutAttendu: 'en_cours', prevenirDeclarant: true })
    expect(res.status).toBe(200)
    expect(simulQr.emailsSimples).toEqual([])
    expect(ligne(S).cloture_email_erreur).toBe(ERREURS_EMAIL_CLOTURE_QR.adresse)
  })

  it('raison d’un refus très longue : bornée à 500 caractères sans couper un caractère en deux', async () => {
    envoi.resultat = { success: false, error: `${'x'.repeat(499)}🙂🙂 suite` }
    await cloturer(S, { statut: 'terminee', statutAttendu: 'en_cours', prevenirDeclarant: true })
    const erreur = String(ligne(S).cloture_email_erreur)
    expect(Array.from(erreur)).toHaveLength(500)
    expect(erreur.endsWith('🙂')).toBe(true)
    expect(() => encodeURIComponent(erreur)).not.toThrow()
  })

  it('état de l’envoi impossible à enregistrer (panne de la base après l’e-mail) : 200 quand même, avertissement avec le code seul', async () => {
    const from = baseQr.client.from
    const espion = vi.spyOn(baseQr.client, 'from').mockImplementation((table: string, rappel?: () => void) => {
      const q = from(table, rappel)
      if (table !== 'signalements_qr') return q
      const update = q.update as (v: Record<string, unknown>) => unknown
      q.update = (v: Record<string, unknown>) => {
        if ('statut' in v) return update(v)
        baseQr.etat.erreursPonctuelles.signalements_qr = { code: 'XX000', message: 'panne interne avec declarant@exemple.test' }
        return update(v)
      }
      return q
    })
    try {
      const res = await cloturer(S, { statut: 'terminee', statutAttendu: 'en_cours', prevenirDeclarant: true })
      expect(res.status).toBe(200)
      expect((await res.json()).cloture.declarantPrevenu).toBe(true)
    } finally {
      espion.mockRestore()
    }
    expect(simulQr.emailsSimples).toHaveLength(1)
    expect(texteJournalServeurQr()).toContain('XX000')
    expect(texteJournalServeurQr()).not.toContain('declarant@exemple.test')
  })
})

describe('colonnes de la migration 20261207 absentes (42703 / PGRST204)', () => {
  beforeEach(() => {
    poserRattaches()
    baseQr.etat.colonnesAbsentes = { signalements_qr: [...COLONNES_CLOTURE_QR] }
  })

  it('le statut change (avec sa trace), l’e-mail part avec le commentaire, rien n’est enregistré de l’envoi ; repli journalisé une fois', async () => {
    const res = await cloturer(S, { statut: 'terminee', statutAttendu: 'en_cours', prevenirDeclarant: true, commentaire: 'Réparé ce matin.' })
    expect(res.status).toBe(200)
    expect((await res.json()).cloture).toEqual({ declarantPrevenu: true, rattaches: 2, rattachesPrevenus: 2 })
    for (const id of [S, R_OUVERT, R_CHAINE]) {
      expect(ligne(id).statut).toBe('terminee')
      expect(ligne(id).statut_modifie_par).toBe(ADMIN_QR.id)
      for (const colonne of COLONNES_CLOTURE_QR) expect(ligne(id)[colonne]).toBeUndefined()
    }
    expect(simulQr.emailsSimples).toHaveLength(3)
    for (const m of simulQr.emailsSimples) expect(m.html).toContain('Réparé ce matin.')
    // Aucune écriture de l'état de l'envoi n'est tentée : une seule écriture par signalement.
    for (const id of [S, R_OUVERT, R_CHAINE]) expect(ecritures(id)).toHaveLength(1)
    const replis = simulQr.logger.warn.mock.calls.map((c) => String(c[0])).filter((m) => m.includes('07/12/2026'))
    expect(replis).toEqual(['[VITFIX SIGNAL] migration du 07/12/2026 absente : repli (colonnes de clôture)'])
    expect(simulQr.logger.error).not.toHaveBeenCalled()
    // Le journal garde la trace de la demande (jamais le texte du commentaire).
    expect(journal()[0].details).toEqual({ de: 'en_cours', vers: 'terminee', prevenirDeclarant: true, commentaire: true })
    expect(JSON.stringify(journal())).not.toContain('Réparé')
  })

  it('rejeu : toujours aucun double envoi (il ne dépend pas de ces colonnes)', async () => {
    const corps = { statut: 'terminee', statutAttendu: 'en_cours', prevenirDeclarant: true }
    await cloturer(S, corps)
    expect((await cloturer(S, corps)).status).toBe(409)
    expect((await cloturer(S, { statut: 'terminee', prevenirDeclarant: true })).status).toBe(200)
    expect(simulQr.emailsSimples).toHaveLength(3)
  })

  it('migration du 11/11/2026 absente elle aussi : statut écrit seul, l’e-mail part quand même', async () => {
    simulerProductionAvant1111Qr(baseQr)
    baseQr.etat.colonnesAbsentes.signalements_qr = [...baseQr.etat.colonnesAbsentes.signalements_qr, ...COLONNES_CLOTURE_QR]
    const res = await cloturer(S, { statut: 'terminee', statutAttendu: 'en_cours', prevenirDeclarant: true })
    expect(res.status).toBe(200)
    expect(ecritures(S).at(-1)?.valeurs).toEqual({ statut: 'terminee' })
    expect(ligne(S).statut).toBe('terminee')
    expect(destinataires()).toContain('declarant@exemple.test')
    expect(simulQr.logger.error).not.toHaveBeenCalled()
  })

  it.each(['postgrest', 'postgres'] as const)('seules les colonnes de trace du 11/11 manquent (message de %s) : les colonnes de clôture sont quand même écrites', async (format) => {
    baseQr.etat.colonnesAbsentes = { signalements_qr: ['statut_modifie_le', 'statut_modifie_par', 'statut_modifie_profil'] }
    baseQr.etat.formatColonneAbsenteEcrite = format
    await cloturer(S, { statut: 'terminee', statutAttendu: 'en_cours', prevenirDeclarant: true, commentaire: 'Réparé.' })
    expect(ligne(S)).toMatchObject({ statut: 'terminee', cloture_le: expect.any(String), cloture_commentaire: 'Réparé.', cloture_email_envoye_le: expect.any(String) })
    // Un seul repli : celui de la trace ; les colonnes de clôture n'ont pas été écartées à tort.
    expect(simulQr.logger.warn.mock.calls.map((c) => String(c[0])).filter((m) => m.includes('07/12/2026'))).toEqual([])
    expect(ecritures(S).filter((e) => 'statut' in (e.valeurs as object))).toHaveLength(1)
  })

  it('absence retenue dix minutes par isolat : UNE tentative vouée à l’échec, puis les colonnes de clôture ne sont plus essayées ; passé ce délai, elles le sont de nouveau', async () => {
    const SUIVANT = '6e000000-0000-4000-8000-000000000001'
    baseQr.table('signalements_qr').push(A.ligneSignalementQr(SUIVANT, A.C1, 16, { email: 'suivant@exemple.test' }))
    const tentatives = tentativesEcriture()
    const temps = horloge()
    const avecCloture = () => tentatives.valeurs.filter((v) => 'cloture_le' in v)
    try {
      // Première clôture (trois signalements) : le premier essai échoue, tout le reste part sans ces colonnes.
      expect((await cloturer(S, { statut: 'terminee', statutAttendu: 'en_cours', prevenirDeclarant: false })).status).toBe(200)
      expect(avecCloture()).toHaveLength(1)
      expect(tentatives.valeurs).toHaveLength(4)
      // Neuf minutes plus tard : une seule écriture, sans essai perdu.
      temps.avancer(9 * 60 * 1000)
      tentatives.valeurs.length = 0
      expect((await cloturer(LIBRE, { statut: 'annulee', statutAttendu: 'en_attente', prevenirDeclarant: true })).status).toBe(200)
      expect(tentatives.valeurs).toHaveLength(1)
      expect(avecCloture()).toEqual([])
      expect(ligne(LIBRE).statut).toBe('annulee')
      expect(destinataires()).toEqual(['sans-lien@exemple.test'])
      // Passé dix minutes depuis le dernier constat : les colonnes sont réessayées (et, ici, manquent toujours).
      temps.avancer(MEMOIRE_MIGRATION_CLOTURE_ABSENTE_MS - 9 * 60 * 1000 + 1)
      tentatives.valeurs.length = 0
      expect((await cloturer(SUIVANT, { statut: 'annulee', statutAttendu: 'en_attente', prevenirDeclarant: false })).status).toBe(200)
      expect(avecCloture()).toHaveLength(1)
      expect(tentatives.valeurs).toHaveLength(2)
    } finally {
      tentatives.fin()
      temps.fin()
    }
    // Le repli n'est journalisé qu'une fois par isolat.
    expect(simulQr.logger.warn.mock.calls.map((c) => String(c[0])).filter((m) => m.includes('colonnes de clôture'))).toHaveLength(1)
  })

  it('la migration arrive en cours de route : la clôture reste correcte pendant la mémoire (statut, e-mail), et les colonnes sont écrites dès qu’elle expire', async () => {
    const temps = horloge()
    try {
      await cloturer(S, { statut: 'terminee', statutAttendu: 'en_cours', prevenirDeclarant: false })
      // La migration vient d'être appliquée ; l'isolat ne le sait pas encore.
      baseQr.etat.colonnesAbsentes = {}
      const pendant = await cloturer(LIBRE, { statut: 'terminee', statutAttendu: 'en_attente', prevenirDeclarant: true, commentaire: 'Réparé.' })
      expect(pendant.status).toBe(200)
      expect((await pendant.json()).cloture.declarantPrevenu).toBe(true)
      expect(ligne(LIBRE).statut).toBe('terminee')
      expect(ligne(LIBRE).cloture_le).toBeUndefined()
      expect(destinataires()).toEqual(['sans-lien@exemple.test'])
      // Dix minutes après le dernier constat d'absence : la clôture suivante écrit tout.
      temps.avancer(MEMOIRE_MIGRATION_CLOTURE_ABSENTE_MS + 1)
      Object.assign(ligne(LIBRE), { statut: 'en_attente' })
      await cloturer(LIBRE, { statut: 'terminee', statutAttendu: 'en_attente', prevenirDeclarant: true, commentaire: 'Réparé.' })
      expect(ligne(LIBRE)).toMatchObject({ statut: 'terminee', cloture_le: expect.any(String), cloture_commentaire: 'Réparé.', cloture_email_envoye_le: expect.any(String) })
    } finally {
      temps.fin()
    }
  })

  it('message de PostgreSQL sur un UPDATE (cache de PostgREST pas encore rechargé) : la colonne est reconnue', async () => {
    baseQr.etat.formatColonneAbsenteEcrite = 'postgres'
    const res = await cloturer(S, { statut: 'terminee', statutAttendu: 'en_cours', prevenirDeclarant: true })
    expect(res.status).toBe(200)
    expect(ligne(S)).toMatchObject({ statut: 'terminee', statut_modifie_par: ADMIN_QR.id })
    expect(colonneNommeeQr({ message: 'column "cloture_le" of relation "signalements_qr" does not exist' })).toBe('cloture_le')
    expect(colonneNommeeQr({ message: 'column signalements_qr.statut_modifie_le does not exist' })).toBe('statut_modifie_le')
    expect(colonneNommeeQr({ message: 'Could not find the \'cloture_commentaire\' column of \'signalements_qr\' in the schema cache' })).toBe('cloture_commentaire')
    expect(colonneNommeeQr({ message: 'autre erreur' })).toBe('')
  })
})

describe('conservation : purge des commentaires et des raisons d’échec, 12 mois après la clôture', () => {
  const purges = () => baseQr.etat.appelsRpc.filter((a) => a.nom === 'signalements_qr_cloture_purger')

  const jetonsPris = () => limiteur.mock.calls.filter(([cle]) => cle === 'qr_purge_cloture')

  it('après une clôture : planifiée par after(), lancée APRÈS la réponse ; au plus une fois par jour (jeton qr_purge_cloture, 1 par 24 heures)', async () => {
    compterLesLimites()
    const res = await cloturer(S, { statut: 'terminee', statutAttendu: 'en_cours', prevenirDeclarant: false })
    expect(res.status).toBe(200)
    // La réponse est prête : la purge n'a pas encore été lancée, elle attend dans after().
    expect(apres.taches).toHaveLength(1)
    expect(purges()).toEqual([])
    await executerApres()
    expect(purges()).toHaveLength(1)
    // Le jeton du jour est LU avant la purge (sans être pris), et pris une fois la purge réussie.
    expect(jetonLu.mock.calls.filter(([cle]) => cle === 'qr_purge_cloture')).toEqual([['qr_purge_cloture', 1, 24 * 60 * 60 * 1000]])
    expect(jetonsPris()).toEqual([['qr_purge_cloture', 1, 24 * 60 * 60 * 1000]])
    // Une autre clôture le même jour ne relance rien.
    await cloturer(LIBRE, { statut: 'annulee', statutAttendu: 'en_attente', prevenirDeclarant: false })
    await executerApres()
    await purgerCloturesSiBesoinQr()
    expect(purges()).toHaveLength(1)
    expect(jetonsPris()).toHaveLength(1)
  })

  it('la purge ne retarde pas la réponse : une base qui ne répond jamais à la purge n’empêche pas le 200', async () => {
    const rpcReel = baseQr.client.rpc
    const espion = vi.spyOn(baseQr.client, 'rpc').mockImplementation((nom: string, args?: Record<string, unknown>) =>
      (nom === 'signalements_qr_cloture_purger' ? new Promise<never>(() => { /* jamais de réponse */ }) : rpcReel(nom, args)))
    try {
      const res = await cloturer(S, { statut: 'terminee', statutAttendu: 'en_cours', prevenirDeclarant: true })
      expect(res.status).toBe(200)
      expect((await res.json()).cloture.declarantPrevenu).toBe(true)
      expect(apres.taches).toHaveLength(1)
      // La tâche, lancée après la réponse, reste en attente sans que personne ne l'attende.
      void apres.taches[0]()
      await new Promise<void>((resoudre) => { setImmediate(resoudre) })
      expect(espion.mock.calls.filter(([nom]) => nom === 'signalements_qr_cloture_purger')).toHaveLength(1)
    } finally {
      espion.mockRestore()
    }
  })

  it('changement d’un autre statut, demande rejouée, clôture refusée : aucune purge planifiée', async () => {
    await cloturer(S, { statut: 'acceptee', statutAttendu: 'en_cours' })
    await cloturer(S, { statut: 'terminee', statutAttendu: 'en_cours', prevenirDeclarant: false })
    expect(apres.taches).toEqual([])
    await cloturer(S, { statut: 'terminee', statutAttendu: 'acceptee', prevenirDeclarant: false })
    expect(apres.taches).toHaveLength(1)
    await cloturer(S, { statut: 'terminee', statutAttendu: 'terminee', prevenirDeclarant: false })
    await cloturer(S, { statut: 'annulee', statutAttendu: 'terminee', prevenirDeclarant: false })
    expect(apres.taches).toHaveLength(1)
  })

  it('after() indisponible (hors d’une requête) : la clôture réussit, la purge n’est pas lancée, un avertissement le dit', async () => {
    apres.indisponible = true
    expect((await cloturer(S, { statut: 'terminee', statutAttendu: 'en_cours', prevenirDeclarant: false })).status).toBe(200)
    expect(purges()).toEqual([])
    expect(simulQr.logger.warn.mock.calls.map((c) => String(c[0]))).toContain('[VITFIX SIGNAL] purge des clôtures non planifiée')
  })

  it('panne de la purge : le jeton du jour n’est PAS pris — le prochain appel réessaie ; avertissement avec le code seul', async () => {
    compterLesLimites()
    baseQr.etat.fonctions.signalements_qr_cloture_purger = () => ({ error: { code: 'XX000', message: 'panne avec declarant@exemple.test' } })
    expect(await purgerCloturesQr()).toEqual({ ok: false, raison: 'erreur' })
    expect(jetonsPris()).toEqual([])
    expect(texteJournalServeurQr()).toContain('XX000')
    expect(texteJournalServeurQr()).not.toContain('declarant@exemple.test')
    // Le filet réessaie donc le jour même, et encore après une exception de la base (qui ne remonte pas).
    await purgerCloturesSiBesoinQr()
    expect(purges()).toHaveLength(2)
    baseQr.etat.fonctions.signalements_qr_cloture_purger = () => { throw new Error('exception de la base') }
    await expect(purgerCloturesSiBesoinQr()).resolves.toBeUndefined()
    expect(await purgerCloturesQr()).toEqual({ ok: false, raison: 'erreur' })
    expect(purges()).toHaveLength(4)
    expect(jetonsPris()).toEqual([])
    // La base revient : la purge réussit et prend le jeton.
    baseQr.etat.fonctions.signalements_qr_cloture_purger = () => ({ data: 0 })
    await purgerCloturesSiBesoinQr()
    expect(purges()).toHaveLength(5)
    expect(jetonsPris()).toHaveLength(1)
  })

  it('migration non appliquée (fonction absente) : la clôture réussit, repli journalisé une fois, aucun jeton pris ; absence retenue dix minutes', async () => {
    delete baseQr.etat.fonctions.signalements_qr_cloture_purger
    const temps = horloge()
    try {
      expect((await cloturer(S, { statut: 'terminee', statutAttendu: 'en_cours', prevenirDeclarant: false })).status).toBe(200)
      await executerApres()
      expect(purges()).toHaveLength(1)
      // Pendant dix minutes, le filet ne rappelle pas une fonction qui n'existe pas.
      await purgerCloturesSiBesoinQr()
      expect(purges()).toHaveLength(1)
      temps.avancer(MEMOIRE_MIGRATION_CLOTURE_ABSENTE_MS + 1)
      await purgerCloturesSiBesoinQr()
      expect(purges()).toHaveLength(2)
      // L'appel du calendrier, lui, essaie toujours et dit ce qu'il a trouvé.
      expect(await purgerCloturesQr()).toEqual({ ok: false, raison: 'migration_absente' })
    } finally {
      temps.fin()
    }
    expect(jetonsPris()).toEqual([])
    const replis = simulQr.logger.warn.mock.calls.map((c) => String(c[0])).filter((m) => m.includes('07/12/2026'))
    expect(replis).toEqual(['[VITFIX SIGNAL] migration du 07/12/2026 absente : repli (purge des clôtures)'])
    expect(simulQr.logger.error).not.toHaveBeenCalled()
  })

  it('lignes effacées : leur nombre au journal du serveur, rien d’autre', async () => {
    baseQr.etat.fonctions.signalements_qr_cloture_purger = () => ({ data: 4 })
    expect(await purgerCloturesQr()).toEqual({ ok: true, lignes: 4 })
    expect(simulQr.logger.info).toHaveBeenCalledWith('[VITFIX SIGNAL] purge des clôtures', { lignes: 4 })
  })
})

describe('client de l’écran (lib/vitfixsignal/api)', () => {
  beforeEach(poserRattaches)

  it('changerStatutSignalementQr avec une clôture : corps et bilan lus sur la réponse réelle', async () => {
    const corps: unknown[] = []
    const fetchImpl = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
      corps.push(JSON.parse(String(init?.body)))
      return cloturer(S, JSON.parse(String(init?.body)))
    })
    const r = await changerStatutSignalementQr(S, 'terminee', null, fetchImpl as unknown as typeof fetch, 'en_cours', { prevenirDeclarant: true, commentaire: 'Réparé.' })
    expect(corps).toEqual([{ statut: 'terminee', statutAttendu: 'en_cours', prevenirDeclarant: true, commentaire: 'Réparé.' }])
    expect(r).toEqual({ ok: true, statut: 'terminee', misAJourLe: expect.any(String), cloture: { declarantPrevenu: true, rattaches: 2, rattachesPrevenus: 2 } })
  })

  it('case décochée : le commentaire n’est pas envoyé ; sans option de clôture, le corps d’avant', async () => {
    const corps: unknown[] = []
    const fetchImpl = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
      corps.push(JSON.parse(String(init?.body)))
      return Response.json({ signalement: { id: S, statut: 'terminee', misAJourLe: '2026-12-07T09:00:00+00:00' } })
    })
    await changerStatutSignalementQr(S, 'terminee', null, fetchImpl as unknown as typeof fetch, 'en_cours', { prevenirDeclarant: false, commentaire: 'Jamais envoyé.' })
    const sans = await changerStatutSignalementQr(S, 'acceptee', null, fetchImpl as unknown as typeof fetch, 'en_cours')
    expect(corps).toEqual([{ statut: 'terminee', statutAttendu: 'en_cours', prevenirDeclarant: false }, { statut: 'acceptee', statutAttendu: 'en_cours' }])
    expect(sans).toEqual({ ok: true, statut: 'terminee', misAJourLe: '2026-12-07T09:00:00+00:00' })
  })

  it('compterRattachesOuvertsQr : le nombre rendu par la route ; réponse inattendue : échec', async () => {
    const fetchImpl = vi.fn(async () => compter(S))
    expect(await compterRattachesOuvertsQr(S, null, fetchImpl as unknown as typeof fetch)).toMatchObject({ ok: true, ouverts: 2, rattaches: [{ id: R_OUVERT }, { id: R_CHAINE }] })
    const casse = vi.fn(async () => Response.json({ ouverts: 'deux' }))
    expect(await compterRattachesOuvertsQr(S, null, casse as unknown as typeof fetch)).toEqual({ ok: false, code: 'serveur' })
  })
})

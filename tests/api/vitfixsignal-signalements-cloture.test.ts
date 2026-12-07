// tests/api/vitfixsignal-signalements-cloture.test.ts
//
// Clôture d'un signalement (décision du 07/12/2026) — PATCH /api/vitfixsignal/signalements/[id] vers « terminee » ou
// « annulee », et GET /api/vitfixsignal/signalements/[id]/rattaches :
//   - e-mail au déclarant si le gestionnaire le demande (prevenirDeclarant), un texte par statut, commentaire échappé ;
//   - signalements rattachés (signalement_lie_id) encore ouverts : clôturés avec le même statut, chacun son e-mail (son
//     numéro), chacun sa ligne de journal ; déjà clos ou sans lien : intouchés ;
//   - portée du gestionnaire contrôlée aussi pour les rattachés ;
//   - aucun double envoi : l'e-mail ne suit qu'une écriture conditionnée par le statut lu, qui ne réussit qu'une fois ;
//   - colonnes de la migration 20261207 absentes : le statut change, l'e-mail part, rien n'est enregistré de l'envoi ;
//   - l'échec d'un e-mail ne bloque jamais le changement de statut ; aucune adresse au journal serveur ;
//   - la réponse ne porte que des nombres et des booléens.
// Données fictives.

import { beforeEach, describe, expect, it, vi } from 'vitest'

const envoi = vi.hoisted(() => ({
  /** Résultat forcé du prochain sendEmail (puis des suivants) ; null : accepté. 'exception' : le service lève. */
  resultat: null as null | { success: boolean; error?: string } | 'exception',
  /** Adresses refusées par le service (les autres sont acceptées). */
  refusees: [] as string[],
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
    sendEmail: vi.fn(async (m: import('../helpers/vitfixsignal-routes').MessageSimule) => {
      routes.simulQr.emailsSimples.push(m)
      if (envoi.resultat === 'exception') throw new Error('panne du service pour declarant@exemple.test')
      const adresse = Array.isArray(m.to) ? m.to[0] : m.to
      if (envoi.refusees.includes(adresse)) return { success: false, error: `adresse refusée : ${adresse}` }
      return envoi.resultat ?? { success: true, id: 'mail-simple' }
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
const { ERREUR_LIMITE_ENVOI_QR } = await import('@/lib/vitfixsignal/budget-emails')
const { COLONNES_CLOTURE_QR } = await import('@/lib/vitfixsignal/cloture')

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

beforeEach(() => {
  envoi.resultat = null
  envoi.refusees = []
  reinitialiserSimulQr()
  reinitialiserReplisQr()
  baseQr.reinitialiser()
  A.poserJeuAccesQr()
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
    expect(statut.valeurs).toEqual({
      statut: 'terminee', statut_modifie_le: expect.any(String), statut_modifie_par: ADMIN_QR.id, statut_modifie_profil: 'super_admin',
      cloture_commentaire: 'La fuite est réparée.\n<b>Merci</b> de votre patience.', cloture_email_envoye_le: null, cloture_email_erreur: null,
    })
    expect(etat.valeurs).toEqual({ cloture_email_envoye_le: expect.any(String), cloture_email_erreur: null })
    expect(ligne(S)).toMatchObject({ statut: 'terminee', cloture_email_envoye_le: expect.any(String), cloture_email_erreur: null })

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

  it('annulee : l’autre texte (« classé sans suite »), sans commentaire', async () => {
    const res = await cloturer(S, { statut: 'annulee', statutAttendu: 'en_cours', prevenirDeclarant: true })
    expect(res.status).toBe(200)
    expect(simulQr.emailsSimples[0].subject).toBe('Votre signalement n° 5F000000 est classé sans suite — Parc Bois Fictif')
    expect(simulQr.emailsSimples[0].html).toContain('classé sans suite')
    expect(ecritures(S)[0].valeurs).toMatchObject({ statut: 'annulee', cloture_commentaire: null })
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

  it('encore ouverts : clôturés avec le même statut, de proche en proche ; déjà clos et sans lien : intouchés', async () => {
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
    await cloturer(S, { statut: 'annulee', statutAttendu: 'en_cours', prevenirDeclarant: false })
    expect(journal().map((l) => [l.signalement_id, l.details])).toEqual([
      [S, { de: 'en_cours', vers: 'annulee', prevenirDeclarant: false, commentaire: false }],
      [R_OUVERT, { de: 'en_attente', vers: 'annulee', prevenirDeclarant: false, commentaire: false, clotureAvec: S }],
      [R_CHAINE, { de: 'acceptee', vers: 'annulee', prevenirDeclarant: false, commentaire: false, clotureAvec: S }],
    ])
    for (const l of journal()) expect(l).toMatchObject({ action: 'signalement.statut', copropriete_id: A.C1, cabinet_id: A.CAB, acteur_id: ADMIN_QR.id })
    expect(simulQr.emailsSimples).toEqual([])
  })

  it('GET rattaches : le nombre de ceux qui seront clôturés aussi (ouverts, de proche en proche)', async () => {
    const res = await compter(S)
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ ouverts: 2 })
    expect(await (await compter(LIBRE)).json()).toEqual({ ouverts: 0 })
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
    expect(await (await compter(S)).json()).toEqual({ ouverts: 2 })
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

  it('rejeu sans statutAttendu sur un signalement déjà clos : 200, aucun e-mail, commentaire et état de l’envoi intouchés', async () => {
    await cloturer(S, { statut: 'terminee', prevenirDeclarant: true, commentaire: 'Premier message.' })
    expect(simulQr.emailsSimples).toHaveLength(3)
    const envoyeLe = ligne(S).cloture_email_envoye_le
    const res = await cloturer(S, { statut: 'terminee', prevenirDeclarant: true, commentaire: 'Second message.' })
    expect(res.status).toBe(200)
    expect((await res.json()).cloture).toEqual({ declarantPrevenu: false, rattaches: 0, rattachesPrevenus: 0 })
    expect(simulQr.emailsSimples).toHaveLength(3)
    expect(ligne(S)).toMatchObject({ cloture_commentaire: 'Premier message.', cloture_email_envoye_le: envoyeLe })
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
    expect(simulQr.emailsSimples[0].subject).toContain('classé sans suite')
    expect(simulQr.emailsSimples[0].html).not.toContain('Premier message.')
    expect(ligne(S)).toMatchObject({ statut: 'annulee', cloture_commentaire: null })
  })

  it('au plus 3 e-mails de clôture par signalement et par jour : au-delà, le statut change sans e-mail, raison enregistrée', async () => {
    simulQr.refuser = [`qr_cloture_email_${S}`]
    const res = await cloturer(S, { statut: 'terminee', statutAttendu: 'en_cours', prevenirDeclarant: true })
    expect(res.status).toBe(200)
    expect((await res.json()).cloture).toEqual({ declarantPrevenu: false, rattaches: 2, rattachesPrevenus: 2 })
    expect(destinataires()).not.toContain('declarant@exemple.test')
    expect(ligne(S)).toMatchObject({ statut: 'terminee', cloture_email_envoye_le: null, cloture_email_erreur: ERREUR_LIMITE_ENVOI_QR })
    expect(simulQr.limites).toContain(`qr_cloture_email_${S}`)
  })
})

describe('l’échec d’un e-mail ne bloque jamais le changement de statut', () => {
  it('refus du service : 200, statut changé, raison enregistrée sans adresse, rien de l’adresse au journal serveur', async () => {
    envoi.resultat = { success: false, error: 'boîte refusée : declarant@exemple.test' }
    const res = await cloturer(S, { statut: 'terminee', statutAttendu: 'en_cours', prevenirDeclarant: true, commentaire: 'Réparé.' })
    expect(res.status).toBe(200)
    const corps = await res.json()
    expect(corps.cloture).toEqual({ declarantPrevenu: false, rattaches: 0, rattachesPrevenus: 0 })
    expect(ligne(S)).toMatchObject({ statut: 'terminee', cloture_email_envoye_le: null, cloture_email_erreur: 'boîte refusée : [e-mail]' })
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
    expect(ligne(S)).toMatchObject({ statut: 'annulee', cloture_email_erreur: 'erreur interne lors de l’envoi' })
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
    expect(ligne(S).cloture_email_erreur).toBe('adresse du déclarant absente')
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

  it('seules les colonnes de trace du 11/11 manquent : les colonnes de clôture sont quand même écrites', async () => {
    baseQr.etat.colonnesAbsentes = { signalements_qr: ['statut_modifie_le', 'statut_modifie_par', 'statut_modifie_profil'] }
    await cloturer(S, { statut: 'terminee', statutAttendu: 'en_cours', prevenirDeclarant: true, commentaire: 'Réparé.' })
    expect(ligne(S)).toMatchObject({ statut: 'terminee', cloture_commentaire: 'Réparé.', cloture_email_envoye_le: expect.any(String) })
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
    expect(await compterRattachesOuvertsQr(S, null, fetchImpl as unknown as typeof fetch)).toEqual({ ok: true, ouverts: 2 })
    const casse = vi.fn(async () => Response.json({ ouverts: 'deux' }))
    expect(await compterRattachesOuvertsQr(S, null, casse as unknown as typeof fetch)).toEqual({ ok: false, code: 'serveur' })
  })
})

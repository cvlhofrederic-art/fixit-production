// @vitest-environment node
// tests/api/btp-contas.test.ts — contas d'une société BTP : talões, faturas, recibos de l'équipe (04/12/2026).
//
// Ce que les routes promettent : l'employé (module « contas » en Lecture, défaut des salariés de terrain) enregistre ses
// dépenses avec leurs photos, ne voit que les siennes (et celles que le bureau a enregistrées à son nom), ne les modifie
// que tant qu'elles ne sont pas remboursées, ne marque jamais un remboursement ; la gestion (Complet) voit toute la
// société, enregistre au nom d'un employé, marque les remboursements. Le type d'un justificatif se lit dans ses octets ;
// chaque dépôt pose une durée de cache. Faux Supabase (tables et stockage) : aucune donnée réelle.

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { NextRequest } from 'next/server'
import type { FauxBase, Ligne } from '../helpers/faux-supabase-btp'

const etat = vi.hoisted(() => ({
  base: null as unknown as FauxBase,
  compte: null as null | { id: string; email?: string; app_metadata?: Record<string, unknown> },
  objets: new Map<string, { taille: number; cache?: string }>(),
  sansSeau: false,
  // Course simulée : appelé à chaque accès à une table, avant la requête.
  avantFrom: null as null | ((table: string) => void),
}))

vi.mock('@/lib/auth-helpers', async (io) => (await import('../helpers/mocks-routes-api')).authHelpersReels(io, () => etat.compte))
vi.mock('@/lib/rate-limit', async () => (await import('../helpers/mocks-routes-api')).rateLimitPermissif())
vi.mock('@/lib/logger', async () => (await import('../helpers/mocks-routes-api')).loggerSilencieux())
vi.mock('@/lib/supabase-server', async () => {
  const { fauxSupabase } = await import('../helpers/faux-supabase-btp')
  const signer = (seau: string, chemin: string) => `https://projet-test.supabase.co/storage/v1/object/sign/${seau}/${chemin}?token=x`
  const seau = (nom: string) => ({
    upload: async (chemin: string, octets: Uint8Array, options: { cacheControl?: string }) => (etat.sansSeau
      ? { data: null, error: { message: 'Bucket not found' } }
      : (etat.objets.set(`${nom}/${chemin}`, { taille: octets.length, cache: options.cacheControl }), { data: { path: chemin }, error: null })),
    remove: async (chemins: string[]) => { chemins.forEach(c => etat.objets.delete(`${nom}/${c}`)); return { data: [], error: null } },
    createSignedUrl: async (chemin: string) => ({ data: { signedUrl: signer(nom, chemin) }, error: null }),
    createSignedUrls: async (chemins: string[]) => ({ data: chemins.map(c => ({ path: c, signedUrl: signer(nom, c), error: null })), error: null }),
  })
  return { supabaseAdmin: { from: (t: string) => { etat.avantFrom?.(t); return fauxSupabase(etat.base).from(t) }, storage: { from: seau } } }
})

const { GET, POST, PATCH, DELETE } = await import('@/app/api/btp/contas/route')
const FICHIERS = await import('@/app/api/btp/contas/[id]/fichiers/route')
const { nouvelleBase, nouvelId, requetes } = await import('../helpers/faux-supabase-btp')
const { DUREE_CACHE_DEPOT } = await import('@/lib/storage/dossiers-depot')

const SOCIETE = '6f1c2b3a-0000-4000-8000-000000000001'
const AUTRE = '6f1c2b3a-0000-4000-8000-000000000002'
const FICHE_JOAO = '6f1c2b3a-1111-4000-8000-000000000001'
const FICHE_RUI = '6f1c2b3a-1111-4000-8000-000000000002'
const OBRA = '6f1c2b3a-2222-4000-8000-000000000001'
const OBRA_AUTRE = '6f1c2b3a-2222-4000-8000-000000000002'
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0])
const PDF = new TextEncoder().encode('%PDF-1.7\n% talão\n')
const SEAU = 'contas-btp'

let n = 0
const idCompte = () => `6f1c2b3a-9999-4000-8000-${String((n += 1)).padStart(12, '0')}`

const gerant = () => { etat.compte = { id: SOCIETE, email: 'patrao@exemple.test', app_metadata: { role: 'pro_societe' } } }
function employe(role: string, email: string, derogations: Ligne[] = []): string {
  const id = idCompte()
  etat.compte = { id, email, app_metadata: { role: 'pro_societe', pro_team_role: role, company_id: SOCIETE } }
  const ligneEquipe = idCompte()
  etat.base.lignes.pro_team_members = [{ id: ligneEquipe, user_id: id, company_id: SOCIETE, is_active: true }]
  etat.base.lignes.pro_role_permissions = derogations.map(d => ({ member_id: ligneEquipe, company_id: SOCIETE, ...d }))
  return id
}

const appel = (methode: string, chemin: string, corps?: BodyInit) =>
  new NextRequest(`https://vitfix.io${chemin}`, { method: methode, headers: { Authorization: 'Bearer t' }, body: corps })
// Corps JSON lus librement par les assertions (forme vérifiée par chaque expect).
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const lire = async (res: Response) => ({ status: res.status, corps: (await res.json()) as Record<string, any> })

function envoi(champs: Record<string, string>, fichiers: Array<[Uint8Array, string]> = [[JPEG, 'talao.jpg']]) {
  const f = new FormData()
  for (const [k, v] of Object.entries({ date: '2026-12-03', categorie: 'peage', valeur: '12,40', payePar: 'societe', ...champs })) f.set(k, v)
  for (const [octets, nom] of fichiers) f.append('fichier', new File([octets as Uint8Array<ArrayBuffer>], nom, { type: 'image/jpeg' }))
  return f
}
const creer = async (champs: Record<string, string> = {}, fichiers?: Array<[Uint8Array, string]>) =>
  lire(await POST(appel('POST', '/api/btp/contas', envoi(champs, fichiers))))
const mois = async (m = '2026-12', liens = false) => lire(await GET(appel('GET', `/api/btp/contas?mois=${m}${liens ? '&liens=1' : ''}`)))
const corriger = async (corps: Record<string, unknown>) => lire(await PATCH(appel('PATCH', '/api/btp/contas', JSON.stringify(corps))))
const retirer = async (id: string) => lire(await DELETE(appel('DELETE', `/api/btp/contas?id=${id}`)))
const contexte = (id: string) => ({ params: Promise.resolve({ id }) })
const alpha = (a: string, b: string) => a.localeCompare(b)

/** Course : au rang-ième accès à contas_btp (l'écriture qui suit la lecture de la route), la conta change sous elle. */
function changerAvantEcriture(rang: number, changement: () => void) {
  let acces = 0
  etat.avantFrom = (table) => {
    if (table !== 'contas_btp') return
    acces += 1
    if (acces === rang) changement()
  }
}

/** Conta déjà en base. */
function contaEnBase(champs: Ligne = {}): Ligne & { id: string } {
  const ligne: Ligne & { id: string } = {
    id: nouvelId(), owner_id: SOCIETE, auteur_id: SOCIETE, membre_id: null, nom_employe: 'Gerência', date_depense: '2026-12-02',
    categorie: 'carburant', valeur: 60, fournisseur: 'Galp', description: null, chantier_id: null, paye_par: 'societe',
    rembourse_le: null, created_at: '2026-12-02T10:00:00Z', ...champs,
  }
  etat.base.lignes.contas_btp.push(ligne)
  return ligne
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-04T10:00:00Z'))
  etat.objets.clear()
  etat.sansSeau = false
  etat.avantFrom = null
  etat.base = nouvelleBase({
    membres_btp: [
      { id: FICHE_JOAO, owner_id: SOCIETE, prenom: 'João', nom: 'Silva', email: 'joao@exemple.test', actif: true, salaire_net_mensuel: 1500 },
      { id: FICHE_RUI, owner_id: SOCIETE, prenom: 'Rui', nom: 'Costa', email: 'rui@exemple.test', actif: true },
    ],
    chantiers_btp: [
      { id: OBRA, owner_id: SOCIETE, titre: 'Moradia Gaia', statut: 'En cours' },
      { id: OBRA_AUTRE, owner_id: AUTRE, titre: 'Obra de outra empresa', statut: 'En cours' },
    ],
    contas_btp: [],
    contas_btp_fichiers: [],
  })
})
afterEach(() => { vi.useRealTimers() })

describe('accès', () => {
  it('sans session : 401 ; compte qui n’est pas une société BTP : 403 avant de lire l’envoi', async () => {
    etat.compte = null
    expect((await mois()).status).toBe(401)
    etat.compte = { id: idCompte(), app_metadata: { role: 'artisan' } }
    expect((await creer()).corps.error).toBe('reserve_btp')
    expect(etat.objets.size).toBe(0)
  })

  it('module fermé par le gérant à cet employé : 403, rien n’est lu ni écrit', async () => {
    employe('OUVRIER', 'joao@exemple.test', [{ module_id: 'contas', access_level: 'NONE' }])
    expect((await mois()).corps.error).toBe('acces_refuse')
    expect((await creer()).status).toBe(403)
    expect(etat.base.lignes.contas_btp).toEqual([])
  })

  it('migration non appliquée : lecture « indisponible », écriture 503 sans fichier orphelin', async () => {
    gerant()
    etat.base.erreurs.push({ table: 'contas_btp', operation: 'select', erreur: { code: '42P01', message: 'relation does not exist' } })
    expect((await mois()).corps).toMatchObject({ disponible: false })
    etat.base.erreurs = [{ table: 'contas_btp', operation: 'insert', erreur: { code: 'PGRST205', message: 'table absente' } }]
    expect(await creer()).toMatchObject({ status: 503, corps: { error: 'migration_requise' } })
    etat.base.erreurs = []
    etat.sansSeau = true
    expect(await creer()).toMatchObject({ status: 503, corps: { error: 'migration_requise' } })
    expect(etat.base.lignes.contas_btp).toEqual([])
    expect(etat.objets.size).toBe(0)
  })

  // Un fichier plein au plus par requête (OpenNext lit tout le corps en mémoire avant la route ; un Worker a 128 Mo) :
  // le navigateur envoie les justificatifs suivants un par un.
  it('envoi annoncé au-delà d’un fichier plein : 413 avant toute lecture', async () => {
    gerant()
    const requete = new NextRequest('https://vitfix.io/api/btp/contas', {
      method: 'POST', headers: { Authorization: 'Bearer t', 'content-length': String(12 * 1024 * 1024) }, body: envoi({}),
    })
    expect(await lire(await POST(requete))).toMatchObject({ status: 413, corps: { error: 'envoi_trop_lourd' } })
    expect(etat.base.journal).toEqual([])
  })

  it('justificatif déposé mais non enregistré en base : retiré du seau, conta retirée', async () => {
    gerant()
    etat.base.erreurs.push({ table: 'contas_btp_fichiers', operation: 'insert', erreur: { code: 'XX000', message: 'panne' } })
    expect((await creer({}, [[JPEG, 'a.jpg'], [PDF, 'b.pdf']])).status).toBe(500)
    expect(etat.objets.size).toBe(0)
    expect(etat.base.lignes.contas_btp).toEqual([])
  })
})

describe('l’employé (Lecture) : ses contas', () => {
  it('enregistre une conta avec sa photo, à son nom (fiche reliée par l’e-mail), cache posé', async () => {
    const id = employe('OUVRIER', 'JOAO@exemple.test')
    const { status, corps } = await creer({ chantierId: OBRA, fournisseur: ' Brisa  A1 ', payePar: 'employe' })
    expect(status).toBe(201)
    expect(corps.conta).toMatchObject({
      date: '2026-12-03', categorie: 'peage', valeur: 12.4, fournisseur: 'Brisa A1', chantierTitre: 'Moradia Gaia',
      payePar: 'employe', rembourseLe: null, nomEmploye: 'João Silva', membreId: FICHE_JOAO, propre: true, modifiable: true,
    })
    expect(corps.conta.fichiers).toEqual([expect.objectContaining({ nom: 'talao.jpg', type: 'image/jpeg', taille: JPEG.length })])
    expect(etat.base.lignes.contas_btp[0]).toMatchObject({ owner_id: SOCIETE, auteur_id: id })
    const [chemin] = [...etat.objets.keys()]
    expect(chemin).toMatch(new RegExp(`^${SEAU}/${SOCIETE}/${etat.base.lignes.contas_btp[0].id}_[0-9a-f-]{36}\\.jpg$`))
    expect(etat.objets.get(chemin)?.cache).toBe(DUREE_CACHE_DEPOT)
  })

  it('ne voit que ses contas et celles enregistrées à son nom, jamais celles d’un collègue', async () => {
    const id = employe('OUVRIER', 'joao@exemple.test')
    contaEnBase({ auteur_id: id, membre_id: FICHE_JOAO, nom_employe: 'João Silva' })
    contaEnBase({ auteur_id: SOCIETE, membre_id: FICHE_JOAO, nom_employe: 'João Silva', categorie: 'repas' })
    contaEnBase({ auteur_id: idCompte(), membre_id: FICHE_RUI, nom_employe: 'Rui Costa', categorie: 'materiaux' })
    const { corps } = await mois()
    expect(corps.contas.map((c: { categorie: string }) => c.categorie).sort(alpha)).toEqual(['carburant', 'repas'])
    expect(corps.gestion).toBe(false)
    // Ni la liste des employés ni leurs salaires, ni toutes les obras de la société.
    expect(corps.membres).toBeUndefined()
    expect(corps.chantiers).toBeUndefined()
    expect(JSON.stringify(corps)).not.toContain('1500')
    // Celle du bureau se voit, sans pouvoir la modifier.
    expect(corps.contas.find((c: { categorie: string }) => c.categorie === 'repas')).toMatchObject({ propre: false, modifiable: false })
  })

  it('ne choisit pas un autre employé, ni une obra d’une autre société, ni une date future', async () => {
    employe('OUVRIER', 'joao@exemple.test')
    expect((await creer({ membreId: FICHE_RUI })).corps.error).toBe('employe_reserve')
    expect((await creer({ chantierId: OBRA_AUTRE })).corps.error).toBe('chantier_inconnu')
    expect((await creer({ date: '2026-12-07' })).corps.error).toBe('date_future')
    expect((await creer({ valeur: '0' })).corps.error).toBe('saisie_invalide')
    expect((await creer({ categorie: 'bebidas' })).corps.error).toBe('saisie_invalide')
    expect(etat.base.lignes.contas_btp).toEqual([])
  })

  it('justificatif : type lu dans les octets (415), 6 au plus, taille 0 refusée', async () => {
    employe('OUVRIER', 'joao@exemple.test')
    expect((await creer({}, [[new TextEncoder().encode('MZ exécutable'), 'talao.jpg']])).status).toBe(415)
    expect((await creer({}, Array.from({ length: 7 }, (_, i) => [JPEG, `p${i}.jpg`] as [Uint8Array, string]))).corps.error).toBe('trop_de_fichiers')
    expect((await creer({}, [[new Uint8Array(0), 'vide.jpg']])).corps.error).toBe('fichier_vide')
    // Sans photo : accepté (talão perdu), compté « sans justificatif » à l'écran.
    expect((await creer({}, [])).status).toBe(201)
  })

  it('modifie et retire les siennes tant qu’elles ne sont pas remboursées ; ni celles des autres, ni le remboursement', async () => {
    const id = employe('CHEF_CHANTIER', 'joao@exemple.test')
    const sienne = contaEnBase({ auteur_id: id, membre_id: FICHE_JOAO, paye_par: 'employe' })
    const remboursee = contaEnBase({ auteur_id: id, membre_id: FICHE_JOAO, paye_par: 'employe', rembourse_le: '2026-12-03' })
    const collegue = contaEnBase({ auteur_id: idCompte(), membre_id: FICHE_RUI })
    const champs = { date: '2026-12-02', categorie: 'carburant', valeur: '61,30', payePar: 'employe', membreId: FICHE_RUI }
    const { corps } = await corriger({ id: sienne.id, action: 'modifier', conta: champs })
    // La personne ne change pas par un employé, même s'il l'envoie.
    expect(corps.conta).toMatchObject({ valeur: 61.3, membreId: FICHE_JOAO })
    // Condition posée sur l'écriture elle-même : remboursée entre la lecture et l'écriture, elle ne bouge plus.
    expect(requetes(etat.base, 'contas_btp', 'update')[0]).toMatchObject({ filtres: { auteur_id: id }, estNul: { rembourse_le: null } })
    expect((await corriger({ id: remboursee.id, action: 'modifier', conta: champs })).corps.error).toBe('deja_rembourse')
    expect((await corriger({ id: collegue.id, action: 'modifier', conta: champs })).status).toBe(404)
    expect((await corriger({ id: sienne.id, action: 'rembourser' })).corps.error).toBe('remboursement_reserve')
    expect((await retirer(remboursee.id)).status).toBe(403)
    expect((await retirer(collegue.id)).status).toBe(404)
    expect((await retirer(sienne.id)).status).toBe(200)
    expect(requetes(etat.base, 'contas_btp', 'delete').at(-1)).toMatchObject({ filtres: { auteur_id: id }, estNul: { rembourse_le: null } })
    expect(etat.base.lignes.contas_btp.map(l => l.id)).toEqual([remboursee.id, collegue.id])
  })
})

describe('conta remboursée : jamais retirée, ni ses justificatifs, pas même par la gestion (décision du 06/12/2026)', () => {
  const retirerFichier = async (contaId: string, fichierId: string) =>
    lire(await FICHIERS.DELETE(appel('DELETE', `/api/btp/contas/${contaId}/fichiers?f=${fichierId}`), contexte(contaId)))

  it('la gestion lit « annulez d’abord le remboursement » (409), la conta reste ; après annulation, elle se retire', async () => {
    gerant()
    const conta = contaEnBase({ paye_par: 'employe', membre_id: FICHE_JOAO, rembourse_le: '2026-12-03' })
    expect(await retirer(conta.id)).toMatchObject({ status: 409, corps: { error: 'rembourse_annuler_avant' } })
    expect(requetes(etat.base, 'contas_btp', 'delete')).toHaveLength(0)
    expect(etat.base.lignes.contas_btp.map(l => l.id)).toEqual([conta.id])
    expect((await corriger({ id: conta.id, action: 'annuler_remboursement' })).corps.conta.rembourseLe).toBeNull()
    expect((await retirer(conta.id)).status).toBe(200)
    expect(etat.base.lignes.contas_btp).toEqual([])
  })

  it('remboursée entre la lecture et le retrait par la gestion : 409, la conta reste (condition posée sur le retrait)', async () => {
    gerant()
    const conta = contaEnBase({ paye_par: 'employe', membre_id: FICHE_JOAO })
    changerAvantEcriture(2, () => { conta.rembourse_le = '2026-12-04' })
    expect(await retirer(conta.id)).toMatchObject({ status: 409, corps: { error: 'rembourse_annuler_avant' } })
    expect(requetes(etat.base, 'contas_btp', 'delete')[0]).toMatchObject({ estNul: { rembourse_le: null } })
    expect(etat.base.lignes.contas_btp.map(l => l.id)).toEqual([conta.id])
  })

  it('justificatif d’une conta remboursée : la gestion ne le retire pas (409) mais peut en ajouter un', async () => {
    gerant()
    const { corps } = await creer({ payePar: 'employe', membreId: FICHE_JOAO })
    const contaId = corps.conta.id as string
    await corriger({ id: contaId, action: 'rembourser', date: '2026-12-04' })
    const [fichier] = etat.base.lignes.contas_btp_fichiers
    expect(await retirerFichier(contaId, fichier.id as string)).toMatchObject({ status: 409, corps: { error: 'rembourse_annuler_avant' } })
    expect(etat.base.lignes.contas_btp_fichiers).toHaveLength(1)
    expect(etat.objets.has(`${SEAU}/${fichier.chemin}`)).toBe(true)
    const f = new FormData()
    f.set('fichier', new File([PDF as Uint8Array<ArrayBuffer>], 'fatura.pdf', { type: 'application/pdf' }))
    expect((await lire(await FICHIERS.POST(appel('POST', `/api/btp/contas/${contaId}/fichiers`, f), contexte(contaId)))).status).toBe(201)
    expect(etat.base.lignes.contas_btp_fichiers).toHaveLength(2)
  })

  it('remboursée entre la lecture et le retrait d’un justificatif par la gestion : 409, le justificatif reste', async () => {
    gerant()
    const { corps } = await creer({ payePar: 'employe', membreId: FICHE_JOAO })
    const contaId = corps.conta.id as string
    const [fichier] = etat.base.lignes.contas_btp_fichiers
    changerAvantEcriture(2, () => { etat.base.lignes.contas_btp[0].rembourse_le = '2026-12-04' })
    expect(await retirerFichier(contaId, fichier.id as string)).toMatchObject({ status: 409, corps: { error: 'rembourse_annuler_avant' } })
    expect(etat.base.lignes.contas_btp_fichiers).toHaveLength(1)
  })

  it('l’écran le sait : remboursée = modifiable par la gestion, jamais retirable', async () => {
    gerant()
    contaEnBase({ paye_par: 'employe', membre_id: FICHE_JOAO, rembourse_le: '2026-12-03', fournisseur: 'Reembolsada' })
    contaEnBase({ paye_par: 'employe', membre_id: FICHE_JOAO, fournisseur: 'Por reembolsar' })
    const { corps } = await mois()
    const par = (nom: string) => corps.contas.find((c: { fournisseur: string }) => c.fournisseur === nom)
    expect(par('Reembolsada')).toMatchObject({ modifiable: true, retirable: false })
    expect(par('Por reembolsar')).toMatchObject({ modifiable: true, retirable: true })
  })
})

describe('écritures concurrentes : la conta change entre la lecture et l’écriture', () => {
  const champs = { date: '2026-12-02', categorie: 'carburant', valeur: '99', payePar: 'employe', membreId: FICHE_JOAO }

  it('remboursée juste avant la modification de l’employé : 409, rien d’écrit', async () => {
    const id = employe('OUVRIER', 'joao@exemple.test')
    const conta = contaEnBase({ auteur_id: id, membre_id: FICHE_JOAO, paye_par: 'employe' })
    changerAvantEcriture(2, () => { conta.rembourse_le = '2026-12-04' })
    expect(await corriger({ id: conta.id, action: 'modifier', conta: champs })).toMatchObject({ status: 409, corps: { error: 'deja_rembourse' } })
    expect(conta.valeur).toBe(60)
  })

  it('retirée par le bureau juste avant : l’employé lit « introuvable », pas « déjà remboursée »', async () => {
    const id = employe('OUVRIER', 'joao@exemple.test')
    const conta = contaEnBase({ auteur_id: id, membre_id: FICHE_JOAO })
    changerAvantEcriture(2, () => { etat.base.lignes.contas_btp = [] })
    expect(await retirer(conta.id)).toMatchObject({ status: 404, corps: { error: 'introuvable' } })
  })

  it('photo ajoutée pendant le remboursement : 409, rien de déposé ni d’enregistré', async () => {
    const id = employe('OUVRIER', 'joao@exemple.test')
    const conta = contaEnBase({ auteur_id: id, membre_id: FICHE_JOAO, paye_par: 'employe' })
    changerAvantEcriture(2, () => { conta.rembourse_le = '2026-12-04' })
    const f = new FormData()
    f.set('fichier', new File([PDF as Uint8Array<ArrayBuffer>], 'fatura.pdf', { type: 'application/pdf' }))
    expect(await lire(await FICHIERS.POST(appel('POST', `/api/btp/contas/${conta.id}/fichiers`, f), contexte(conta.id))))
      .toMatchObject({ status: 409, corps: { error: 'deja_rembourse' } })
    expect(etat.objets.size).toBe(0)
    expect(etat.base.lignes.contas_btp_fichiers).toEqual([])
  })

  it('remboursement d’une conta retirée entre-temps : 404, pas « rien à rembourser »', async () => {
    gerant()
    const conta = contaEnBase({ paye_par: 'employe' })
    changerAvantEcriture(2, () => { etat.base.lignes.contas_btp = [] })
    expect(await corriger({ id: conta.id, action: 'rembourser', date: '2026-12-04' })).toMatchObject({ status: 404, corps: { error: 'introuvable' } })
  })
})

describe('la gestion (Complet) : toute la société', () => {
  it('voit tout le mois, avec les employés actifs et les obras ouvertes, sans le mois voisin', async () => {
    gerant()
    etat.base.lignes.chantiers_btp.push({ id: nouvelId(), owner_id: SOCIETE, titre: 'Armazém Maia', statut: 'Terminé' })
    contaEnBase({ auteur_id: idCompte(), membre_id: FICHE_JOAO })
    contaEnBase({ auteur_id: idCompte(), membre_id: FICHE_RUI, date_depense: '2026-12-01' })
    contaEnBase({ date_depense: '2026-11-30' })
    contaEnBase({ owner_id: AUTRE })
    const { corps } = await mois()
    expect(corps.gestion).toBe(true)
    expect(corps.contas).toHaveLength(2)
    expect(corps.membres).toEqual([{ id: FICHE_JOAO, nom: 'João Silva' }, { id: FICHE_RUI, nom: 'Rui Costa' }])
    // Pour le formulaire du comptable (module Obras fermé) : les obras de la société, ni terminées ni d'une autre société.
    expect(corps.chantiers).toEqual([{ id: OBRA, nom: 'Moradia Gaia' }])
    expect(requetes(etat.base, 'contas_btp', 'select')[0].bornes).toEqual([
      { colonne: 'date_depense', operateur: 'gte', valeur: '2026-12-01' }, { colonne: 'date_depense', operateur: 'lte', valeur: '2026-12-31' },
    ])
  })

  it('le comptable a la gestion par défaut ; enregistre au nom d’un employé ; refuse une fiche inconnue', async () => {
    employe('COMPTABLE', 'contabilista@exemple.test')
    const { corps } = await creer({ membreId: FICHE_RUI, payePar: 'employe' })
    expect(corps.conta).toMatchObject({ membreId: FICHE_RUI, nomEmploye: 'Rui Costa', propre: true })
    expect((await creer({ membreId: '6f1c2b3a-1111-4000-8000-0000000000ff' })).corps.error).toBe('employe_inconnu')
  })

  it('marque un remboursement (avancé par l’employé seulement) et l’annule', async () => {
    gerant()
    const avancee = contaEnBase({ paye_par: 'employe', membre_id: FICHE_JOAO })
    const societe = contaEnBase({ paye_par: 'societe' })
    expect((await corriger({ id: societe.id, action: 'rembourser' })).corps.error).toBe('rien_a_rembourser')
    expect((await corriger({ id: avancee.id, action: 'rembourser' })).corps.conta.rembourseLe).toBe('2026-12-04')
    expect((await corriger({ id: avancee.id, action: 'rembourser', date: '2027-01-10' })).corps.error).toBe('date_invalide')
    expect((await corriger({ id: avancee.id, action: 'annuler_remboursement' })).corps.conta.rembourseLe).toBeNull()
    // Une conta repassée « payée par la société » n'a plus rien à rembourser.
    const { corps } = await corriger({ id: avancee.id, action: 'modifier', conta: { date: '2026-12-02', categorie: 'carburant', valeur: '60', payePar: 'societe', membreId: FICHE_JOAO } })
    expect(corps.conta).toMatchObject({ payePar: 'societe', rembourseLe: null })
  })

  it('conta remboursée passée « payée par la société » : refusée (409), la date de remboursement reste ; annuler d’abord', async () => {
    gerant()
    const conta = contaEnBase({ paye_par: 'employe', membre_id: FICHE_JOAO, rembourse_le: '2026-12-03' })
    const societe = { date: '2026-12-02', categorie: 'carburant', valeur: '60', payePar: 'societe', membreId: FICHE_JOAO }
    expect(await corriger({ id: conta.id, action: 'modifier', conta: societe })).toMatchObject({ status: 409, corps: { error: 'rembourse_paye_societe' } })
    expect(conta).toMatchObject({ paye_par: 'employe', rembourse_le: '2026-12-03' })
    // Refusée avant toute écriture.
    expect(requetes(etat.base, 'contas_btp', 'update')).toHaveLength(0)
    // La gestion reclasse encore une conta remboursée tant qu'elle reste avancée par l'employé (montant, date et personne
    // inchangés : voir « conta remboursée : montant, date et personne figés »).
    expect((await corriger({ id: conta.id, action: 'modifier', conta: { ...societe, payePar: 'employe' } })).corps.conta).toMatchObject({ rembourseLe: '2026-12-03' })
    await corriger({ id: conta.id, action: 'annuler_remboursement' })
    expect((await corriger({ id: conta.id, action: 'modifier', conta: societe })).corps.conta).toMatchObject({ payePar: 'societe', rembourseLe: null })
  })

  it('remboursée entre la lecture et le passage « payée par la société » : 409, la date de remboursement reste', async () => {
    gerant()
    const conta = contaEnBase({ paye_par: 'employe', membre_id: FICHE_JOAO })
    changerAvantEcriture(2, () => { conta.rembourse_le = '2026-12-04' })
    const societe = { date: '2026-12-02', categorie: 'carburant', valeur: '60', payePar: 'societe', membreId: FICHE_JOAO }
    expect(await corriger({ id: conta.id, action: 'modifier', conta: societe })).toMatchObject({ status: 409, corps: { error: 'rembourse_paye_societe' } })
    expect(conta).toMatchObject({ paye_par: 'employe', rembourse_le: '2026-12-04' })
  })

  it('archive du mois : une adresse signée par justificatif, rangé sous la société et la conta', async () => {
    gerant()
    await creer({}, [[JPEG, 'a.jpg'], [PDF, 'fatura.pdf']])
    const { corps } = await mois('2026-12', true)
    const ids = corps.contas[0].fichiers.map((f: { id: string }) => f.id)
    expect(Object.keys(corps.liens).sort(alpha)).toEqual([...ids].sort(alpha))
    for (const url of Object.values(corps.liens) as string[]) expect(url).toContain(`/${SEAU}/${SOCIETE}/${corps.contas[0].id}_`)
    expect(corps.contas[0].fichiers.map((f: { type: string }) => f.type).sort(alpha)).toEqual(['application/pdf', 'image/jpeg'])
  })

  it('retrait d’une conta : ses justificatifs quittent le seau', async () => {
    gerant()
    const { corps } = await creer({}, [[JPEG, 'a.jpg'], [PDF, 'b.pdf']])
    expect(etat.objets.size).toBe(2)
    expect((await retirer(corps.conta.id)).status).toBe(200)
    expect(etat.objets.size).toBe(0)
  })

  it('totaux de l’année : douze mois, date et valeur seulement', async () => {
    gerant()
    contaEnBase({ date_depense: '2026-01-15', valeur: '10.5' })
    contaEnBase({ date_depense: '2026-12-02', valeur: 20 })
    contaEnBase({ date_depense: '2025-12-31', valeur: 99 })
    const { corps } = await lire(await GET(appel('GET', '/api/btp/contas?annee=2026')))
    expect(corps.totaux).toEqual([10.5, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 20])
    expect(requetes(etat.base, 'contas_btp', 'select')[0].colonnes).toBe('date_depense, valeur')
    expect((await lire(await GET(appel('GET', '/api/btp/contas?mois=2026-13')))).status).toBe(400)
  })

  it('au-delà de 1000 contas (max-rows de PostgREST) : totaux de l’année lus par pages, mois signalé tronqué', async () => {
    gerant()
    etat.base.maxLignes = 1000
    for (let i = 0; i < 2500; i += 1) {
      contaEnBase({ date_depense: `2026-${String((i % 12) + 1).padStart(2, '0')}-10`, valeur: 1 })
    }
    const { corps } = await lire(await GET(appel('GET', '/api/btp/contas?annee=2026')))
    expect(corps).toMatchObject({ plafondAtteint: false, totaux: [209, 209, 209, 209, 208, 208, 208, 208, 208, 208, 208, 208] })
    expect(requetes(etat.base, 'contas_btp', 'select').map(r => r.plage)).toEqual([[0, 999], [1000, 1999], [2000, 2999]])
    for (let i = 0; i < 800; i += 1) contaEnBase({ date_depense: '2026-12-11', valeur: 1 })
    const decembre = await mois()
    expect(decembre.corps.contas).toHaveLength(1000)
    expect(decembre.corps.plafondAtteint).toBe(true)
  })
})

describe('conta remboursée : montant, date et personne figés, le reste se reclasse (décision du 06/12/2026)', () => {
  const avancee = { date: '2026-12-02', categorie: 'carburant', valeur: '60,00', payePar: 'employe', membreId: FICHE_JOAO }

  it('montant, date ou personne changés : 409 rembourse_montant_fige, rien d’écrit', async () => {
    gerant()
    const conta = contaEnBase({ paye_par: 'employe', membre_id: FICHE_JOAO, nom_employe: 'João Silva', rembourse_le: '2026-12-03' })
    for (const change of [{ valeur: '60,01' }, { date: '2026-12-01' }, { membreId: FICHE_RUI }]) {
      expect(await corriger({ id: conta.id, action: 'modifier', conta: { ...avancee, ...change } }))
        .toMatchObject({ status: 409, corps: { error: 'rembourse_montant_fige' } })
    }
    expect(requetes(etat.base, 'contas_btp', 'update')).toHaveLength(0)
    expect(conta).toMatchObject({ valeur: 60, date_depense: '2026-12-02', membre_id: FICHE_JOAO, rembourse_le: '2026-12-03' })
  })

  it('reclassée (catégorie, obra, fournisseur, note) : enregistrée, le remboursement reste', async () => {
    gerant()
    const conta = contaEnBase({ paye_par: 'employe', membre_id: FICHE_JOAO, nom_employe: 'João Silva', rembourse_le: '2026-12-03' })
    const reclassee = { ...avancee, categorie: 'materiaux', chantierId: OBRA, fournisseur: 'Leroy Merlin', description: 'Parafusos' }
    const { status, corps } = await corriger({ id: conta.id, action: 'modifier', conta: reclassee })
    expect(status).toBe(200)
    expect(corps.conta).toMatchObject({ categorie: 'materiaux', chantierId: OBRA, valeur: 60, membreId: FICHE_JOAO, rembourseLe: '2026-12-03' })
    expect(conta).toMatchObject({ categorie: 'materiaux', fournisseur: 'Leroy Merlin', valeur: 60, rembourse_le: '2026-12-03' })
    // Ni montant ni personne réécrits autrement : la personne n'est même pas relue.
    expect(requetes(etat.base, 'contas_btp', 'update')[0].valeur).not.toHaveProperty('membre_id')
  })

  it('remboursée depuis un autre poste pendant un changement de montant : 409, le montant remboursé reste', async () => {
    gerant()
    const conta = contaEnBase({ paye_par: 'employe', membre_id: FICHE_JOAO, nom_employe: 'João Silva' })
    changerAvantEcriture(2, () => { conta.rembourse_le = '2026-12-04' })
    expect(await corriger({ id: conta.id, action: 'modifier', conta: { ...avancee, valeur: '75' } }))
      .toMatchObject({ status: 409, corps: { error: 'rembourse_montant_fige' } })
    expect(requetes(etat.base, 'contas_btp', 'update')[0]).toMatchObject({ estNul: { rembourse_le: null } })
    expect(conta).toMatchObject({ valeur: 60, rembourse_le: '2026-12-04' })
  })

  it('remboursée pendant un simple reclassement : la condition n’est pas posée, le reclassement passe', async () => {
    gerant()
    const conta = contaEnBase({ paye_par: 'employe', membre_id: FICHE_JOAO, nom_employe: 'João Silva' })
    changerAvantEcriture(2, () => { conta.rembourse_le = '2026-12-04' })
    expect((await corriger({ id: conta.id, action: 'modifier', conta: { ...avancee, categorie: 'outillage' } })).status).toBe(200)
    expect(requetes(etat.base, 'contas_btp', 'update')[0].estNul).toEqual({})
    expect(conta).toMatchObject({ categorie: 'outillage', valeur: 60, rembourse_le: '2026-12-04' })
  })

  it('rouverte sans rien changer par une gestion qui a sa propre fiche : pas de faux refus, même sans employé nommé', async () => {
    // Comptable relié à la fiche de João par l'e-mail : la personne n'est recalculée que si elle change.
    employe('COMPTABLE', 'joao@exemple.test')
    const deRui = contaEnBase({ paye_par: 'employe', membre_id: FICHE_RUI, nom_employe: 'Rui Costa', rembourse_le: '2026-12-03' })
    const sansFiche = contaEnBase({ paye_par: 'employe', membre_id: null, nom_employe: 'Ana (sem ficha)', rembourse_le: '2026-12-03' })
    expect((await corriger({ id: deRui.id, action: 'modifier', conta: { ...avancee, membreId: FICHE_RUI, categorie: 'outillage' } })).status).toBe(200)
    // L'écran envoie '' pour une conta sans fiche.
    expect((await corriger({ id: sansFiche.id, action: 'modifier', conta: { ...avancee, membreId: '', categorie: 'outillage' } })).status).toBe(200)
    expect(deRui).toMatchObject({ membre_id: FICHE_RUI, nom_employe: 'Rui Costa', categorie: 'outillage', rembourse_le: '2026-12-03' })
    expect(sansFiche).toMatchObject({ membre_id: null, nom_employe: 'Ana (sem ficha)', categorie: 'outillage', rembourse_le: '2026-12-03' })
  })

  it('non remboursée : la gestion change toujours montant, date et personne', async () => {
    gerant()
    const conta = contaEnBase({ paye_par: 'employe', membre_id: FICHE_JOAO, nom_employe: 'João Silva' })
    const { corps } = await corriger({ id: conta.id, action: 'modifier', conta: { ...avancee, valeur: '75', date: '2026-12-01', membreId: FICHE_RUI } })
    expect(corps.conta).toMatchObject({ valeur: 75, date: '2026-12-01', membreId: FICHE_RUI, rembourseLe: null })
  })
})

describe('justificatifs d’une conta existante', () => {
  it('ouvrir : adresse signée pour qui voit la conta, 404 pour un collègue', async () => {
    gerant()
    const { corps } = await creer()
    const fichierId = corps.conta.fichiers[0].id
    const ouvrir = async () => lire(await FICHIERS.GET(appel('GET', `/api/btp/contas/${corps.conta.id}/fichiers?f=${fichierId}`), contexte(corps.conta.id)))
    expect((await ouvrir()).corps.url).toContain(`/${SEAU}/${SOCIETE}/${corps.conta.id}_`)
    employe('OUVRIER', 'rui@exemple.test')
    expect((await ouvrir()).status).toBe(404)
  })

  it('ajouter (6 au plus) et retirer, aux droits de la modification', async () => {
    const id = employe('OUVRIER', 'joao@exemple.test')
    const { corps } = await creer({}, Array.from({ length: 5 }, (_, i) => [JPEG, `p${i}.jpg`] as [Uint8Array, string]))
    const contaId = corps.conta.id as string
    const ajouter = async () => {
      const f = new FormData()
      f.set('fichier', new File([PDF as Uint8Array<ArrayBuffer>], 'fatura.pdf', { type: 'application/pdf' }))
      return lire(await FICHIERS.POST(appel('POST', `/api/btp/contas/${contaId}/fichiers`, f), contexte(contaId)))
    }
    expect((await ajouter()).status).toBe(201)
    expect((await ajouter()).corps.error).toBe('trop_de_fichiers')
    const [premier] = etat.base.lignes.contas_btp_fichiers
    const supprimer = async () => lire(await FICHIERS.DELETE(appel('DELETE', `/api/btp/contas/${contaId}/fichiers?f=${premier.id}`), contexte(contaId)))
    // Remboursée entre-temps : plus rien ne bouge pour l'employé.
    etat.base.lignes.contas_btp[0].rembourse_le = '2026-12-04'
    etat.base.lignes.contas_btp[0].paye_par = 'employe'
    expect((await supprimer()).corps.error).toBe('deja_rembourse')
    etat.base.lignes.contas_btp[0].rembourse_le = null
    expect((await supprimer()).status).toBe(200)
    expect(etat.objets.has(`${SEAU}/${premier.chemin}`)).toBe(false)
    expect(etat.base.lignes.contas_btp_fichiers).toHaveLength(5)
    expect(etat.base.lignes.contas_btp[0].auteur_id).toBe(id)
  })
})

describe('fatura com o NIF da empresa (décision du 06/12/2026)', () => {
  const colonneAbsente = { code: 'PGRST204', message: "Could not find the 'nif_empresa' column of 'contas_btp' in the schema cache" }
  const champs = { date: '2026-12-02', categorie: 'carburant', valeur: '60', payePar: 'societe' }

  it('création : case cochée (ou absente) sans nommer la colonne ; décochée, nif_empresa à false', async () => {
    gerant()
    const avec = await creer()
    expect(avec).toMatchObject({ status: 201, corps: { conta: { nifEmpresa: true } } })
    // Avant la migration 20261206c, une conta « avec NIF » s'enregistre : la colonne n'est pas nommée.
    expect(Object.keys(requetes(etat.base, 'contas_btp', 'insert')[0].valeur as object)).not.toContain('nif_empresa')
    const sans = await creer({ nifEmpresa: 'false' })
    expect(sans).toMatchObject({ status: 201, corps: { conta: { nifEmpresa: false } } })
    expect(requetes(etat.base, 'contas_btp', 'insert')[1].valeur).toMatchObject({ nif_empresa: false })
    expect((await creer({ nifEmpresa: 'oui' })).corps.error).toBe('saisie_invalide')
  })

  it('case décochée avant la migration : 503 nif_indisponible, rien n’est déposé', async () => {
    gerant()
    etat.base.erreurs.push({ table: 'contas_btp', operation: 'insert', erreur: colonneAbsente })
    expect(await creer({ nifEmpresa: 'false' })).toMatchObject({ status: 503, corps: { error: 'nif_indisponible' } })
    expect(etat.objets.size).toBe(0)
    // Une autre colonne refusée n'est pas « nif_indisponible » : la panne reste une panne.
    etat.base.erreurs = [{ table: 'contas_btp', operation: 'insert', erreur: { code: 'PGRST204', message: "Could not find the 'paye_par' column of 'contas_btp' in the schema cache" } }]
    expect((await creer({ nifEmpresa: 'false' })).status).toBe(500)
  })

  it('modification : la colonne n’est écrite que si la case change', async () => {
    gerant()
    // Conta d'avant la migration (sans la colonne) : lue « avec NIF ».
    const ancienne = contaEnBase()
    expect((await corriger({ id: ancienne.id, action: 'modifier', conta: champs })).corps.conta.nifEmpresa).toBe(true)
    expect(Object.keys(requetes(etat.base, 'contas_btp', 'update')[0].valeur as object)).not.toContain('nif_empresa')
    const decochee = await corriger({ id: ancienne.id, action: 'modifier', conta: { ...champs, nifEmpresa: false } })
    expect(decochee.corps.conta.nifEmpresa).toBe(false)
    expect(requetes(etat.base, 'contas_btp', 'update')[1].valeur).toMatchObject({ nif_empresa: false })
    const recochee = await corriger({ id: ancienne.id, action: 'modifier', conta: { ...champs, nifEmpresa: true } })
    expect(recochee.corps.conta.nifEmpresa).toBe(true)
    expect(requetes(etat.base, 'contas_btp', 'update')[2].valeur).toMatchObject({ nif_empresa: true })
  })

  it('modification décochée avant la migration : 503 nif_indisponible', async () => {
    gerant()
    const conta = contaEnBase()
    etat.base.erreurs.push({ table: 'contas_btp', operation: 'update', erreur: colonneAbsente })
    expect(await corriger({ id: conta.id, action: 'modifier', conta: { ...champs, nifEmpresa: false } }))
      .toMatchObject({ status: 503, corps: { error: 'nif_indisponible' } })
  })

  it('le mois rend le NIF de la société à donner en caisse, seulement s’il est valide et la fiche portugaise', async () => {
    employe('OUVRIER', 'joao@exemple.test')
    etat.base.lignes.profiles_artisan = [{ id: nouvelId(), user_id: SOCIETE, siret: '508 123 453', language: 'pt' }]
    expect((await mois()).corps.nifSociete).toBe('508123453')
    etat.base.lignes.profiles_artisan = [{ id: nouvelId(), user_id: SOCIETE, siret: '508123450', language: 'pt' }]
    expect((await mois()).corps.nifSociete).toBeNull()
    // SIRET d'une société française : pas un NIF portugais.
    etat.base.lignes.profiles_artisan = [{ id: nouvelId(), user_id: SOCIETE, siret: '12345678900012', language: 'fr' }]
    expect((await mois()).corps.nifSociete).toBeNull()
    // SIREN français de 9 chiffres qui passe le modulo 11 : fiche française, aucun NIF montré.
    etat.base.lignes.profiles_artisan = [{ id: nouvelId(), user_id: SOCIETE, siret: '508123453', language: 'fr' }]
    expect((await mois()).corps.nifSociete).toBeNull()
    // Fiche sans langue lisible, ou en double : rien plutôt qu'un numéro au hasard.
    etat.base.lignes.profiles_artisan = [{ id: nouvelId(), user_id: SOCIETE, siret: '508123453' }]
    expect((await mois()).corps.nifSociete).toBeNull()
    etat.base.lignes.profiles_artisan = [
      { id: nouvelId(), user_id: SOCIETE, siret: '508123453', language: 'pt' }, { id: nouvelId(), user_id: SOCIETE, siret: '508123453', language: 'pt' },
    ]
    expect((await mois()).corps.nifSociete).toBeNull()
  })

  it('modification envoyée sans la case (écran d’avant) : une conta « sem NIF » le reste', async () => {
    gerant()
    const conta = contaEnBase({ nif_empresa: false })
    const { corps } = await corriger({ id: conta.id, action: 'modifier', conta: champs })
    expect(corps.conta.nifEmpresa).toBe(false)
    expect(Object.keys(requetes(etat.base, 'contas_btp', 'update')[0].valeur as object)).not.toContain('nif_empresa')
    await corriger({ id: conta.id, action: 'modifier', conta: { ...champs, nifEmpresa: null } })
    expect(Object.keys(requetes(etat.base, 'contas_btp', 'update')[1].valeur as object)).not.toContain('nif_empresa')
  })
})

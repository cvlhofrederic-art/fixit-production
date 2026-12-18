// @vitest-environment node
// tests/api/btp-documents-salaries.test.ts — documents des salariés BTP et « Mon espace salarié » (04/12/2026).
//
// Ce que ces routes promettent : le gérant (et tout compte en Complet sur Équipes) dépose les fiches de paie, contrats…
// dans la fiche de chaque employé, et les documents de l'entreprise une fois pour tous ; chaque employé connecté ne lit
// que SA fiche (reliée par son adresse e-mail) et les documents de l'entreprise, ne dépose qu'un justificatif, et ne
// retire que ce qu'il a envoyé. L'ouverture d'un document passe par une adresse signée de 10 minutes, après contrôle.
// Faux Supabase (tables et stockage) : aucune donnée réelle.

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { NextRequest } from 'next/server'
import type { FauxBase, Ligne } from '../helpers/faux-supabase-btp'

const h = vi.hoisted(() => ({
  base: null as unknown as FauxBase,
  user: null as null | { id: string; email?: string; app_metadata?: Record<string, unknown> },
  fichiers: new Map<string, number>(),
  seauAbsent: false,
  signatures: [] as Array<{ chemin: string; download?: string }>,
}))

vi.mock('@/lib/auth-helpers', async (io) => (await import('../helpers/mocks-routes-api')).authHelpersReels(io, () => h.user))
vi.mock('@/lib/rate-limit', async () => (await import('../helpers/mocks-routes-api')).rateLimitPermissif())
vi.mock('@/lib/logger', async () => (await import('../helpers/mocks-routes-api')).loggerSilencieux())
vi.mock('@/lib/supabase-server', async () => {
  const { fauxSupabase } = await import('../helpers/faux-supabase-btp')
  const ADRESSE = 'https://projet-test.supabase.co/storage/v1/object/sign/'
  return {
    supabaseAdmin: {
      from: (t: string) => fauxSupabase(h.base).from(t),
      storage: {
        from: (seau: string) => ({
          upload: async (chemin: string, octets: Uint8Array) => {
            if (h.seauAbsent) return { data: null, error: { message: 'Bucket not found' } }
            h.fichiers.set(`${seau}/${chemin}`, octets.length)
            return { data: { path: chemin }, error: null }
          },
          remove: async (chemins: string[]) => {
            for (const c of chemins) h.fichiers.delete(`${seau}/${c}`)
            return { data: [], error: null }
          },
          createSignedUrl: async (chemin: string, _duree: number, options?: { download?: string }) => {
            h.signatures.push({ chemin, download: options?.download })
            const telecharger = options?.download ? `&download=${encodeURIComponent(options.download)}` : ''
            return { data: { signedUrl: `${ADRESSE}${seau}/${chemin}?token=t${telecharger}` }, error: null }
          },
          createSignedUrls: async (chemins: string[]) => {
            for (const c of chemins) h.signatures.push({ chemin: c })
            return { data: chemins.map(c => ({ path: c, signedUrl: `${ADRESSE}${seau}/${c}?token=t`, error: null })), error: null }
          },
        }),
      },
    },
  }
})

const { GET, POST, DELETE } = await import('@/app/api/btp/documents-salaries/route')
const { GET: GET_ADRESSE } = await import('@/app/api/btp/documents-salaries/[id]/route')
const { GET: GET_ESPACE } = await import('@/app/api/btp/espace-salarie/route')
const { nouvelleBase, nouvelId, requetes } = await import('../helpers/faux-supabase-btp')

const SOCIETE = '550e8400-e29b-41d4-a716-446655440000'
const AUTRE_SOCIETE = '7c9e6679-7425-40de-944b-e07fc1f90ae7'
const M1 = '11111111-1111-4111-8111-111111111111'
const M2 = '22222222-2222-4222-8222-222222222222'
const M_AUTRUI = '44444444-4444-4444-8444-444444444444'
const M3 = '55555555-5555-4555-8555-555555555555'
const EMAIL_OUVRIER = 'joao@exemple.test'
const EMAIL_SECRETAIRE = 'secretaria@exemple.test'
const SEAU = 'documents-salaries'
// Horloge figée : « Mes heures » couvre les 12 derniers mois avant aujourd'hui.
const MAINTENANT = new Date('2026-12-04T10:00:00Z')
const MOIS_COURANT = '2026-12'
const PDF = new TextEncoder().encode('%PDF-1.7\n% document de test\n')

let compteur = 0
const nouveauCompte = () => `99999999-0000-4000-8000-${String((compteur += 1)).padStart(12, '0')}`

const gerant = () => { h.user = { id: SOCIETE, email: 'patron@exemple.test', app_metadata: { role: 'pro_societe' } } }

/** Sous-compte d'équipe de la société ; son adresse le relie (ou non) à une fiche employé. */
function salarie(role: string, email: string) {
  const userId = nouveauCompte()
  h.user = { id: userId, email, app_metadata: { role: 'pro_societe', pro_team_role: role, company_id: SOCIETE } }
  h.base.lignes.pro_team_members = [{ id: nouveauCompte(), user_id: userId, company_id: SOCIETE, is_active: true, job_title: 'Pedreiro' }]
  h.base.lignes.pro_role_permissions = []
  return userId
}

/** Ligne de document déjà en base. */
function documentEnBase(champs: Ligne = {}): Ligne {
  const id = nouvelId()
  const membre = (champs.membre_id === undefined ? M1 : champs.membre_id) as string | null
  const ligne: Ligne = {
    id, owner_id: SOCIETE, membre_id: membre, categorie: 'fiche_paie', titre: 'Fiche de paie — octobre 2026',
    periode: '2026-10-01', chemin: `${SOCIETE}/${membre ?? 'entreprise'}/${id}.pdf`, nom_fichier: 'paie-octobre.pdf',
    type_mime: 'application/pdf', taille: 2048, depose_par: SOCIETE, depose_par_salarie: false, consulte_le: null,
    created_at: '2026-11-03T09:00:00Z', ...champs,
  }
  h.base.lignes.documents_salaries_btp.push(ligne)
  return ligne
}

const requete = (methode: string, chemin: string, corps?: FormData) =>
  new NextRequest(`https://vitfix.io${chemin}`, { method: methode, headers: { Authorization: 'Bearer tok' }, body: corps })

const reponse = async (res: Response) => ({ status: res.status, json: (await res.json()) as Record<string, unknown> })

const lister = async (cible: string, liens = false) =>
  reponse(await GET(requete('GET', `/api/btp/documents-salaries?membre=${cible}${liens ? '&liens=1' : ''}`)))

function formulaire(champs: Record<string, string>, fichier: Uint8Array | null = PDF, nom = 'document.pdf') {
  const f = new FormData()
  for (const [cle, valeur] of Object.entries(champs)) f.set(cle, valeur)
  if (fichier) f.set('fichier', new File([fichier as Uint8Array<ArrayBuffer>], nom, { type: 'application/pdf' }))
  return f
}
const deposer = async (champs: Record<string, string>, fichier?: Uint8Array | null) =>
  reponse(await POST(requete('POST', '/api/btp/documents-salaries', formulaire(champs, fichier === undefined ? PDF : fichier))))

const adresse = async (id: string, telecharger = false) =>
  reponse(await GET_ADRESSE(requete('GET', `/api/btp/documents-salaries/${id}${telecharger ? '?telecharger=1' : ''}`), { params: Promise.resolve({ id }) }))

const retirer = async (id: string) => reponse(await DELETE(requete('DELETE', `/api/btp/documents-salaries?id=${id}`)))

const espace = async (resume = false) => reponse(await GET_ESPACE(requete('GET', `/api/btp/espace-salarie${resume ? '?resume=1' : ''}`)))

const ligneDe = (id: unknown) => h.base.lignes.documents_salaries_btp.find(l => l.id === id)

afterEach(() => { vi.useRealTimers() })

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(MAINTENANT)
  h.fichiers.clear()
  h.signatures.length = 0
  h.seauAbsent = false
  h.base = nouvelleBase({
    membres_btp: [
      { id: M1, owner_id: SOCIETE, prenom: 'João', nom: 'Silva', email: EMAIL_OUVRIER, actif: true, type_compte: 'ouvrier', role_perso: 'Pedreiro', type_contrat: 'cdi', heures_hebdo: 40, salaire_net_mensuel: 1600, cout_horaire: 22 },
      { id: M2, owner_id: SOCIETE, prenom: 'Marta', nom: 'Costa', email: EMAIL_SECRETAIRE, actif: true, type_compte: 'secretaire', role_perso: '', type_contrat: 'cdi', heures_hebdo: 40 },
      { id: M_AUTRUI, owner_id: AUTRE_SOCIETE, prenom: 'Autre', nom: 'Société', email: 'x@exemple.test', actif: true },
    ],
    documents_salaries_btp: [],
    pro_team_members: [],
    pro_role_permissions: [],
    profiles_artisan: [{ user_id: SOCIETE, company_name: 'Construções Exemplo, Lda', language: 'pt' }],
    pointages_btp: [
      { id: 'p1', owner_id: SOCIETE, membre_id: M1, date: `${MOIS_COURANT}-01`, heures_travaillees: 8, heure_depart: '17:00' },
      { id: 'p2', owner_id: SOCIETE, membre_id: M2, date: `${MOIS_COURANT}-01`, heures_travaillees: 7, heure_depart: '16:00' },
    ],
  })
})

describe('le gérant dépose dans la fiche d’un employé', () => {
  it('une fiche de paie : rangée sous la société et la fiche, avec son mois', async () => {
    gerant()
    const { status, json } = await deposer({ membreId: M1, categorie: 'fiche_paie', mois: '2026-11', langue: 'fr' })
    expect(status).toBe(201)
    const document = json.document as Record<string, unknown>
    expect(document).toMatchObject({ membreId: M1, categorie: 'fiche_paie', periode: '2026-11-01', titre: 'Fiche de paie — novembre 2026', deposeParSalarie: false })
    expect(document).not.toHaveProperty('chemin')
    const ligne = ligneDe(document.id)
    expect(ligne?.chemin).toBe(`${SOCIETE}/${M1}/${String(document.id)}.pdf`)
    expect(h.fichiers.has(`${SEAU}/${String(ligne?.chemin)}`)).toBe(true)
  })

  it('refuse une fiche de paie sans mois, un faux PDF et la fiche d’une autre société', async () => {
    gerant()
    expect((await deposer({ membreId: M1, categorie: 'fiche_paie' })).json.error).toBe('mois_requis')
    const texte = await deposer({ membreId: M1, categorie: 'contrat' }, new TextEncoder().encode('pas un pdf'))
    expect(texte).toMatchObject({ status: 415, json: { error: 'type_refuse' } })
    expect((await deposer({ membreId: M_AUTRUI, categorie: 'contrat' })).status).toBe(404)
    // Une catégorie de l'entreprise ne va pas dans une fiche.
    expect((await deposer({ membreId: M1, categorie: 'reglement' })).json.error).toBe('saisie_invalide')
    expect(h.fichiers.size).toBe(0)
    expect(h.base.lignes.documents_salaries_btp).toHaveLength(0)
  })

  it('voit si l’employé a ouvert le document', async () => {
    gerant()
    const lu = documentEnBase({ consulte_le: '2026-11-04T08:00:00Z' })
    documentEnBase()
    const { json } = await lister(M1)
    const documents = json.documents as Array<Record<string, unknown>>
    expect(documents.find(d => d.id === lu.id)?.consulteLe).toBe('2026-11-04T08:00:00Z')
    expect(documents.filter(d => d.consulteLe === null)).toHaveLength(1)
  })
})

describe('documents de l’entreprise, une fois pour tous', () => {
  it('le gérant les dépose sous « entreprise », sans fiche', async () => {
    gerant()
    const { status, json } = await deposer({ membreId: 'entreprise', categorie: 'reglement', langue: 'pt' })
    expect(status).toBe(201)
    const document = json.document as Record<string, unknown>
    expect(document).toMatchObject({ membreId: null, categorie: 'reglement', titre: 'Regulamento interno' })
    expect(ligneDe(document.id)?.chemin).toBe(`${SOCIETE}/entreprise/${String(document.id)}.pdf`)
    expect((await deposer({ membreId: 'entreprise', categorie: 'fiche_paie', mois: '2026-11' })).json.error).toBe('saisie_invalide')
  })

  it('tout salarié de la société les lit, même avant d’être relié à sa fiche', async () => {
    const reglement = documentEnBase({ membre_id: null, categorie: 'reglement', titre: 'Regulamento interno', periode: null })
    documentEnBase()
    salarie('OUVRIER', 'pas-encore-relie@exemple.test')
    const { status, json } = await lister('entreprise')
    expect(status).toBe(200)
    expect((json.documents as Array<{ id: string }>).map(d => d.id)).toEqual([reglement.id])
    expect((await adresse(String(reglement.id))).status).toBe(200)
  })

  it('un salarié ne les dépose ni ne les retire ; l’ouverture n’est pas notée', async () => {
    const reglement = documentEnBase({ membre_id: null, categorie: 'securite', titre: 'Segurança', periode: null })
    salarie('OUVRIER', EMAIL_OUVRIER)
    expect(await deposer({ membreId: 'entreprise', categorie: 'reglement' })).toMatchObject({ status: 403, json: { error: 'depot_reserve' } })
    expect((await retirer(String(reglement.id))).json.error).toBe('retrait_refuse')
    await adresse(String(reglement.id))
    expect(ligneDe(reglement.id)?.consulte_le).toBeNull()
    gerant()
    expect((await retirer(String(reglement.id))).status).toBe(200)
    expect(ligneDe(reglement.id)).toBeUndefined()
  })
})

describe('l’employé connecté ne voit que SA fiche', () => {
  it('lit ses documents, pas ceux d’un collègue', async () => {
    const sienne = documentEnBase()
    documentEnBase({ membre_id: M2 })
    salarie('OUVRIER', EMAIL_OUVRIER)
    const { status, json } = await lister(M1)
    expect(status).toBe(200)
    expect((json.documents as Array<{ id: string }>).map(d => d.id)).toEqual([sienne.id])
    expect((await lister(M2)).status).toBe(404)
  })

  it('ouvre son document par une adresse signée, et le gérant voit qu’il l’a ouvert', async () => {
    const sienne = documentEnBase()
    const collegue = documentEnBase({ membre_id: M2 })
    salarie('CHEF_CHANTIER', EMAIL_OUVRIER)
    const { status, json } = await adresse(String(sienne.id), true)
    expect(status).toBe(200)
    expect(json.url).toMatch(/^https:\/\/projet-test\.supabase\.co\/storage\/v1\/object\/sign\/documents-salaries\//)
    expect(h.signatures).toEqual([{ chemin: sienne.chemin, download: 'paie-octobre.pdf' }])
    expect(ligneDe(sienne.id)?.consulte_le).toEqual(expect.any(String))
    // Le document d'un collègue répond comme un document inexistant, et rien n'est signé.
    expect((await adresse(String(collegue.id))).status).toBe(404)
    expect(h.signatures).toHaveLength(1)
  })

  it('l’ouverture par le gérant ne passe pas pour celle de l’employé', async () => {
    const sienne = documentEnBase()
    gerant()
    expect((await adresse(String(sienne.id))).status).toBe(200)
    expect(ligneDe(sienne.id)?.consulte_le).toBeNull()
  })

  it('un chemin rangé ailleurs n’est jamais signé', async () => {
    const detourne = documentEnBase({ chemin: `${AUTRE_SOCIETE}/${M_AUTRUI}/${nouvelId()}.pdf` })
    salarie('OUVRIER', EMAIL_OUVRIER)
    expect((await adresse(String(detourne.id))).json.error).toBe('chemin_invalide')
    expect(h.signatures).toHaveLength(0)
  })

  it('« Tout télécharger » : une adresse par document, et ses documents notés comme reçus', async () => {
    const paie = documentEnBase()
    const contrat = documentEnBase({ categorie: 'contrat', periode: null, titre: 'Contrat' })
    const justificatif = documentEnBase({ categorie: 'justificatif', periode: null, depose_par_salarie: true, depose_par: 'compte-du-salarie' })
    salarie('OUVRIER', EMAIL_OUVRIER)
    const { status, json } = await lister(M1, true)
    expect(status).toBe(200)
    const documents = json.documents as Array<{ id: string; url: string | null }>
    expect(documents).toHaveLength(3)
    for (const d of documents) expect(d.url).toMatch(/^https:\/\/projet-test\.supabase\.co\//)
    expect(ligneDe(paie.id)?.consulte_le).toEqual(expect.any(String))
    expect(ligneDe(contrat.id)?.consulte_le).toEqual(expect.any(String))
    // Son propre envoi n'a pas d'accusé de lecture.
    expect(ligneDe(justificatif.id)?.consulte_le).toBeNull()
  })
})

describe('l’employé envoie un justificatif, et rien d’autre', () => {
  it('sur sa fiche : noté comme son envoi, et il peut le retirer', async () => {
    const userId = salarie('OUVRIER', EMAIL_OUVRIER)
    const { status, json } = await deposer({ membreId: M1, categorie: 'justificatif' })
    expect(status).toBe(201)
    const id = (json.document as { id: string }).id
    expect(ligneDe(id)).toMatchObject({ depose_par: userId, depose_par_salarie: true, membre_id: M1 })
    const chemin = String(ligneDe(id)?.chemin)
    expect((await retirer(id)).status).toBe(200)
    expect(ligneDe(id)).toBeUndefined()
    expect(h.fichiers.has(`${SEAU}/${chemin}`)).toBe(false)
  })

  it('refuse une autre catégorie, la fiche d’un collègue, et le retrait d’une pièce de l’employeur', async () => {
    const paie = documentEnBase()
    salarie('OUVRIER', EMAIL_OUVRIER)
    expect(await deposer({ membreId: M1, categorie: 'fiche_paie', mois: '2026-11' })).toMatchObject({ status: 403, json: { error: 'categorie_reservee' } })
    expect((await deposer({ membreId: M2, categorie: 'justificatif' })).status).toBe(404)
    expect(await retirer(String(paie.id))).toMatchObject({ status: 403, json: { error: 'retrait_refuse' } })
    expect(ligneDe(paie.id)).toBeDefined()
  })

  it('un compte pas encore relié à sa fiche est prévenu', async () => {
    salarie('OUVRIER', 'pas-encore-relie@exemple.test')
    expect(await deposer({ membreId: M1, categorie: 'justificatif' })).toMatchObject({ status: 409, json: { error: 'fiche_non_reliee' } })
  })

  it('la secrétaire (Complet sur Équipes) dépose pour tous, et son propre justificatif reste un envoi de salariée', async () => {
    salarie('SECRETAIRE', EMAIL_SECRETAIRE)
    expect((await deposer({ membreId: M1, categorie: 'fiche_paie', mois: '2026-11' })).status).toBe(201)
    const { status, json } = await deposer({ membreId: M2, categorie: 'justificatif' })
    expect(status).toBe(201)
    expect(ligneDe((json.document as { id: string }).id)?.depose_par_salarie).toBe(true)
  })
})

describe('cas limites du rattachement et des sociétés', () => {
  it('deux fiches à la même adresse : aucune n’est choisie, les documents de l’entreprise restent visibles', async () => {
    h.base.lignes.membres_btp.push({ id: M3, owner_id: SOCIETE, prenom: 'João', nom: 'Doublon', email: EMAIL_OUVRIER, actif: true })
    documentEnBase()
    documentEnBase({ membre_id: null, categorie: 'reglement', titre: 'Regulamento', periode: null })
    salarie('OUVRIER', EMAIL_OUVRIER)
    expect((await lister(M1)).status).toBe(404)
    expect((await lister(M3)).status).toBe(404)
    const { json } = await espace()
    expect(json).toMatchObject({ rattachement: 'ambigu', fiche: null, documents: [] })
    expect(json.documentsEntreprise).toHaveLength(1)
  })

  it('fiche désactivée : ses documents ne sont plus servis à son compte', async () => {
    h.base.lignes.membres_btp[0].actif = false
    const paie = documentEnBase()
    salarie('OUVRIER', EMAIL_OUVRIER)
    expect((await lister(M1)).status).toBe(404)
    expect((await adresse(String(paie.id))).status).toBe(404)
    expect((await espace()).json.rattachement).toBe('aucun')
  })

  it('la gestion ne voit ni n’efface le document d’une autre société', async () => {
    const etranger = documentEnBase({ owner_id: AUTRE_SOCIETE, membre_id: M_AUTRUI, chemin: `${AUTRE_SOCIETE}/${M_AUTRUI}/${nouvelId()}.pdf` })
    h.fichiers.set(`${SEAU}/${String(etranger.chemin)}`, 10)
    gerant()
    expect((await adresse(String(etranger.id))).status).toBe(404)
    expect((await retirer(String(etranger.id))).status).toBe(404)
    expect((await lister(M_AUTRUI)).status).toBe(404)
    expect(h.signatures).toHaveLength(0)
    expect(ligneDe(etranger.id)).toBeDefined()
    expect(h.fichiers.size).toBe(1)
  })

  it('le justificatif d’un collègue ne se retire pas', async () => {
    const autre = documentEnBase({ membre_id: M2, categorie: 'justificatif', periode: null, depose_par_salarie: true, depose_par: 'compte-collegue' })
    salarie('OUVRIER', EMAIL_OUVRIER)
    expect((await retirer(String(autre.id))).status).toBe(404)
    expect(ligneDe(autre.id)).toBeDefined()
  })

  it('retrait par la gestion d’une ligne au chemin rangé ailleurs : la ligne part, le fichier étranger reste', async () => {
    const cheminEtranger = `${AUTRE_SOCIETE}/${M_AUTRUI}/${nouvelId()}.pdf`
    h.fichiers.set(`${SEAU}/${cheminEtranger}`, 10)
    const detourne = documentEnBase({ chemin: cheminEtranger })
    gerant()
    expect((await retirer(String(detourne.id))).status).toBe(200)
    expect(ligneDe(detourne.id)).toBeUndefined()
    expect(h.fichiers.has(`${SEAU}/${cheminEtranger}`)).toBe(true)
  })

  it('co-gérant : il gère les documents depuis Équipes, sans espace salarié (comme dans le menu)', async () => {
    salarie('GERANT', EMAIL_OUVRIER)
    expect((await deposer({ membreId: M2, categorie: 'contrat' })).status).toBe(201)
    expect((await espace()).json.error).toBe('reserve_salaries')
    expect((await espace(true)).json).toEqual({ nouveaux: 0 })
  })

  it('une colonne de fiche absente en production ne fait pas tomber l’accès (lecture complète, liste blanche)', async () => {
    delete h.base.lignes.membres_btp[0].role_perso
    delete h.base.lignes.membres_btp[0].heures_hebdo
    salarie('OUVRIER', EMAIL_OUVRIER)
    const { status, json } = await espace()
    expect(status).toBe(200)
    expect(json.fiche).toMatchObject({ id: M1, rolePerso: '', heuresHebdo: null })
    expect(requetes(h.base, 'membres_btp', 'select').every(r => (r.colonnes ?? '*') === '*')).toBe(true)
  })
})

describe('refus généraux', () => {
  it('un compte artisan n’a pas accès, et son envoi n’est pas lu', async () => {
    h.user = { id: nouveauCompte(), email: 'artisan@exemple.test', app_metadata: { role: 'artisan' } }
    expect((await lister(M1)).json.error).toBe('reserve_btp')
    expect(await deposer({ membreId: M1, categorie: 'contrat' })).toMatchObject({ status: 403, json: { error: 'reserve_btp' } })
    expect(h.fichiers.size).toBe(0)
  })

  it('migration non appliquée : liste vide signalée, dépôt refusé sans fichier laissé', async () => {
    gerant()
    h.base.erreurs.push({ table: 'documents_salaries_btp', operation: 'select', erreur: { code: '42P01', message: 'relation does not exist' } })
    expect((await lister(M1)).json).toEqual({ documents: [], disponible: false })
    h.seauAbsent = true
    expect(await deposer({ membreId: M1, categorie: 'contrat' })).toMatchObject({ status: 503, json: { error: 'migration_requise' } })
  })

  it('table absente après le dépôt du fichier : le fichier est retiré', async () => {
    gerant()
    h.base.erreurs.push({ table: 'documents_salaries_btp', operation: 'insert', erreur: { code: 'PGRST205', message: 'table introuvable' } })
    expect((await deposer({ membreId: M1, categorie: 'contrat' })).json.error).toBe('migration_requise')
    expect(h.fichiers.size).toBe(0)
  })
})

describe('GET /api/btp/espace-salarie', () => {
  it('rend la fiche, ses documents, ceux de l’entreprise et ses heures — jamais son salaire', async () => {
    documentEnBase()
    documentEnBase({ membre_id: M2 })
    documentEnBase({ membre_id: null, categorie: 'reglement', titre: 'Regulamento interno', periode: null })
    salarie('OUVRIER', EMAIL_OUVRIER)
    const { status, json } = await espace()
    expect(status).toBe(200)
    expect(json).toMatchObject({
      rattachement: 'relie',
      societe: { nom: 'Construções Exemplo, Lda', pays: 'PT' },
      fiche: { id: M1, prenom: 'João', typeContrat: 'cdi', heuresHebdo: 40, categorie: 'Pedreiro' },
      documentsDisponibles: true,
      heures: [{ mois: MOIS_COURANT, heures: 8, jours: 1, ouverts: 0 }],
    })
    expect(json.documents).toHaveLength(1)
    expect(json.documentsEntreprise).toHaveLength(1)
    const texte = JSON.stringify(json)
    expect(texte).not.toContain('salaire')
    expect(texte).not.toContain('cout_horaire')
    expect(texte).not.toContain('1600')
  })

  it('compte ce qu’il n’a pas encore ouvert (pastille du menu)', async () => {
    documentEnBase()
    documentEnBase({ consulte_le: '2026-11-05T10:00:00Z' })
    documentEnBase({ categorie: 'justificatif', periode: null, depose_par_salarie: true })
    documentEnBase({ membre_id: M2 })
    salarie('OUVRIER', EMAIL_OUVRIER)
    expect((await espace(true)).json).toEqual({ nouveaux: 1 })
  })

  it('compte non relié : prévenu, avec les documents de l’entreprise', async () => {
    documentEnBase({ membre_id: null, categorie: 'note_service', titre: 'Nota', periode: null })
    salarie('OUVRIER', 'pas-encore-relie@exemple.test')
    const { json } = await espace()
    expect(json).toMatchObject({ rattachement: 'aucun', email: 'pas-encore-relie@exemple.test', fiche: null, documents: [] })
    expect(json.documentsEntreprise).toHaveLength(1)
  })

  it('le compte de la société n’a pas d’espace salarié', async () => {
    gerant()
    expect((await espace()).json.error).toBe('reserve_salaries')
    expect((await espace(true)).json).toEqual({ nouveaux: 0 })
  })
})

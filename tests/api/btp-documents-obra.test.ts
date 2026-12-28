// @vitest-environment node
// tests/api/btp-documents-obra.test.ts — documents d'obra pour l'équipe et fiche Obra de l'appli Vitfix Equipa
// (18/12/2026).
//
// Ce que ces routes promettent : la direction (tout compte qui modifie les obras) dépose, liste et retire les documents
// d'une obra de SA société ; le salarié ne lit, dans l'appli, que la fiche et les documents des obras « En cours » qui
// lui sont affectées ce jour-là, dans le fuseau de son téléphone (la règle du pointage) ; l'ouverture d'un document
// passe par une adresse signée de 10 minutes, après contrôle. Le planning de la fiche vient des étapes du Gantt, jour de
// travail par jour de travail, sans rien d'autre de l'obra (budget, client, devis).
// Base simulée en mémoire et données fictives : tests/helpers/base-memoire-pointage.ts, plus un faux stockage.

import { randomUUID } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import {
  C_FINI, C_GARAGE, C_IMMEUBLE, C_JEAN, C_SOC_B, C_VILLA, GERANT_A, M_JEAN, M_PAUL, MAINTENANT, OUVRIER_INACTIF, OUVRIER_PAUL,
  OUVRIER_SANS_FICHE, SOC_A, SOC_B, donnees, etat, type Ligne,
} from '../helpers/base-memoire-pointage'

const stockage = vi.hoisted(() => ({
  fichiers: new Map<string, number>(),
  seauAbsent: false,
  signatures: [] as Array<{ seau: string; chemin: string; duree: number; download?: string }>,
  // Chaque fichier retiré du seau, et si une ligne de documents_obra_btp le désignait encore à cet instant.
  retraits: [] as Array<{ chemin: string; ligneEncoreLa: boolean }>,
}))

vi.mock('@/lib/supabase-server', async () => {
  const { supabaseMemoire, etat: base } = await import('../helpers/base-memoire-pointage')
  const ADRESSE = 'https://projet-test.supabase.co/storage/v1/object/sign/'
  return {
    supabaseAdmin: {
      ...supabaseMemoire,
      storage: {
        from: (seau: string) => ({
          upload: async (chemin: string, octets: Uint8Array) => {
            if (stockage.seauAbsent) return { data: null, error: { message: 'Bucket not found' } }
            stockage.fichiers.set(`${seau}/${chemin}`, octets.length)
            return { data: { path: chemin }, error: null }
          },
          remove: async (chemins: string[]) => {
            for (const c of chemins) {
              stockage.retraits.push({ chemin: c, ligneEncoreLa: (base.tables.documents_obra_btp ?? []).some(l => l.chemin === c) })
              stockage.fichiers.delete(`${seau}/${c}`)
            }
            return { data: [], error: null }
          },
          createSignedUrl: async (chemin: string, duree: number, options?: { download?: string }) => {
            stockage.signatures.push({ seau, chemin, duree, download: options?.download })
            return { data: { signedUrl: `${ADRESSE}${seau}/${chemin}?token=t` }, error: null }
          },
        }),
      },
    },
  }
})
vi.mock('@/lib/rate-limit', async () => (await import('../helpers/mocks-routes-api')).rateLimitPermissif())
vi.mock('@/lib/logger', async () => (await import('../helpers/mocks-routes-api')).loggerSilencieux())
vi.mock('@/lib/auth-helpers', async (original) => {
  const base = await import('../helpers/base-memoire-pointage')
  return { ...(await original<typeof import('@/lib/auth-helpers')>()), getAuthUser: vi.fn(async () => base.etat.user) }
})

const { GET: LISTER, POST: DEPOSER, DELETE: RETIRER } = await import('@/app/api/btp/documents-obra/route')
const { GET: ADRESSE } = await import('@/app/api/btp/documents-obra/[id]/route')
const { GET: FICHE } = await import('@/app/api/btp/equipa/obra/route')

const SEAU = 'documents-obra'
const PDF = new TextEncoder().encode('%PDF-1.7\n% document de test\n')
const U_SECRETAIRE = randomUUID()
const SECRETAIRE = { id: U_SECRETAIRE, email: 'secretaria@a.example', app_metadata: { role: 'pro_societe', pro_team_role: 'SECRETAIRE', company_id: SOC_A } }
const ARTISAN = { id: randomUUID(), email: 'artisan@example.test', app_metadata: { role: 'artisan' } }

const requete = (methode: string, chemin: string, corps?: FormData) =>
  new NextRequest(`https://vitfix.io${chemin}`, { method: methode, headers: { Authorization: 'Bearer tok' }, body: corps })
const reponse = async (res: Response) => ({
  status: res.status,
  json: await res.json() as Record<string, any>, // eslint-disable-line @typescript-eslint/no-explicit-any -- réponse JSON lue par les tests
  cache: res.headers.get('Cache-Control'),
})

function formulaire(champs: Record<string, string>, fichier: Uint8Array | null, nom: string) {
  const f = new FormData()
  for (const [cle, valeur] of Object.entries(champs)) f.set(cle, valeur)
  if (fichier) f.set('fichier', new File([fichier as Uint8Array<ArrayBuffer>], nom, { type: 'application/pdf' }))
  return f
}
const deposer = async (champs: Record<string, string>, fichier: Uint8Array | null = PDF, nom = 'Lista_de_materiais.pdf') =>
  reponse(await DEPOSER(requete('POST', '/api/btp/documents-obra', formulaire(champs, fichier, nom))))
const lister = async (obra: string) => reponse(await LISTER(requete('GET', `/api/btp/documents-obra?obra=${obra}`)))
const retirer = async (id: string) => reponse(await RETIRER(requete('DELETE', `/api/btp/documents-obra?id=${id}`)))
const adresse = async (id: string, suite = '') =>
  reponse(await ADRESSE(requete('GET', `/api/btp/documents-obra/${id}?fuseau=Europe%2FParis${suite}`), { params: Promise.resolve({ id }) }))
const fiche = async (obra: string, fuseau = 'Europe/Paris') =>
  reponse(await FICHE(requete('GET', `/api/btp/equipa/obra?obra=${obra}&fuseau=${encodeURIComponent(fuseau)}&langue=pt`)))

/** Document déjà en base, rangé sous sa société et son obra, son fichier dans le seau. */
function documentEnBase(champs: Ligne = {}): Ligne {
  const id = randomUUID()
  const owner = (champs.owner_id ?? SOC_A) as string
  const obra = (champs.chantier_id ?? C_VILLA) as string
  const ligne: Ligne = {
    id, owner_id: owner, chantier_id: obra, categorie: 'materiais', titre: 'Lista de materiais',
    chemin: `${owner}/${obra}_${id}.pdf`, nom_fichier: 'lista.pdf', type_mime: 'application/pdf', taille: 2048,
    depose_par: owner, created_at: '2026-11-10T09:00:00Z', ...champs,
  }
  etat.tables.documents_obra_btp.push(ligne)
  stockage.fichiers.set(`${SEAU}/${String(ligne.chemin)}`, 2048)
  return ligne
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(MAINTENANT)
  donnees()
  etat.tables.documents_obra_btp = []
  etat.tables.pro_team_members.push({ id: randomUUID(), company_id: SOC_A, user_id: U_SECRETAIRE, email: SECRETAIRE.email, role: 'SECRETAIRE', is_active: true })
  etat.tablesAbsentes = new Set()
  etat.user = GERANT_A
  stockage.fichiers.clear()
  stockage.seauAbsent = false
  stockage.signatures = []
  stockage.retraits = []
})
afterEach(() => { vi.useRealTimers() })

describe('direction : dépôt, liste et retrait des documents d’une obra', () => {
  it('le gérant dépose un PDF : rangé sous sa société et l’obra, titre tiré du nom du fichier, rien d’interne à l’écran', async () => {
    const { status, json, cache } = await deposer({ obra: C_VILLA, categorie: 'materiais', langue: 'pt' })
    expect(status).toBe(201)
    expect(cache).toBe('private, no-store')
    const doc = json.document
    expect(doc).toMatchObject({
      chantierId: C_VILLA, categorie: 'materiais', titre: 'Lista de materiais', nomFichier: 'Lista_de_materiais.pdf',
      typeMime: 'application/pdf', taille: PDF.length,
    })
    expect(Object.keys(doc).sort()).toEqual(['categorie', 'chantierId', 'creeLe', 'id', 'nomFichier', 'taille', 'titre', 'typeMime'])
    expect(etat.tables.documents_obra_btp).toHaveLength(1)
    expect(etat.tables.documents_obra_btp[0]).toMatchObject({
      id: doc.id, owner_id: SOC_A, chantier_id: C_VILLA, depose_par: SOC_A, chemin: `${SOC_A}/${C_VILLA}_${doc.id}.pdf`,
    })
    expect(stockage.fichiers.get(`${SEAU}/${SOC_A}/${C_VILLA}_${doc.id}.pdf`)).toBe(PDF.length)
    expect(await lister(C_VILLA)).toMatchObject({ status: 200, cache: 'private, no-store', json: { disponible: true, documents: [doc] } })
    expect((await lister(C_GARAGE)).json.documents).toEqual([])
  })

  it('titre saisi gardé (espaces nettoyés) ; une secrétaire (Complet partout) dépose aussi', async () => {
    etat.user = SECRETAIRE
    const { status, json } = await deposer({ obra: C_GARAGE, categorie: 'fichas_tecnicas', titre: '  Ficha   técnica  cimento ' })
    expect(status).toBe(201)
    expect(json.document).toMatchObject({ titre: 'Ficha técnica cimento', categorie: 'fichas_tecnicas' })
    expect(etat.tables.documents_obra_btp[0]).toMatchObject({ owner_id: SOC_A, chantier_id: C_GARAGE, depose_par: U_SECRETAIRE })
  })

  it('refus : salarié qui ne modifie pas les obras, artisan, obra d’une autre société ; rien n’est déposé', async () => {
    etat.user = OUVRIER_PAUL
    expect(await deposer({ obra: C_VILLA, categorie: 'materiais' })).toMatchObject({ status: 403, json: { error: 'acces_refuse' } })
    expect(await lister(C_VILLA)).toMatchObject({ status: 403, json: { error: 'acces_refuse' } })
    etat.user = ARTISAN
    expect(await deposer({ obra: C_VILLA, categorie: 'materiais' })).toMatchObject({ status: 403, json: { error: 'reserve_btp' } })
    etat.user = GERANT_A
    expect(await deposer({ obra: C_SOC_B, categorie: 'materiais' })).toMatchObject({ status: 404, json: { error: 'obra_introuvable' } })
    expect(await deposer({ obra: randomUUID(), categorie: 'materiais' })).toMatchObject({ status: 404, json: { error: 'obra_introuvable' } })
    etat.user = null
    expect((await deposer({ obra: C_VILLA, categorie: 'materiais' })).status).toBe(401)
    expect(etat.tables.documents_obra_btp).toEqual([])
    expect(stockage.fichiers.size).toBe(0)
  })

  it('saisie et fichier contrôlés : catégorie, obra, titre, présence, type réel, taille', async () => {
    expect(await deposer({ obra: C_VILLA, categorie: 'fiche_paie' })).toMatchObject({ status: 400, json: { error: 'saisie_invalide' } })
    expect(await deposer({ obra: 'villa', categorie: 'materiais' })).toMatchObject({ status: 400, json: { error: 'saisie_invalide' } })
    expect(await deposer({ obra: C_VILLA, categorie: 'materiais', titre: 'Fatura\u202Efdp.exe' })).toMatchObject({ status: 400, json: { error: 'saisie_invalide' } })
    expect(await deposer({ obra: C_VILLA, categorie: 'materiais', titre: 'x'.repeat(121) })).toMatchObject({ status: 400, json: { error: 'saisie_invalide' } })
    expect(await deposer({ obra: C_VILLA, categorie: 'materiais' }, null)).toMatchObject({ status: 400, json: { error: 'fichier_manquant' } })
    expect(await deposer({ obra: C_VILLA, categorie: 'materiais' }, new Uint8Array(0))).toMatchObject({ status: 400, json: { error: 'fichier_vide' } })
    // Page HTML nommée .pdf : le type réel est lu dans les premiers octets.
    const html = new TextEncoder().encode('<html><script>alert(1)</script></html>')
    expect(await deposer({ obra: C_VILLA, categorie: 'materiais' }, html)).toMatchObject({ status: 415, json: { error: 'type_refuse' } })
    const gros = new Uint8Array(10 * 1024 * 1024 + 1)
    gros.set(PDF)
    expect(await deposer({ obra: C_VILLA, categorie: 'materiais' }, gros)).toMatchObject({ status: 413, json: { error: 'fichier_trop_lourd' } })
    expect(etat.tables.documents_obra_btp).toEqual([])
    expect(stockage.fichiers.size).toBe(0)
  })

  // Un fichier plein au plus par requête (OpenNext lit tout le corps en mémoire avant la route) : refus sur la taille
  // annoncée, avant de lire le formulaire.
  it('envoi annoncé au-delà d’un fichier plein : 413 envoi_trop_lourd avant toute lecture', async () => {
    const res = await DEPOSER(new NextRequest('https://vitfix.io/api/btp/documents-obra', {
      method: 'POST', headers: { Authorization: 'Bearer tok', 'content-length': String(12 * 1024 * 1024) },
      body: formulaire({ obra: C_VILLA, categorie: 'materiais' }, PDF, 'lista.pdf'),
    }))
    expect(await reponse(res)).toMatchObject({ status: 413, json: { error: 'envoi_trop_lourd' }, cache: 'private, no-store' })
    expect(etat.tables.documents_obra_btp).toEqual([])
    expect(stockage.fichiers.size).toBe(0)
  })

  it('migration non appliquée : seau ou table absents → 503 migration_requise, aucun fichier orphelin ; liste « indisponible »', async () => {
    stockage.seauAbsent = true
    expect(await deposer({ obra: C_VILLA, categorie: 'materiais' })).toMatchObject({ status: 503, json: { error: 'migration_requise' } })
    stockage.seauAbsent = false
    etat.tablesAbsentes.add('documents_obra_btp')
    expect(await deposer({ obra: C_VILLA, categorie: 'materiais' })).toMatchObject({ status: 503, json: { error: 'migration_requise' } })
    expect(stockage.fichiers.size).toBe(0)
    expect(await lister(C_VILLA)).toMatchObject({ status: 200, json: { documents: [], disponible: false } })
  })

  it('retrait : la ligne puis le fichier ; jamais le document d’une autre société, ni par un salarié', async () => {
    const doc = documentEnBase()
    const docB = documentEnBase({ owner_id: SOC_B, chantier_id: C_SOC_B })
    etat.user = OUVRIER_PAUL
    expect(await retirer(String(doc.id))).toMatchObject({ status: 403, json: { error: 'acces_refuse' } })
    etat.user = GERANT_A
    expect(await retirer(String(docB.id))).toMatchObject({ status: 404, json: { error: 'introuvable' } })
    expect(await retirer('pas-un-uuid')).toMatchObject({ status: 400, json: { error: 'document_invalide' } })
    expect(await retirer(String(doc.id))).toMatchObject({ status: 200, json: { ok: true } })
    expect(etat.tables.documents_obra_btp.map(l => l.id)).toEqual([docB.id])
    // La ligne d'abord : quand le fichier part, plus rien ne le désigne.
    expect(stockage.retraits).toEqual([{ chemin: doc.chemin, ligneEncoreLa: false }])
    expect(stockage.fichiers.has(`${SEAU}/${String(doc.chemin)}`)).toBe(false)
    expect(stockage.fichiers.has(`${SEAU}/${String(docB.chemin)}`)).toBe(true)
  })

  it('retrait d’une ligne dont le chemin pointe ailleurs : la ligne part, le fichier d’une autre société reste', async () => {
    const docB = documentEnBase({ owner_id: SOC_B, chantier_id: C_SOC_B })
    const piege = documentEnBase({ chemin: docB.chemin })
    expect((await retirer(String(piege.id))).status).toBe(200)
    expect(etat.tables.documents_obra_btp.map(l => l.id)).toEqual([docB.id])
    expect(stockage.retraits).toEqual([])
    expect(stockage.fichiers.has(`${SEAU}/${String(docB.chemin)}`)).toBe(true)
  })

  it('obra écrite en majuscules : rangée sous l’identifiant relu par la base, le document s’ouvre et se retire sans orphelin', async () => {
    const { status, json } = await deposer({ obra: C_VILLA.toUpperCase(), categorie: 'materiais' })
    expect(status).toBe(201)
    expect(etat.tables.documents_obra_btp[0]).toMatchObject({ chantier_id: C_VILLA, chemin: `${SOC_A}/${C_VILLA}_${json.document.id}.pdf` })
    expect((await adresse(String(json.document.id))).status).toBe(200)
    expect((await retirer(String(json.document.id))).status).toBe(200)
    expect(stockage.fichiers.size).toBe(0)
  })

  it('liste : seulement une obra de la société ; une obra d’une autre société ou inconnue se dit introuvable', async () => {
    documentEnBase({ owner_id: SOC_B, chantier_id: C_SOC_B })
    expect(await lister(C_SOC_B)).toMatchObject({ status: 404, json: { error: 'obra_introuvable' } })
    expect(await lister(randomUUID())).toMatchObject({ status: 404, json: { error: 'obra_introuvable' } })
    expect(await lister(C_VILLA)).toMatchObject({ status: 200, json: { documents: [], disponible: true } })
  })
})

describe('appli Vitfix Equipa : fiche Obra du salarié', () => {
  const ETAPES = [
    {
      id: 'e1', chantierId: C_VILLA, nom: 'Demolição', debut: '2026-11-16', fin: '2026-11-17', heureDebut: '08:00', heureFin: '12:00',
      responsable: 'Paulo', avancement: 20, couleur: '#ff0000', devisId: 'devis-secret', ligneDevis: 7,
    },
    { id: 'e2', chantierId: C_VILLA, nom: 'Betonagem', debut: '2026-11-20', fin: '2026-11-23', avancement: 0 },
    { id: 'e3', chantierId: C_VILLA, nom: 'Pintura concluída', debut: '2026-11-16', fin: '2026-11-16', avancement: 100 },
    { id: 'e4', chantierId: C_GARAGE, nom: 'Etapa de outra obra', debut: '2026-11-16', fin: '2026-11-16' },
  ]
  const villa = () => etat.tables.chantiers_btp.find(c => c.id === C_VILLA) as Ligne

  beforeEach(() => {
    etat.user = OUVRIER_PAUL
    Object.assign(villa(), { sous_taches: ETAPES, date_debut: '2026-11-02', date_fin: '2026-12-18' })
  })

  it('obra affectée : adresse, position, dates, planning des jours de travail et documents de CETTE obra seulement', async () => {
    const doc = documentEnBase({ categorie: 'planeamento', titre: 'Planeamento semanal', created_at: '2026-11-12T08:00:00Z' })
    documentEnBase({ chantier_id: C_GARAGE })
    const { status, json, cache } = await fiche(C_VILLA)
    expect(status).toBe(200)
    expect(cache).toBe('private, no-store')
    expect(json.obra).toEqual({
      id: C_VILLA, titre: 'Villa', adresse: '1 rue des Lilas, 13008 Marseille', latitude: 43.25, longitude: 5.38,
      dateDebut: '2026-11-02', dateFin: '2026-12-18',
    })
    expect(json).toMatchObject({ aujourdhui: '2026-11-16', horizonJours: 31, documentsDisponibles: true })
    // Clés exactes : rien d'autre ne part vers le téléphone, à aucun niveau.
    expect(Object.keys(json).sort()).toEqual(['aujourdhui', 'documents', 'documentsDisponibles', 'horizonJours', 'obra', 'planning'])
    const cles = new Set<string>()
    const relever = (valeur: unknown): void => {
      if (Array.isArray(valeur)) valeur.forEach(relever)
      else if (valeur && typeof valeur === 'object') for (const [cle, sous] of Object.entries(valeur)) { cles.add(cle); relever(sous) }
    }
    relever(json)
    for (const interdite of ['owner_id', 'chemin', 'depose_par', 'membres_ids', 'devisId', 'devisNumero', 'ligneId', 'ligneDevis', 'couleur', 'budget', 'client', 'description']) {
      expect(cles.has(interdite), interdite).toBe(false)
    }
    const demolicao = {
      id: 'e1', nom: 'Demolição', debut: '2026-11-16', fin: '2026-11-17', heureDebut: '08:00', heureFin: '12:00', responsable: 'Paulo', avancement: 20,
    }
    const betonagem = { id: 'e2', nom: 'Betonagem', debut: '2026-11-20', fin: '2026-11-23', heureDebut: null, heureFin: null, responsable: '', avancement: 0 }
    // Samedi 21 et dimanche 22 chômés (semaine par défaut) ; ni l'étape terminée ni celle d'une autre obra.
    expect(json.planning).toEqual([
      { jour: '2026-11-16', taches: [demolicao] },
      { jour: '2026-11-17', taches: [demolicao] },
      { jour: '2026-11-20', taches: [betonagem] },
      { jour: '2026-11-23', taches: [betonagem] },
    ])
    expect(json.documents).toEqual([{
      id: doc.id, chantierId: C_VILLA, categorie: 'planeamento', titre: 'Planeamento semanal', nomFichier: 'lista.pdf',
      typeMime: 'application/pdf', taille: 2048, creeLe: '2026-11-12T08:00:00Z',
    }])
    // Rien d'autre de l'obra ni du devis : ni budget, ni client, ni couleur, ni chemin de stockage, ni société.
    const texte = JSON.stringify(json)
    for (const interdit of ['45000', 'Mme X', 'devis-secret', '#ff0000', SOC_A, 'membres_ids', 'Etapa de outra obra', 'Pintura concluída']) {
      expect(texte, interdit).not.toContain(interdit)
    }
  })

  it('« Equipa por dia » l’emporte sur le calendrier : samedi travaillé, lundi chômé', async () => {
    villa().equipe_par_jour = { '2026-11-21': [M_PAUL], '2026-11-23': [] }
    const { json } = await fiche(C_VILLA)
    expect(json.planning.map((j: { jour: string }) => j.jour)).toEqual(['2026-11-16', '2026-11-17', '2026-11-20', '2026-11-21'])
  })

  it('jours fériés : ceux du pays de l’obra (code postal), sinon de la langue de l’appli ; sans l’un ni l’autre, ni PT ni FR', async () => {
    // Obra à Porto (4000-123) : 1er et 8 décembre fériés au Portugal.
    Object.assign(villa(), { code_postal: '4000-123', sous_taches: [{ id: 'r', chantierId: C_VILLA, nom: 'Reboco', debut: '2026-11-30', fin: '2026-12-09' }] })
    expect((await fiche(C_VILLA)).json.planning.map((j: { jour: string }) => j.jour))
      .toEqual(['2026-11-30', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-07', '2026-12-09'])
    // Mai 2026, sans code postal : le 8 mai et l'Ascension (14 mai) sont fériés en France, pas au Portugal.
    vi.setSystemTime(Date.UTC(2026, 4, 4, 7, 30))
    Object.assign(villa(), { code_postal: null, sous_taches: [{ id: 'p', chantierId: C_VILLA, nom: 'Pladur', debut: '2026-05-07', fin: '2026-05-15' }] })
    const jours = async (langue: string) =>
      (await reponse(await FICHE(requete('GET', `/api/btp/equipa/obra?obra=${C_VILLA}&fuseau=Europe%2FLisbon${langue}`)))).json.planning
        .map((j: { jour: string }) => j.jour)
    expect(await jours('&langue=pt')).toEqual(['2026-05-07', '2026-05-08', '2026-05-11', '2026-05-12', '2026-05-13', '2026-05-14', '2026-05-15'])
    expect(await jours('&langue=fr')).toEqual(['2026-05-07', '2026-05-11', '2026-05-12', '2026-05-13', '2026-05-15'])
    expect(await jours('')).toEqual(['2026-05-07', '2026-05-11', '2026-05-12', '2026-05-13', '2026-05-15'])
  })

  it('obra sans code postal : fériés du pays de la fiche de la société, avant la langue de l’appli', async () => {
    vi.setSystemTime(Date.UTC(2026, 4, 4, 7, 30))
    Object.assign(villa(), { code_postal: null, sous_taches: [{ id: 'p', chantierId: C_VILLA, nom: 'Pladur', debut: '2026-05-07', fin: '2026-05-08' }] })
    const jours = async (pays: string, langue: string) => {
      etat.tables.profiles_artisan = [{ user_id: SOC_A, language: pays }]
      return (await reponse(await FICHE(requete('GET', `/api/btp/equipa/obra?obra=${C_VILLA}&fuseau=Europe%2FLisbon&langue=${langue}`)))).json.planning
        .map((j: { jour: string }) => j.jour)
    }
    // Le 8 mai est férié en France, travaillé au Portugal.
    expect(await jours('pt', 'fr')).toEqual(['2026-05-07', '2026-05-08'])
    expect(await jours('fr', 'pt')).toEqual(['2026-05-07'])
  })

  it('obra non affectée, terminée, d’une autre société ou inconnue : 404 chantier_non_affecte, sans rien en dire', async () => {
    for (const obra of [C_JEAN, C_FINI, C_SOC_B, randomUUID()]) {
      expect(await fiche(obra), obra).toMatchObject({ status: 404, json: { error: 'chantier_non_affecte' } })
    }
    expect(await fiche('villa')).toMatchObject({ status: 400, json: { error: 'obra_invalide' } })
  })

  it('renfort d’un jour : l’obra s’ouvre le jour même dans le fuseau du téléphone, pas la veille', async () => {
    // 16/11 à 23 h 30 UTC : déjà le 17 à Paris, encore le 16 à Lisbonne.
    vi.setSystemTime(Date.UTC(2026, 10, 16, 23, 30))
    const jean = etat.tables.chantiers_btp.find(c => c.id === C_JEAN) as Ligne
    jean.equipe_par_jour = { '2026-11-17': [M_JEAN, M_PAUL] }
    expect(await fiche(C_JEAN, 'Europe/Paris')).toMatchObject({ status: 200, json: { aujourdhui: '2026-11-17' } })
    expect(await fiche(C_JEAN, 'Europe/Lisbon')).toMatchObject({ status: 404, json: { error: 'chantier_non_affecte' } })
  })

  it('compte sans fiche employé : 409 fiche_absente ; artisan : 403 ; sans session : 401', async () => {
    etat.user = OUVRIER_SANS_FICHE
    expect(await fiche(C_VILLA)).toMatchObject({ status: 409, json: { error: 'fiche_absente' } })
    etat.user = ARTISAN
    expect(await fiche(C_VILLA)).toMatchObject({ status: 403, json: { error: 'reserve_btp' } })
    etat.user = null
    expect((await fiche(C_VILLA)).status).toBe(401)
  })

  it('migration non appliquée : la fiche s’affiche avec son planning, documents indisponibles', async () => {
    etat.tablesAbsentes.add('documents_obra_btp')
    const { status, json } = await fiche(C_VILLA)
    expect(status).toBe(200)
    expect(json).toMatchObject({ documents: [], documentsDisponibles: false })
    expect(json.planning).toHaveLength(4)
  })

  it('fiche employé illisible (panne) : 503 perimetre_illisible à réessayer, jamais « fiche absente »', async () => {
    const id = randomUUID()
    etat.user = { ...OUVRIER_PAUL, id }
    etat.tables.pro_team_members.push({ id: randomUUID(), company_id: SOC_A, user_id: id, email: 'paul@a.example', role: 'OUVRIER', is_active: true })
    etat.pannes.set('pro_team_members', 2)
    const res = await FICHE(requete('GET', `/api/btp/equipa/obra?obra=${C_VILLA}&fuseau=Europe%2FParis`))
    expect(res.status).toBe(503)
    expect(res.headers.get('Retry-After')).toBe('5')
    expect(await res.json()).toEqual({ error: 'perimetre_illisible' })
  })
})

describe('ouverture d’un document : adresse signée de 10 minutes, après contrôle', () => {
  it('direction : tout document de sa société, même d’une obra terminée ; « Télécharger » nomme le fichier', async () => {
    const doc = documentEnBase({ chantier_id: C_FINI })
    const { status, json, cache } = await adresse(String(doc.id), '&telecharger=1')
    expect(status).toBe(200)
    expect(cache).toBe('private, no-store')
    expect(json).toEqual({ url: expect.stringContaining(`${SEAU}/${String(doc.chemin)}`), expiresInSeconds: 600, nom: 'lista.pdf', typeMime: 'application/pdf' })
    expect(stockage.signatures).toEqual([{ seau: SEAU, chemin: doc.chemin, duree: 600, download: 'lista.pdf' }])
  })

  it('salarié : seulement les documents de ses obras du jour (directes ou par équipe) ; sinon 404, rien de signé', async () => {
    etat.user = OUVRIER_PAUL
    const villa = documentEnBase()
    const immeuble = documentEnBase({ chantier_id: C_IMMEUBLE })
    expect((await adresse(String(villa.id))).status).toBe(200)
    expect((await adresse(String(immeuble.id))).status).toBe(200)
    const autres = [documentEnBase({ chantier_id: C_JEAN }), documentEnBase({ chantier_id: C_FINI }), documentEnBase({ owner_id: SOC_B, chantier_id: C_SOC_B })]
    for (const autre of autres) expect(await adresse(String(autre.id))).toMatchObject({ status: 404, json: { error: 'introuvable' } })
    expect(stockage.signatures.map(s => s.chemin)).toEqual([villa.chemin, immeuble.chemin])
    // Compte sans fiche employé ni droit de gestion : 404, comme tout document qu'il ne peut pas ouvrir.
    etat.user = OUVRIER_SANS_FICHE
    expect(await adresse(String(villa.id))).toMatchObject({ status: 404, json: { error: 'introuvable' } })
  })

  it('gérant d’une autre société : jamais le document d’une autre, rien de signé', async () => {
    const doc = documentEnBase()
    etat.user = { id: SOC_B, email: 'gerant@b.example', app_metadata: { role: 'pro_societe' } }
    expect(await adresse(String(doc.id))).toMatchObject({ status: 404, json: { error: 'introuvable' } })
    expect(stockage.signatures).toEqual([])
  })

  it('salarié affecté : le document s’ouvre sans lire ses droits du site, même en panne ; la direction, elle, attend', async () => {
    const doc = documentEnBase()
    etat.user = OUVRIER_PAUL
    etat.pannes.set('pro_role_permissions', 3)
    expect((await adresse(String(doc.id))).status).toBe(200)
    expect(etat.pannes.get('pro_role_permissions')).toBe(3)
    etat.user = SECRETAIRE
    const res = await ADRESSE(requete('GET', `/api/btp/documents-obra/${String(doc.id)}`), { params: Promise.resolve({ id: String(doc.id) }) })
    expect(res.status).toBe(503)
    expect(res.headers.get('Retry-After')).toBe('5')
    expect(res.headers.get('Cache-Control')).toBe('private, no-store')
    expect(await res.json()).toEqual({ error: 'perimetre_illisible' })
    expect(stockage.signatures.map(s => s.chemin)).toEqual([doc.chemin])
  })

  it('chemin relu en base hors de la société ou de l’obra : refusé, rien n’est signé', async () => {
    const docB = documentEnBase({ owner_id: SOC_B, chantier_id: C_SOC_B })
    const piege = documentEnBase({ chemin: docB.chemin })
    expect(await adresse(String(piege.id))).toMatchObject({ status: 400, json: { error: 'chemin_invalide' } })
    expect(stockage.signatures).toEqual([])
  })

  it('identifiant invalide : 400 ; document d’une autre société : 404 ; migration non appliquée : 503', async () => {
    expect(await adresse('pas-un-uuid')).toMatchObject({ status: 400, json: { error: 'document_invalide' } })
    const docB = documentEnBase({ owner_id: SOC_B, chantier_id: C_SOC_B })
    expect(await adresse(String(docB.id))).toMatchObject({ status: 404, json: { error: 'introuvable' } })
    etat.tablesAbsentes.add('documents_obra_btp')
    expect(await adresse(randomUUID())).toMatchObject({ status: 503, json: { error: 'migration_requise' } })
    expect(stockage.signatures).toEqual([])
  })
})

describe('refus : code stable dans error, jamais mis en cache', () => {
  it('débit dépassé : 429 trop_de_demandes, Retry-After 60, sur chaque route', async () => {
    const { checkRateLimit } = await import('@/lib/rate-limit')
    vi.mocked(checkRateLimit).mockResolvedValue(false)
    try {
      const id = randomUUID()
      const reponses = [
        await LISTER(requete('GET', `/api/btp/documents-obra?obra=${C_VILLA}`)),
        await DEPOSER(requete('POST', '/api/btp/documents-obra', formulaire({ obra: C_VILLA, categorie: 'materiais' }, PDF, 'lista.pdf'))),
        await RETIRER(requete('DELETE', `/api/btp/documents-obra?id=${id}`)),
        await ADRESSE(requete('GET', `/api/btp/documents-obra/${id}`), { params: Promise.resolve({ id }) }),
        await FICHE(requete('GET', `/api/btp/equipa/obra?obra=${C_VILLA}`)),
      ]
      for (const res of reponses) {
        expect(res.status).toBe(429)
        expect(res.headers.get('Cache-Control')).toBe('private, no-store')
        expect(res.headers.get('Retry-After')).toBe('60')
        expect(await res.json()).toEqual({ error: 'trop_de_demandes' })
      }
    } finally {
      vi.mocked(checkRateLimit).mockResolvedValue(true)
    }
  })

  it('société non résolue (compte désactivé) : 409 societe_non_resolue ; droits illisibles : 503 perimetre_illisible', async () => {
    etat.user = OUVRIER_INACTIF
    expect(await lister(C_VILLA)).toMatchObject({ status: 409, json: { error: 'societe_non_resolue' }, cache: 'private, no-store' })
    etat.user = SECRETAIRE
    etat.pannes.set('pro_role_permissions', 1)
    const res = await LISTER(requete('GET', `/api/btp/documents-obra?obra=${C_VILLA}`))
    expect(res.status).toBe(503)
    expect(res.headers.get('Retry-After')).toBe('5')
    expect(res.headers.get('Cache-Control')).toBe('private, no-store')
    expect(await res.json()).toEqual({ error: 'perimetre_illisible' })
  })

  it('401, 403 et 404 : code stable, sans cache', async () => {
    etat.user = null
    expect(await lister(C_VILLA)).toMatchObject({ status: 401, json: { error: 'non_authentifie' }, cache: 'private, no-store' })
    etat.user = ARTISAN
    expect(await lister(C_VILLA)).toMatchObject({ status: 403, json: { error: 'reserve_btp' }, cache: 'private, no-store' })
    etat.user = OUVRIER_PAUL
    expect(await lister(C_VILLA)).toMatchObject({ status: 403, json: { error: 'acces_refuse' }, cache: 'private, no-store' })
    expect(await fiche(C_JEAN)).toMatchObject({ status: 404, json: { error: 'chantier_non_affecte' }, cache: 'private, no-store' })
  })
})

// tests/api/fixy-syndic-recherche-filtre.test.ts
//
// Fixy syndic, outil search_dossier (execSearchDossier) — test d'intrusion simulé du 18/12/2026, constat F10.
// Le terme cherché, choisi par le modèle (donc influençable par le message), entrait tel quel dans trois filtres .or() :
// une virgule y ajoutait ses propres conditions (« x,id.not.is.null » rendait toutes les fiches du cabinet), une
// parenthèse cassait la requête, % et _ restaient des jokers. Le terme est désormais cherché à la lettre : %, _ et
// barre oblique inverse échappés, * retirée (echapperLike, lib/crm/serveur.ts), motif entre guillemets doubles avec
// \ et " échappés.
// Le filtre par cabinet reste appliqué. Chaque filtre est relu ici comme le lit PostgREST pour en vérifier la structure.

import { describe, it, expect } from 'vitest'

const { execSearchDossier } = await import('@/app/api/syndic/fixy-syndic/route')

interface Lecture { table: string; eq: Array<[string, unknown]>; or: string[]; limite?: number }
interface Requete {
  select: () => Requete
  eq: (colonne: string, valeur: unknown) => Requete
  or: (filtre: string) => Requete
  limit: (nombre: number) => Promise<{ data: unknown[]; error: null }>
}

/** Faux client : journalise chaque lecture (eq, or, limit) et répond une liste vide. */
function fauxClient() {
  const lectures: Lecture[] = []
  const client = {
    from: (table: string) => {
      const lecture: Lecture = { table, eq: [], or: [] }
      lectures.push(lecture)
      const q: Requete = {
        select: () => q,
        eq: (colonne, valeur) => { lecture.eq.push([colonne, valeur]); return q },
        or: (filtre) => { lecture.or.push(filtre); return q },
        limit: (nombre) => { lecture.limite = nombre; return Promise.resolve({ data: [], error: null }) },
      }
      return q
    },
  }
  return { client, lectures }
}

interface Condition { champ: string; operateur: string; valeur: string }

/**
 * Relit un filtre .or() comme PostgREST (arbres logiques) : conditions « champ.opérateur.valeur » séparées par des
 * virgules ; une valeur entre guillemets doubles est lue d'un seul tenant (\x → x), sinon jusqu'à la virgule ou la
 * parenthèse fermante suivante. Une parenthèse fermante hors guillemets clôt le groupe : la suite est illisible.
 */
function lireFiltreOr(filtre: string): Condition[] {
  const conditions: Condition[] = []
  let i = 0
  for (;;) {
    const tete = /^([a-z_]+)\.([a-z]+)\./.exec(filtre.slice(i))
    if (!tete) throw new Error(`condition illisible : ${filtre.slice(i)}`)
    i += tete[0].length
    let valeur = ''
    if (filtre[i] === '"') {
      i++
      while (filtre[i] !== '"') {
        if (filtre[i] === '\\') i++
        if (i >= filtre.length) throw new Error(`guillemet fermant absent : ${filtre}`)
        valeur += filtre[i++]
      }
      i++
    } else {
      while (i < filtre.length && filtre[i] !== ',' && filtre[i] !== ')') valeur += filtre[i++]
    }
    conditions.push({ champ: tete[1], operateur: tete[2], valeur })
    if (i === filtre.length) return conditions
    if (filtre[i] !== ',') throw new Error(`virgule attendue : ${filtre.slice(i)}`)
    i++
  }
}

/**
 * Texte qu'un motif ilike « contient » (%…%) cherche à la lettre (\x → x, échappement par défaut de LIKE). Un joker
 * % ou _ non échappé au milieu fait échouer le test, comme une étoile : PostgREST la lit comme %, même échappée.
 */
function texteCherche(motif: string): string {
  expect(motif.length >= 2 && motif.startsWith('%') && motif.endsWith('%'), motif).toBe(true)
  expect(motif).not.toContain('*')
  let texte = ''
  for (let i = 1; i < motif.length - 1; i++) {
    if (motif[i] === '\\') texte += motif[++i]
    else if (motif[i] === '%' || motif[i] === '_') throw new Error(`joker non échappé dans ${motif}`)
    else texte += motif[i]
  }
  return texte
}

const CABINET = 'cab-1'
const COLONNES: Record<string, string[]> = {
  syndic_coproprios: ['nom', 'immeuble'],
  syndic_missions: ['immeuble', 'description', 'type'],
  syndic_signalements: ['immeuble_nom', 'type_intervention'],
}

describe('execSearchDossier — terme cherché à la lettre dans les filtres .or()', () => {
  it('terme ordinaire : une condition ilike par colonne, motif entre guillemets', async () => {
    const { client, lectures } = fauxClient()
    await execSearchDossier(client, CABINET, '  Dupont ')
    expect(lectures.map(l => [l.table, l.or])).toEqual([
      ['syndic_coproprios', ['nom.ilike."%Dupont%",immeuble.ilike."%Dupont%"']],
      ['syndic_missions', ['immeuble.ilike."%Dupont%",description.ilike."%Dupont%",type.ilike."%Dupont%"']],
      ['syndic_signalements', ['immeuble_nom.ilike."%Dupont%",type_intervention.ilike."%Dupont%"']],
    ])
  })

  it.each([
    ['virgule et condition ajoutée', 'x,id.not.is.null'],
    ['nom et prénom', 'Dupont, Martin'],
    ['parenthèses et point', 'Résidence (bât. A)'],
    ['parenthèse fermante seule', 'a)'],
    ['deux-points', 'lot:12'],
    ['pourcentage', '50%'],
    ['soulignement', 'lot_12'],
    ['guillemets', 'Le "Clos" fleuri'],
    ['barre oblique inverse', 'a\\b'],
    ['barre oblique inverse finale', 'fin\\'],
    ['guillemet échappé forgé', 'a\\",id.not.is.null,nom.eq.\\"'],
  ])('%s (%s) : même structure, terme cherché à la lettre, cabinet filtré', async (_cas, terme) => {
    const { client, lectures } = fauxClient()
    await execSearchDossier(client, CABINET, terme)
    expect(lectures.map(l => l.table)).toEqual(Object.keys(COLONNES))
    for (const lecture of lectures) {
      expect(lecture.eq).toEqual([['cabinet_id', CABINET]])
      // Missions : 50 lignes lues, 10 rendues, une fois les ordres du module judiciaire écartés (décision du 18/12/2026).
      expect(lecture.limite).toBe(lecture.table === 'syndic_missions' ? 50 : 10)
      expect(lecture.or).toHaveLength(1)
      const conditions = lireFiltreOr(lecture.or[0])
      expect(conditions.map(c => c.champ)).toEqual(COLONNES[lecture.table])
      for (const condition of conditions) {
        expect(condition.operateur).toBe('ilike')
        expect(texteCherche(condition.valeur)).toBe(terme)
      }
    }
  })

  it('étoile retirée : PostgREST la lit comme %, elle ne s’échappe pas', async () => {
    const { client, lectures } = fauxClient()
    await execSearchDossier(client, CABINET, 'Bât*A')
    for (const lecture of lectures) {
      for (const condition of lireFiltreOr(lecture.or[0])) expect(texteCherche(condition.valeur)).toBe('BâtA')
    }
  })

  it('témoin : sans guillemets, la virgule ajoutait une condition et la parenthèse cassait le filtre', () => {
    const ancien = (terme: string) => `nom.ilike.%${terme}%,immeuble.ilike.%${terme}%`
    expect(lireFiltreOr(ancien('x,id.not.is.null')).map(c => c.champ)).toEqual(['nom', 'id', 'immeuble', 'id'])
    expect(() => lireFiltreOr(ancien('a)'))).toThrow()
  })

  it('terme vide ou cabinet inconnu : aucune lecture (inchangé)', async () => {
    const { client, lectures } = fauxClient()
    const vide = { coproprios: [], missions: [], signalements: [] }
    expect(await execSearchDossier(client, CABINET, '   ')).toEqual(vide)
    expect(await execSearchDossier(client, null, 'Dupont')).toEqual(vide)
    expect(lectures).toHaveLength(0)
  })
})

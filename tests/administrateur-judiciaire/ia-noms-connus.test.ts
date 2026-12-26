import './fuseau-paris'
import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { INVENTAIRE_NOMS, TABLES_LUES, lireNomsConnus, oublierNomsConnus } from '@/lib/administrateur-judiciaire/db/noms-connus'
import { viderBaseLocale } from '@/lib/administrateur-judiciaire/db/reset'
import { ajDb } from '@/lib/administrateur-judiciaire/db/schema'
import { CLE_LIAISON_COPRO_AJ } from '@/lib/liaison-copro-aj/stockage'

/**
 * Inventaire des noms de la base locale (décision du 18/12/2026) : le répertoire des pseudonymes se nourrit de toutes
 * les tables qui portent un nom de personne ou d'entrepreneur. Tous les noms sont inventés pour ce test.
 */

const SUIVI = { createdAt: '2026-06-01T08:00:00.000Z', updatedAt: '2026-06-01T08:00:00.000Z', createdBy: null, updatedBy: null }

/** Une ligne à nom distinct dans chaque source. */
async function remplir(): Promise<void> {
  const poser = (table: string, ligne: Record<string, unknown>) => ajDb.table(table).put({ ...SUIVI, ...ligne })
  await poser('coproprietaires', { id: 'cp1', lotId: 'l1', nom: 'Ondine Kervaliec', tel: '', mail: '', solde: 0, statut: 'À jour' })
  await poser('coproprietaires', { id: 'cp2', lotId: 'l2', nom: ' Ondine Kervaliec ', tel: '', mail: '', solde: 0, statut: 'À jour' })
  await poser('coproprietaires', { id: 'cp3', lotId: 'l3', nom: '—', tel: '', mail: '', solde: 0, statut: 'À jour' })
  await poser('coproprietaires', { id: 'cp4', lotId: 'l4', nom: '   ', tel: '', mail: '', solde: 0, statut: 'À jour' })
  await poser('identites', { id: 'i1', nature: 'physique', civilite: 'Madame', nom: 'Trévignon', prenom: 'Maëlle', telecoms: [], adresses: [], groupes: [], representants: [] })
  await poser('identites', { id: 'i2', nature: 'physique', civilite: 'Monsieur', nom: 'Penhoadic', prenom: 'Tugdual', telecoms: [], adresses: [], groupes: [], representants: [] })
  await poser('identites', { id: 'i3', nature: 'morale', civilite: 'S.C.I.', nom: 'Vallombreuse Patrimoine', prenom: null, telecoms: [], adresses: [], groupes: [], representants: [{ identiteId: 'i2', fonction: 'Gérant', du: '2020-01-01', au: null }] })
  await poser('identites', { id: 'i4', nature: 'morale', civilite: 'Société', nom: 'Foncière Arzano', prenom: null, telecoms: [], adresses: [], groupes: [], representants: [] })
  await poser('positions', { id: 'po1', identiteId: 'i1', lotId: 'l1' })
  await poser('positions', { id: 'po2', identiteId: 'i3', lotId: 'l2' })
  await poser('prestataires', {
    id: 'pr1', nom: 'Atelier Brumaire SARL', metier: 'Couvreur', ville: 'Rocheville', siret: '',
    fiche: { contacts: [{ nom: 'Solène Arzhuraz', civilite: 'Madame', fonction: 'Gérante' }, { nom: '', civilite: null, fonction: 'Accueil' }] },
  })
  await poser('coproprietes', {
    id: 'c1', code: 'JO', nom: "Les Jardins d'Ondine", adresse: '', nbLots: 40,
    fiche: { mandant: 'Tribunal — Lubin Stervinou', equipe: [{ role: 'Comptable', collaborateur: 'Sterenn Le Bihannic' }] },
  })
  await poser('mandats', {
    id: 'm1', coproprieteId: 'c1', tribunal: 'Tribunal judiciaire de Morlaix', motif: '',
    voletJudiciaire: { tribunal: 'TJ Morlaix', president: 'Corentin Vaudrimey', administrateurs: ['Azilis Kerlouarn', ''], mission: '', reference: '' },
  })
  await poser('sinistres', {
    id: 's1', coproprieteId: 'c1',
    parties: [
      { role: 'Victime', nature: 'Personne', refId: null, libelle: 'Yann Kerdoncuff' },
      { role: 'Responsable', nature: 'Entreprise', refId: null, libelle: 'Étanchéité Plouvorn' },
      { role: 'Lieu', nature: 'Immeuble', refId: null, libelle: 'Bâtiment des Hortensias' },
    ],
    responsable: { id: null, nom: 'Gwendal Trémeur' },
    assistant: { id: null, nom: 'Nolwenn Ploumarec' },
    assurance: { compagnie: 'Mutuelle Armoricaine Fictive', courtier: 'Cabinet Morvézen Courtage' },
  })
  await poser('comptesCoproprietaires', {
    id: 'cc1', coproprieteId: 'c1', serie: '00001', libelle: 'Indivision Lostanvec Pradigou',
    reglement: { mode: 'Prélèvement', mandat: { rum: 'R1', debiteur: 'Erwan Guivarch' } },
  })
  await poser('ecritures', { id: 'e1', journalId: 'j1', libelle: 'VIR', releve: { releveId: 'r1', payeur: 'TREVOUX YANNIG', beneficiaire: 'Maïwenn Coatanlem' } })
  await poser('ecritures', { id: 'e2', journalId: 'j1', libelle: 'VIR', releve: { releveId: 'r1', payeur: 'TREVOUX YANNIG', beneficiaire: null } })
  await poser('ecritures', { id: 'e3', journalId: 'j1', libelle: 'Écriture sans relevé' })
  await poser('encaissements', { id: 'en1', coproprieteId: 'c1', tiers: 'Goulven Rosmorduc' })
  await poser('immeubles', { id: 'im1', coproprieteId: 'c1', referencesJuridiques: { reglement: { date: null, notaire: 'Me Riwal Kerbiriou', modificatifs: [] } } })
}

describe('lireNomsConnus — inventaire de la base locale', () => {
  beforeEach(async () => {
    localStorage.removeItem(CLE_LIAISON_COPRO_AJ)
    await viderBaseLocale()
    oublierNomsConnus()
  })
  afterEach(() => vi.restoreAllMocks())

  it('chaque source rend son nom, avec le bon rôle', async () => {
    await remplir()
    const noms = await lireNomsConnus()
    // Anciennes fiches, identités qui tiennent une position.
    expect(noms.coproprietaires).toEqual(expect.arrayContaining(['Ondine Kervaliec', 'Maëlle Trévignon']))
    expect(noms.prestataires).toEqual(['Atelier Brumaire SARL'])
    // Identité sans position, contact d'un prestataire, magistrat, administrateurs, collaborateur, responsable et
    // assistant d'un sinistre, notaire.
    expect([...noms.personnes].sort()).toEqual(
      [
        'Tugdual Penhoadic', 'Solène Arzhuraz', 'Corentin Vaudrimey', 'Azilis Kerlouarn', 'Sterenn Le Bihannic',
        'Gwendal Trémeur', 'Nolwenn Ploumarec', 'Me Riwal Kerbiriou',
      ].sort(),
    )
    // Sources secondaires : nom complet seulement.
    expect(noms.complets).toEqual(
      expect.arrayContaining([
        { role: 'Copropriétaire', nom: 'Vallombreuse Patrimoine' },
        { role: 'Personne', nom: 'Foncière Arzano' },
        { role: 'Personne', nom: 'Tribunal — Lubin Stervinou' },
        { role: 'Personne', nom: 'Yann Kerdoncuff' },
        { role: 'Prestataire', nom: 'Étanchéité Plouvorn' },
        { role: 'Prestataire', nom: 'Cabinet Morvézen Courtage' },
        { role: 'Copropriétaire', nom: 'Indivision Lostanvec Pradigou' },
        { role: 'Copropriétaire', nom: 'Erwan Guivarch' },
        { role: 'Personne', nom: 'TREVOUX YANNIG' },
        { role: 'Personne', nom: 'Maïwenn Coatanlem' },
        { role: 'Personne', nom: 'Goulven Rosmorduc' },
      ]),
    )
    expect(noms.complets).toHaveLength(11)
    // Une partie de sinistre de nature « Immeuble » n'est pas une personne.
    expect(JSON.stringify(noms)).not.toContain('Hortensias')
    expect([...noms.proteges].sort()).toEqual(
      ["Les Jardins d'Ondine", 'Couvreur', 'Rocheville', 'Tribunal judiciaire de Morlaix', 'TJ Morlaix', 'Mutuelle Armoricaine Fictive'].sort(),
    )
  })

  it('valeurs vides, « — » et doublons : écartés', async () => {
    await remplir()
    const noms = await lireNomsConnus()
    expect(noms.coproprietaires.filter((nom) => nom === 'Ondine Kervaliec')).toHaveLength(1)
    expect(noms.coproprietaires).toHaveLength(2)
    expect(noms.complets.filter(({ nom }) => nom === 'TREVOUX YANNIG')).toHaveLength(1)
    for (const liste of [noms.coproprietaires, noms.prestataires, noms.personnes, noms.proteges, noms.complets.map(({ nom }) => nom)]) {
      expect(liste.every((nom) => /\p{L}{2}/u.test(nom) && nom === nom.trim())).toBe(true)
    }
  })

  it('chaque table de la base est classée ; une table nouvelle non classée fait échouer ce test', () => {
    expect(Object.keys(INVENTAIRE_NOMS).sort()).toEqual(ajDb.tables.map((table) => table.name).sort())
    for (const classement of Object.values(INVENTAIRE_NOMS)) {
      expect(['source', 'texte libre', 'sans nom']).toContain(classement)
    }
    // Les tables lues par `lireNomsConnus` sont celles classées « source », et elles seules.
    expect(INVENTAIRE_NOMS.occupants).toBe('sans nom')
    expect(INVENTAIRE_NOMS.activityLog).toBe('texte libre')
  })

  it('portail copropriétaire relié (stockage du navigateur) : noms lus', async () => {
    localStorage.setItem(
      CLE_LIAISON_COPRO_AJ,
      JSON.stringify({
        version: 1,
        demandes: [
          {
            id: 'd1', codeCopro: 'JO', coproprietaireId: 'x', nomCoproprietaire: 'Klervi Mescoat', statut: 'en_attente',
            messages: [
              { id: 'm1', auteur: 'coproprietaire', nom: 'Klervi Mescoat', texte: 'Bonjour', date: '2026-06-01T08:00:00.000Z' },
              { id: 'm2', auteur: 'administrateur', nom: 'Cabinet', texte: 'Bien reçu', date: '2026-06-01T09:00:00.000Z' },
            ],
          },
        ],
        votes: [{ agId: 'a1', resolutionNumero: 1, coproprietaireId: 'y', nomCoproprietaire: 'Briac Tanguy-Leroux', choix: 'pour' }],
        avis: [],
      }),
    )
    const noms = await lireNomsConnus()
    expect(noms.coproprietaires).toEqual(['Klervi Mescoat', 'Briac Tanguy-Leroux'])
  })

  it('résultat gardé en mémoire tant que la base n’a pas changé ; relu après une écriture', async () => {
    await remplir()
    const premier = await lireNomsConnus()
    expect(await lireNomsConnus()).toBe(premier)
    await ajDb.table('coproprietaires').put({ ...SUIVI, id: 'cp9', lotId: 'l9', nom: 'Gaël Morvanic', tel: '', mail: '', solde: 0, statut: 'À jour' })
    const second = await lireNomsConnus()
    expect(second).not.toBe(premier)
    expect(second.coproprietaires).toContain('Gaël Morvanic')
    localStorage.setItem(CLE_LIAISON_COPRO_AJ, JSON.stringify({ version: 1, demandes: [], avis: [], votes: [{ agId: 'a1', resolutionNumero: 1, coproprietaireId: 'y', nomCoproprietaire: 'Briac Tanguy-Leroux', choix: 'pour' }] }))
    expect((await lireNomsConnus()).coproprietaires).toContain('Briac Tanguy-Leroux')
  })

  it('contact d’entreprise sans civilité (« Service dépannage ») : nom complet seulement, jamais par ses mots', async () => {
    await ajDb.table('prestataires').put({
      ...SUIVI, id: 'pr2', nom: 'Ascenseurs Trégastel', metier: 'Ascensoriste', ville: 'Rocheville', siret: '',
      fiche: {
        contacts: [
          { nom: 'Gurvan Lesneven', civilite: 'Monsieur', fonction: 'Gérant' },
          { nom: 'Service dépannage', civilite: null, fonction: 'Astreinte' },
          { nom: 'Centre de relation clients', civilite: '', fonction: 'Pannes' },
          { nom: 'Tifenn Plouescat', fonction: 'Comptable' },
        ],
      },
    })
    const noms = await lireNomsConnus()
    expect(noms.personnes).toEqual(['Gurvan Lesneven'])
    expect(noms.complets).toEqual([
      { role: 'Personne', nom: 'Service dépannage' },
      { role: 'Personne', nom: 'Centre de relation clients' },
      { role: 'Personne', nom: 'Tifenn Plouescat' },
    ])
  })

  it('écriture dans une table qui ne porte aucun nom lu : la mémoire est gardée ; dans une table lue : relue', async () => {
    await remplir()
    const premier = await lireNomsConnus()
    await ajDb.table('taches').put({ ...SUIVI, id: 't1', libelle: 'Rappeler le notaire' })
    await ajDb.table('lots').put({ ...SUIVI, id: 'l77', numero: '77' })
    await ajDb.table('notifications').put({ ...SUIVI, id: 'n1', titre: 'Info', description: '', date: new Date(2031, 0, 1), lu: false })
    expect(await lireNomsConnus()).toBe(premier)
    // « positions » ne porte pas de nom mais décide du rôle d'une identité : lue, donc surveillée.
    await ajDb.table('positions').put({ ...SUIVI, id: 'po3', identiteId: 'i2', lotId: 'l3' })
    const second = await lireNomsConnus()
    expect(second).not.toBe(premier)
    expect(second.coproprietaires).toContain('Tugdual Penhoadic')
    await ajDb.table('ecritures').put({ ...SUIVI, id: 'e9', journalId: 'j1', libelle: 'VIR', releve: { releveId: 'r2', payeur: 'Ronan Kersaudy', beneficiaire: null } })
    expect((await lireNomsConnus()).complets).toContainEqual({ role: 'Personne', nom: 'Ronan Kersaudy' })
    await ajDb.table('prestataires').delete('pr1')
    expect((await lireNomsConnus()).prestataires).toEqual([])
  })

  it('tables surveillées : exactement les tables classées « source », plus « positions »', () => {
    const sources = Object.entries(INVENTAIRE_NOMS).filter(([, classement]) => classement === 'source').map(([table]) => table)
    expect([...TABLES_LUES].sort()).toEqual([...sources, 'positions'].sort())
  })

  it('mesure : 1 000 écritures (une sur dix porte un relevé) lues en un temps borné', async () => {
    await ajDb.table('ecritures').bulkPut(
      Array.from({ length: 1000 }, (_, i) => ({
        ...SUIVI, id: `e${i}`, journalId: 'j1', libelle: 'Écriture',
        ...(i % 10 === 0 ? { releve: { releveId: 'r1', payeur: `Payeur Fictif${i}`, beneficiaire: null } } : {}),
      })),
    )
    oublierNomsConnus()
    const debut = performance.now()
    const noms = await lireNomsConnus()
    const duree = performance.now() - debut
    expect(noms.complets).toHaveLength(100)
    expect(duree).toBeLessThan(2000)
  }, 30_000)

  it('lecture en échec : rejet, sans nom dans le message ; rien n’est gardé de l’échec', async () => {
    await remplir()
    vi.spyOn(ajDb.identites, 'toArray').mockRejectedValueOnce(new Error('Lecture impossible : ligne « Ondine Kervaliec » illisible'))
    const erreur = await lireNomsConnus().then(() => null, (err: unknown) => err)
    expect(erreur).toBeInstanceOf(Error)
    expect(String((erreur as Error).message)).not.toMatch(/kervaliec/i)
    expect(String((erreur as Error).stack)).not.toMatch(/kervaliec/i)
    expect((await lireNomsConnus()).coproprietaires).toContain('Ondine Kervaliec')
  })
})

import './fuseau-paris'
import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { attendreMarqueur, espionnerFetch, nomsDeLaBaseDans, replier } from './aide-envoi-ia'
import { oublierNomsConnus } from '@/lib/administrateur-judiciaire/db/noms-connus'
import { viderBaseLocale } from '@/lib/administrateur-judiciaire/db/reset'
import { ajDb } from '@/lib/administrateur-judiciaire/db/schema'
import { ErreurPreparationLocale, posterIA } from '@/lib/administrateur-judiciaire/ia/envoi-ia'
import * as pseudonymes from '@/lib/administrateur-judiciaire/ia/pseudonymes'
import { CLE_LIAISON_COPRO_AJ } from '@/lib/liaison-copro-aj/stockage'

/**
 * Envoi à l'IA depuis le navigateur (décision du 18/12/2026) : les pseudonymes sont posés avant tout `fetch`, avec les
 * noms de toute la base locale ; le serveur ne voit plus les noms. Un échec local : rien ne part. Tous les noms sont
 * inventés pour ce test.
 */

vi.mock('@/lib/administrateur-judiciaire/ia/pseudonymes', async (importerOriginal) => {
  const reel = await importerOriginal<typeof import('@/lib/administrateur-judiciaire/ia/pseudonymes')>()
  return { ...reel, pseudonymiserAvecRepertoire: vi.fn(reel.pseudonymiserAvecRepertoire) }
})

const SUIVI = { createdAt: '2026-06-01T08:00:00.000Z', updatedAt: '2026-06-01T08:00:00.000Z', createdBy: null, updatedBy: null }

/** Base de test : un nom dans chaque famille de sources. */
async function remplirBase(): Promise<void> {
  const poser = (table: string, ligne: Record<string, unknown>) => ajDb.table(table).put({ ...SUIVI, ...ligne })
  await poser('coproprietaires', { id: 'cp1', lotId: 'l1', nom: 'Ondine Kervaliec', tel: '', mail: '', solde: -4200, statut: 'Relance' })
  await poser('coproprietaires', { id: 'cp2', lotId: 'l2', nom: 'Maëlle Trévignon', tel: '', mail: '', solde: 0, statut: 'À jour' })
  await poser('identites', { id: 'i1', nature: 'physique', civilite: 'Monsieur', nom: 'Penhoadic', prenom: 'Tugdual', telecoms: [], adresses: [], groupes: [], representants: [] })
  await poser('prestataires', {
    id: 'pr1', nom: 'Atelier Brumaire SARL', metier: 'Couvreur', ville: 'Rocheville', siret: '',
    fiche: { contacts: [{ nom: 'Solène Arzhuraz', civilite: 'Madame', fonction: 'Gérante' }] },
  })
  await poser('coproprietes', { id: 'c1', code: 'JO', nom: "Les Jardins d'Ondine", adresse: '', nbLots: 40 })
  await poser('mandats', {
    id: 'm1', coproprieteId: 'c1', tribunal: 'Tribunal judiciaire de Morlaix', motif: '',
    voletJudiciaire: { tribunal: '', president: 'Corentin Vaudrimey', administrateurs: [], mission: '', reference: '' },
  })
  await poser('ecritures', { id: 'e1', journalId: 'j1', libelle: 'VIR', releve: { releveId: 'r1', payeur: 'TREVOUX YANNIG', beneficiaire: null } })
}

const QUESTION =
  'Maëlle Trévignon a écrit (maelle.trevignon@exemple.fr) ; Vaudrimey a signé ; virement de Trevoux Yannig ; rappeler Mme Ystarion et Atelier Brumaire.'

describe('posterIA — pseudonymes posés dans le navigateur', () => {
  beforeEach(async () => {
    localStorage.removeItem(CLE_LIAISON_COPRO_AJ)
    await viderBaseLocale()
    await remplirBase()
    oublierNomsConnus()
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('agent : aucun nom de la base ne part ; marqueur présent ; la réponse se rétablit', async () => {
    const { appels } = espionnerFetch(() => ({ text: 'Copropriétaire 1 a écrit depuis <email:00000000>.' }))
    const contexte = { coproprietairesDebiteurs: [{ nom: 'Ondine Kervaliec', solde: -4200 }], taches: [{ libelle: 'Rappeler Solène Arzhuraz' }] }
    const { statut, donnees, retablir } = await posterIA('agent', {
      agent: 'lea',
      message: QUESTION,
      historique: [{ role: 'assistant', content: 'Tugdual Penhoadic a répondu.' }],
      contexte,
    })
    expect(statut).toBe(200)
    expect(appels).toHaveLength(1)
    expect(appels[0].url).toBe('/api/administrateur-judiciaire/agent')
    attendreMarqueur(appels[0])
    expect(await nomsDeLaBaseDans(appels[0].corps)).toEqual([])
    expect(replier(JSON.stringify(appels[0].corps))).not.toMatch(/ystarion|exemple\.fr/)
    const corps = appels[0].corps as { agent: string; message: string; contexte: typeof contexte; historique: Array<{ content: string }> }
    expect(corps.agent).toBe('lea')
    // Numéros dans l'ordre de lecture : contexte, historique, puis question.
    expect(corps.contexte.coproprietairesDebiteurs[0].nom).toBe('Copropriétaire 1')
    expect(corps.contexte.taches[0].libelle).toBe('Rappeler Personne 1')
    expect(corps.historique[0].content).toBe('Personne 2 a répondu.')
    expect(corps.message).toMatch(
      /^Copropriétaire 2 a écrit \(<email:[0-9a-f]{8}>\) ; Personne 3 a signé ; virement de Personne 4 ; rappeler Personne 5 et Prestataire 1\.$/,
    )
    // E-mail masqué dans le navigateur, puis rétabli avec les noms dans la réponse.
    const jeton = /<email:[0-9a-f]{8}>/.exec(corps.message)?.[0] ?? ''
    expect(retablir(`Écrire à Copropriétaire 2 (${jeton}), puis à Personne 5 et Prestataire 1.`)).toBe(
      'Écrire à Maëlle Trévignon (maelle.trevignon@exemple.fr), puis à Mme Ystarion et Atelier Brumaire SARL.',
    )
    expect(donnees).toEqual({ text: 'Copropriétaire 1 a écrit depuis <email:00000000>.' })
  })

  it('outils : texte, contexte, résolutions et nom de fichier traités ; fichier, copropriétés et tâche intacts', async () => {
    const { appels } = espionnerFetch()
    await posterIA('outils', { tache: 'analyse-devis', texte: 'Client : Maëlle Trévignon — devis Atelier Brumaire', dateDuJour: '2026-06-04' })
    await posterIA('outils', {
      tache: 'redaction-pv', copropriete: "Les Jardins d'Ondine", dateDuJour: '2026-06-04',
      resolutions: ['Désignation de Tugdual Penhoadic comme scrutateur'], contexte: { mandat: { motif: 'Requête de Kervaliec' } },
    })
    const fichier = 'data:application/pdf;base64,JVBERi0xLjQK'
    const coproprietes = [{ nom: "Les Jardins d'Ondine", adresse: '3 rue des Ajoncs' }]
    await posterIA('outils', { tache: 'saisie-facture', fichier, nomFichier: 'facture Ondine Kervaliec.pdf', coproprietes })
    expect(appels.map((appel) => appel.url)).toEqual(Array(3).fill('/api/administrateur-judiciaire/outils'))
    for (const appel of appels) {
      attendreMarqueur(appel)
      expect(await nomsDeLaBaseDans(appel.corps)).toEqual([])
    }
    expect(appels[0].corps).toEqual({ tache: 'analyse-devis', texte: 'Client : Copropriétaire 1 — devis Prestataire 1', dateDuJour: '2026-06-04', pseudonymes: 1 })
    expect(appels[1].corps).toMatchObject({
      copropriete: "Les Jardins d'Ondine",
      resolutions: ['Désignation de Personne 1 comme scrutateur'],
      contexte: { mandat: { motif: 'Requête de Copropriétaire 1' } },
    })
    expect(appels[2].corps).toEqual({ tache: 'saisie-facture', fichier, nomFichier: 'facture Copropriétaire 1.pdf', coproprietes, pseudonymes: 1 })
  })

  it('noms de l’écran : remplacés même absents de la base', async () => {
    const { appels } = espionnerFetch()
    await posterIA('agent', { agent: 'alfredo', message: 'Courriel de Nolwenn Ploumarec : « Bonjour, Ploumarec. »' }, { nomsEcran: ['Nolwenn Ploumarec'] })
    expect(appels[0].corps.message).toBe('Courriel de Personne 1 : « Bonjour, Personne 1. »')
  })

  it('lecture des noms en échec : rien ne part', async () => {
    const { espion } = espionnerFetch()
    vi.spyOn(ajDb.prestataires, 'toArray').mockRejectedValueOnce(new Error('illisible'))
    const erreur = await posterIA('agent', { agent: 'lea', message: QUESTION }).then(() => null, (err: unknown) => err)
    expect(erreur).toBeInstanceOf(ErreurPreparationLocale)
    expect(espion).not.toHaveBeenCalled()
  })

  it('remplacement en échec : rien ne part, et l’erreur ne porte aucun nom', async () => {
    const { espion } = espionnerFetch()
    vi.mocked(pseudonymes.pseudonymiserAvecRepertoire).mockImplementationOnce(() => {
      throw new Error('Expression invalide : /[m][a][e][l][l][e]/')
    })
    const erreur = await posterIA('outils', { tache: 'analyse-devis', texte: QUESTION }).then(() => null, (err: unknown) => err)
    expect(erreur).toBeInstanceOf(ErreurPreparationLocale)
    expect(`${(erreur as Error).message} ${(erreur as Error).stack}`).not.toMatch(/\[m\]|trevignon/i)
    expect(espion).not.toHaveBeenCalled()
  })

  it('contrôle final : un nom complet resté dans le corps bloque l’envoi', async () => {
    const { espion } = espionnerFetch()
    // Double de test : le remplacement ne fait rien, les noms restent dans le corps.
    vi.mocked(pseudonymes.pseudonymiserAvecRepertoire).mockImplementationOnce((donnees) => ({ donnees, retablir: (texte: string) => texte }))
    const erreur = await posterIA('agent', { agent: 'lea', message: 'Où en est maëlle trévignon ?' }).then(() => null, (err: unknown) => err)
    expect(erreur).toBeInstanceOf(ErreurPreparationLocale)
    expect((erreur as Error).message).not.toMatch(/trévignon/i)
    expect(espion).not.toHaveBeenCalled()
  })

  it('signal annulé avant l’envoi : aucun appel', async () => {
    const { espion } = espionnerFetch()
    const controleur = new AbortController()
    controleur.abort()
    const erreur = await posterIA('agent', { agent: 'lea', message: QUESTION }, { signal: controleur.signal }).then(() => null, (err: unknown) => err)
    expect((erreur as Error).name).toBe('AbortError')
    expect(espion).not.toHaveBeenCalled()
  })

  it('rien n’est écrit dans le stockage du navigateur ni dans la base, rien de nominatif dans la console', async () => {
    espionnerFetch(() => ({ text: 'Copropriétaire 1' }))
    const ecrituresStockage = vi.spyOn(Storage.prototype, 'setItem')
    const ecrituresBase = (['put', 'add', 'delete', 'clear'] as const).map((methode) => vi.spyOn(IDBObjectStore.prototype, methode))
    const consoles = (['log', 'info', 'warn', 'error', 'debug'] as const).map((niveau) => vi.spyOn(console, niveau).mockImplementation(() => undefined))
    const { retablir } = await posterIA('agent', { agent: 'lea', message: QUESTION })
    expect(retablir('Copropriétaire 1')).toBe('Maëlle Trévignon')
    expect(ecrituresStockage).not.toHaveBeenCalled()
    for (const espion of ecrituresBase) expect(espion).not.toHaveBeenCalled()
    expect(await nomsDeLaBaseDans(consoles.flatMap((espion) => espion.mock.calls))).toEqual([])
    // La fonction de rétablissement ne se sérialise pas : la table reste dans sa fermeture.
    expect(JSON.stringify({ retablir })).toBe('{}')
  })
})

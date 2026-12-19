import './fuseau-paris'
import 'fake-indexeddb/auto'
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { attendreMarqueur, espionnerFetch, nomsDeLaBaseDans, replier } from './aide-envoi-ia'
import { DEMO_COURRIELS_ALFREDO } from '@/components/administrateur-judiciaire/data/courriels-alfredo'
import { AlfredoCourriersModule } from '@/components/administrateur-judiciaire/modules/agents-ia/AlfredoCourriersModule'
import { useAgentIA } from '@/components/administrateur-judiciaire/modules/agents-ia/useAgentIA'
import {
  ErreurOutilIA,
  demanderTexteOutilIA,
  lireFactureIA,
  messageErreurOutilIA,
} from '@/components/administrateur-judiciaire/modules/outils-ia/appelOutilIA'
import { ToastProvider } from '@/components/administrateur-judiciaire/ui/toast'
import { useDonneesStore } from '@/lib/administrateur-judiciaire/db/donnees-store'
import { initialiserBaseDemo } from '@/lib/administrateur-judiciaire/db/seed-demo'
import { CLE_STOCKAGE_MODE } from '@/lib/administrateur-judiciaire/mode'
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

  it('nom de fichier d’une facture : « - », « _ » et « . » lus comme des espaces, chiffres décollés ; aucun nom de la base ne part', async () => {
    const { appels } = espionnerFetch()
    const fichier = 'data:application/pdf;base64,JVBERi0xLjQK'
    const cas: ReadonlyArray<readonly [string, string]> = [
      ['Facture-Ondine-Kervaliec.pdf', 'Facture Copropriétaire 1.pdf'],
      ['2026-12-Kervaliec.pdf', '2026 12 Copropriétaire 1.pdf'],
      ['Kervaliec-Ondine-releve.pdf', 'Copropriétaire 1 releve.pdf'],
      ['Devis_Atelier_Brumaire.pdf', 'Devis Prestataire 1.pdf'],
      ['Devis-Atelier-Brumaire.SARL.pdf', 'Devis Prestataire 1.pdf'],
      ['Kervaliec2026.pdf', 'Copropriétaire 1 2026.pdf'],
      ['12Trévignon_Maëlle', '12 Copropriétaire 1'],
      // Rien de reconnu : le nom part tel qu'il a été choisi.
      ['2026-12_facture.v2.pdf', '2026-12_facture.v2.pdf'],
      // Séparateur entouré d'espaces : inchangé.
      ['Atelier Brumaire - fuite Ondine Kervaliec.pdf', 'Prestataire 1 - fuite Copropriétaire 1.pdf'],
    ]
    for (const [nomFichier] of cas) await posterIA('outils', { tache: 'saisie-facture', fichier, nomFichier, coproprietes: [] })
    expect(appels.map((appel) => appel.corps.nomFichier)).toEqual(cas.map(([, attendu]) => attendu))
    for (const appel of appels) {
      attendreMarqueur(appel)
      expect(await nomsDeLaBaseDans(appel.corps)).toEqual([])
      expect(appel.corps.fichier).toBe(fichier)
    }
  })

  it('nom de fichier, limites figées (L1, L3) : nom seul en minuscules ou collé à d’autres lettres, envoyé tel quel', async () => {
    const { appels } = espionnerFetch()
    for (const nomFichier of ['facture-kervaliec.pdf', 'FactureKervaliec.pdf']) await posterIA('outils', { tache: 'saisie-facture', fichier: '', nomFichier, coproprietes: [] })
    expect(appels.map((appel) => appel.corps.nomFichier)).toEqual(['facture-kervaliec.pdf', 'FactureKervaliec.pdf'])
  })

  it('nom de fichier qui porte une adresse e-mail : l’adresse est masquée avant que les mots soient décollés ; elle revient dans la réponse', async () => {
    const { appels } = espionnerFetch((corps) => ({ text: `Pièce lue : ${String(corps.nomFichier)}` }))
    const cas = ['o.kervaliec@gmail.com.pdf', 'Facture o.kervaliec@gmail.com 2026-12.pdf', 'releve_maelle.trevignon@exemple.fr_2026.pdf']
    for (const nomFichier of cas) {
      const { donnees, retablir } = await posterIA('outils', { tache: 'saisie-facture', fichier: '', nomFichier, coproprietes: [] })
      const corps = appels.at(-1)?.corps
      expect(replier(JSON.stringify(corps)), nomFichier).not.toMatch(/kervaliec|trevignon|gmail|exemple/)
      expect(String(corps?.nomFichier), nomFichier).toMatch(/<email:[a-f0-9]{8}>/)
      expect(retablir(String(donnees?.text)), nomFichier).toBe(`Pièce lue : ${nomFichier}`)
    }
    expect(appels).toHaveLength(cas.length)
  })

  it('nom de fichier qui porte un prestataire enregistré avec des points : il part, pseudonyme posé (plus de blocage)', async () => {
    await ajDb.table('prestataires').bulkPut([
      { ...SUIVI, id: 'pr2', nom: 'Ets. Lostanvec', metier: 'Plombier', ville: 'Rocheville', siret: '' },
      { ...SUIVI, id: 'pr3', nom: 'A.B.C. Plomberie', metier: 'Plombier', ville: 'Rocheville', siret: '' },
    ])
    oublierNomsConnus()
    const { appels } = espionnerFetch()
    const cas: ReadonlyArray<readonly [string, string]> = [
      ['Facture Ets. Lostanvec.pdf', 'Facture Prestataire 1.pdf'],
      ['Facture A.B.C. Plomberie.pdf', 'Facture Prestataire 1.pdf'],
      ['Facture_Ets.Lostanvec_2026.pdf', 'Facture Prestataire 1 2026.pdf'],
      ['facture-abc-plomberie.pdf', 'facture Prestataire 1.pdf'],
    ]
    for (const [nomFichier] of cas) await posterIA('outils', { tache: 'saisie-facture', fichier: '', nomFichier, coproprietes: [] })
    expect(appels.map((appel) => appel.corps.nomFichier)).toEqual(cas.map(([, attendu]) => attendu))
  })

  it('nom de fichier : civilité collée à un chiffre, le nom qui la suit ne part pas (tour 2)', async () => {
    const { appels } = espionnerFetch()
    const cas: ReadonlyArray<readonly [string, string]> = [
      ['20261203Mme_Trevoux.pdf', '20261203 Personne 1.pdf'],
      ['2026M.Brumaire.pdf', '2026 Personne 1.pdf'],
      ['2026Mme-Brumaire.pdf', '2026 Personne 1.pdf'],
      ['Facture2026Mme-Velasque.pdf', 'Facture2026 Personne 1.pdf'],
    ]
    for (const [nomFichier] of cas) await posterIA('outils', { tache: 'saisie-facture', fichier: '', nomFichier, coproprietes: [] })
    expect(appels.map((appel) => appel.corps.nomFichier)).toEqual(cas.map(([, attendu]) => attendu))
  })

  it('nom de fichier où rien n’est reconnu une fois décollé : le nom choisi part LU, jamais brut (tour 2)', async () => {
    const { appels } = espionnerFetch((corps) => ({ text: `Pièce lue : ${String(corps.nomFichier)}` }))
    // Décollé, « 2026M Brumaire.pdf » ne porte plus de civilité (« M » collé à un chiffre) ; tel qu'il a été choisi, « M.Brumaire » en porte une.
    const { donnees, retablir } = await posterIA('outils', { tache: 'saisie-facture', fichier: '', nomFichier: '2026M.Brumaire.pdf', coproprietes: [] })
    expect(replier(String(appels[0].corps.nomFichier))).not.toContain('brumaire')
    expect(retablir(String(donnees?.text))).toBe('Pièce lue : 2026 M.Brumaire.pdf')
  })

  it('nom de fichier : le nom composé d’une copropriété ou d’une ville protégée reste intact (tour 2)', async () => {
    await ajDb.table('coproprietaires').bulkPut([
      { ...SUIVI, id: 'cp3', lotId: 'l3', nom: 'Basile Roc', tel: '', mail: '', solde: 0, statut: 'À jour' },
      { ...SUIVI, id: 'cp4', lotId: 'l4', nom: 'Jean Duffour', tel: '', mail: '', solde: 0, statut: 'À jour' },
      { ...SUIVI, id: 'cp5', lotId: 'l5', nom: 'Paul Martin', tel: '', mail: '', solde: 0, statut: 'À jour' },
    ])
    await ajDb.table('coproprietes').bulkPut([
      { ...SUIVI, id: 'c2', code: 'RM', nom: 'Résidence Roc-sur-Mer', adresse: '', nbLots: 12 },
      { ...SUIVI, id: 'c3', code: 'SJ', nom: 'Résidence Saint-Jean', adresse: '', nbLots: 12 },
      { ...SUIVI, id: 'c4', code: 'SM', nom: 'Saint-Martin-d’Hères', adresse: '', nbLots: 12 },
    ])
    oublierNomsConnus()
    const { appels } = espionnerFetch()
    const cas: ReadonlyArray<readonly [string, string]> = [
      ['PV_AG_Roc-sur-Mer_2026.pdf', 'PV_AG_Roc-sur-Mer_2026.pdf'],
      ['Facture Résidence Roc-sur-Mer.pdf', 'Facture Résidence Roc-sur-Mer.pdf'],
      ['Facture_Residence_Saint-Jean_2026.pdf', 'Facture_Residence_Saint-Jean_2026.pdf'],
      ['Facture-Saint-Martin-d’Hères.pdf', 'Facture-Saint-Martin-d’Hères.pdf'],
      ['DEVIS-ROC-SUR-MER.pdf', 'DEVIS-ROC-SUR-MER.pdf'],
      // Le nom d'une personne, relié de la même façon, reste remplacé ; le nom composé à côté de lui reste entier.
      ['Facture-Roc-2026.pdf', 'Facture Copropriétaire 1 2026.pdf'],
      ['Roc-sur-Mer-Jean-Duffour.pdf', 'Roc-sur-Mer Copropriétaire 1.pdf'],
    ]
    for (const [nomFichier] of cas) await posterIA('outils', { tache: 'saisie-facture', fichier: '', nomFichier, coproprietes: [] })
    expect(appels.map((appel) => appel.corps.nomFichier)).toEqual(cas.map(([, attendu]) => attendu))
  })

  it('adresse e-mail dont la partie locale porte une lettre accentuée : masquée en entier, rétablie (tour 2)', async () => {
    const { appels } = espionnerFetch((corps) => ({ text: String(corps.message) }))
    const message = 'écrire à trévignon.maëlle@exemple.fr, à maëlle@exemple.fr puis à maelle@exemple.fr ; copie à trévignon.maëlle@exemple.fr'
    const { donnees, retablir } = await posterIA('agent', { agent: 'lea', message })
    const envoye = String(appels[0].corps.message)
    expect(envoye).toMatch(/^écrire à <email:[a-f0-9]{8}>, à <email:[a-f0-9]{8}> puis à <email:[a-f0-9]{8}> ; copie à <email:[a-f0-9]{8}>$/)
    const jetons = envoye.match(/<email:[a-f0-9]{8}>/g) ?? []
    expect(new Set(jetons).size).toBe(3)
    expect(jetons[3]).toBe(jetons[0])
    expect(retablir(String(donnees?.text))).toBe(message)
  })

  it('adresse e-mail dont la lettre juste avant « @ » est accentuée, ou dont le domaine porte un accent : masquée en entier, rétablie (tour 3)', async () => {
    const { appels } = espionnerFetch((corps) => ({ text: String(corps.message) }))
    const message = 'écrire à m.trévignoné@exemple.fr, à trévignoné@exemple.fr, à maëlle@société-trévignon.fr puis à Maelle.Trevignon@Exemple.FR'
    const { donnees, retablir } = await posterIA('agent', { agent: 'lea', message })
    const envoye = String(appels[0].corps.message)
    expect(envoye).toMatch(/^écrire à <email:[a-f0-9]{8}>, à <email:[a-f0-9]{8}>, à <email:[a-f0-9]{8}> puis à <email:[a-f0-9]{8}>$/)
    expect(new Set(envoye.match(/<email:[a-f0-9]{8}>/g)).size).toBe(4)
    expect(retablir(String(donnees?.text))).toBe(message)
  })

  it('objet référencé plusieurs fois dans le corps : ses adresses e-mail sont masquées à chaque endroit (tour 3)', async () => {
    const { appels } = espionnerFetch()
    const note = { note: 'écrire à okervaliec@exemple.fr' }
    await posterIA('agent', { agent: 'lea', message: 'Et ensuite ?', contexte: { a: note, b: note, c: [note, note] } })
    const contexte = appels[0].corps.contexte as Record<string, unknown>
    expect(JSON.stringify(contexte)).not.toContain('kervaliec')
    expect(contexte.b).toEqual(contexte.a)
    expect(contexte.c).toEqual([contexte.a, contexte.a])
    expect(String((contexte.a as { note: string }).note)).toMatch(/^écrire à <email:[a-f0-9]{8}>$/)
  })

  it('clé d’objet qui porte un nom, même cité par une partie : rien ne part (tour 2)', async () => {
    const { espion } = espionnerFetch()
    for (const cleObjet of ['Kervaliec', 'Mme Kervaliec', 'KERVALIEC', 'Ondine Kervaliec', 'Mme Velasque']) {
      const erreur = await posterIA('agent', { agent: 'lea', message: 'Et ensuite ?', contexte: { notes: { [cleObjet]: 'à rappeler' } } }).then(() => null, (err: unknown) => err)
      expect(erreur, cleObjet).toBeInstanceOf(ErreurPreparationLocale)
      expect((erreur as ErreurPreparationLocale).etape).toBe('controle')
    }
    expect(espion).not.toHaveBeenCalled()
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

/**
 * Jeu de démonstration (noms fictifs de la maquette), complété par des noms que le contexte envoyé ne porte pas dans
 * ses listes : copropriétaire à jour, identité sans position, contact d'une entreprise, magistrat.
 */
async function preparerDemonstration(): Promise<void> {
  localStorage.removeItem(CLE_STOCKAGE_MODE)
  localStorage.removeItem(CLE_LIAISON_COPRO_AJ)
  await viderBaseLocale()
  await initialiserBaseDemo()
  const [lot] = await ajDb.lots.toArray()
  const [copropriete] = await ajDb.coproprietes.toArray()
  const poser = (table: string, ligne: Record<string, unknown>) => ajDb.table(table).put({ ...SUIVI, ...ligne })
  await poser('coproprietaires', { id: 'cp-a-jour', lotId: lot.id, nom: 'Maëlle Trévignon', tel: '', mail: '', solde: 0, statut: 'À jour' })
  await poser('identites', { id: 'i1', nature: 'physique', civilite: 'Monsieur', nom: 'Penhoadic', prenom: 'Tugdual', telecoms: [], adresses: [], groupes: [], representants: [] })
  await poser('notifications', {
    id: 'n-critique', kind: 'info', titre: 'Dossier déposé', description: 'Maëlle Trévignon a déposé un dossier ; Trévignon rappelle demain',
    date: new Date(2031, 0, 1), lu: false, coproprieteId: copropriete.id,
  })
  await ajDb.prestataires.toCollection().modify((prestataire) => {
    prestataire.fiche = { contacts: [{ nom: 'Solène Arzhuraz', civilite: 'Madame', fonction: 'Gérante' }] } as typeof prestataire.fiche
  })
  await ajDb.mandats.toCollection().modify((mandat) => {
    mandat.voletJudiciaire = { president: 'Corentin Vaudrimey', administrateurs: [] } as unknown as typeof mandat.voletJudiciaire
  })
  oublierNomsConnus()
  useDonneesStore.setState({ loading: false })
  await useDonneesStore.getState().loadAll()
}

/** Réponse de l'espion : le modèle reprend la question telle qu'il l'a reçue (pseudonymes compris). */
const echo = (corps: Record<string, unknown>) => ({ text: `Reçu : ${String(corps.message)}` })

describe('useAgentIA — rien de nominatif ne part, la réponse rendue porte les vrais noms', () => {
  beforeEach(preparerDemonstration)
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  const QUESTION_AGENT =
    'Laurent Mercier a-t-il payé ? Maëlle Trévignon et Tugdual Penhoadic ont appelé ; Atlantic Plomberie SARL (Solène Arzhuraz) attend l’ordonnance de Corentin Vaudrimey.'

  it('contexte réel, historique et question qui citent débiteur, copropriétaire à jour, prestataire, contact et magistrat', async () => {
    const { appels } = espionnerFetch(echo)
    const { result } = renderHook(() => useAgentIA())
    const historique = [
      { role: 'user' as const, content: 'Qui est Sophie Garnier ?' },
      { role: 'assistant' as const, content: 'Sophie Garnier est copropriétaire ; Mercier aussi.' },
    ]
    const reponse = await result.current('lea', QUESTION_AGENT, { historique })
    expect(appels).toHaveLength(1)
    attendreMarqueur(appels[0])
    expect(await nomsDeLaBaseDans(appels[0].corps)).toEqual([])
    const corps = appels[0].corps as { agent: string; contexte: Record<string, unknown>; historique: unknown[]; message: string }
    expect(corps.agent).toBe('lea')
    expect(corps.historique).toHaveLength(2)
    // Le contexte part bien, avec ses listes ; ses champs de nom sont des pseudonymes.
    const debiteurs = corps.contexte.coproprietairesDebiteurs as Array<{ nom: string }>
    expect(debiteurs.length).toBeGreaterThan(0)
    expect(debiteurs.every(({ nom }) => /^Copropriétaire \d+$/.test(nom))).toBe(true)
    expect((corps.contexte.prestataires as Array<{ nom: string }>).every(({ nom }) => /^Prestataire \d+$/.test(nom))).toBe(true)
    expect(corps.message).toMatch(/^Copropriétaire \d+ a-t-il payé \? Copropriétaire \d+ et Personne \d+ ont appelé ; Prestataire \d+ \(Personne \d+\) attend l’ordonnance de Personne \d+\.$/)
    // La réponse rendue à l'écran porte les vrais noms.
    expect(reponse).toBe(`Reçu : ${QUESTION_AGENT}`)
  })

  it('notification qui cite un copropriétaire non débiteur, sans civilité : son nom ne part pas (cas de la critique)', async () => {
    const { appels } = espionnerFetch(echo)
    const { result } = renderHook(() => useAgentIA())
    await result.current('fixy', 'Quoi de neuf ?')
    const notifications = (appels[0].corps.contexte as { notificationsRecentes: Array<{ description: string }> }).notificationsRecentes
    const critique = notifications.find(({ description }) => description.includes('a déposé un dossier'))
    expect(critique?.description).toMatch(/^Copropriétaire (\d+) a déposé un dossier ; Copropriétaire \1 rappelle demain$/)
    expect(replier(JSON.stringify(appels[0].corps))).not.toContain('trevignon')
    expect(await nomsDeLaBaseDans(appels[0].corps)).toEqual([])
  })

  it('deux tours : l’historique du second, rempli par la réponse rétablie du premier, repart sans aucun nom', async () => {
    const { appels } = espionnerFetch(echo)
    const { result } = renderHook(() => useAgentIA())
    const premiere = await result.current('lea', 'Où en est Maëlle Trévignon ?')
    expect(premiere).toBe('Reçu : Où en est Maëlle Trévignon ?')
    const historique = [
      { role: 'user' as const, content: 'Où en est Maëlle Trévignon ?' },
      { role: 'assistant' as const, content: premiere },
    ]
    const seconde = await result.current('lea', 'Et Tugdual Penhoadic ?', { historique })
    expect(await nomsDeLaBaseDans(appels[1].corps)).toEqual([])
    expect(JSON.stringify(appels[1].corps.historique)).toMatch(/Où en est Copropriétaire \d+ \?/)
    expect(seconde).toBe('Reçu : Et Tugdual Penhoadic ?')
  })

  it('préparation locale en échec : l’agent rejette comme pour une panne, rien ne part', async () => {
    const { espion } = espionnerFetch(echo)
    const { result } = renderHook(() => useAgentIA())
    vi.mocked(pseudonymes.pseudonymiserAvecRepertoire).mockImplementationOnce((donnees) => ({ donnees, retablir: (texte: string) => texte }))
    await expect(result.current('lea', 'Où en est Maëlle Trévignon ?')).rejects.toBeInstanceOf(ErreurPreparationLocale)
    expect(espion).not.toHaveBeenCalled()
  })

  it('page refusée par le serveur (400) ou réponse vide : rejet, comme avant', async () => {
    espionnerFetch(() => ({ error: 'pseudonymes_absents' }), 400)
    const { result } = renderHook(() => useAgentIA())
    await expect(result.current('lea', 'Bonjour')).rejects.toThrow(/HTTP 400/)
  })
})

describe('Alfredo — expéditeur et fil du courriel', () => {
  beforeEach(preparerDemonstration)
  afterEach(() => vi.unstubAllGlobals())

  it('rien de nominatif ne part ; le brouillon rendu porte le vrai nom', async () => {
    const courriel = DEMO_COURRIELS_ALFREDO[0]
    const { appels } = espionnerFetch((corps) => {
      const pseudonyme = /au courriel de ((?:Copropriétaire|Personne) \d+)/.exec(String(corps.message))?.[1] ?? 'pseudonyme absent'
      return { text: `Bonjour ${pseudonyme},\n\nNous revenons vers vous.` }
    })
    await act(async () => {
      render(<ToastProvider><AlfredoCourriersModule /></ToastProvider>)
    })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Régénérer' }))
    })
    expect(await screen.findByText(/Nous revenons vers vous/)).toBeInTheDocument()
    expect(screen.getByText((_, el) => el?.className === 'alf-draft' && !!el.textContent?.includes(`Bonjour ${courriel.from},`))).toBeInTheDocument()
    expect(appels).toHaveLength(1)
    attendreMarqueur(appels[0])
    expect(await nomsDeLaBaseDans(appels[0].corps, DEMO_COURRIELS_ALFREDO.filter(({ collectif }) => !collectif).map(({ from }) => from))).toEqual([])
    expect(String(appels[0].corps.message)).toContain(courriel.subject)
  })

  it('expéditeur collectif (« Conseil syndical ») : ce n’est pas une personne, ses mots ne sont remplacés nulle part', async () => {
    const collectif = DEMO_COURRIELS_ALFREDO.find(({ from }) => from === 'Conseil syndical')
    expect(collectif?.collectif).toBe(true)
    expect(DEMO_COURRIELS_ALFREDO.filter((courriel) => courriel.collectif)).toHaveLength(1)
    const { appels } = espionnerFetch(() => ({ text: 'Mesdames, Messieurs,' }))
    await act(async () => {
      render(<ToastProvider><AlfredoCourriersModule /></ToastProvider>)
    })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Conseil syndical/ }))
    })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Régénérer' }))
    })
    expect(await screen.findByText('Brouillon régénéré')).toBeInTheDocument()
    const message = String(appels[0].corps.message)
    expect(message).toContain('au courriel de Conseil syndical (copropriété')
    expect(message).toContain('Conseil syndical (12 juin) : Bonjour, le conseil syndical souhaiterait')
    expect(JSON.stringify(appels[0].corps)).not.toMatch(/Personne \d+ syndical|du Personne \d+|le Personne \d+/)
  })

  it('expéditeur absent de la base (nom de l’écran) : remplacé lui aussi', async () => {
    await ajDb.coproprietaires.clear()
    oublierNomsConnus()
    const { appels } = espionnerFetch(() => ({ text: 'Bonjour,' }))
    await act(async () => {
      render(<ToastProvider><AlfredoCourriersModule /></ToastProvider>)
    })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Régénérer' }))
    })
    expect(await screen.findByText('Brouillon régénéré')).toBeInTheDocument()
    expect(String(appels[0].corps.message)).toMatch(/au courriel de Personne \d+ /)
    expect(replier(String(appels[0].corps.message))).not.toMatch(/dubois|helene/)
  })
})

describe('outils IA — devis, procès-verbal et facture passent par la couche d’envoi', () => {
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

  const DEVIS = [
    'DEVIS n° D-2026-118 — Atelier Brumaire SARL, gérante : Solène Arzhuraz',
    'Client : Maëlle Trévignon (maelle.trevignon@exemple.fr), chez Mme Ystarion',
    'Réfection de la couverture : 120 m² × 95,00 € HT = 11 400,00 € HT',
  ].join('\n')

  it('devis collé : nom de la base, « Mme X » hors base et e-mail ne partent pas ; l’analyse est rétablie', async () => {
    const { appels } = espionnerFetch((corps) => ({ text: `## Synthèse\n${String(corps.texte).split('\n').slice(0, 2).join('\n')}` }))
    const analyse = await demanderTexteOutilIA({ tache: 'analyse-devis', texte: DEVIS, dateDuJour: '2026-06-04' })
    expect(appels).toHaveLength(1)
    expect(appels[0].url).toBe('/api/administrateur-judiciaire/outils')
    attendreMarqueur(appels[0])
    expect(await nomsDeLaBaseDans(appels[0].corps)).toEqual([])
    expect(replier(JSON.stringify(appels[0].corps))).not.toMatch(/ystarion|exemple\.fr/)
    expect(String(appels[0].corps.texte)).toMatch(
      /^DEVIS n° D-2026-118 — Prestataire 1, gérante : Personne 1\nClient : Copropriétaire 1 \(<email:[0-9a-f]{8}>\), chez Personne 2\n/,
    )
    expect(appels[0].corps.dateDuJour).toBe('2026-06-04')
    expect(analyse).toBe(`## Synthèse\n${DEVIS.split('\n').slice(0, 2).join('\n')}`)
  })

  it('procès-verbal : résolution et motif du mandat qui citent une personne ne partent pas ; le projet est rétabli', async () => {
    const { appels } = espionnerFetch(() => ({ text: 'Scrutateur : Personne 1. Mandat sur requête de Copropriétaire 1.' }))
    const projet = await demanderTexteOutilIA({
      tache: 'redaction-pv',
      copropriete: "Les Jardins d'Ondine",
      resolutions: ['Approbation des comptes 2025', 'Désignation de Tugdual Penhoadic comme scrutateur'],
      dateDuJour: '2026-06-04',
      contexte: { copropriete: { nom: "Les Jardins d'Ondine", mandat: { motif: 'Requête de Ondine Kervaliec, copropriétaire' } } },
    })
    attendreMarqueur(appels[0])
    expect(await nomsDeLaBaseDans(appels[0].corps)).toEqual([])
    expect(appels[0].corps).toMatchObject({
      copropriete: "Les Jardins d'Ondine",
      resolutions: ['Approbation des comptes 2025', 'Désignation de Personne 1 comme scrutateur'],
      contexte: { copropriete: { nom: "Les Jardins d'Ondine", mandat: { motif: 'Requête de Copropriétaire 1, copropriétaire' } } },
    })
    // L'élision est refaite devant le vrai nom.
    expect(projet).toBe('Scrutateur : Tugdual Penhoadic. Mandat sur requête d’Ondine Kervaliec.')
  })

  it('facture : nom du fichier remplacé, pièce et copropriétés identiques à l’entrée, champs lus rétablis', async () => {
    const { appels } = espionnerFetch(() => ({
      facture: { fournisseur: 'Prestataire 1', numero: 'FAC-2026-077', montant_ttc: 1100, libelle: 'Fuite chez Copropriétaire 1', copropriete_probable: "Les Jardins d'Ondine" },
    }))
    const fichier = 'data:application/pdf;base64,JVBERi0xLjQK'
    const coproprietes = [{ nom: "Les Jardins d'Ondine", adresse: '3 rue des Ajoncs' }]
    const facture = await lireFactureIA({ tache: 'saisie-facture', fichier, nomFichier: 'Atelier Brumaire - fuite Ondine Kervaliec.pdf', coproprietes })
    attendreMarqueur(appels[0])
    expect(appels[0].corps).toEqual({ tache: 'saisie-facture', fichier, nomFichier: 'Prestataire 1 - fuite Copropriétaire 1.pdf', coproprietes, pseudonymes: 1 })
    expect(facture).toMatchObject({
      fournisseur: 'Atelier Brumaire SARL',
      numero: 'FAC-2026-077',
      montant_ttc: 1100,
      libelle: 'Fuite chez Ondine Kervaliec',
      copropriete_probable: "Les Jardins d'Ondine",
    })
  })

  it('préparation locale en échec : rien ne part ; code « preparation_locale », message générique et non « Connexion impossible »', async () => {
    const { espion } = espionnerFetch()
    vi.mocked(pseudonymes.pseudonymiserAvecRepertoire).mockImplementationOnce((donnees) => ({ donnees, retablir: (texte: string) => texte }))
    const erreur = await demanderTexteOutilIA({ tache: 'analyse-devis', texte: DEVIS, dateDuJour: '2026-06-04' }).catch((e: unknown) => e)
    expect(espion).not.toHaveBeenCalled()
    expect(erreur).toBeInstanceOf(ErreurOutilIA)
    expect(erreur).toMatchObject({ statut: 0, code: 'preparation_locale' })
    expect((erreur as Error).message).not.toMatch(/kervaliec|trevignon|brumaire/i)
    expect(messageErreurOutilIA(erreur)).toBe('L’assistant IA est momentanément indisponible. Réessayez dans un instant.')
  })

  it('réseau injoignable, refus du serveur, annulation : comme avant', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch') }))
    const reseau = await demanderTexteOutilIA({ tache: 'analyse-devis', texte: 'Devis', dateDuJour: '2026-06-04' }).catch((e: unknown) => e)
    expect(reseau).toMatchObject({ statut: 0, code: 'reseau' })
    expect(messageErreurOutilIA(reseau)).toBe('Connexion impossible : vérifiez le réseau, puis réessayez.')

    espionnerFetch(() => ({ error: 'pseudonymes_absents' }), 400)
    const refus = await demanderTexteOutilIA({ tache: 'analyse-devis', texte: 'Devis', dateDuJour: '2026-06-04' }).catch((e: unknown) => e)
    expect(refus).toMatchObject({ statut: 400, code: 'pseudonymes_absents' })

    const { espion } = espionnerFetch()
    const annulation = new AbortController()
    annulation.abort()
    const annule = await demanderTexteOutilIA({ tache: 'analyse-devis', texte: 'Devis', dateDuJour: '2026-06-04' }, annulation.signal).catch((e: unknown) => e)
    expect(annule).not.toBeInstanceOf(ErreurOutilIA)
    expect(espion).not.toHaveBeenCalled()
  })
})

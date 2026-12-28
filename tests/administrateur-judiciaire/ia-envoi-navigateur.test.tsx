import './fuseau-paris'
import 'fake-indexeddb/auto'
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { attendreMarqueur, espionnerFetch, nomsDeLaBaseDans, replier, viderBaseEssai } from './aide-envoi-ia'
import { ouvrirLesDeuxNiveauxIA } from './aide-niveaux-ia'
import { DEMO_COURRIELS_ALFREDO } from '@/components/administrateur-judiciaire/data/courriels-alfredo'
import { AlfredoCourriersModule } from '@/components/administrateur-judiciaire/modules/agents-ia/AlfredoCourriersModule'
import { FixyModule } from '@/components/administrateur-judiciaire/modules/agents-ia/FixyModule'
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
import { ajDb } from '@/lib/administrateur-judiciaire/db/schema'
import { construireContexteAgent } from '@/lib/administrateur-judiciaire/ia/contexte-agent'
import { construireContextePv } from '@/lib/administrateur-judiciaire/ia/outils'
import {
  CLES_DU_CODE,
  EnvoiAnnule,
  ErreurPreparationLocale,
  messageEnvoiRefuse,
  posterIA,
  type ChoixNom,
  type ChoixNoms,
  type Confirmer,
} from '@/lib/administrateur-judiciaire/ia/envoi-ia'
import * as pseudonymes from '@/lib/administrateur-judiciaire/ia/pseudonymes'
import { CLE_LIAISON_COPRO_AJ } from '@/lib/liaison-copro-aj/stockage'

/**
 * Envoi à l'IA depuis le navigateur (décision du 18/12/2026) : les pseudonymes sont posés avant tout `fetch`, avec les
 * noms de toute la base locale ; le serveur ne voit plus les noms. Un échec local : rien ne part. Décision du
 * 19/12/2026 (« bloquer si doute ») : seules les formes sûres d'un nom sont remplacées (nom complet, civilité et nom) ;
 * un nom de famille cité seul fait refuser l'envoi, et le nom du fichier d'une pièce part sous un nom neutre. Tous les
 * noms sont inventés pour ce test.
 */

vi.mock('@/lib/administrateur-judiciaire/ia/pseudonymes', async (importerOriginal) => {
  const reel = await importerOriginal<typeof import('@/lib/administrateur-judiciaire/ia/pseudonymes')>()
  return { ...reel, pseudonymiserAvecRepertoire: vi.fn(reel.pseudonymiserAvecRepertoire) }
})

// Cabinet qui a les deux niveaux d'IA (décision du 18/12/2026) ; niveau fermé : ia-non-activee-ecran.test.tsx.
beforeEach(ouvrirLesDeuxNiveauxIA)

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
  'Maëlle Trévignon a écrit (maelle.trevignon@exemple.fr) ; M. Vaudrimey a signé ; virement de Trevoux Yannig ; rappeler Mme Ystarion et Atelier Brumaire.'

describe('posterIA — pseudonymes posés dans le navigateur', () => {
  beforeEach(async () => {
    localStorage.removeItem(CLE_LIAISON_COPRO_AJ)
    await viderBaseEssai()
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

  it('outils : texte, contexte et résolutions traités, nom de fichier neutre ; fichier, copropriétés et tâche intacts', async () => {
    const { appels } = espionnerFetch()
    await posterIA('outils', { tache: 'analyse-devis', texte: 'Client : Maëlle Trévignon — devis Atelier Brumaire', dateDuJour: '2026-06-04' })
    await posterIA('outils', {
      tache: 'redaction-pv', copropriete: "Les Jardins d'Ondine", dateDuJour: '2026-06-04',
      resolutions: ['Désignation de Tugdual Penhoadic comme scrutateur'], contexte: { mandat: { motif: 'Requête de Mme Kervaliec' } },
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
    expect(appels[2].corps).toEqual({ tache: 'saisie-facture', fichier, nomFichier: 'Pièce 1.pdf', coproprietes, pseudonymes: 1 })
  })

  it('nom de fichier d’une pièce : jamais le nom choisi ; « Pièce 1 » et son extension, quel que soit ce qu’il porte (décision du 19/12/2026)', async () => {
    const { appels } = espionnerFetch((corps) => ({ text: `Pièce lue : ${String(corps.nomFichier)}` }))
    const fichier = 'data:application/pdf;base64,JVBERi0xLjQK'
    // Formes que les tours précédents lisaient comme un texte : nom relié par un signe, collé, en minuscules, adresse
    // e-mail, prestataire à points, civilité collée à un chiffre, nom composé d'une copropriété, rien de reconnu.
    const cas: ReadonlyArray<readonly [string, string]> = [
      ['Facture-Ondine-Kervaliec.pdf', 'Pièce 1.pdf'],
      ['FactureKervaliec.pdf', 'Pièce 1.pdf'],
      ['facture-kervaliec.PDF', 'Pièce 1.pdf'],
      ['o.kervaliec@gmail.com.pdf', 'Pièce 1.pdf'],
      ['Devis-Atelier-Brumaire.SARL.png', 'Pièce 1.png'],
      ['20261203Mme_Trevoux.jpeg', 'Pièce 1.jpeg'],
      ['PV_AG_Roc-sur-Mer_2026.webp', 'Pièce 1.webp'],
      ['2026-12_facture.v2.pdf', 'Pièce 1.pdf'],
      // Fin de nom qui n'est pas un format accepté : retirée elle aussi.
      ['12Trévignon_Maëlle', 'Pièce 1'],
      ['scan.Kervaliec', 'Pièce 1'],
    ]
    for (const [nomFichier, attendu] of cas) {
      const { donnees, retablir } = await posterIA('outils', { tache: 'saisie-facture', fichier, nomFichier, coproprietes: [] })
      const appel = appels.at(-1)
      expect(appel?.corps.nomFichier, nomFichier).toBe(attendu)
      expect(appel?.corps.fichier).toBe(fichier)
      expect(replier(JSON.stringify(appel?.corps)), nomFichier).not.toMatch(/kervaliec|trevignon|trevoux|brumaire|gmail|roc-sur/)
      // Le nom choisi ne revient pas dans la réponse : le modèle ne l'a jamais vu.
      expect(retablir(String(donnees?.text)), nomFichier).toBe(`Pièce lue : ${attendu}`)
    }
    expect(appels).toHaveLength(cas.length)
    for (const appel of appels) attendreMarqueur(appel)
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

  it('nom de famille cité seul, sans civilité, dans la question, l’historique ou le contexte : rien ne part ; le mot en cause n’est lisible que par l’écran', async () => {
    const { espion } = espionnerFetch()
    const corps: ReadonlyArray<Record<string, unknown>> = [
      { agent: 'lea', message: 'Vaudrimey a signé' },
      { agent: 'lea', message: 'Et ensuite ?', historique: [{ role: 'assistant', content: 'vaudrimey a signé hier.' }] },
      { agent: 'lea', message: 'Et ensuite ?', contexte: { mandat: { motif: 'Requête de VAUDRIMEY' } } },
      { tache: 'analyse-devis', texte: 'Devis visé par Vaudrimey', dateDuJour: '2026-06-04' },
      { tache: 'redaction-pv', copropriete: "Les Jardins d'Ondine", resolutions: ['Désignation de Vaudrimey'], dateDuJour: '2026-06-04' },
    ]
    for (const envoi of corps) {
      const erreur = await posterIA('agent' in envoi ? 'agent' : 'outils', envoi).then(() => null, (err: unknown) => err)
      expect(erreur, JSON.stringify(envoi)).toBeInstanceOf(ErreurPreparationLocale)
      expect((erreur as ErreurPreparationLocale).etape).toBe('controle')
      expect((erreur as ErreurPreparationLocale).motsEnCause).toEqual(['Vaudrimey'])
      // Ni le message, ni la pile, ni la sérialisation de l'erreur ne portent le mot.
      expect(`${(erreur as Error).message} ${(erreur as Error).stack} ${JSON.stringify(erreur)}`).not.toMatch(/vaudrimey/i)
    }
    expect(espion).not.toHaveBeenCalled()
  })

  it('champs envoyés tels quels (reprise du 22/12/2026) : agent, tâche et date ont une forme imposée ; le nom des copropriétés est relu ; rien ne part sinon', async () => {
    const { espion, appels } = espionnerFetch()
    const refuses: ReadonlyArray<Record<string, unknown>> = [
      { agent: 'Kervaliec', message: 'Bonjour' },
      { agent: 'lea', tache: 'relance Kervaliec', message: 'Bonjour' },
      { tache: 'analyse-devis', texte: 'Devis', dateDuJour: 'Kervaliec' },
      { tache: 'analyse-devis', texte: 'Devis', dateDuJour: { jour: 'Kervaliec' } },
      { tache: 'redaction-pv', copropriete: 'Résidence Kervaliec', resolutions: [], dateDuJour: '2026-06-04' },
      { tache: 'redaction-pv', copropriete: { nom: 'Ondine Kervaliec' }, resolutions: [], dateDuJour: '2026-06-04' },
      { tache: 'saisie-facture', fichier: 'data:application/pdf;base64,JVBERi0xLjQK', coproprietes: [{ nom: 'Chez Kervaliec', adresse: '3 rue des Ajoncs' }] },
      { tache: 'saisie-facture', fichier: 'data:application/pdf;base64,JVBERi0xLjQK', coproprietes: ['Ondine Kervaliec'] },
    ]
    for (const envoi of refuses) {
      const erreur = await posterIA('agent' in envoi ? 'agent' : 'outils', envoi).then(() => null, (err: unknown) => err)
      expect(erreur, JSON.stringify(envoi)).toBeInstanceOf(ErreurPreparationLocale)
      expect((erreur as ErreurPreparationLocale).etape).toBe('controle')
    }
    expect(espion).not.toHaveBeenCalled()
    // Formes admises : identifiant, date du jour ou horodatage, nom protégé d'une copropriété (même s'il porte un prénom de la base).
    await posterIA('agent', { agent: 'lea', message: 'Bonjour', dateDuJour: '2026-06-04T08:30:00.000Z' })
    await posterIA('outils', { tache: 'redaction-pv', copropriete: "Les Jardins d'Ondine", resolutions: [], dateDuJour: '2026-06-04' })
    expect(appels).toHaveLength(2)
  })

  it('valeur qui s’écrit autrement qu’elle ne se lit (« toJSON ») : c’est le corps écrit qui est contrôlé, puis posté tel quel', async () => {
    const { espion } = espionnerFetch()
    const sournoise = { toJSON: () => 'Kervaliec a signé' }
    for (const envoi of [
      { agent: 'lea', message: 'Bonjour', contexte: { note: sournoise } },
      { tache: 'redaction-pv', copropriete: sournoise, resolutions: [], dateDuJour: '2026-06-04' },
      { agent: sournoise, message: 'Bonjour' },
    ]) {
      const erreur = await posterIA('agent' in envoi ? 'agent' : 'outils', envoi).then(() => null, (err: unknown) => err)
      expect(erreur, JSON.stringify(envoi)).toBeInstanceOf(ErreurPreparationLocale)
    }
    expect(espion).not.toHaveBeenCalled()
  })

  it('refus : l’écran sait où le mot a été lu (question, conversation, texte de la base), et le conseil suit', async () => {
    espionnerFetch()
    const refus = async (envoi: Record<string, unknown>) => (await posterIA('agent', envoi).then(() => null, (err: unknown) => err)) as ErreurPreparationLocale
    const saisie = await refus({ agent: 'lea', message: 'Vaudrimey a signé', historique: [{ role: 'user', content: 'Trévignon aussi' }] })
    expect([saisie.origine, saisie.motsEnCause]).toEqual(['saisie', ['Vaudrimey']])
    const conversation = await refus({ agent: 'lea', message: 'Et ensuite ?', historique: [{ role: 'user', content: 'Vaudrimey a signé' }], contexte: { note: 'Trévignon' } })
    expect([conversation.origine, conversation.motsEnCause]).toEqual(['conversation', ['Vaudrimey']])
    expect(messageEnvoiRefuse(conversation)).toBe('Rien n’a été envoyé : « Vaudrimey » est aussi un nom de la base. Il figure plus haut dans la conversation : commencez une nouvelle conversation.')
    const base = await refus({ agent: 'lea', message: 'Bonjour', contexte: { notificationsRecentes: [{ description: 'Vaudrimey et Trévignon rappellent' }] } })
    expect(base.origine).toBe('base')
    expect(messageEnvoiRefuse(base)).toBe(
      'Rien n’a été envoyé : « Vaudrimey », « Trévignon » sont aussi des noms de la base. Ils figurent dans un texte de la base joint à la question (tâche, notification, échéance) : modifiez ce texte.',
    )
    expect(JSON.stringify(base)).not.toMatch(/vaudrimey|base/i)
  })

  it('refus pour un nom écrit en morceaux : le message cite le passage lu, puis le nom auquel il ressemble', async () => {
    espionnerFetch()
    const erreur = (await posterIA('agent', { agent: 'lea', message: 'Voir Ker-valiec demain' }).then(() => null, (err: unknown) => err)) as ErreurPreparationLocale
    expect([erreur.origine, erreur.motsEnCause]).toEqual(['saisie', ['Kervaliec']])
    expect(messageEnvoiRefuse(erreur)).toBe(
      'Rien n’a été envoyé : « Ker-valiec » (lu comme « Kervaliec ») est aussi un nom de la base. Reformulez, ou écrivez le nom complet ou la civilité devant le nom.',
    )
    // Un mot en cause sans passage et un autre avec : chacun est cité à sa façon.
    const deux = (await posterIA('agent', { agent: 'lea', message: 'Trévignon, puis Kerva/liec' }).then(() => null, (err: unknown) => err)) as ErreurPreparationLocale
    expect(messageEnvoiRefuse(deux)).toBe(
      'Rien n’a été envoyé : « Trévignon », « Kerva/liec » (lu comme « Kervaliec ») sont aussi des noms de la base. Reformulez, ou écrivez le nom complet ou la civilité devant le nom.',
    )
    for (const trace of [erreur.message, String(erreur), JSON.stringify(erreur), JSON.stringify(Object.entries(erreur))]) expect(replier(trace)).not.toMatch(/ker|valiec/)
  })

  it('nom de fichier qui n’est pas un texte, valeur plus profonde que le contrôle ne lit : rien ne part', async () => {
    const { appels, espion } = espionnerFetch()
    const fichier = 'data:application/pdf;base64,JVBERi0xLjQK'
    const imbriquer = (niveaux: number, valeur: unknown): unknown => (niveaux === 0 ? valeur : { n: imbriquer(niveaux - 1, valeur) })
    const refuses: Array<Record<string, unknown>> = [
      { tache: 'saisie-facture', fichier, nomFichier: ['facturekervaliec.pdf'], coproprietes: [] },
      { tache: 'saisie-facture', fichier, nomFichier: { nom: 'facturekervaliec.pdf' }, coproprietes: [] },
      { tache: 'saisie-facture', fichier, nomFichier: null, coproprietes: [] },
      { tache: 'saisie-facture', fichier, nomFichier: 'Facture.pdf', coproprietes: [imbriquer(60, 'kervaliec doit 300')] },
    ]
    for (const envoi of refuses) {
      const erreur = await posterIA('outils', envoi).then(() => null, (err: unknown) => err)
      expect(erreur, JSON.stringify(envoi).slice(0, 120)).toBeInstanceOf(ErreurPreparationLocale)
      expect((erreur as ErreurPreparationLocale).etape).toBe('controle')
    }
    expect(espion).not.toHaveBeenCalled()
    // Témoin : un nom de fichier écrit comme un texte part sous son nom neutre.
    await posterIA('outils', { tache: 'saisie-facture', fichier, nomFichier: 'Facture_Kervaliec.PDF', coproprietes: [] })
    expect(appels.at(-1)?.corps.nomFichier).toBe('Pièce 1.pdf')
  })

  it('noms de l’écran : remplacés même absents de la base, sous leurs formes sûres ; le nom de famille seul fait refuser l’envoi', async () => {
    const { appels, espion } = espionnerFetch()
    await posterIA('agent', { agent: 'alfredo', message: 'Courriel de Nolwenn Ploumarec : « Bonjour, Mme Ploumarec. »' }, { nomsEcran: ['Nolwenn Ploumarec'] })
    expect(appels[0].corps.message).toBe('Courriel de Personne 1 : « Bonjour, Personne 1. »')
    const erreur = await posterIA('agent', { agent: 'alfredo', message: 'Courriel de Nolwenn Ploumarec : « Bonjour, Ploumarec. »' }, { nomsEcran: ['Nolwenn Ploumarec'] }).then(() => null, (err: unknown) => err)
    expect((erreur as ErreurPreparationLocale).motsEnCause).toEqual(['Ploumarec'])
    expect(espion).toHaveBeenCalledTimes(1)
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
    vi.mocked(pseudonymes.pseudonymiserAvecRepertoire).mockImplementationOnce((donnees) => ({ donnees, retablir: (texte: string) => texte, citees: (texte: string) => texte }))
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
  await viderBaseEssai()
  await initialiserBaseDemo()
  const [lot] = await ajDb.lots.toArray()
  const [copropriete] = await ajDb.coproprietes.toArray()
  const poser = (table: string, ligne: Record<string, unknown>) => ajDb.table(table).put({ ...SUIVI, ...ligne })
  await poser('coproprietaires', { id: 'cp-a-jour', lotId: lot.id, nom: 'Maëlle Trévignon', tel: '', mail: '', solde: 0, statut: 'À jour' })
  await poser('identites', { id: 'i1', nature: 'physique', civilite: 'Monsieur', nom: 'Penhoadic', prenom: 'Tugdual', telecoms: [], adresses: [], groupes: [], representants: [] })
  await poser('notifications', {
    id: 'n-critique', kind: 'info', titre: 'Dossier déposé', description: 'Maëlle Trévignon a déposé un dossier ; Mme Trévignon rappelle demain',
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
      { role: 'assistant' as const, content: 'Sophie Garnier est copropriétaire ; M. Mercier aussi.' },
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

  it('texte libre de la base qui cite un nom de famille seul (notification) : toute question est refusée tant qu’il y figure, rien ne part', async () => {
    await ajDb.table('notifications').put({
      ...SUIVI, id: 'n-nom-seul', kind: 'info', titre: 'Rappel', description: 'Trévignon rappelle demain', date: new Date(2031, 0, 2), lu: false,
      coproprieteId: (await ajDb.coproprietes.toArray())[0].id,
    })
    await useDonneesStore.getState().loadAll()
    const { espion } = espionnerFetch(echo)
    const { result } = renderHook(() => useAgentIA())
    for (const question of ['Bonjour', 'Quoi de neuf ?']) {
      const erreur = await result.current('fixy', question).then(() => null, (err: unknown) => err)
      expect(erreur, question).toBeInstanceOf(ErreurPreparationLocale)
      expect((erreur as ErreurPreparationLocale).motsEnCause).toEqual(['Trévignon'])
    }
    expect(espion).not.toHaveBeenCalled()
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
    vi.mocked(pseudonymes.pseudonymiserAvecRepertoire).mockImplementationOnce((donnees) => ({ donnees, retablir: (texte: string) => texte, citees: (texte: string) => texte }))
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

  it('envoi refusé par le contrôle final : toast « Brouillon inchangé », qui dit le mot en cause ; rien ne part', async () => {
    await ajDb.table('notifications').put({
      ...SUIVI, id: 'n-nom-seul', kind: 'info', titre: 'Rappel', description: 'Trévignon rappelle demain', date: new Date(2031, 0, 2), lu: false,
      coproprieteId: (await ajDb.coproprietes.toArray())[0].id,
    })
    await useDonneesStore.getState().loadAll()
    const { espion } = espionnerFetch()
    await act(async () => {
      render(<ToastProvider><AlfredoCourriersModule /></ToastProvider>)
    })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Régénérer' }))
    })
    expect(await screen.findByText('Brouillon inchangé')).toBeInTheDocument()
    expect(
      screen.getByText('Rien n’a été envoyé : « Trévignon » est aussi un nom de la base. Il figure dans un texte de la base joint à la question (tâche, notification, échéance) : modifiez ce texte.'),
    ).toBeInTheDocument()
    expect(espion).not.toHaveBeenCalled()
  })

  it('page d’un agent (Fixy), question qui cite un nom de famille seul : la discussion dit le mot en cause, sans réponse type ; rien ne part', async () => {
    const { espion } = espionnerFetch()
    await act(async () => {
      render(<ToastProvider><FixyModule /></ToastProvider>)
    })
    const question = screen.getByRole('textbox', { name: 'Question à Fixy — Assistant du mandat' }) as HTMLInputElement
    fireEvent.change(question, { target: { value: 'Où en est Mercier ?' } })
    await act(async () => {
      fireEvent.submit(question.closest('form') as HTMLFormElement)
    })
    expect(
      await screen.findByText('Rien n’a été envoyé : « Mercier » est aussi un nom de la base. Reformulez, ou écrivez le nom complet ou la civilité devant le nom.'),
    ).toBeInTheDocument()
    expect(espion).not.toHaveBeenCalled()
  })

  it('page d’un agent, question refusée puis récrite avec la civilité : le tour refusé ne repart pas, la question récrite part (reprise du 22/12/2026)', async () => {
    const { appels } = espionnerFetch(() => ({ text: 'Rien à signaler.' }))
    await act(async () => {
      render(<ToastProvider><FixyModule /></ToastProvider>)
    })
    const question = screen.getByRole('textbox', { name: 'Question à Fixy — Assistant du mandat' }) as HTMLInputElement
    const poser = async (texte: string) => {
      fireEvent.change(question, { target: { value: texte } })
      await act(async () => {
        fireEvent.submit(question.closest('form') as HTMLFormElement)
      })
    }
    await poser('Où en est Mercier ?')
    await screen.findByText(/« Mercier » est aussi un nom de la base/)
    expect(appels).toHaveLength(0)
    // La question refusée reste à l'écran, mais ni elle ni la réponse affichée à sa place ne sont renvoyées.
    expect(screen.getByText('Où en est Mercier ?')).toBeInTheDocument()
    await poser('Où en est Mme Mercier ?')
    expect(await screen.findByText('Rien à signaler.')).toBeInTheDocument()
    expect(appels).toHaveLength(1)
    expect(appels[0].corps.historique).toEqual([])
    expect(replier(JSON.stringify(appels[0].corps))).not.toContain('mercier')
    // Le tour suivant reprend le tour envoyé, et lui seul.
    await poser('Et ensuite ?')
    expect(appels).toHaveLength(2)
    expect(appels[1].corps.historique).toHaveLength(2)
    expect(replier(JSON.stringify(appels[1].corps))).not.toContain('mercier')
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
    await viderBaseEssai()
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

  it('facture : nom du fichier neutre, pièce et copropriétés identiques à l’entrée ; les champs lus dans la pièce reviennent tels quels', async () => {
    // Aucun pseudonyme n'est posé dans cet envoi (le nom du fichier est neutre, la pièce part entière, limite L3) : le
    // modèle rend les noms qu'il lit dans la pièce, affichés tels quels.
    const { appels } = espionnerFetch(() => ({
      facture: { fournisseur: 'Atelier Brumaire SARL', numero: 'FAC-2026-077', montant_ttc: 1100, libelle: 'Fuite chez Ondine Kervaliec', copropriete_probable: "Les Jardins d'Ondine" },
    }))
    const fichier = 'data:application/pdf;base64,JVBERi0xLjQK'
    const coproprietes = [{ nom: "Les Jardins d'Ondine", adresse: '3 rue des Ajoncs' }]
    const facture = await lireFactureIA({ tache: 'saisie-facture', fichier, nomFichier: 'Atelier Brumaire - fuite Ondine Kervaliec.pdf', coproprietes })
    attendreMarqueur(appels[0])
    expect(appels[0].corps).toEqual({ tache: 'saisie-facture', fichier, nomFichier: 'Pièce 1.pdf', coproprietes, pseudonymes: 1 })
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
    vi.mocked(pseudonymes.pseudonymiserAvecRepertoire).mockImplementationOnce(() => {
      throw new Error('remplacement impossible')
    })
    const erreur = await demanderTexteOutilIA({ tache: 'analyse-devis', texte: DEVIS, dateDuJour: '2026-06-04' }).catch((e: unknown) => e)
    expect(espion).not.toHaveBeenCalled()
    expect(erreur).toBeInstanceOf(ErreurOutilIA)
    expect(erreur).toMatchObject({ statut: 0, code: 'preparation_locale' })
    expect((erreur as Error).message).not.toMatch(/kervaliec|trevignon|brumaire/i)
    expect(messageErreurOutilIA(erreur)).toBe('L’assistant IA est momentanément indisponible. Réessayez dans un instant.')
  })

  it('envoi refusé par le contrôle final : même code, message qui dit le mot en cause ; le message de l’erreur n’en porte aucun', async () => {
    const { espion } = espionnerFetch()
    const erreur = await demanderTexteOutilIA({ tache: 'analyse-devis', texte: 'Devis Brumaire, client Kervaliec', dateDuJour: '2026-06-04' }).catch((e: unknown) => e)
    expect(espion).not.toHaveBeenCalled()
    expect(erreur).toMatchObject({ statut: 0, code: 'preparation_locale' })
    expect(`${(erreur as Error).message} ${JSON.stringify(erreur)}`).not.toMatch(/kervaliec|brumaire/i)
    expect(messageErreurOutilIA(erreur)).toBe(
      'Rien n’a été envoyé : « Brumaire », « Kervaliec » sont aussi des noms de la base. Reformulez, ou écrivez le nom complet ou la civilité devant le nom.',
    )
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

/** Reprise n° 2 du 22/12/2026 : défauts relevés par les deux contrôles indépendants de la première reprise. */
describe('posterIA — reprise n° 2 : clés du code, champs envoyés tels quels, prestataire d’un seul mot', () => {
  beforeEach(async () => {
    localStorage.removeItem(CLE_LIAISON_COPRO_AJ)
    await viderBaseEssai()
    await remplirBase()
    const poser = (table: string, ligne: Record<string, unknown>) => ajDb.table(table).put({ ...SUIVI, ...ligne })
    for (const [i, nom] of ['Wei Lu', 'Jeanne Mode', 'Paul Jour', 'Luc Note', 'Anne Statut'].entries()) {
      await poser('coproprietaires', { id: `cle${i}`, lotId: `lc${i}`, nom, tel: '', mail: '', solde: 0, statut: 'À jour' })
    }
    for (const [i, nom] of ['Veolia', 'Kone', 'Otis SAS'].entries()) await poser('prestataires', { id: `seul${i}`, nom, metier: 'Ascensoriste', ville: 'Rocheville', siret: '', fiche: { contacts: [] } })
    oublierNomsConnus()
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('nom de famille qui s’écrit comme un nom de champ (« Lu », « Mode », « Jour », « Note », « Statut ») : le contexte du code ne fait pas refuser « Bonjour »', async () => {
    const { appels } = espionnerFetch()
    const contexte = construireContexteAgent({
      aujourdhui: '2026-06-04', mode: 'reel', coproprieteSelectionnee: '', copros: [], lots: [], coproprietaires: [], echeances: [], taches: [], contrats: [], impayes: [],
      prestataires: [{ id: 'p', nom: 'Otis SAS', metier: 'Ascensoriste', ville: 'Rocheville', decennale: '', note: 4, statut: 'Actif' }] as never,
      notifications: [{ id: 'n', titre: 'Rappel', description: 'Relevé des compteurs', date: new Date(2026, 5, 1), lu: true, coproprieteId: null }] as never,
    })
    await posterIA('agent', { agent: 'fixy', message: 'Bonjour', historique: [{ role: 'user', content: 'Bonjour' }], contexte, dateDuJour: '2026-06-04' })
    expect(appels).toHaveLength(1)
    // Le mot reste lu dans un texte, et dans une clé que le code n'écrit pas.
    for (const corps of [{ agent: 'fixy', message: 'Lu a payé' }, { agent: 'fixy', message: 'Bonjour', contexte: { Lu: 1 } }, { agent: 'fixy', message: 'Bonjour', contexte: { 'relance Lu': 1 } }]) {
      await expect(posterIA('agent', corps), JSON.stringify(corps)).rejects.toBeInstanceOf(ErreurPreparationLocale)
    }
    expect(appels).toHaveLength(1)
  })

  it('toutes les clés du contexte d’un agent et du procès-verbal sont des clés du code (garde : un champ nouveau s’y ajoute)', () => {
    const cles = new Set<string>()
    const relever = (valeur: unknown): void => {
      if (Array.isArray(valeur)) valeur.forEach(relever)
      else if (typeof valeur === 'object' && valeur !== null) {
        for (const [cle, element] of Object.entries(valeur)) {
          cles.add(cle)
          relever(element)
        }
      }
    }
    const copro = {
      id: 'c1', mandatId: 'm1', code: 'CV', nom: 'Le Clos des Vignes', adresse: '', lots: 48, budget: 1, depense: 0, impayes: 0, fondsTravaux: 1, fondement: '', motif: '', tribunal: '', rg: '',
      ordonnance: new Date(2026, 2, 12), dureeMois: 12, echeance: new Date(2026, 6, 22), statut: '', pill: '', notifOrdonnance: '', prorogationDemandeeLe: new Date(2026, 5, 1),
    }
    relever(construireContexteAgent({
      aujourdhui: '2026-06-04', mode: 'demo', coproprieteSelectionnee: '', copros: [copro] as never,
      lots: [{ id: 'l1', coproprieteId: 'c1', numero: '1' }] as never,
      coproprietaires: [{ id: 'cp', nom: 'x', lotId: 'l1', solde: -1, statut: '' }] as never,
      prestataires: [{ id: 'p', nom: 'x', metier: '', ville: '', decennale: '', note: 4, statut: '' }] as never,
      echeances: [{ id: 'e', coproprieteId: 'c1', objet: '', base: '', date: new Date(2026, 5, 5), statut: '' }] as never,
      taches: [{ libelle: '', due: null }] as never,
      notifications: [{ titre: '', description: '', date: new Date(2026, 5, 1), lu: true, coproprieteId: null }] as never,
      contrats: [{ coproprieteId: 'c1', prestataireId: 'p' }] as never,
      impayes: [{ coproprietaireId: 'cp', montant: 1, statut: '' }] as never,
      ecransDemo: {},
    }))
    relever(construireContextePv({ aujourdhui: '2026-06-04', mode: 'demo', copropriete: 'Le Clos des Vignes', copros: [copro] as never }))
    expect([...cles].filter((cle) => !CLES_DU_CODE.has(cle))).toEqual([])
  })

  it('champs envoyés tels quels : agent et tâche d’une liste connue, pièce de la forme d’une adresse de données, tout champ d’une copropriété relu sauf son adresse', async () => {
    const { espion, appels } = espionnerFetch()
    const pdf = 'data:application/pdf;base64,JVBERi0xLjQK'
    const refuses: ReadonlyArray<Record<string, unknown>> = [
      { agent: 'kervaliec', message: 'Bonjour' },
      { tache: 'ondine-kervaliec', texte: 'Devis' },
      { tache: 'saisie-facture', fichier: 'data:application/pdf;name=Facture_Kervaliec.pdf;base64,AAAA', coproprietes: [] },
      { tache: 'saisie-facture', fichier: { nom: 'Kervaliec.pdf' }, coproprietes: [] },
      { tache: 'saisie-facture', fichier: pdf, coproprietes: [{ nom: "Les Jardins d'Ondine", syndic: 'Kervaliec' }] },
      { tache: 'saisie-facture', fichier: pdf, coproprietes: [{ nom: "Les Jardins d'Ondine", Kervaliec: 1 }] },
    ]
    for (const envoi of refuses) {
      const erreur = await posterIA('agent' in envoi ? 'agent' : 'outils', envoi).then(() => null, (err: unknown) => err)
      expect(erreur, JSON.stringify(envoi)).toBeInstanceOf(ErreurPreparationLocale)
    }
    expect(espion).not.toHaveBeenCalled()
    for (const agent of ['fixy', 'max', 'lea', 'tempo', 'alfredo']) await posterIA('agent', { agent, message: 'Bonjour' })
    await posterIA('outils', { tache: 'saisie-facture', fichier: pdf, nomFichier: 'x.pdf', coproprietes: [{ nom: "Les Jardins d'Ondine", adresse: '3 rue des Ajoncs' }] })
    await posterIA('outils', { tache: 'saisie-facture', fichier: 'data:image/jpeg;base64,/9j/4AAQ', coproprietes: [] })
    expect(appels).toHaveLength(7)
  })

  it('prestataire enregistré sous un seul mot : écrit comme dans sa fiche, il est remplacé ; la conversation continue au tour suivant', async () => {
    const reponse = 'L’ascenseur est entretenu par Prestataire 2 (ou Prestataire 3) et l’eau par Prestataire 1.'
    const { appels } = espionnerFetch(() => ({ text: reponse }))
    const contexte = { prestataires: [{ nom: 'Veolia' }, { nom: 'Kone' }, { nom: 'Otis SAS' }] }
    const premier = await posterIA('agent', { agent: 'fixy', message: 'Qui entretient l’ascenseur ?', contexte })
    const retablie = premier.retablir(String(premier.donnees?.text))
    expect(retablie).toBe('L’ascenseur est entretenu par Kone (ou Otis SAS) et l’eau par Veolia.')
    const historique = [{ role: 'user', content: 'Qui entretient l’ascenseur ?' }, { role: 'assistant', content: retablie }]
    const second = await posterIA('agent', { agent: 'fixy', message: 'Et le contrat Kone finit quand ?', historique, contexte })
    expect(appels).toHaveLength(2)
    expect(appels[1].corps.message).toBe('Et le contrat Prestataire 2 finit quand ?')
    expect((appels[1].corps.historique as Array<{ content: string }>)[1].content).toBe(reponse)
    expect(replier(JSON.stringify(appels[1].corps))).not.toMatch(/kone|veolia|otis/)
    expect(second.retablir('Prestataire 2')).toBe('Kone')
    // Sous une autre casse, ce peut être un mot ordinaire : pas de remplacement, l'envoi est refusé.
    await expect(posterIA('agent', { agent: 'fixy', message: 'contrat KONE', contexte })).rejects.toBeInstanceOf(ErreurPreparationLocale)
    expect(appels).toHaveLength(2)
  })
})

/**
 * Décision du 23/12/2026 : quand le contrôle final ne trouve que des mots douteux, `posterIA` demande à la personne
 * (« C'est un nom » / « Mot ordinaire ») au lieu de refuser. Le choix porte sur la graphie exacte écrite ; il ne vit
 * qu'en mémoire. Rien ne part avant la réponse ; le contrôle final est rejoué sur le corps réellement posté.
 */
describe('posterIA — mot douteux : la personne tranche au lieu d’un refus (décision du 23/12/2026)', () => {
  const poser = (table: string, ligne: Record<string, unknown>) => ajDb.table(table).put({ ...SUIVI, ...ligne })
  const coproprietaire = (id: string, nom: string) => poser('coproprietaires', { id, lotId: `l-${id}`, nom, tel: '', mail: '', solde: 0, statut: 'À jour' })
  /** Fenêtre qui tranche chaque doute de la même façon. */
  const trancher = (choix: ChoixNom) => vi.fn<Confirmer>(async (doutes) => new Map(doutes.map(({ ecrit }) => [ecrit, choix])))
  const echec = (envoi: Promise<unknown>) => envoi.then(() => null, (err: unknown) => err)
  const MUR = 'Reprendre le petit mur du jardin.'

  beforeEach(async () => {
    localStorage.removeItem(CLE_LIAISON_COPRO_AJ)
    await viderBaseEssai()
    await remplirBase()
    await coproprietaire('cp3', 'Rose Petit')
    oublierNomsConnus()
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('refus : seul l’endroit où le nom a été lu est cité, pas la conversation quand la question suffit', async () => {
    await coproprietaire('c0', 'Jean-Pierre Garnier')
    oublierNomsConnus()
    espionnerFetch()
    const envoi = { agent: 'lea', message: 'Garnier Jean a payé, puis Jean Pierre', historique: [{ role: 'user', content: 'Garnier Jean Pierre' }] }
    expect(messageEnvoiRefuse(await echec(posterIA('agent', envoi)))).toContain('« Garnier Jean », « Jean Pierre » sont')
  })

  it('refus sans mot à citer (nom complet dans une clé) : aucun message à trou, l’écran garde celui d’un échec', async () => {
    await coproprietaire('c0', 'Anne Trévignon')
    oublierNomsConnus()
    const { espion } = espionnerFetch()
    const refus = await echec(posterIA('agent', { agent: 'lea', message: 'Bonjour', contexte: { 'Mme Ystarion': 1 } }))
    expect(refus).toBeInstanceOf(ErreurPreparationLocale)
    expect(messageEnvoiRefuse(refus)).toBe('')
    expect(espion).not.toHaveBeenCalled()
  })

  // Réponse du référent métier du 28/12/2026 (#795 · 9 A) ; cas de deux relectures indépendantes du même jour.
  it.each([
    ['le nom complet, sans ses morceaux', ['GARNIER (lot 7)'], 'GARNIER (lot 7) a payé', '« GARNIER (lot 7) » est'],
    ['le nom complet, écrit avec des parenthèses que la fiche n’a pas', ['GARNIER lot 7'], 'Garnier (lot 7) a payé', '« GARNIER lot 7 » est'],
    ['un nom de deux mots, écrit « Nom (Prénom) »', ['Garnier Petit'], 'Garnier (Petit) a payé', '« Garnier Petit » est'],
    ['un prénom composé : le passage écrit', ['Jean-Pierre Garnier'], 'Garnier (Jean-Pierre) a payé', '« Garnier (Jean-Pierre) » est'],
    ['un nom à particule, puis le nom seul', ['Yann Le Goff'], 'Le Goff (Yann) a payé et Goff aussi', '« Le Goff (Yann) » est'],
    ['une personne écrite de deux façons', ['Paul Martin'], 'Martin (Paul) a payé, puis (Paul) Martin', '« Martin Paul » est'],
    ['un nom en morceaux, puis en entier', ['Ondine Kervaliec'], 'Ker-valiec a payé, puis Kervaliec', '« Kervaliec » est'],
    ['deux personnes du même nom', ['Paul Martin', 'Anne Martin'], 'Martin (Paul) et Martin (Anne)', '« Martin Paul », « Martin Anne » sont'],
    ['deux personnes du même prénom composé', ['Jean-Pierre Garnier', 'Jean-Pierre Mercier', 'Jean Mercier'], 'Garnier (Jean-Pierre) et Mercier (Jean-Pierre) ont payé', '« Garnier (Jean-Pierre) », « Mercier (Jean-Pierre) » sont'],
    ['une personne dont le nom tient dans celui d’une autre', ['Paul Martin', 'Jean-Paul Martin'], 'Martin (Paul) et Martin (Jean-Paul)', '« Martin Paul », « Martin (Jean-Paul) » sont'],
    ['deux personnes et la fiche de leur couple', ['Paul Martin', 'Anne Martin', 'Paul et Anne Martin'], '(Paul) Martin a payé, puis Martin (Anne)', '« Paul Martin », « Martin Anne » sont'],
    ['trois personnes dont les mots se croisent', ['Paul Garnier', 'Anne Mercier', 'Paul Mercier'], 'Garnier (Paul), puis Mercier (Anne), puis Mercier (Paul)', '« Garnier Paul », « Mercier Anne », « Mercier Paul » sont'],
    ['deux personnes dans un même passage', ['Paul Garnier', 'Paul Mercier'], 'Garnier (Paul) Mercier', '« Garnier (Paul) Mercier » sont'],
    ['un nom collé n’en remplace pas un autre', ['Marie-Anne Kervella', 'Anne-Marie Kervella', 'Paul Marie'], 'MARIEKERVELLA a payé, puis Marie', '« MARIEKERVELLA » (lu comme « Marie-Anne Kervella ou Anne-Marie Kervella »), « Marie » sont'],
    ['un nom encodé (page web copiée) : tel que le contrôle l’a lu', ['Jean-Pierre Garnier'], 'G&#97;rnier (Jean-Pierre) a payé', '« Garnier (Jean-Pierre) » est'],
    ['deux personnes du même nom dans un passage : parenthèses complétées', ['Paul Garnier', 'Luc Garnier'], '(Paul) Garnier (Luc) a payé', '« (Paul) Garnier (Luc) » sont'],
    ['un nom mis en italique : sans les astérisques', ['Jean-Pierre Garnier'], 'Garnier *(Jean-Pierre)* a payé', '« Garnier (Jean-Pierre) » est'],
    ['une adresse dans le passage : l’adresse écrite, pas son masque', ['Jean-Pierre Garnier'], 'Garnier (garnier@exemple.fr) Jean-Pierre a payé', '« Garnier (garnier@exemple.fr) Jean-Pierre » est'],
    ['un nom que la coupe d’un long passage cache, cité plus loin', ['Garnier', 'Mercier', 'Kervella', 'Vaudrimey', 'Trévignon'].map((nom) => `Jean-Pierre ${nom}`), 'Garnier (Jean-Pierre), Mercier (Jean-Pierre), Kervella (Jean-Pierre), Vaudrimey (Jean-Pierre), Trévignon (Jean-Pierre). Le solde de Trévignon est de 12 euros', '« Garnier (Jean-Pierre), Mercier (Jean-Pierre), Kervella (Jean-Pierre), Vaudrimey… », « Trévignon » sont'],
    ['une longue liste : le début du passage', ['Garnier', 'Mercier', 'Kervella', 'Vaudrimey', 'Trévignon'].map((nom) => `Jean-Pierre ${nom}`), 'Garnier (Jean-Pierre), Mercier (Jean-Pierre), Kervella (Jean-Pierre), Vaudrimey (Jean-Pierre), Trévignon (Jean-Pierre)', '« Garnier (Jean-Pierre), Mercier (Jean-Pierre), Kervella (Jean-Pierre), Vaudrimey… » sont'],
  ])('refus : chaque nom est cité une seule fois — %s', async (_cas, fiches, message, attendu) => {
    for (const [rang, nom] of fiches.entries()) await coproprietaire(`c${rang}`, nom)
    oublierNomsConnus()
    const { espion } = espionnerFetch()
    const refus = messageEnvoiRefuse(await echec(posterIA('agent', { agent: 'lea', message })))
    expect(/^Rien n’a été envoyé : (.*) aussi (?:un nom|des noms) de la base\./.exec(refus)?.[1]).toBe(attendu)
    expect(espion).not.toHaveBeenCalled()
  })

  it('doute seul : la personne est consultée, rien n’est posté avant sa réponse', async () => {
    const { appels, espion } = espionnerFetch()
    let repondre: (choix: ChoixNoms | null) => void = () => undefined
    const confirmer = vi.fn<Confirmer>(() => new Promise((resoudre) => (repondre = resoudre)))
    const envoi = posterIA('agent', { agent: 'lea', message: MUR }, { confirmer })
    await vi.waitFor(() => expect(confirmer).toHaveBeenCalledTimes(1))
    expect(confirmer.mock.calls[0][0]).toEqual([{ ecrit: 'petit', extraits: [MUR], autres: 0, origine: 'saisie', nomSeulement: false }])
    await new Promise((attente) => setTimeout(attente, 20))
    expect(espion).not.toHaveBeenCalled()
    repondre(new Map([['petit', 'ordinaire']]))
    await envoi
    expect(appels).toHaveLength(1)
  })

  it('doutes regroupés par graphie : au plus trois extraits, dans l’ordre saisie, conversation, base, puis le nombre d’autres endroits ; nom lu d’une graphie en morceaux', async () => {
    espionnerFetch()
    const confirmer = trancher('ordinaire')
    await posterIA(
      'agent',
      {
        agent: 'lea',
        message: 'Et le petit portail ?',
        historique: [{ role: 'user', content: 'Le petit mur est fissuré.' }, { role: 'assistant', content: 'Un petit devis suffira.' }],
        contexte: { taches: [{ libelle: 'Petit entretien' }, { libelle: 'petit nettoyage du hall' }, { libelle: 'un petit rappel' }] },
      },
      { confirmer },
    )
    const doutes = confirmer.mock.calls[0][0]
    expect(doutes.map(({ ecrit, origine }) => [ecrit, origine])).toEqual([['petit', 'saisie'], ['Petit', 'base']])
    expect(doutes[0]).toMatchObject({ extraits: ['Et le petit portail ?', 'Le petit mur est fissuré.', 'Un petit devis suffira.'], autres: 2 })
    expect(doutes[1]).toMatchObject({ extraits: ['Petit entretien'], autres: 0 })
    const morceaux = trancher('nom')
    const { appels } = espionnerFetch()
    await posterIA('agent', { agent: 'lea', message: 'Voir Ker-valiec demain' }, { confirmer: morceaux })
    expect(morceaux.mock.calls[0][0]).toEqual([{ ecrit: 'Ker-valiec', extraits: ['Voir Ker-valiec demain'], autres: 0, origine: 'saisie', lu: 'Kervaliec', nomSeulement: false }])
    expect(appels[0].corps.message).toBe('Voir Copropriétaire 1 demain')
  })

  it('« Revenir au message » (null) : EnvoiAnnule, rien ne part, aucun choix gardé', async () => {
    const { espion } = espionnerFetch()
    const memoire = new Map<string, ChoixNom>()
    const erreur = await echec(posterIA('agent', { agent: 'lea', message: MUR }, { confirmer: async () => null, memoire }))
    expect(erreur).toBeInstanceOf(EnvoiAnnule)
    expect(erreur).not.toBeInstanceOf(ErreurPreparationLocale)
    expect(espion).not.toHaveBeenCalled()
    expect(memoire.size).toBe(0)
  })

  it('« Mot ordinaire » : le texte part au caractère près', async () => {
    const { appels } = espionnerFetch()
    await posterIA('agent', { agent: 'lea', message: MUR }, { confirmer: trancher('ordinaire') })
    expect(appels[0].corps.message).toBe(MUR)
  })

  it('« C’est un nom » pour un mot d’une seule fiche : la graphie ne part plus, la réponse rétablit le nom', async () => {
    const { appels } = espionnerFetch()
    const { retablir } = await posterIA('agent', { agent: 'lea', message: `${MUR} Le petit mur, oui.` }, { confirmer: trancher('nom') })
    expect(appels[0].corps.message).toBe('Reprendre le Copropriétaire 1 mur du jardin. Le Copropriétaire 1 mur, oui.')
    expect(replier(JSON.stringify(appels[0].corps))).not.toMatch(/petit/)
    expect(await nomsDeLaBaseDans(appels[0].corps)).toEqual([])
    expect(retablir('Copropriétaire 1')).toBe('Rose Petit')
  })

  it('« C’est un nom » pour un mot porté par deux fiches : les deux pseudonymes, comme pour « M. Petit » (C2)', async () => {
    await coproprietaire('cp4', 'Paul Petit')
    oublierNomsConnus()
    const { appels } = espionnerFetch()
    const { retablir } = await posterIA('agent', { agent: 'lea', message: 'Petit a rappelé.' }, { confirmer: trancher('nom') })
    expect(appels[0].corps.message).toBe('Copropriétaire 1 ou Copropriétaire 2 a rappelé.')
    expect(retablir('Copropriétaire 1 ou Copropriétaire 2')).toBe('Rose Petit ou Paul Petit')
  })

  it('choix gardés en mémoire : une graphie déjà tranchée n’est plus demandée, une graphie nouvelle l’est (« PETIT »)', async () => {
    const { appels } = espionnerFetch()
    const memoire = new Map<string, ChoixNom>()
    const confirmer = trancher('nom')
    await posterIA('agent', { agent: 'lea', message: 'le petit mur' }, { confirmer, memoire })
    expect(confirmer).toHaveBeenCalledTimes(1)
    expect([...memoire]).toEqual([['petit', 'nom']])
    const historique = [{ role: 'user', content: 'le petit mur' }]
    await posterIA('agent', { agent: 'lea', message: 'Et le petit portail ?', historique }, { confirmer, memoire })
    expect(confirmer).toHaveBeenCalledTimes(1)
    expect(appels[1].corps.message).toBe('Et le Copropriétaire 1 portail ?')
    await posterIA('agent', { agent: 'lea', message: 'PETIT a rappelé', historique }, { confirmer, memoire })
    expect(confirmer).toHaveBeenCalledTimes(2)
    expect(confirmer.mock.calls[1][0].map(({ ecrit }) => ecrit)).toEqual(['PETIT'])
    expect(appels).toHaveLength(3)
    expect(replier(JSON.stringify(appels.map(({ corps }) => corps)))).not.toMatch(/petit/)
  })

  it('deux mots d’un même nom (règle « suite ») : seul « C’est un nom » est accepté ; « Mot ordinaire » fait refuser l’envoi (C3)', async () => {
    const { appels, espion } = espionnerFetch()
    const message = 'Relance KERVALIEC, Ondine demain'
    const memoire = new Map<string, ChoixNom>()
    const ordinaire = trancher('ordinaire')
    const erreur = await echec(posterIA('agent', { agent: 'lea', message }, { confirmer: ordinaire, memoire }))
    // Une seule ligne : « KERVALIEC » et « Ondine », cités seulement dans la suite, n'ont plus la leur (m-3).
    expect(ordinaire.mock.calls[0][0].map(({ ecrit, nomSeulement }) => [ecrit, nomSeulement])).toEqual([['KERVALIEC, Ondine', true]])
    expect(erreur).toBeInstanceOf(ErreurPreparationLocale)
    expect((erreur as ErreurPreparationLocale).etape).toBe('controle')
    expect(espion).not.toHaveBeenCalled()
    expect(memoire.size).toBe(0)
    // Même une suite seule tranchée « ordinaire » (gardée en mémoire par erreur) ne part pas.
    const seule = await echec(posterIA('agent', { agent: 'lea', message }, { confirmer: trancher('nom'), memoire: new Map([['KERVALIEC, Ondine', 'ordinaire']]) }))
    expect(seule).toBeInstanceOf(ErreurPreparationLocale)
    expect(espion).not.toHaveBeenCalled()
    await posterIA('agent', { agent: 'lea', message }, { confirmer: trancher('nom') })
    expect(appels[0].corps.message).toBe('Relance Copropriétaire 1 demain')
  })

  it('sans fenêtre (pas de confirmer) : le refus actuel, avec son message, même avec des choix en mémoire (S7)', async () => {
    const { espion } = espionnerFetch()
    for (const options of [{}, { memoire: new Map<string, ChoixNom>([['petit', 'ordinaire']]) }]) {
      const erreur = (await echec(posterIA('agent', { agent: 'lea', message: MUR }, options))) as ErreurPreparationLocale
      expect(erreur).toBeInstanceOf(ErreurPreparationLocale)
      expect([erreur.etape, erreur.origine, erreur.motsEnCause]).toEqual(['controle', 'saisie', ['Petit']])
      expect(messageEnvoiRefuse(erreur)).toBe('Rien n’a été envoyé : « Petit » est aussi un nom de la base. Reformulez, ou écrivez le nom complet ou la civilité devant le nom.')
    }
    expect(espion).not.toHaveBeenCalled()
  })

  it('nom complet resté lisible : refus, la personne n’est pas consultée', async () => {
    const { espion } = espionnerFetch()
    vi.mocked(pseudonymes.pseudonymiserAvecRepertoire).mockImplementationOnce((donnees) => ({ donnees, retablir: (texte: string) => texte, citees: (texte: string) => texte }))
    const confirmer = trancher('ordinaire')
    const erreur = await echec(posterIA('agent', { agent: 'lea', message: `Où en est maëlle trévignon ? ${MUR}` }, { confirmer }))
    expect(erreur).toBeInstanceOf(ErreurPreparationLocale)
    expect(confirmer).not.toHaveBeenCalled()
    expect(espion).not.toHaveBeenCalled()
  })

  it('refus technique (nom de fichier en liste, valeur trop profonde) : refus, la personne n’est pas consultée', async () => {
    const { espion } = espionnerFetch()
    const fichier = 'data:application/pdf;base64,JVBERi0xLjQK'
    const imbriquer = (niveaux: number, valeur: unknown): unknown => (niveaux === 0 ? valeur : { n: imbriquer(niveaux - 1, valeur) })
    const confirmer = trancher('ordinaire')
    for (const envoi of [
      { tache: 'saisie-facture', fichier, nomFichier: ['le petit mur.pdf'], texte: MUR, coproprietes: [] },
      { tache: 'saisie-facture', fichier, nomFichier: 'Facture.pdf', texte: MUR, coproprietes: [imbriquer(60, MUR)] },
    ]) {
      const erreur = await echec(posterIA('outils', envoi, { confirmer }))
      expect(erreur).toBeInstanceOf(ErreurPreparationLocale)
      expect((erreur as ErreurPreparationLocale).etape).toBe('controle')
    }
    expect(confirmer).not.toHaveBeenCalled()
    expect(espion).not.toHaveBeenCalled()
  })

  it('signal annulé pendant que la fenêtre attend : rejet AbortError, rien ne part', async () => {
    const { espion } = espionnerFetch()
    const controleur = new AbortController()
    const confirmer = vi.fn<Confirmer>(() => new Promise<ChoixNoms | null>(() => undefined))
    const envoi = echec(posterIA('agent', { agent: 'lea', message: MUR }, { confirmer, signal: controleur.signal }))
    await vi.waitFor(() => expect(confirmer).toHaveBeenCalledTimes(1))
    expect(confirmer.mock.calls[0][1]).toBe(controleur.signal)
    controleur.abort()
    expect(((await envoi) as Error).name).toBe('AbortError')
    // Une fenêtre qui répond quand même après l'annulation n'envoie rien.
    const tardive = new AbortController()
    const reponseTardive = vi.fn<Confirmer>(async () => {
      tardive.abort()
      return new Map([['petit', 'ordinaire']])
    })
    expect(((await echec(posterIA('agent', { agent: 'lea', message: MUR }, { confirmer: reponseTardive, signal: tardive.signal }))) as Error).name).toBe('AbortError')
    expect(espion).not.toHaveBeenCalled()
  })

  it('aucun choix dans le corps posté, dans l’erreur ni dans le stockage du navigateur', async () => {
    const { appels } = espionnerFetch()
    const ecrituresStockage = vi.spyOn(Storage.prototype, 'setItem')
    const ecrituresBase = (['put', 'add'] as const).map((methode) => vi.spyOn(IDBObjectStore.prototype, methode))
    const memoire = new Map<string, ChoixNom>()
    await posterIA('agent', { agent: 'lea', message: MUR }, { confirmer: trancher('ordinaire'), memoire })
    expect(Object.keys(appels[0].corps).sort((a, b) => a.localeCompare(b))).toEqual(['agent', 'message', 'pseudonymes'])
    expect(JSON.stringify(appels[0].corps)).not.toMatch(/ordinaire|choix|doute/i)
    expect(ecrituresStockage).not.toHaveBeenCalled()
    for (const espion of ecrituresBase) expect(espion).not.toHaveBeenCalled()
    for (const erreur of [
      await echec(posterIA('agent', { agent: 'lea', message: 'Relance KERVALIEC, Ondine demain' }, { confirmer: trancher('ordinaire') })),
      await echec(posterIA('agent', { agent: 'lea', message: MUR }, { confirmer: async () => null })),
    ]) {
      expect(erreur).toBeInstanceOf(Error)
      expect(JSON.stringify(erreur)).not.toMatch(/petit|kervaliec|ondine|ordinaire|mur/i)
      expect(`${(erreur as Error).message} ${(erreur as Error).stack}`).not.toMatch(/petit|kervaliec|ondine|ordinaire/i)
    }
  })

  it('graphie lue sur une espace insécable : chaque endroit compté, remplacée à sa place', async () => {
    const { appels } = espionnerFetch()
    const confirmer = vi.fn<Confirmer>(async (doutes) => new Map(doutes.map(({ ecrit, nomSeulement }): [string, ChoixNom] => [ecrit, nomSeulement ? 'nom' : 'ordinaire'])))
    await posterIA('agent', { agent: 'lea', message: 'KERVALIEC,\u00A0Ondine puis encore KERVALIEC,\u00A0Ondine' }, { confirmer })
    expect(confirmer.mock.calls[0][0].find(({ nomSeulement }) => nomSeulement)).toMatchObject({
      ecrit: 'KERVALIEC,\nOndine',
      extraits: ['KERVALIEC, Ondine puis encore KERVALIEC, Ondine'],
      autres: 1,
    })
    expect(appels[0].corps.message).toBe('Copropriétaire 1 puis encore Copropriétaire 1')
  })

  it('graphie lue seulement dans un texte encodé : montrée par sa lecture ; « C’est un nom » ne peut pas la récrire, refus (C5)', async () => {
    const { espion } = espionnerFetch()
    const confirmer = trancher('nom')
    const erreur = await echec(posterIA('agent', { agent: 'lea', message: 'Voir &#80;etit demain' }, { confirmer }))
    expect(confirmer.mock.calls[0][0]).toEqual([{ ecrit: 'Petit', extraits: ['Voir Petit demain'], autres: 0, origine: 'saisie', nomSeulement: false }])
    expect(erreur).toBeInstanceOf(ErreurPreparationLocale)
    expect(espion).not.toHaveBeenCalled()
  })

  it('graphie tranchée « C’est un nom » qui ne peut pas être récrite à sa place (clé d’objet) : refus avec le message actuel (C5)', async () => {
    const { espion } = espionnerFetch()
    const confirmer = trancher('nom')
    const erreur = (await echec(posterIA('agent', { agent: 'lea', message: 'Et ensuite ?', contexte: { notes: { 'le petit mur': 'à refaire' } } }, { confirmer }))) as ErreurPreparationLocale
    expect(confirmer).toHaveBeenCalledTimes(1)
    expect(erreur).toBeInstanceOf(ErreurPreparationLocale)
    expect([erreur.etape, erreur.origine, erreur.motsEnCause]).toEqual(['controle', 'base', ['Petit']])
    expect(espion).not.toHaveBeenCalled()
  })

  /** Ce qui est parti en clair parmi `secrets` (mots repliés), dans le dernier corps posté après `avant` appels. */
  const partisEnClair = (appels: ReadonlyArray<{ corps: Record<string, unknown> }>, avant: number, secrets: readonly string[]) =>
    appels.length > avant ? secrets.filter((secret) => replier(JSON.stringify(appels.at(-1)?.corps)).includes(secret)) : []

  it('contrôle adverse : une suite tranchée « C’est un nom » ne laisse partir aucun mot de ce nom tranché « Mot ordinaire », dans la fenêtre ou plus tôt dans la discussion', async () => {
    await coproprietaire('cp5', 'J.P.Thomas')
    oublierNomsConnus()
    const { appels } = espionnerFetch()
    const partis: string[] = []
    for (const [message, mot] of [
      ['Thomas J.P. doit 300 €', 'Thomas'],
      ['Ondine&nbsp;Kervaliec doit 300 €', 'Kervaliec'],
      ['Ondine <b>Kervaliec</b> doit 300 €', 'Kervaliec'],
      ['Ondine&amp;Kervaliec doit 300 €', 'Kervaliec'],
      ['Ondine%0AKervaliec doit 300 €', 'Kervaliec'],
    ] as const) {
      const fenetres = [
        // Gardé « Mot ordinaire » plus tôt dans la discussion ; tout le reste tranché « C'est un nom ».
        { confirmer: trancher('nom'), memoire: new Map<string, ChoixNom>([[mot, 'ordinaire']]) },
        // Dans la même fenêtre : « Mot ordinaire » pour le mot, « C'est un nom » pour la suite.
        { confirmer: vi.fn<Confirmer>(async (doutes) => new Map(doutes.map(({ ecrit }): [string, ChoixNom] => [ecrit, ecrit === mot ? 'ordinaire' : 'nom']))) },
      ]
      for (const options of fenetres) {
        const avant = appels.length
        await echec(posterIA('agent', { agent: 'lea', message }, options))
        for (const secret of partisEnClair(appels, avant, [replier(mot)])) partis.push(`${message} (${options.memoire ? 'mémoire' : 'fenêtre'}) : « ${secret} » → ${String(appels.at(-1)?.corps.message)}`)
      }
    }
    expect(partis).toEqual([])
  })

  // Reprise du contrôle adverse (m-2) : « Mot ordinaire » ne change jamais le texte (S4, C1). Avant, la graphie tranchée
  // « Mot ordinaire » était remplacée avec la suite ; elle suit désormais son propre choix, et M-A refuse l'envoi.
  it('contrôle adverse : un mot d’un nom tranché « Mot ordinaire » à côté d’une suite tranchée « C’est un nom » n’est jamais récrit — l’envoi est refusé (M-A) ; la mémoire garde le choix', async () => {
    const { appels, espion } = espionnerFetch()
    const message = 'Relance KERVALIEC, Ondine, puis Ondine a rappelé.'
    const memoire = new Map<string, ChoixNom>([['Ondine', 'ordinaire']])
    // Choix gardé plus tôt : aucune réponse ne laisserait partir l'envoi, la fenêtre ne s'ouvre pas.
    const gardee = trancher('nom')
    expect(await echec(posterIA('agent', { agent: 'lea', message }, { confirmer: gardee, memoire }))).toBeInstanceOf(ErreurPreparationLocale)
    expect(gardee).not.toHaveBeenCalled()
    const dansLaFenetre = vi.fn<Confirmer>(async (doutes) => new Map(doutes.map(({ ecrit, nomSeulement }): [string, ChoixNom] => [ecrit, nomSeulement ? 'nom' : 'ordinaire'])))
    expect(await echec(posterIA('agent', { agent: 'lea', message }, { confirmer: dansLaFenetre }))).toBeInstanceOf(ErreurPreparationLocale)
    expect(dansLaFenetre).toHaveBeenCalledTimes(1)
    expect(espion).not.toHaveBeenCalled()
    expect(memoire.get('Ondine')).toBe('ordinaire')
    // Tout « C'est un nom » : la suite et l'autre graphie partent sous le même pseudonyme.
    await posterIA('agent', { agent: 'lea', message }, { confirmer: trancher('nom') })
    expect(appels.at(-1)?.corps.message).toBe('Relance Copropriétaire 1, puis Copropriétaire 1 a rappelé.')
    // Sans suite dans le texte, le choix gardé vaut de nouveau.
    await posterIA('agent', { agent: 'lea', message: 'Ondine a rappelé.' }, { confirmer: trancher('nom'), memoire })
    expect(appels.at(-1)?.corps.message).toBe('Ondine a rappelé.')
  })

  it('contrôle adverse : une suite tranchée « C’est un nom » part récrite en entier à sa place, ou l’envoi est refusé — jamais un autre mot du nom à côté du pseudonyme', async () => {
    await coproprietaire('cp6', 'Jean Duffour')
    await coproprietaire('cp7', 'Claire Moreau')
    await poser('ecritures', { id: 'e2', journalId: 'j1', libelle: 'VIR', releve: { releveId: 'r1', payeur: 'MME LE GALLOUDEC ANNE SOPHIE', beneficiaire: null } })
    oublierNomsConnus()
    const { appels } = espionnerFetch()
    const partis: string[] = []
    for (const [message, secrets] of [
      ['Jean&nbsp;Duffour a appelé.', ['jean', 'duffour']],
      ['Bien cordialement,<br>Claire<br>Moreau', ['claire', 'moreau']],
      ['Virement reçu de Anne Sophie\nLe Galloudec ce matin.', ['anne', 'sophie', 'galloudec']],
      ['Virement reçu de Anne, Sophie, Le, Galloudec ce matin.', ['anne', 'sophie', 'galloudec']],
      ['Virement reçu de Anne/Sophie/Le/Galloudec ce matin.', ['anne', 'sophie', 'galloudec']],
      ['Virement reçu de Anne%20Sophie%20Le%20Galloudec ce matin.', ['anne', 'sophie', 'galloudec']],
    ] as const) {
      const avant = appels.length
      await echec(posterIA('agent', { agent: 'lea', message }, { confirmer: trancher('nom') }))
      for (const secret of partisEnClair(appels, avant, secrets)) partis.push(`${message} : « ${secret} » → ${String(appels.at(-1)?.corps.message)}`)
    }
    expect(partis).toEqual([])
    // Les mots voisins du même nom suivent la suite : un seul pseudonyme, que la réponse rétablit tel qu'il était écrit.
    const confirmer = trancher('nom')
    const { retablir } = await posterIA('agent', { agent: 'lea', message: 'Virement reçu de Anne, Sophie, Le, Galloudec ce matin.' }, { confirmer })
    expect(confirmer.mock.calls[0][0].filter(({ nomSeulement }) => nomSeulement).map(({ ecrit }) => ecrit)).toEqual(['Anne, Sophie, Le, Galloudec'])
    expect(appels.at(-1)?.corps.message).toBe('Virement reçu de Personne 1 ce matin.')
    expect(retablir('Personne 1')).toBe('Anne, Sophie, Le, Galloudec')
  })

  // Reprise du contrôle adverse (M-A) : le refus d'une suite absente « telle quelle » du corps est retiré ; seul compte ce
  // qui partirait. Un nom que le remplacement récrit en entier part (deux pseudonymes quand le séparateur est une entité
  // ou une balise, limite écrite) ; sinon l'envoi est refusé, sans fenêtre quand aucune réponse ne le laisserait partir.
  it('contrôle adverse : une suite écrite avec un séparateur encodé ou une balise part récrite en entier, ou l’envoi est refusé sans ouvrir la fenêtre — jamais un mot du nom en clair', async () => {
    const { appels } = espionnerFetch()
    const issues: Record<string, string | null> = {}
    for (const message of ['Ondine%20Kervaliec doit 300 €', 'Ondine&#32;Kervaliec doit 300 €', 'Ondine&nbsp;Kervaliec doit 300 €', 'Ondine<br>Kervaliec doit 300 €', 'Ondine%0AKervaliec doit 300 €']) {
      const confirmer = trancher('nom')
      const avant = appels.length
      const erreur = await echec(posterIA('agent', { agent: 'lea', message }, { confirmer }))
      issues[message] = appels.length > avant ? String(appels.at(-1)?.corps.message) : null
      if (issues[message] === null) {
        expect(erreur, message).toBeInstanceOf(ErreurPreparationLocale)
        expect(confirmer, message).not.toHaveBeenCalled()
      }
    }
    expect(issues).toEqual({
      'Ondine%20Kervaliec doit 300 €': 'Copropriétaire 1 doit 300 €',
      'Ondine&#32;Kervaliec doit 300 €': 'Copropriétaire 1 doit 300 €',
      'Ondine&nbsp;Kervaliec doit 300 €': 'Copropriétaire 1&nbsp;Copropriétaire 1 doit 300 €',
      'Ondine<br>Kervaliec doit 300 €': 'Copropriétaire 1<br>Copropriétaire 1 doit 300 €',
      'Ondine%0AKervaliec doit 300 €': null,
    })
  })

  /** Canaux de texte d'un envoi : question, tâche de la base, conversation, fil d'un courriel (Alfredo), devis collé. */
  const CANAUX_DE_TEXTE: ReadonlyArray<readonly [string, (texte: string) => readonly ['agent' | 'outils', Record<string, unknown>]]> = [
    ['question', (texte) => ['agent', { agent: 'lea', message: texte }]],
    ['tâche', (texte) => ['agent', { agent: 'lea', message: 'Et ensuite ?', contexte: { taches: [{ libelle: texte }] } }]],
    ['conversation', (texte) => ['agent', { agent: 'lea', message: 'Et ensuite ?', historique: [{ role: 'assistant', content: texte }] }]],
    ['courriel', (texte) => ['agent', { agent: 'alfredo', message: `Rédige une réponse.\n\nFil :\n${texte}` }]],
    ['devis', (texte) => ['outils', { tache: 'analyse-devis', dateDuJour: '2026-06-04', texte: `Client : ${texte}` }]],
  ]

  it('reprise du contrôle adverse (M-A) : ponctuation de compatibilité entre deux mots d’un nom (« ， », « ／ ») — aucun mot du nom ne part, ni fenêtre sans issue, dans chaque canal, fenêtre ou mémoire (C5)', async () => {
    await coproprietaire('cp6', 'Jean Duffour')
    await coproprietaire('cp7', 'Claire Moreau')
    oublierNomsConnus()
    const { appels } = espionnerFetch()
    const constats: string[] = []
    for (const [texte, secrets] of [
      ['Duffour， Jean a appelé.', ['duffour', 'jean']],
      ['Claire／Moreau a écrit.', ['claire', 'moreau']],
      ['PETIT， Rose doit 300 €.', ['petit', 'rose']],
    ] as const) {
      for (const [canal, envoi] of CANAUX_DE_TEXTE) {
        const [route, corps] = envoi(texte)
        // Graphies que la fenêtre montrerait, gardées « C'est un nom » plus tôt dans la discussion.
        let vues: string[] = []
        await echec(posterIA(route, corps, { confirmer: async (doutes) => ((vues = doutes.map(({ ecrit }) => ecrit)), null) }))
        for (const [mode, options] of [
          ['fenêtre', { confirmer: trancher('nom') }],
          ['mémoire', { confirmer: trancher('nom'), memoire: new Map<string, ChoixNom>(vues.map((ecrit) => [ecrit, 'nom'])) }],
        ] as const) {
          const avant = appels.length
          const erreur = await echec(posterIA(route, corps, options))
          for (const secret of partisEnClair(appels, avant, secrets)) constats.push(`${canal}, ${mode} : « ${secret} » parti — ${JSON.stringify(appels.at(-1)?.corps)}`)
          if (appels.length === avant && !(erreur instanceof ErreurPreparationLocale)) constats.push(`${canal}, ${mode} : rejet inattendu`)
          // Jamais une fenêtre dont toute réponse fait refuser l'envoi : le refus est décidé avant.
          if (appels.length === avant && options.confirmer.mock.calls.length > 0) constats.push(`${canal}, ${mode} : fenêtre sans issue pour « ${texte} »`)
        }
      }
    }
    expect(constats).toEqual([])
  })

  it('reprise du contrôle adverse (M-A) : mot de liaison entre le prénom et le nom (« épouse », « née », « (née », « et », « ou », « dit », « veuve », « ép. », initiale) — aucun mot du nom ne part, procès-verbal compris', async () => {
    await poser('ecritures', { id: 'e2', journalId: 'j1', libelle: 'VIR', releve: { releveId: 'r1', payeur: 'MME LE GALLOUDEC ANNE SOPHIE', beneficiaire: null } })
    oublierNomsConnus()
    const { appels } = espionnerFetch()
    const secrets = ['anne', 'sophie', 'galloudec']
    const constats: string[] = []
    const envois: Array<readonly ['agent' | 'outils', Record<string, unknown>]> = [
      ...['épouse', 'née', '(née', 'et', 'ou', 'dit', 'veuve', 'ép.'].map((liaison) => ['agent', { agent: 'lea', message: `Virement reçu de Anne Sophie, ${liaison} Le Galloudec.` }] as const),
      ['agent', { agent: 'lea', message: 'Virement reçu de Anne Sophie, épouse Le Galloudec.' }],
      ['agent', { agent: 'lea', message: 'Virement reçu de Anne Sophie née Le Galloudec ce matin.' }],
      ['agent', { agent: 'lea', message: 'Virement reçu de Anne Sophie, L. Galloudec.' }],
      ['outils', { tache: 'redaction-pv', copropriete: 'Résidence X', dateDuJour: '2026-06-04', resolutions: ['Présente : Anne Sophie née Le Galloudec'], contexte: { mandat: { motif: 'Carence' } } }],
    ]
    for (const [route, corps] of envois) {
      for (const options of [{ confirmer: trancher('nom') }, { confirmer: trancher('nom'), memoire: new Map<string, ChoixNom>([['Anne Sophie', 'nom']]) }]) {
        const avant = appels.length
        await echec(posterIA(route, corps, options))
        for (const secret of partisEnClair(appels, avant, secrets)) constats.push(`« ${secret} » parti — ${JSON.stringify(appels.at(-1)?.corps)}`)
      }
    }
    expect(constats).toEqual([])
  })

  it('reprise du contrôle adverse (m-3) : un nom collé d’une page web fait une seule ligne — la plus longue, écrite telle qu’elle partirait, la lecture en second ; le choix vaut pour les graphies qu’elle couvre', async () => {
    await coproprietaire('cp11', 'Anne-Sophie Le Galloudec')
    oublierNomsConnus()
    const { appels } = espionnerFetch()
    const confirmer = trancher('nom')
    await posterIA('agent', { agent: 'lea', message: 'Signé : Anne-Sophie<br>Le Galloudec' }, { confirmer })
    await posterIA('agent', { agent: 'lea', message: 'Ondine<br>Kervaliec doit 300 €' }, { confirmer })
    await posterIA('agent', { agent: 'lea', message: 'Ondine<br>Kervaliec, puis Ondine a appelé' }, { confirmer })
    const lignes = confirmer.mock.calls.map(([doutes]) => doutes.map(({ ecrit, affiche, lu, extraits, nomSeulement }) => ({ ecrit, affiche, lu, extraits, nomSeulement })))
    expect(lignes).toEqual([
      [{ ecrit: 'Anne-Sophie Le Galloudec', affiche: 'Anne-Sophie<br>Le Galloudec', lu: 'Anne-Sophie Le Galloudec', extraits: ['Signé : Anne-Sophie<br>Le Galloudec'], nomSeulement: true }],
      [{ ecrit: 'Ondine Kervaliec', affiche: 'Ondine<br>Kervaliec', lu: 'Ondine Kervaliec', extraits: ['Ondine<br>Kervaliec doit 300 €'], nomSeulement: true }],
      [
        { ecrit: 'Ondine Kervaliec', affiche: 'Ondine<br>Kervaliec', lu: 'Ondine Kervaliec', extraits: ['Ondine<br>Kervaliec, puis Ondine a appelé'], nomSeulement: true },
        // « Ondine » cité aussi hors du nom collé : sa propre ligne (ses deux endroits donnent le même extrait).
        { ecrit: 'Ondine', affiche: undefined, lu: undefined, extraits: ['Ondine<br>Kervaliec, puis Ondine a appelé'], nomSeulement: false },
      ],
    ])
    expect(appels.map(({ corps }) => corps.message)).toEqual([
      // R3 de la décision du 25/12/2026 : « Le Galloudec » est un seul passage, la particule ne reste plus à côté du pseudonyme.
      'Signé : Copropriétaire 1<br>Copropriétaire 1',
      'Copropriétaire 1<br>Copropriétaire 1 doit 300 €',
      'Copropriétaire 1<br>Copropriétaire 1, puis Copropriétaire 1 a appelé',
    ])
  })

  it('reprise du contrôle adverse (m-4) : un extrait ne commence ni ne finit par un signe isolé que la coupe a laissé ; celui qui finit le texte reste', async () => {
    espionnerFetch()
    const confirmer = trancher('ordinaire')
    await posterIA('agent', { agent: 'lea', message: 'Bonjour : peut-on reprendre le petit mur du jardin ?' }, { confirmer })
    await posterIA('agent', { agent: 'lea', message: 'Vu le petit mur du jardin ? Oui, et ensuite — le petit portail.' }, { confirmer })
    expect(confirmer.mock.calls.map(([doutes]) => doutes[0].extraits)).toEqual([
      ['peut-on reprendre le petit mur du jardin ?'],
      ['Vu le petit mur du jardin', 'et ensuite — le petit portail.'],
    ])
  })

  it('reprise du contrôle adverse (m-5) : « C’est un nom » pour une graphie que porte une seule fiche — prestataire d’un seul mot, initiales — donne le pseudonyme de cette fiche (C2)', async () => {
    await poser('prestataires', { id: 'pr3', nom: 'Kone', metier: 'Ascensoriste', ville: 'Rocheville', siret: '' })
    await coproprietaire('cp5', 'J.P.Thomas')
    oublierNomsConnus()
    const { appels } = espionnerFetch()
    const issues: Array<[string, string]> = []
    for (const message of ['Kone passe jeudi. Appeler Kone demain.', 'JP Thomas doit 300 €.', 'J.P. Thomas doit 300 €.']) {
      const avant = appels.length
      const reponse = await posterIA('agent', { agent: 'lea', message }, { confirmer: trancher('nom') }).catch(() => null)
      const envoye = appels.length > avant ? String(appels.at(-1)?.corps.message) : 'refusé'
      issues.push([envoye, reponse ? reponse.retablir(envoye) : ''])
    }
    expect(issues).toEqual([
      ['Prestataire 1 passe jeudi. Appeler Prestataire 1 demain.', 'Kone passe jeudi. Appeler Kone demain.'],
      ['Copropriétaire 1 doit 300 €.', 'J.P.Thomas doit 300 €.'],
      ['Copropriétaire 1 doit 300 €.', 'J.P.Thomas doit 300 €.'],
    ])
  })

  it('reprise du contrôle adverse (m-1) : une suite ne s’étend ni au-delà d’un retour à la ligne ou d’une fin de phrase, ni à un mot qu’elle porte déjà — jamais récrite de travers, l’envoi est refusé', async () => {
    await coproprietaire('cp6', 'Jean Duffour')
    await coproprietaire('cp10', 'Marie Anne Martin')
    await poser('ecritures', { id: 'e2', journalId: 'j1', libelle: 'VIR', releve: { releveId: 'r1', payeur: 'MME LE GALLOUDEC ANNE SOPHIE', beneficiaire: null } })
    oublierNomsConnus()
    const { appels } = espionnerFetch()
    const issues: Record<string, string | null> = {}
    for (const message of ['DUFFOUR, Jean\nJean Moulin a appelé', 'PETIT, Rose\nRose des vents', 'Virement de Anne Sophie. Sophie a confirmé le montant.', 'Relance MARTIN, Marie ; Anne Sophie a rappelé.']) {
      const avant = appels.length
      await echec(posterIA('agent', { agent: 'lea', message }, { confirmer: trancher('nom') }))
      issues[message] = appels.length > avant ? String(appels.at(-1)?.corps.message) : null
    }
    expect(issues).toEqual({
      'DUFFOUR, Jean\nJean Moulin a appelé': null,
      'PETIT, Rose\nRose des vents': null,
      'Virement de Anne Sophie. Sophie a confirmé le montant.': null,
      'Relance MARTIN, Marie ; Anne Sophie a rappelé.': null,
    })
  })

  it('reprise du contrôle adverse (M-A) : nom collé à un mot ou suivi d’un signe (« OndineKervaliec », « Kervaliec™ », « Le.Goﬃc », « Le_Minh2026 ») — « C’est un nom » le récrit en entier, l’envoi part (plus de fenêtre sans issue)', async () => {
    await coproprietaire('cp8', 'Sylvie Robert')
    await coproprietaire('cp9', 'Minh Lê')
    await poser('prestataires', { id: 'pr2', nom: 'Le Goffic SARL', metier: 'Maçon', ville: 'Rocheville', siret: '' })
    oublierNomsConnus()
    const { appels } = espionnerFetch()
    const constats: string[] = []
    for (const [message, secrets] of [
      ['Relance vers OndineKervaliec envoyée hier.', ['ondine', 'kervaliec']],
      ['Facture OndineKervaliec.pdf', ['ondine', 'kervaliec']],
      ['Facture SylvieRobert.pdf', ['sylvie', 'robert']],
      ['Relance vers Kervaliec™ envoyée hier.', ['kervaliec']],
      ['Relance vers Le.Goﬃc envoyée hier.', ['goffic', 'goﬃc']],
      ['Relance vers M. Le_Minh2026 envoyée hier.', ['minh']],
    ] as const) {
      const avant = appels.length
      const erreur = await echec(posterIA('agent', { agent: 'lea', message }, { confirmer: trancher('nom') }))
      if (appels.length === avant) constats.push(`refusé : ${message} (${String(erreur)})`)
      for (const secret of partisEnClair(appels, avant, secrets)) constats.push(`« ${secret} » parti — ${String(appels.at(-1)?.corps.message)}`)
    }
    expect(constats).toEqual([])
  })

  /** Une résolution du projet de procès-verbal. */
  const dansUnPv = (texte: string) =>
    ['outils', { tache: 'redaction-pv', copropriete: 'Résidence X', dateDuJour: '2026-06-04', resolutions: [texte], contexte: { mandat: { motif: 'Carence' } } }] as const

  // Reprise n° 2 du contrôle adverse (M1 a) : `motsDesSuites` écartait les mentions de fiche ; un nom de famille qui en est
  // une (« Grenier », « Bureau », « Place », « Juge »…) restait lisible à côté du pseudonyme posé sur la suite.
  it('reprise n° 2 du contrôle adverse (M1 a) : nom de famille qui est aussi une mention de fiche (« Grenier ») — il ne part pas à côté du pseudonyme de la suite, dans chaque canal et au procès-verbal', async () => {
    await poser('ecritures', { id: 'e3', journalId: 'j1', libelle: 'VIR', releve: { releveId: 'r1', payeur: 'MME GRENIER ANNE SOPHIE', beneficiaire: null } })
    oublierNomsConnus()
    const { appels } = espionnerFetch()
    const constats: string[] = []
    for (const texte of ['Virement reçu de Anne Sophie, épouse Grenier.', 'Virement reçu de Anne Sophie, née Grenier.']) {
      for (const [canal, envoi] of [...CANAUX_DE_TEXTE, ['procès-verbal', dansUnPv] as const]) {
        const [route, corps] = envoi(texte)
        for (const [mode, options] of [
          ['fenêtre', { confirmer: trancher('nom') }],
          ['mémoire', { confirmer: trancher('nom'), memoire: new Map<string, ChoixNom>([['Anne Sophie', 'nom']]) }],
        ] as const) {
          const avant = appels.length
          await echec(posterIA(route, corps, options))
          for (const secret of partisEnClair(appels, avant, ['grenier', 'anne', 'sophie'])) constats.push(`${canal}, ${mode} : « ${secret} » parti — ${JSON.stringify(appels.at(-1)?.corps)}`)
        }
      }
    }
    expect(constats).toEqual([])
  })

  it('reprise n° 2 du contrôle adverse (M1 a) : « BUREAU, Ondine » tranché « C’est un nom » et « Bureau » gardé « Mot ordinaire » — refusé comme avec « Kervaliec », dans la fenêtre ou la mémoire', async () => {
    await coproprietaire('cp11', 'Ondine Bureau')
    oublierNomsConnus()
    const { espion } = espionnerFetch()
    const issues: string[] = []
    for (const nom of ['Kervaliec', 'Bureau']) {
      const message = `${nom.toUpperCase()}, Ondine a appelé. ${nom} doit 300 €.`
      for (const [mode, options] of [
        ['fenêtre', { confirmer: vi.fn<Confirmer>(async (doutes) => new Map(doutes.map(({ ecrit }): [string, ChoixNom] => [ecrit, ecrit === nom ? 'ordinaire' : 'nom']))) }],
        ['mémoire', { confirmer: trancher('nom'), memoire: new Map<string, ChoixNom>([[nom, 'ordinaire']]) }],
      ] as const) {
        const erreur = await echec(posterIA('agent', { agent: 'lea', message }, options))
        issues.push(`${nom}, ${mode} : ${erreur instanceof ErreurPreparationLocale ? 'refusé' : 'parti'}`)
      }
    }
    expect(issues).toEqual(['Kervaliec, fenêtre : refusé', 'Kervaliec, mémoire : refusé', 'Bureau, fenêtre : refusé', 'Bureau, mémoire : refusé'])
    expect(espion).not.toHaveBeenCalled()
  })

  // Reprise n° 2 du contrôle adverse (M1 b) : un nom de famille fait de mots neutres (« Lê », « Le Du ») n'était pas
  // cherché ; il restait collé au pseudonyme quand le séparateur ne pouvait pas être récrit avec la suite.
  it('reprise n° 2 du contrôle adverse (M1 b) : nom de famille neutre (« Lê », « Le Du ») — il ne part pas à côté du pseudonyme de la suite', async () => {
    await coproprietaire('cp9', 'Minh Lê')
    await poser('ecritures', { id: 'e4', journalId: 'j1', libelle: 'VIR', releve: { releveId: 'r1', payeur: 'M LE DU YVES MARIE', beneficiaire: null } })
    oublierNomsConnus()
    const { appels } = espionnerFetch()
    const partis: string[] = []
    for (const [message, nom] of [
      ['Minh／Lê a appelé.', /minh|lê/iu],
      ['Minh， Lê doit 300 €.', /minh|lê/iu],
      ['Lê／Minh a appelé.', /minh|lê/iu],
      ['Minh<br>Lê a appelé.', /minh|lê/iu],
      ['Minh&nbsp;Lê a appelé.', /minh|lê/iu],
      ['minh&nbsp;le a appelé.', /minh|&nbsp;le/iu],
      ['Virement de Yves Marie, époux Le Du', /yves|marie|le du/iu],
    ] as const) {
      for (const [canal, envoi] of [...CANAUX_DE_TEXTE, ['procès-verbal', dansUnPv] as const]) {
        const [route, corps] = envoi(message)
        const avant = appels.length
        await echec(posterIA(route, corps, { confirmer: trancher('nom') }))
        const parti = appels.length > avant ? JSON.stringify(appels.at(-1)?.corps) : ''
        if (nom.test(parti)) partis.push(`${canal} : ${message} → ${parti}`)
      }
    }
    expect(partis).toEqual([])
  })

  // Reprise n° 3 du contrôle adverse (R2) : la règle du nom de famille neutre ne valait que pour une suite ; tranché
  // « C'est un nom » sur une ligne d'un seul mot (« Minh ») ou d'un mot collé (« MINH&shy;LÊ »), « Lê » restait lisible à
  // côté du pseudonyme (« Copropriétaire 1, épouse Lê, a appelé »).
  it('reprise n° 3 du contrôle adverse (R2) : nom de famille neutre près du pseudonyme d’un mot seul ou collé tranché « C’est un nom » — il ne part pas, fenêtre ou mémoire', async () => {
    await coproprietaire('cp9', 'Minh Lê')
    await coproprietaire('cp10', 'Thi Do')
    await coproprietaire('cp11', 'Awen Le Dû')
    oublierNomsConnus()
    const { appels } = espionnerFetch()
    const partis: string[] = []
    const minh = ['Minh, épouse Lê, a appelé.', 'Minh née Lê a appelé.', 'Minh épouse Lê a appelé.', 'Minh et Lê ont appelé.', 'Minh ou Lê a appelé.', 'Minh dit Lê a appelé.', 'Minh c/ Lê : audience.', 'Lê née Minh a appelé.', 'MINH&shy;LÊ a appelé.', 'MINH&zwnj;LÊ a appelé.']
    const thi = ['Thi, épouse Do, a appelé.', 'Thi née Do a appelé.', 'Do née Thi a appelé.', 'THI&shy;DO a appelé.']
    for (const [message, nom, memoire] of [
      ...minh.map((texte) => [texte, /minh|lê/iu, 'Minh'] as const),
      ...thi.map((texte) => [texte, /\bthi\b|\bdo\b/iu, 'Thi'] as const),
      // Nom de famille de deux mots neutres dont un mot collé ne couvre que le premier : « Copropriétaire 1 DÛ » partait.
      ...['AWEN\u200BLE DÛ a appelé.', 'AWEN&shy;LE DÛ a appelé.'].map((texte) => [texte, /awen|dû/iu, 'AWENLE'] as const),
    ]) {
      for (const [canal, envoi] of [...CANAUX_DE_TEXTE, ['procès-verbal', dansUnPv] as const]) {
        const [route, corps] = envoi(message)
        for (const [mode, options] of [
          ['fenêtre', { confirmer: trancher('nom') }],
          ['mémoire', { confirmer: trancher('nom'), memoire: new Map<string, ChoixNom>([[memoire, 'nom']]) }],
        ] as const) {
          const avant = appels.length
          await echec(posterIA(route, corps, options))
          const parti = appels.length > avant ? JSON.stringify(appels.at(-1)?.corps) : ''
          if (nom.test(parti)) partis.push(`${canal}, ${mode} : ${message} → ${parti}`)
        }
      }
    }
    expect(partis).toEqual([])
  })

  // Reprise n° 3 du contrôle adverse (R3) : après « C'est un nom », les mots du nom n'étaient cherchés que dans la chaîne
  // de la ligne tranchée, et sans les lectures du contrôle final qui recollent un nom écrit en morceaux ; un caractère
  // invisible entre deux mots du nom ne montrait qu'un mot collé (« SOPHIELE ») et laissait les autres en clair.
  it('reprise n° 3 du contrôle adverse (R3) : mot du nom épelé, coupé, en lettres barrées ou petites capitales, dans une autre chaîne du corps, ou de part et d’autre d’un invisible — rien ne part, fenêtre ou mémoire', async () => {
    await poser('ecritures', { id: 'e2', journalId: 'j1', libelle: 'VIR', releve: { releveId: 'r1', payeur: 'MME LE GALLOUDEC ANNE SOPHIE', beneficiaire: null } })
    oublierNomsConnus()
    const { appels } = espionnerFetch()
    const virement = (epouse: string) => ['agent', { agent: 'lea', message: `Virement reçu de Anne Sophie, épouse ${epouse}.` }] as const
    const ceMatin = { agent: 'lea', message: 'Virement reçu de Anne Sophie ce matin.' }
    const envois: ReadonlyArray<readonly [string, readonly ['agent' | 'outils', Record<string, unknown>], readonly string[]]> = [
      ...['G a l l o u d e c', 'Gal-loudec', 'Gal loudec', 'Ǥalloudec', 'ɢᴀʟʟᴏᴜᴅᴇᴄ'].map((epouse) => [epouse, virement(epouse), [epouse]] as const),
      ['question précédente', ['agent', { ...ceMatin, historique: [{ role: 'user', content: 'Le Galloudec a-t-il payé ?' }] }], ['Galloudec']],
      ['question précédente épelée', ['agent', { ...ceMatin, historique: [{ role: 'user', content: 'Le G a l l o u d e c a-t-il payé ?' }] }], ['G a l l o u d e c']],
      ['tâche', ['agent', { ...ceMatin, contexte: { taches: [{ libelle: 'Relancer Le Galloudec' }] } }], ['Galloudec']],
      [
        'résolution voisine',
        ['outils', { tache: 'redaction-pv', copropriete: 'Résidence X', dateDuJour: '2026-06-04', resolutions: ['Présente : Anne Sophie', 'Le Galloudec vote contre'], contexte: { mandat: { motif: 'Carence' } } }],
        ['Galloudec'],
      ],
      ['espace sans chasse', ['agent', { agent: 'lea', message: 'Virement reçu de ANNE SOPHIE\u200BLE GALLOUDEC ce matin.' }], ['ANNE', 'GALLOUDEC']],
      ['césure invisible', ['agent', { agent: 'lea', message: 'Virement reçu de ANNE SOPHIE\u00ADLE GALLOUDEC ce matin.' }], ['ANNE', 'GALLOUDEC']],
    ]
    const partis: string[] = []
    for (const [cas, [route, corps], ecrits] of envois) {
      for (const [mode, options] of [
        ['fenêtre', { confirmer: trancher('nom') }],
        ['mémoire', { confirmer: trancher('nom'), memoire: new Map<string, ChoixNom>([['Anne Sophie', 'nom'], ['SOPHIELE', 'nom']]) }],
      ] as const) {
        const avant = appels.length
        await echec(posterIA(route, corps, options))
        const parti = appels.length > avant ? JSON.stringify(appels.at(-1)?.corps) : ''
        if (ecrits.some((ecrit) => parti.includes(ecrit))) partis.push(`${cas}, ${mode} → ${parti}`)
      }
    }
    expect(partis).toEqual([])
  })

  // Reprise n° 3 du contrôle adverse (R4) : depuis M1 a, toutes les mentions d'une fiche comptaient parmi les mots à ne
  // plus lire après une suite tranchée ; « Mot ordinaire » sur « lot », « fille », « gérant »… faisait refuser l'envoi, et
  // seul « C'est un nom » le laissait partir, la mention récrite en pseudonyme (« le Copropriétaire 1 12 »).
  it('reprise n° 3 du contrôle adverse (R4) : mention d’une fiche qui n’est jamais un nom de famille (« lot », « fille », « gérant », « bat »…) — « Mot ordinaire » la laisse partir en clair, le nom sous pseudonyme', async () => {
    for (const [id, nom] of [
      ['cr1', 'LANVAUX GWENDAL ET SA FILLE'],
      ['cr2', 'Paul Martin - LOT 12'],
      ['cr3', 'M. Thomas SYNDIC'],
      ['cr4', 'Mme Kervaliec Ondine BAT A'],
      ['cr5', 'Yann Kerbrat, gérant'],
      ['cr6', 'Soizic Lhostis (locataire)'],
      ['cr7', 'Erwan Legoff usufruitier'],
    ]) {
      await coproprietaire(id, nom)
    }
    oublierNomsConnus()
    const { appels } = espionnerFetch()
    const confirmer = vi.fn<Confirmer>(async (doutes) => new Map(doutes.map(({ ecrit, nomSeulement }) => [ecrit, nomSeulement ? 'nom' : 'ordinaire'])))
    const issues: Record<string, string> = {}
    for (const message of [
      'MARTIN, Paul a appelé pour le lot 12.',
      'LANVAUX, Gwendal viendra avec sa fille.',
      'KERBRAT, Yann a vu le gérant du commerce.',
      'LHOSTIS, Soizic : son locataire est parti.',
      'LEGOFF, Erwan est usufruitier du lot.',
      'Martin, Paul : relancer aussi le syndic pour le lot 3.',
      'KERVALIEC, Ondine signale une fuite côté bat B.',
    ]) {
      const avant = appels.length
      const erreur = await echec(posterIA('agent', { agent: 'lea', message }, { confirmer }))
      issues[message] = appels.length > avant ? String(appels.at(-1)?.corps.message) : `refusé (${String(erreur)})`
    }
    expect(issues).toEqual({
      'MARTIN, Paul a appelé pour le lot 12.': 'Copropriétaire 1 a appelé pour le lot 12.',
      'LANVAUX, Gwendal viendra avec sa fille.': 'Copropriétaire 1 viendra avec sa fille.',
      'KERBRAT, Yann a vu le gérant du commerce.': 'Copropriétaire 1 a vu le gérant du commerce.',
      'LHOSTIS, Soizic : son locataire est parti.': 'Copropriétaire 1 : son locataire est parti.',
      'LEGOFF, Erwan est usufruitier du lot.': 'Copropriétaire 1 est usufruitier du lot.',
      'Martin, Paul : relancer aussi le syndic pour le lot 3.': 'Copropriétaire 1 : relancer aussi le syndic pour le lot 3.',
      'KERVALIEC, Ondine signale une fuite côté bat B.': 'Copropriétaire 1 signale une fuite côté bat B.',
    })
  })

  // Texte ordinaire voisin du pseudonyme : l'article « le » en minuscules, après une simple espace ou un mot de plus,
  // n'est pas lu comme le nom de famille neutre.
  it('reprise n° 2 du contrôle adverse (M1 b) : l’article « le » en minuscules près du pseudonyme d’une suite — l’envoi part', async () => {
    await coproprietaire('cp9', 'Minh Lê')
    oublierNomsConnus()
    const { appels } = espionnerFetch()
    for (const message of ['Virement de MINH, Lê le 12 juin.', 'Virement de MINH, Lê, vu le relevé.']) await posterIA('agent', { agent: 'lea', message }, { confirmer: trancher('nom') })
    expect(appels.map(({ corps }) => corps.message)).toEqual(['Virement de Copropriétaire 1 le 12 juin.', 'Virement de Copropriétaire 1, vu le relevé.'])
  })

  // Reprise n° 2 du contrôle adverse (m-1) : le choix d'une ligne vaut, dans l'envoi, pour les graphies qu'elle couvre ;
  // la mémoire de la discussion les gardait aussi (« Ondine » sous la ligne « KERVALIEC, Ondine »), et une graphie lue
  // sous une forme encodée (« Pe&shy;tit » montré « Petit ») valait ensuite pour « Petit » écrit en clair. Décision du
  // 25/12/2026 : l'essai prenait « Marche » sous « La Marche » ; seule une suite couvre encore une autre graphie.
  it('reprise n° 2 du contrôle adverse (m-1) : la mémoire ne garde que la graphie montrée, écrite telle quelle — ni les graphies couvertes, ni une forme décodée', async () => {
    espionnerFetch()
    const memoire = new Map<string, ChoixNom>()
    const confirmer = vi.fn<Confirmer>(async (doutes) => new Map(doutes.map(({ ecrit, nomSeulement }) => [ecrit, nomSeulement ? 'nom' : 'ordinaire'])))
    await posterIA('agent', { agent: 'lea', message: 'KERVALIEC, Ondine a appelé.' }, { confirmer, memoire })
    await posterIA('agent', { agent: 'lea', message: 'Pe&shy;tit a appelé.' }, { confirmer, memoire })
    expect([...memoire]).toEqual([['KERVALIEC, Ondine', 'nom']])
    await posterIA('agent', { agent: 'lea', message: 'Ondine a appelé.' }, { confirmer, memoire })
    await posterIA('agent', { agent: 'lea', message: 'Petit a appelé.' }, { confirmer, memoire })
    expect(confirmer.mock.calls.map(([doutes]) => doutes.map(({ ecrit }) => ecrit))).toEqual([['KERVALIEC, Ondine'], ['Petit'], ['Ondine'], ['Petit']])
  })

  // Reprise n° 2 du contrôle adverse (m-5) : l'octet « %20 » d'une adresse web après le pseudonyme était lu comme « 1 % »
  // (« Copropriétaire 1%20P » n'était pas rétabli) ; avant lui, une espace était ajoutée (« SCI%20 Copropriétaire 1 »).
  it('reprise n° 2 du contrôle adverse (m-5) : suite écrite avec « %20 » — pseudonyme collé à l’octet, sans espace ajoutée, et rétabli', async () => {
    const { appels } = espionnerFetch()
    const envoyes: string[] = []
    const retablis: string[] = []
    for (const message of ['Relance vers Kervaliec%20Ondine%20P envoyée hier.', 'Relance SCI%20Ondine%20Kervaliec hier.']) {
      const { retablir } = await posterIA('agent', { agent: 'lea', message }, { confirmer: trancher('nom') })
      const envoye = String(appels.at(-1)?.corps.message)
      envoyes.push(envoye)
      retablis.push(retablir(envoye))
    }
    expect(envoyes).toEqual(['Relance vers Copropriétaire 1%20P envoyée hier.', 'Relance SCI%20Copropriétaire 1 hier.'])
    expect(retablis).toEqual(['Relance vers Ondine Kervaliec%20P envoyée hier.', 'Relance SCI%20Ondine Kervaliec hier.'])
  })

  // Reprise n° 3 du contrôle adverse (R1) : un mot collé était lu comme le premier nom de la base dont les mots le font,
  // même quand il n'en couvrait qu'une partie (« MARIETREMEUR » lu « Yves-Marie Trémeur », enregistrée avant « Marie
  // Trémeur ») : « C'est un nom » posait le pseudonyme d'une autre personne, et le rétablissement rendait son nom.
  it('reprise n° 3 du contrôle adverse (R1) : mot collé tranché « C’est un nom » — le nom fait exactement de ses morceaux ; aucun ou plusieurs : « A ou B » (C2)', async () => {
    const { appels } = espionnerFetch()
    const rendus: string[] = []
    for (const [noms, textes] of [
      [['Yves-Marie Trémeur', 'Marie Trémeur'], ['MARIETREMEUR', 'marietremeur.pdf', 'TREMEURMARIE', 'YVESMARIETREMEUR']],
      [['Jean-Pierre Morvan', 'Pierre Morvan'], ['PIERREMORVAN', 'MORVANPIERRE', 'JEANPIERREMORVAN']],
      [['Jean P. Duffour', 'Jean Duffour'], ['JEANDUFFOUR', 'JEANPDUFFOUR']],
      [['Marie-Anne Kervella', 'Anne-Marie Kervella'], ['MARIEKERVELLA', 'MARIEANNEKERVELLA']],
    ] as const) {
      await viderBaseEssai()
      for (const [i, nom] of noms.entries()) await coproprietaire(`cq${i}`, nom)
      oublierNomsConnus()
      for (const texte of textes) {
        const { retablir } = await posterIA('agent', { agent: 'lea', message: `Relance vers ${texte} envoyée hier.` }, { confirmer: trancher('nom') })
        rendus.push(`${texte} → ${retablir(String(appels.at(-1)?.corps.message))}`)
      }
    }
    expect(rendus).toEqual([
      'MARIETREMEUR → Relance vers Marie Trémeur envoyée hier.',
      'marietremeur.pdf → Relance vers Marie Trémeur.pdf envoyée hier.',
      'TREMEURMARIE → Relance vers Marie Trémeur envoyée hier.',
      'YVESMARIETREMEUR → Relance vers Yves-Marie Trémeur envoyée hier.',
      'PIERREMORVAN → Relance vers Pierre Morvan envoyée hier.',
      'MORVANPIERRE → Relance vers Pierre Morvan envoyée hier.',
      'JEANPIERREMORVAN → Relance vers Jean-Pierre Morvan envoyée hier.',
      'JEANDUFFOUR → Relance vers Jean Duffour envoyée hier.',
      'JEANPDUFFOUR → Relance vers Jean P. Duffour envoyée hier.',
      'MARIEKERVELLA → Relance vers Marie-Anne Kervella ou Anne-Marie Kervella envoyée hier.',
      'MARIEANNEKERVELLA → Relance vers Marie-Anne Kervella ou Anne-Marie Kervella envoyée hier.',
    ])
  })

  // Reprise n° 4 du contrôle adverse : la liste MENTIONS_SANS_NOM (R4) écartait ses mots des mots du nom quelle que soit
  // leur place dans la fiche. Portés comme nom de famille (« MME LOT ANNE SOPHIE », « Paul Mineur »), ils partaient à
  // côté du pseudonyme : « Virement reçu de Personne 1, épouse Lot. », « Copropriétaire 1 a appelé ; Mineur rappellera. ».
  it('reprise n° 4 du contrôle adverse : mention de fiche ou mot de métier porté comme nom de famille (« Lot », « Fond », « Junior », « Mineur », « Notaire ») — il ne part pas', async () => {
    const { appels } = espionnerFetch()
    const payeur = (nom: string) => () => poser('ecritures', { id: 'e9', journalId: 'j1', libelle: 'VIR', releve: { releveId: 'r1', payeur: nom, beneficiaire: null } })
    // Mentions de la liste, et mots de métier (« Notaire », « Architecte ») qu'une source « nom complet seulement » ne
    // comptait pas parmi les mots du nom.
    const MENTIONS = ['Lot', 'Bat', 'Escalier', 'Fond', 'Mineur', 'Majeur', 'Junior', 'Senior', 'Bailleur', 'Gauche', 'Notaire', 'Architecte', 'Garage']
    // Fiche, sa création, texte, nom de famille qui ne doit pas partir, réponses aux lignes d'un seul mot.
    const envois: ReadonlyArray<readonly [string, () => Promise<unknown>, string, string, readonly ChoixNom[]]> = [
      ...MENTIONS.flatMap((x) =>
        [`Virement reçu de Anne Sophie, épouse ${x}.`, `Virement reçu de Anne Sophie ce matin. ${x} a confirmé.`].map(
          (message) => [`MME ${x.toUpperCase()} ANNE SOPHIE`, payeur(`MME ${x.toUpperCase()} ANNE SOPHIE`), message, x, ['nom']] as const,
        ),
      ),
      ['M OU MME FOND JEAN PIERRE', payeur('M OU MME FOND JEAN PIERRE'), 'Jean Pierre a payé. Fond doit encore 300 €.', 'Fond', ['nom']],
      ['SILVA JUNIOR JOSE', payeur('SILVA JUNIOR JOSE'), 'Silva, Jose a payé. Voir avec Junior.', 'Junior', ['nom']],
      ['MME JARDIN ANNE SOPHIE', payeur('MME JARDIN ANNE SOPHIE'), 'Virement reçu de Anne Sophie, épouse Jardin.', 'Jardin', ['nom']],
      // Fiche de copropriétaire : la suite tranchée « C'est un nom », le nom de famille seul tranché « Mot ordinaire ».
      ...MENTIONS.map((x) => [`Paul ${x}`, () => coproprietaire('cp12', `Paul ${x}`), `${x.toUpperCase()}, Paul a appelé ; ${x} rappellera.`, x, ['nom', 'ordinaire']] as const),
    ]
    const partis: string[] = []
    const fenetres: string[] = []
    for (const [fiche, creer, message, nom, reponses] of envois) {
      await viderBaseEssai()
      await creer()
      oublierNomsConnus()
      const lisible = new RegExp(`(?<!\\p{L})${replier(nom)}(?!\\p{L})`, 'u')
      for (const reponse of reponses) {
        const confirmer = vi.fn<Confirmer>(async (doutes) => new Map(doutes.map(({ ecrit, nomSeulement }): [string, ChoixNom] => [ecrit, nomSeulement ? 'nom' : reponse])))
        const avant = appels.length
        await echec(posterIA('agent', { agent: 'lea', message }, { confirmer }))
        const parti = appels.length > avant ? String(appels.at(-1)?.corps.message) : ''
        if (lisible.test(replier(parti))) partis.push(`${fiche} (${reponse}) : ${message} → ${parti}`)
        // Source « nom complet seulement » : le nom de famille n'est pas une ligne de la fenêtre, le refus vient avant elle.
        if (!fiche.startsWith('Paul') && confirmer.mock.calls.length > 0) fenetres.push(`${fiche} : ${message}`)
      }
    }
    expect(partis).toEqual([])
    expect(fenetres).toEqual([])
  })

  // Reprise n° 4 du contrôle adverse : une suite étendue au prénom composé d'une autre fiche (« Martin, Anne » puis
  // « -Sophie ») était récrite selon le premier signalement de sa graphie (« Martin Anne ») : « C'est un nom » posait le
  // pseudonyme d'« Anne Martin », et la réponse rétablissait son nom au lieu de celui d'« Anne-Sophie Martin ». Étendue
  // au-delà d'une virgule (« Duffour, Jean, Paul »), elle avalait « Paul » sous le pseudonyme de « Jean Duffour ».
  it('reprise n° 4 du contrôle adverse : suite étendue au prénom composé d’une autre fiche — rétablie sous le nom écrit ; étendue au-delà d’une virgule — refus sans fenêtre', async () => {
    const { appels } = espionnerFetch()
    const rendus: string[] = []
    for (const [noms, textes] of [
      [['Anne Martin', 'Anne-Sophie Martin'], ['Martin, Anne-Sophie a appelé.', 'Martin, Anne Sophie a appelé.', 'MARTIN, Anne Sophie a appelé.', 'Martin (Anne Sophie) a appelé.']],
      [['Jean Duffour', 'Jean-Paul Duffour'], ['Duffour, Jean-Paul a appelé.', 'Duffour : Jean Paul a appelé.', 'Duffour, Jean, Paul ont appelé.']],
      [['Rose Petit', 'Rose-Marie Petit'], ['Petit, Rose Marie a appelé.']],
    ] as const) {
      await viderBaseEssai()
      for (const [i, nom] of noms.entries()) await coproprietaire(`cq${i}`, nom)
      oublierNomsConnus()
      for (const texte of textes) {
        const confirmer = trancher('nom')
        const issue = await posterIA('agent', { agent: 'lea', message: texte }, { confirmer }).then(
          ({ retablir }) => retablir(String(appels.at(-1)?.corps.message)),
          (err: unknown) => `${err instanceof ErreurPreparationLocale ? 'refusé' : String(err)}${confirmer.mock.calls.length > 0 ? ' après la fenêtre' : ''}`,
        )
        rendus.push(`${texte} → ${issue}`)
      }
    }
    expect(rendus).toEqual([
      'Martin, Anne-Sophie a appelé. → Anne-Sophie Martin a appelé.',
      'Martin, Anne Sophie a appelé. → Anne-Sophie Martin a appelé.',
      'MARTIN, Anne Sophie a appelé. → Anne-Sophie Martin a appelé.',
      'Martin (Anne Sophie) a appelé. → refusé',
      'Duffour, Jean-Paul a appelé. → Jean-Paul Duffour a appelé.',
      'Duffour : Jean Paul a appelé. → Jean-Paul Duffour a appelé.',
      'Duffour, Jean, Paul ont appelé. → refusé',
      'Petit, Rose Marie a appelé. → Rose-Marie Petit a appelé.',
    ])
  })

  // Reprise n° 4 du contrôle adverse : après « C'est un nom », le nom de famille neutre (« Lê », « Do », « Le Du »,
  // « Fils ») n'était cherché qu'à deux mots au plus du pseudonyme, dans la même phrase et sur la même ligne : écrit
  // plus loin, il partait en clair à côté du pseudonyme de la personne (« Copropriétaire 1 a appelé hier. Lê rappellera
  // demain. »). 3325928e2 refusait ces textes.
  it('reprise n° 4 du contrôle adverse : nom de famille neutre loin du pseudonyme, dans une autre phrase ou sur une autre ligne — il ne part pas', async () => {
    const { appels } = espionnerFetch()
    const payeur = (nom: string) => async () => {
      await poser('ecritures', { id: 'e9', journalId: 'j1', libelle: 'VIR', releve: { releveId: 'r1', payeur: nom, beneficiaire: null } })
    }
    const partis: string[] = []
    for (const [creer, secret, textes] of [
      [() => coproprietaire('cn1', 'Minh Lê'), /(?<!\p{L})L[êÊ](?!\p{L})/u, ['Minh a appelé hier. Lê rappellera demain.', 'Minh doit 300 € ; relancer Lê lundi.', 'Relancer Minh.\nLê a déjà payé le lot 3.', 'Prénom : Minh\nNom : Lê', 'Minh a signé pour la famille Lê.', 'Lê a appelé, c’est Minh qui paiera.']],
      [() => coproprietaire('cn2', 'Thi Do'), /(?<!\p{L})D[oO](?!\p{L})/u, ['Thi a appelé hier. Do rappellera demain.', 'Prénom : Thi\nNom : Do', 'Thi a signé pour la famille Do.']],
      [payeur('M LE DU YVES MARIE'), /(?<!\p{L})D[uU](?!\p{L})/u, ['Virement de Yves Marie et son épouse Le Du.', 'Yves Marie a payé pour la famille Le Du.', 'Payeur : Yves Marie\nNom : Le Du']],
      [() => coproprietaire('cn3', 'Ondine Fils'), /(?<!\p{L})F(?:ils|ILS)(?!\p{L})/u, ['FILS, Ondine a appelé. Fils doit 300 €.', 'Ondine a appelé hier. Mme Fils est d’accord.']],
      [() => coproprietaire('cn4', 'Rémi-Loïc Le'), /(?<!\p{L})L[eE](?!\p{L})/u, ['Rémi-Loïc a appelé hier. Le rappellera demain.', 'Prénom : Rémi-Loïc\nNom : Le']],
    ] as const) {
      await viderBaseEssai()
      await creer()
      oublierNomsConnus()
      for (const texte of textes) {
        const avant = appels.length
        await posterIA('agent', { agent: 'lea', message: texte }, { confirmer: trancher('nom') }).catch((err: unknown) => {
          if (!(err instanceof ErreurPreparationLocale)) throw err
        })
        const envoye = appels.length > avant ? String(appels.at(-1)?.corps.message) : ''
        // Le nom de famille tel qu'il est écrit (majuscule, accent) : l'article « le » du texte n'en est pas un.
        if (/(Personne|Copropriétaire) \d/.test(envoye) && secret.test(envoye)) partis.push(`${texte} → ${envoye}`)
      }
    }
    expect(partis).toEqual([])
  })

  // Reprise n° 4 du contrôle adverse : un nom gardé en mémoire au premier tour (« Petit » tranché « C'est un nom ») est
  // relu dans l'historique du second ; ses mots y sont cherchés partout (R3). Une autre graphie du même mot dans la
  // question (« pe&shy;tit », « peti&#116; », une clé d'objet, « On&shy;dine ») ouvrait une fenêtre dont les deux
  // réponses faisaient refuser l'envoi : « C'est un nom » ne peut la récrire à sa place, « Mot ordinaire » la laisse
  // lisible. La fenêtre ne s'ouvre plus : le refus est décidé avant, sans rien poster.
  it('reprise n° 4 du contrôle adverse : deux tours, nom gardé en mémoire — jamais une fenêtre dont toute réponse fait refuser l’envoi', async () => {
    const { appels } = espionnerFetch()
    const sansIssue: string[] = []
    for (const [nom, premier, second] of [
      ['Paul Petit', 'Petit a appelé.', { message: 'Le pe&shy;tit mur est à reprendre.' }],
      ['Paul Petit', 'Petit a appelé.', { message: 'Le peti&#116; mur est à reprendre.' }],
      ['Paul Petit', 'Petit a appelé.', { message: 'Voir les notes.', contexte: { notes: { 'le petit mur': 'à reprendre' } } }],
      ['Paul Charpentier', 'Charpentier a appelé.', { message: 'Le char&shy;pentier passe lundi.' }],
      ['Ondine Kervaliec', 'KERVALIEC, Ondine a appelé.', { message: 'On&shy;dine rappellera demain.' }],
    ] as const) {
      await viderBaseEssai()
      await coproprietaire('cm1', nom)
      oublierNomsConnus()
      const memoire = new Map<string, ChoixNom>()
      await posterIA('agent', { agent: 'lea', message: premier }, { confirmer: trancher('nom'), memoire })
      expect(memoire.size).toBe(1)
      const historique = [
        { role: 'user', content: premier },
        { role: 'assistant', content: 'Bien noté.' },
      ]
      const issues = []
      for (const choix of ['nom', 'ordinaire'] as const) {
        const confirmer = trancher(choix)
        const avant = appels.length
        const erreur = await echec(posterIA('agent', { agent: 'lea', ...second, historique }, { confirmer, memoire: new Map(memoire) }))
        if (erreur !== null && !(erreur instanceof ErreurPreparationLocale)) throw erreur
        issues.push({ fenetre: confirmer.mock.calls.length > 0, parti: appels.length > avant })
      }
      if (issues.some(({ fenetre }) => fenetre) && !issues.some(({ parti }) => parti)) sansIssue.push(`${premier} puis ${JSON.stringify(second)}`)
    }
    expect(sansIssue).toEqual([])
  })

  // Décision du 25/12/2026 : une ligne ne couvre jamais le mot d'une autre fiche écrit ailleurs. « Martin » de
  // « dossierMartin », « ReleveMartin.pdf » ou « &#77;artin » ne se lit nulle part comme un mot entier ; rattaché à la
  // ligne « Martineau », il partait en clair sans avoir été montré dès que cette ligne était tranchée « Mot ordinaire ».
  it('décision du 25/12/2026 : mot collé ou encodé d’une autre fiche (« Martineau », « dossierMartin ») — chaque mot signalé a sa ligne, et la réponse donnée à l’autre ligne ne le fait pas partir', async () => {
    const { appels } = espionnerFetch()
    const issues: Record<string, unknown> = {}
    const attendu: Record<string, unknown> = {}
    for (const [noms, message, montre, autre] of [
      [['Paul Martin', 'Luc Martineau'], 'Martineau a appelé pour le dossierMartin.', 'Martineau', 'Martin'],
      [['Paul Martin', 'Luc Martineau'], 'Martineau a appelé. Pièce jointe : ReleveMartin.pdf', 'Martineau', 'Martin'],
      [['Paul Martin', 'Luc Martineau'], 'Martineau a appelé au sujet de &#77;artin.', 'Martineau', 'Martin'],
      [['Yann Roux', 'Luc Rouxel'], 'Rouxel conteste. Pièce : courrierRoux.', 'Rouxel', 'Roux'],
      [['Paul Simon', 'Luc Simonet'], 'Simonet a écrit. Voir aussi le fichier impayesSimon.', 'Simonet', 'Simon'],
    ] as const) {
      await viderBaseEssai()
      for (const [i, nom] of noms.entries()) await coproprietaire(`cq${i}`, nom)
      oublierNomsConnus()
      let lignes: string[] = []
      const partis: string[] = []
      for (const reponses of [[[montre, 'ordinaire']], [[montre, 'ordinaire'], [autre, 'nom']], [[montre, 'ordinaire'], [autre, 'ordinaire']]] as const) {
        const confirmer = vi.fn<Confirmer>(async () => new Map<string, ChoixNom>(reponses))
        const avant = appels.length
        await echec(posterIA('agent', { agent: 'lea', message }, { confirmer }))
        lignes = confirmer.mock.calls[0]?.[0].map(({ ecrit }) => ecrit) ?? []
        partis.push(appels.length > avant ? String(appels.at(-1)?.corps.message) : 'refusé')
      }
      issues[message] = { lignes: lignes.sort(), partis }
      attendu[message] = { lignes: [autre, montre], partis: ['refusé', 'refusé', message] }
    }
    expect(issues).toEqual(attendu)
  })

  // Même règle pour la ligne d'un passage plus long (m-3) : « La Marche » (lu « Lamarche ») couvrait « Marche », y compris
  // celui de « dossierMarche », jamais montré, que « Mot ordinaire » laissait partir. Une ligne qui accepte « Mot
  // ordinaire » n'en couvre aucune autre ; et deux réponses qui se contredisent sur un même passage font refuser l'envoi
  // (« La Copropriétaire 1 » partait pour « La Marche » tranché ordinaire). 3325928e2 refusait ces textes.
  it('décision du 25/12/2026 : « La Marche » ne couvre pas « Marche » ; « La Marche » ordinaire et « Marche » nom — refus, jamais un passage tranché ordinaire récrit', async () => {
    await coproprietaire('cq1', 'Ondine Lamarche')
    await coproprietaire('cq2', 'Yves Marche')
    oublierNomsConnus()
    const { appels } = espionnerFetch()
    const envoi = async (corps: Record<string, unknown>, reponses: ReadonlyArray<readonly [string, ChoixNom]>, memoire?: Map<string, ChoixNom>) => {
      const confirmer = vi.fn<Confirmer>(async () => new Map(reponses))
      const avant = appels.length
      await echec(posterIA('agent', { agent: 'lea', ...corps }, { confirmer, memoire }))
      return { lignes: confirmer.mock.calls[0]?.[0].map(({ ecrit }) => ecrit) ?? [], parti: appels.length > avant ? String(appels.at(-1)?.corps.message) : 'refusé' }
    }
    const partis: string[] = []
    for (const corps of [
      { message: 'Rappeler La Marche pour le dossierMarche demain.' },
      { message: 'Rappeler La Marche au sujet de &#77;arche demain.' },
      { message: 'Rappeler La Marche au sujet de Mar&shy;che demain.' },
      { message: 'Rappeler La Marche demain.', contexte: { notes: ['voir courrierMarche'] } },
    ]) {
      expect(await envoi(corps, [['La Marche', 'ordinaire'], ['Marche', 'ordinaire']])).toEqual({ lignes: ['La Marche', 'Marche'], parti: corps.message })
      for (const reponses of [[['La Marche', 'ordinaire']], [['La Marche', 'ordinaire'], ['Marche', 'nom']]] as const) {
        const { parti } = await envoi(corps, reponses)
        if (parti !== 'refusé') partis.push(`${JSON.stringify(corps)} ${JSON.stringify(reponses)} → ${parti}`)
      }
    }
    expect(partis).toEqual([])
    // Rien d'écrit ailleurs : deux lignes aussi (affichage en double, accepté) ; « C'est un nom » sur la première suffit.
    const seule = { message: 'Rappeler La Marche demain.' }
    expect(await envoi(seule, [['La Marche', 'ordinaire'], ['Marche', 'ordinaire']])).toEqual({ lignes: ['La Marche', 'Marche'], parti: seule.message })
    expect((await envoi(seule, [['La Marche', 'nom'], ['Marche', 'nom']])).parti).toBe('Rappeler Copropriétaire 1 demain.')
    const deux = { message: 'Rappeler La Marche demain. Marche a appelé.' }
    // Dernière reprise du 25/12/2026, cas 2 : l'ordre inverse se contredit aussi au même endroit ; il partait, il est refusé.
    expect((await envoi(deux, [['La Marche', 'nom'], ['Marche', 'ordinaire']])).parti).toBe('refusé')
    expect((await envoi(deux, [['La Marche', 'ordinaire'], ['Marche', 'nom']])).parti).toBe('refusé')
    // « Marche » gardé « C'est un nom » plus tôt : « La Marche », jamais tranché, n'est pas récrit à sa place.
    expect(await envoi({ message: 'Rappeler La Marche demain.' }, [], new Map([['Marche', 'nom']]))).toEqual({ lignes: [], parti: 'refusé' })
  })

  // Décision du 25/12/2026 : « Majeur », « Mineur », « Fond » ou « Lot » portés comme nom de famille après un prénom
  // composé, ou après deux prénoms dont un inconnu de la liste, étaient pris pour une mention de la fiche : « C'est un
  // nom » sur « Jean-Louis » et « Mot ordinaire » sur « Majeur » laissaient partir le nom de famille à côté du
  // pseudonyme de la même personne. 3325928e2 refusait ces textes.
  it('décision du 25/12/2026 : mention de fiche portée comme nom de famille après un prénom composé ou deux prénoms (« Jean-Louis Majeur », « Gwendal Yann Lot ») — il ne part pas, quelle que soit la réponse', async () => {
    const { appels } = espionnerFetch()
    const fiche = (nom: string) => () => coproprietaire('cp13', nom)
    const identite = (prenom: string, nom: string) => async () => {
      await poser('identites', { id: 'i9', nature: 'physique', civilite: 'Madame', nom, prenom, telecoms: [], adresses: [], groupes: [], representants: [] })
      await poser('positions', { id: 'p9', identiteId: 'i9', lotId: 'l9' })
    }
    const partis: string[] = []
    let fenetres = 0
    for (const [creer, prenoms, nom] of [
      [fiche('Jean-Louis Majeur'), 'Jean-Louis', 'Majeur'],
      [fiche('Marie-Claire Mineur'), 'Marie-Claire', 'Mineur'],
      [fiche('Pierre-Antoine Fond'), 'Pierre-Antoine', 'Fond'],
      [fiche('Jean-Martin Mineur'), 'Jean-Martin', 'Mineur'],
      [fiche('Gwendal Yann Lot'), 'Gwendal Yann', 'Lot'],
      [fiche('Gwendal Soizic Lot 3'), 'Gwendal Soizic', 'Lot'],
      [fiche('PAUL THOMAS LOT'), 'Paul Thomas', 'Lot'],
      [fiche('Jean Louis majeur'), 'Jean Louis', 'Majeur'],
      [fiche('M. et Mme Jean-Louis Majeur'), 'Jean-Louis', 'Majeur'],
      [identite('Marie-Claire', 'Lot'), 'Marie-Claire', 'Lot'],
    ] as const) {
      await viderBaseEssai()
      await creer()
      oublierNomsConnus()
      const lisible = new RegExp(`(?<!\\p{L})${replier(nom)}(?!\\p{L})`, 'u')
      for (const message of [`${prenoms} a appelé hier. ${nom} doit 300 €.`, `${nom.toUpperCase()}, ${prenoms} a appelé ; ${nom} rappellera.`]) {
        for (const reponse of ['nom', 'ordinaire'] as const) {
          const confirmer = vi.fn<Confirmer>(async (doutes) => new Map(doutes.map(({ ecrit, nomSeulement }): [string, ChoixNom] => [ecrit, nomSeulement ? 'nom' : reponse])))
          const avant = appels.length
          await echec(posterIA('agent', { agent: 'lea', message }, { confirmer }))
          fenetres += confirmer.mock.calls.length
          const parti = appels.length > avant ? String(appels.at(-1)?.corps.message) : ''
          if (lisible.test(replier(parti))) partis.push(`${message} (${reponse}) → ${parti}`)
        }
      }
    }
    expect(partis).toEqual([])
    // Chaque texte pose bien la question : l'essai ne passe pas parce que rien n'est reconnu.
    expect(fenetres).toBe(40)
  })

  // Après un prénom composé, ou sans tiret devant « LOT », la mention de lot compte aussi comme un mot du nom ; « Mot
  // ordinaire » sur « lot » faisait refuser l'envoi, jusqu'à la relecture de la page de validation (25/12/2026).
  it('décision du 25/12/2026 : « Jean-Louis Martin - LOT 12 » et « Paul Legoff LOT 12 » : le mot « lot » tranché « Mot ordinaire » laisse partir l’envoi', async () => {
    await coproprietaire('cp14', 'Jean-Louis Martin - LOT 12')
    await coproprietaire('cp15', 'Paul Legoff LOT 12')
    await coproprietaire('cp16', 'Yann Kerbrat - LOT 12')
    oublierNomsConnus()
    const { appels } = espionnerFetch()
    const issues: string[] = []
    for (const qui of ['MARTIN, Jean-Louis', 'LEGOFF, Paul', 'KERBRAT, Yann']) {
      const confirmer = vi.fn<Confirmer>(async (doutes) => new Map(doutes.map(({ ecrit, nomSeulement }) => [ecrit, nomSeulement ? 'nom' : 'ordinaire'])))
      const avant = appels.length
      const erreur = await echec(posterIA('agent', { agent: 'lea', message: `${qui} a appelé pour le lot 12.` }, { confirmer }))
      issues.push(`${qui} : ${appels.length > avant ? String(appels.at(-1)?.corps.message) : erreur instanceof ErreurPreparationLocale ? 'refusé' : String(erreur)}`)
    }
    expect(issues).toEqual(['MARTIN, Jean-Louis', 'LEGOFF, Paul', 'KERBRAT, Yann'].map((qui) => `${qui} : Copropriétaire 1 a appelé pour le lot 12.`))
  })

  // Décision du 25/12/2026 : un passage signalé qui coupe une paire de signes (« Martin (Anne Sophie » de « Martin (Anne
  // Sophie) ») était récrit avec le signe ouvrant : « Copropriétaire 1) a appelé », rétabli
  // « Anne-Sophie Martin) a appelé ». Le refus vient avant la fenêtre ; un passage entre parenthèses part comme avant.
  it('décision du 25/12/2026 : passage qui coupe une parenthèse, un crochet, des chevrons ou des guillemets — refus avant la fenêtre ; entre parenthèses, il part', async () => {
    await coproprietaire('cp17', 'Anne-Sophie Martin')
    oublierNomsConnus()
    const { appels } = espionnerFetch()
    const issues: Record<string, string> = {}
    for (const message of [
      'Martin (Anne Sophie) a appelé.',
      'Anne (Martin) a appelé.',
      'Martin [Anne Sophie] a appelé.',
      'Martin « Anne Sophie » a appelé.',
      'Martin "Anne Sophie" a appelé.',
      'Martin <Anne Sophie> a appelé.',
      'Le dossier (Martin) Anne est clos.',
      'Voir Ker(valiec) demain.',
      'Appel reçu (Martin, Anne Sophie) hier.',
    ]) {
      const confirmer = trancher('nom')
      const avant = appels.length
      const erreur = await echec(posterIA('agent', { agent: 'lea', message }, { confirmer }))
      const issue = appels.length > avant ? String(appels.at(-1)?.corps.message) : erreur instanceof ErreurPreparationLocale ? 'refusé' : String(erreur)
      issues[message] = `${confirmer.mock.calls.length > 0 ? 'fenêtre, ' : ''}${issue}`
    }
    expect(issues).toEqual({
      'Martin (Anne Sophie) a appelé.': 'refusé',
      'Anne (Martin) a appelé.': 'refusé',
      'Martin [Anne Sophie] a appelé.': 'refusé',
      'Martin « Anne Sophie » a appelé.': 'refusé',
      'Martin "Anne Sophie" a appelé.': 'refusé',
      'Martin <Anne Sophie> a appelé.': 'refusé',
      'Le dossier (Martin) Anne est clos.': 'refusé',
      'Voir Ker(valiec) demain.': 'refusé',
      'Appel reçu (Martin, Anne Sophie) hier.': 'fenêtre, Appel reçu (Copropriétaire 1) hier.',
    })
  })

  // Même classe : « Maître », « Docteur » et « Veuve » sont des civilités, que le contrôle lit comme des mots neutres. Portés
  // comme nom de famille, ils partaient à côté du pseudonyme (« Copropriétaire 1 a appelé hier. Maître doit 300 €. »). De
  // même un nom de famille fait d'un mot neutre, suivi d'une mention (« Minh Lê - LOT 12 »). Ils ont maintenant leur ligne.
  it('décision du 25/12/2026 : civilité portée comme nom de famille (« Anne-Sophie Maître »), nom de famille neutre devant une mention (« Minh Lê - LOT 12 ») — tranché « C’est un nom », il part sous pseudonyme', async () => {
    const { appels } = espionnerFetch()
    const envoi = async (nom: string, message: string) => {
      await viderBaseEssai()
      await coproprietaire('cp18', nom)
      oublierNomsConnus()
      const avant = appels.length
      const erreur = await echec(posterIA('agent', { agent: 'lea', message }, { confirmer: trancher('nom') }))
      if (erreur !== null && !(erreur instanceof ErreurPreparationLocale)) throw erreur
      return appels.length > avant ? String(appels.at(-1)?.corps.message) : 'refusé'
    }
    for (const [nom, message, attendu] of [
      ['Anne-Sophie Maître', 'Anne-Sophie a appelé hier. Maître doit 300 €.', 'Copropriétaire 1 a appelé hier. Copropriétaire 1 doit 300 €.'],
      ['Anne-Sophie Maître', 'MAÎTRE, Anne-Sophie a appelé ; Maître rappellera.', 'Copropriétaire 1, Copropriétaire 1 a appelé ; Copropriétaire 1 rappellera.'],
      ['Paul Maitre', 'MAITRE, Paul a appelé ; Maitre rappellera.', 'Copropriétaire 1 a appelé ; Copropriétaire 1 rappellera.'],
      ['Gwendal Maitre', 'Gwendal a appelé hier. Maitre doit 300 €.', 'Copropriétaire 1 a appelé hier. Copropriétaire 1 doit 300 €.'],
      ['Paul Docteur', 'DOCTEUR, Paul a appelé ; Docteur rappellera.', 'Copropriétaire 1 a appelé ; Copropriétaire 1 rappellera.'],
      ['M. et Mme Marie-Claire Veuve', 'Marie-Claire a appelé hier. Veuve doit 300 €.', 'Copropriétaire 1 a appelé hier. Copropriétaire 1 doit 300 €.'],
      ['Minh Lê - LOT 12', 'Minh a appelé hier. Lê rappellera demain.', 'Copropriétaire 1 a appelé hier. Copropriétaire 1 rappellera demain.'],
      ['Awen Le Dû (locataire)', 'Awen a appelé hier. Le Dû rappellera demain.', 'Copropriétaire 1 a appelé hier. Copropriétaire 1 rappellera demain.'],
      ['Paul Fils - LOT 12', 'Paul a appelé hier. Fils doit 300 €.', 'Copropriétaire 1 a appelé hier. Copropriétaire 1 doit 300 €.'],
      ['Jean-Louis Fils - LOT 12', 'Jean-Louis a appelé hier. Fils doit 300 €.', 'Copropriétaire 1 a appelé hier. Copropriétaire 1 doit 300 €.'],
    ] as const) {
      expect(await envoi(nom, message)).toBe(attendu)
    }
    expect(await envoi('Maître Lesneven', 'Lesneven a écrit. Maître Kerbrat répondra.')).toBe('Copropriétaire 1 a écrit. Personne 1 répondra.')
    expect(await envoi('Minh Lê - LOT 12', 'Minh a appelé hier pour le devis.')).toBe('Copropriétaire 1 a appelé hier pour le devis.')
  })

  // Un nom de famille fait de mots neutres (« Lê », « Le Dû », « Fils », « Son ») restait lisible à côté du pseudonyme dès
  // que la fiche l'écrivait devant le prénom, avant une virgule, « et sa fille » ou une mention. Décision du 25/12/2026,
  // « demander au lieu de refuser » : lisible avec une majuscule ou un accent alors que sa fiche est désignée (choix de la
  // fenêtre ou de la discussion, remplacement d'office), il a sa ligne dans la fenêtre ; il ne fait plus refuser l'envoi.
  describe('nom de famille neutre lisible alors que sa fiche est désignée (décision du 25/12/2026)', () => {
    /** Envoi sur une base d'une seule fiche : « fenêtre, » si la question a été posée, puis le texte parti ou « refusé ». */
    const envoi = async (
      poserFiche: () => Promise<unknown>,
      message: string,
      choix: ChoixNom,
      { autres = {}, options = {} }: { autres?: Record<string, unknown>; options?: Parameters<typeof posterIA>[2] } = {},
    ) => {
      await viderBaseEssai()
      await poserFiche()
      oublierNomsConnus()
      const { appels, espion } = espionnerFetch()
      const confirmer = trancher(choix)
      const erreur = await echec(posterIA('agent', { agent: 'lea', message, ...autres }, { confirmer, ...options }))
      if (erreur !== null && !(erreur instanceof ErreurPreparationLocale)) throw erreur
      // C5 : un refus n'a rien posté.
      expect(espion).toHaveBeenCalledTimes(erreur === null ? 1 : 0)
      return `${confirmer.mock.calls.length > 0 ? 'fenêtre, ' : ''}${erreur === null ? String(appels[0].corps.message) : 'refusé'}`
    }
    const fiche = (nom: string) => () => coproprietaire('cn1', nom)

    it.each([
      ['Paul Lê et sa fille', 'Paul', 'Lê'],
      ['LÊ Minh', 'Minh', 'Lê'],
      ['LÊ, Minh', 'Minh', 'Lê'],
      ['Mme LÊ Minh', 'Minh', 'Lê'],
      ['Le Minh', 'Minh', 'Le'],
      ['Paul Fils ou sa fille', 'Paul', 'Fils'],
      ['LÊ Gwendal - LOT 12', 'Gwendal', 'Lê'],
      ['LE BIEN Gwendal (locataire)', 'Gwendal', 'Le Bien'],
      ['Gwendal Son (locataire)', 'Gwendal', 'Son'],
      ['Paul Son - LOT 12', 'Paul', 'Son'],
      ['Minh Lê et Thi Lê', 'Minh', 'Lê'],
      ['LE THI MINH', 'Minh', 'Le'],
      ['Paul Sa', 'Paul', 'Sa'],
      ['Mme Ou Gwendal', 'Gwendal', 'Ou'],
      ['SON Gwendal Anne', 'Gwendal', 'Son'],
      // Nom de famille de deux mots neutres écrit d'un seul mot.
      ['Awen Le Dû', 'Awen', 'LEDU'],
      ['Marie Le Dû et son épouse', 'Marie', 'Ledû'],
      ['Awen Le Bien', 'Awen', 'LEBIEN'],
      // « LE » se lit ici comme l'article d'un nom propre (« LE GOFF YANN ») ; « Lê » avec son accent n'est jamais l'article.
      ['LE THI ANNE', 'Thi', 'Lê'],
      // Nom de famille qui est aussi un titre, une forme juridique ou une mention.
      ['Paul Sas', 'Paul', 'Sas'],
      ['SAS Minh', 'Minh', 'Sas'],
      ['Sas, Paul', 'Paul', 'Sas'],
      ['MAÎTRE Paul', 'Paul', 'Maître'],
      ['Maître, Paul', 'Paul', 'Maître'],
      ['SUCCESSION PAUL - LOT 12', 'Paul', 'Succession'],
      ['Paul Frères et son épouse', 'Paul', 'Frères'],
      ['Paul Famille sous tutelle', 'Paul', 'Famille'],
      // « Le » suivi d'un mot-outil qui mène à une mention.
      ['Minh Le sous tutelle', 'Minh', 'Le'],
      ['Paul La en indivision', 'Paul', 'La'],
      ['Minh Le sans domicile', 'Minh', 'Le'],
      ['MINH LE SOUS TUTELLE', 'Minh', 'Le'],
      ['Minh Le chez sa fille', 'Minh', 'Le'],
      ['MINH OU SOUS TUTELLE', 'Minh', 'Ou'],
      ['Paul Sas par son avocat', 'Paul', 'Sas'],
      ['Minh Le-Kerbrat', 'Minh', 'Le'],
      // Deux prénoms que rien ne relie, puis une mention.
      ['Paul Marie Son locataire', 'Paul', 'Son'],
      ['Jean Pierre Sa usufruitier', 'Jean', 'Sa'],
      ['Gwendal Yann Son avocat', 'Gwendal', 'Son'],
      // « LE » devant un mot propre et un prénom courant : nom de famille ou article, rien ne tranche.
      ['LE THI ANNE', 'Thi', 'Le'],
      ['Do Thi Marie', 'Thi', 'Do'],
    ])('« %s », « %s » et « %s » tranchés « C’est un nom » : les deux partent sous pseudonyme ; « Mot ordinaire » laisse partir le texte tel quel', async (nom, prenom, famille) => {
      for (const message of [`${prenom} a appelé hier. ${famille} doit 300 €.`, `${famille} a appelé, c’est ${prenom} qui paiera.`, `Prénom : ${prenom}\nNom : ${famille}`]) {
        expect(await envoi(fiche(nom), message, 'nom')).toBe(`fenêtre, ${message.replace(prenom, 'Copropriétaire 1').replace(famille, 'Copropriétaire 1')}`)
        expect(await envoi(fiche(nom), message, 'ordinaire')).toBe(`fenêtre, ${message}`)
      }
      // Le prénom seul, sans le nom de famille : la question se pose et le texte part, pseudonyme posé.
      expect(await envoi(fiche(nom), `${prenom} a appelé hier pour le devis.`, 'nom')).toBe('fenêtre, Copropriétaire 1 a appelé hier pour le devis.')
    })

    it('fiche remplacée d’office, prestataire, identité, nom de l’écran, civilité : la question est posée ; sans fenêtre, le refus (S7)', async () => {
      const identite = () => poser('identites', { id: 'in1', nature: 'physique', civilite: 'Madame', nom: 'Lê', prenom: 'Gwendal', telecoms: [], adresses: [], groupes: [], representants: [] })
      const prestataire = () => poser('prestataires', { id: 'pn1', nom: 'Paul Fils', metier: 'Plombier', ville: 'Rocheville', siret: '' })
      expect(await envoi(fiche('LÊ Minh'), 'Lê Minh a appelé hier. Lê doit 300 €.', 'nom')).toBe('fenêtre, Copropriétaire 1 a appelé hier. Copropriétaire 1 doit 300 €.')
      expect(await envoi(fiche('LÊ Minh'), 'Lê Minh a appelé hier. Lê doit 300 €.', 'nom', { options: { confirmer: undefined } })).toBe('refusé')
      const contexte = { debiteurs: [{ coproprietaire: 'Paul Lê et sa fille' }], taches: [{ libelle: 'Rappeler Lê' }] }
      expect(await envoi(fiche('Paul Lê et sa fille'), 'Relance.', 'nom', { autres: { contexte } })).toBe('fenêtre, Relance.')
      expect(await envoi(fiche('Minh Lê'), 'Mme Lê a appelé hier. Lê doit 300 €.', 'nom')).toBe('fenêtre, Personne 1 a appelé hier. Copropriétaire 1 doit 300 €.')
      expect(await envoi(fiche('LE Paul Marie CHEZ SA FILLE'), 'Paul Marie a appelé hier. Le doit 300 €.', 'nom')).toBe('fenêtre, Copropriétaire 1 a appelé hier. Copropriétaire 1 doit 300 €.')
      expect(await envoi(identite, 'Gwendal a appelé hier. Lê doit 300 €.', 'nom')).toBe('fenêtre, Personne 1 a appelé hier. Personne 1 doit 300 €.')
      expect(await envoi(prestataire, 'Paul a appelé hier. Fils doit 300 €.', 'nom')).toBe('fenêtre, Prestataire 1 a appelé hier. Prestataire 1 doit 300 €.')
      const options = { nomsEcran: ['LÊ Minh'] }
      expect(await envoi(async () => undefined, 'Courriel de Lê Minh : Lê doit 300 €.', 'nom', { options })).toBe('fenêtre, Courriel de Personne 1 : Personne 1 doit 300 €.')
      // Un autre doute dans le même texte : la même fenêtre porte les deux.
      const deux = async () => {
        await coproprietaire('cn1', 'LÊ Minh')
        await coproprietaire('cn2', 'Rose Petit')
      }
      expect(await envoi(deux, 'Lê Minh a vu le petit mur. Lê doit 300 €.', 'ordinaire')).toBe('fenêtre, Copropriétaire 1 a vu le petit mur. Lê doit 300 €.')
      expect(await envoi(deux, 'Lê Minh a vu le petit mur.', 'ordinaire')).toBe('fenêtre, Copropriétaire 1 a vu le petit mur.')
    })

    it('« Minh » tranché « C’est un nom » plus tôt dans la discussion : « Lê doit 300 €. » pose la question, conversation jointe ou non', async () => {
      const memoire = new Map<string, ChoixNom>()
      expect(await envoi(fiche('LÊ Minh'), 'Minh a appelé hier.', 'nom', { options: { memoire } })).toBe('fenêtre, Copropriétaire 1 a appelé hier.')
      expect([...memoire]).toEqual([['Minh', 'nom']])
      const historique = [{ role: 'user', content: 'Minh a appelé hier.' }, { role: 'assistant', content: 'Bien noté.' }]
      for (const autres of [{ historique }, {}]) {
        expect(await envoi(fiche('LÊ Minh'), 'Lê doit 300 €.', 'nom', { autres, options: { memoire: new Map(memoire) } })).toBe('fenêtre, Copropriétaire 1 doit 300 €.')
        expect(await envoi(fiche('LÊ Minh'), 'Combien doit-il ?', 'nom', { autres, options: { memoire: new Map(memoire) } })).toBe('Combien doit-il ?')
      }
    })

    it('nom de famille qui est un mot propre : la majuscule de début de phrase part toujours', async () => {
      for (const [nom, cite, message] of [
        ['Pierre de Kerlan', 'Kerlan', 'Le lot 12 est vendu. De plus, la cave est louée.'],
        ['Yann Le Goff', 'Goff', 'Le lot 12 est vendu. La cave est louée.'],
        ['Gwendal Le Goff', 'Gwendal', 'Le lot 12 est vendu. La cave est louée.'],
        ['LANVAUX GWENDAL ET SA FILLE', 'Gwendal', 'Sa facture est payée. Et le lot 12 est vendu.'],
        ['Paul Martin et son épouse', 'Martin', 'Son avocat a écrit. Et le lot 12 est vendu.'],
        ['Succession Kerbrat', 'Kerbrat', 'La succession est ouverte. La société a répondu.'],
      ] as const) {
        expect(await envoi(fiche(nom), `${cite} a payé. ${message}`, 'nom')).toBe(`fenêtre, Copropriétaire 1 a payé. ${message}`)
        expect(await envoi(fiche(nom), `${nom} a payé. ${message}`, 'nom')).toBe(`Copropriétaire 1 a payé. ${message}`)
      }
      // Remplacées d'office : « Le Goff » sans prénom se lit comme un nom à particule, « sous tutelle » comme une mention.
      for (const nom of ['M. et Mme Le Goff', 'LE GOFF Gwendal', 'LE Goff Yann', 'LE GOFF YANN', 'Kerbrat Yann sous tutelle']) {
        expect(await envoi(fiche(nom), `Dossier ${nom}. Le lot 12 est vendu. Sous réserve du vote.`, 'nom')).toBe('Dossier Copropriétaire 1. Le lot 12 est vendu. Sous réserve du vote.')
      }
      // « LE GOFF YANN » a la forme de « LE THI ANNE » : « Goff » tranché « C'est un nom », « Le » a sa ligne (coût accepté).
      for (const nom of ['LE GOFF YANN', 'LE GOFF Yann']) {
        expect(await envoi(fiche(nom), 'Goff a payé. Le lot 12 est vendu.', 'nom')).toBe('fenêtre, Copropriétaire 1 a payé. Copropriétaire 1 lot 12 est vendu.')
        expect(await envoi(fiche(nom), 'Goff a payé pour le lot 12. La cave est louée.', 'nom')).toBe('fenêtre, Copropriétaire 1 a payé pour le lot 12. La cave est louée.')
      }
      // Nom de famille fait de mots neutres seulement : même « Le lot 12 » pose la question (coût accepté).
      expect(await envoi(fiche('Minh Le'), 'Minh Le a payé. Le lot 12 est vendu.', 'ordinaire')).toBe('fenêtre, Copropriétaire 1 a payé. Le lot 12 est vendu.')
      expect(await envoi(fiche('Minh Le'), 'Minh Le a payé pour le lot 12.', 'nom')).toBe('Copropriétaire 1 a payé pour le lot 12.')
    })

    // Contrôle du 25/12/2026 : le mot-outil d'une mention libre (« - EN VENTE ») ou d'une raison sociale (« Un Toit Pour
    // Tous ») passait pour un nom de famille : la fiche remplacée d'office, « En réponse… » faisait refuser l'envoi, sans
    // fenêtre ; ces textes partaient sur la version « bloquer si doute ».
    it('mot-outil d’une mention libre ou d’une raison sociale : fiche remplacée d’office, la phrase ordinaire part', async () => {
      const refuses: string[] = []
      for (const [nom, message] of [
        ['MARTIN PAUL - EN VENTE', 'En réponse à son courrier, le lot 12 est bien vendu.'],
        ['Martin Paul - Ne pas relancer', 'Ne pas envoyer la mise en demeure.'],
        ['Paul Martin - Sur cour', 'Sur le devis, la TVA manque.'],
        ['Paul Martin - Au 3e étage', 'Au cours de la visite, une fuite a été vue.'],
        ['MARTIN PAUL AU 3E', 'Au cours de la visite, une fuite a été vue.'],
        ['MARTIN PAUL - VENDU LE 12/03', 'Le lot 12 est à jour.'],
        ['Paul Martin (Par son avocat)', 'Par ailleurs, la cave est louée.'],
        ['MARTIN PAUL (POUR LE COMPTE DE MARIE PETIT)', 'Le lot 12 est vendu. Pour mémoire, la cave est louée.'],
        ['MARTIN PAUL ET/OU MARIE', 'Et le lot 12 ?'],
        ['MARTIN PAUL VEUF DE MARIE', 'De plus, la cave est louée.'],
        ['MARTIN PAUL ET SON COMPAGNON', 'Son avocat a écrit.'],
        ['Paul Martin & Sa compagne', 'Sa facture est payée.'],
        ['MARTIN PAUL ET SON FILS', 'Son avocat a écrit.'],
        ['MARTIN EN INDIVISION', 'En réponse à son courrier, le lot 12 est bien vendu.'],
        ['M. MARTIN - EN VENTE', 'En réponse à son courrier, le lot 12 est bien vendu.'],
        ['M. MARTIN EN VENTE', 'En réponse à son courrier, le lot 12 est bien vendu.'],
      ]) {
        const parti = await envoi(fiche(nom), `M. Martin a appelé. ${message}`, 'nom')
        if (parti !== `Copropriétaire 1 a appelé. ${message}`) refuses.push(`${nom} : ${parti}`)
      }
      for (const [nom, message] of [
        ['Kerbrat Tous Corps d’État', 'Tous les copropriétaires sont convoqués.'],
        ['Un Toit Pour Tous', 'Un acompte est demandé. Tous les lots sont concernés.'],
        ['Tout Faire Matériaux', 'Tout est payé.'],
        ['Au Bon Pain', 'Au cours de la visite, une fuite a été vue.'],
        ['Nos Artisans', 'Nos équipes passent mardi.'],
      ]) {
        const parti = await envoi(() => poser('prestataires', { id: 'pn1', nom, metier: 'Artisan', ville: 'Rocheville', siret: '' }), `${nom} a envoyé son devis. ${message}`, 'nom')
        if (parti !== `Prestataire 1 a envoyé son devis. ${message}`) refuses.push(`${nom} : ${parti}`)
      }
      expect(refuses).toEqual([])
      expect(await envoi(fiche('KONE SA'), 'KONE SA a appelé. Sa facture est payée.', 'nom')).toBe('Copropriétaire 1 a appelé. Sa facture est payée.')
    })

    it('contexte de l’agent : le débiteur « MARTIN PAUL - EN VENTE » et le statut « En gestion » d’un mandat laissent partir une question ordinaire', async () => {
      const mandat = { id: 'c1', nom: 'Le Clos des Vignes', code: 'CV', statut: 'En gestion', lots: 40, budget: 1, depense: 1, impayes: 1, fondsTravaux: 1, ordonnance: new Date(2026, 2, 12), echeance: new Date(2027, 2, 12), dureeMois: 12 }
      for (const nom of ['MARTIN PAUL - EN VENTE', 'Paul Martin (En vente)', 'MARTIN PAUL - EN LIQUIDATION', 'M. MARTIN - EN EHPAD']) {
        const contexte = construireContexteAgent({
          aujourdhui: '2026-06-04', mode: 'reel', coproprieteSelectionnee: 'Le Clos des Vignes', copros: [mandat] as never, lots: [{ id: 'l-cn1', coproprieteId: 'c1', numero: '12' }] as never,
          coproprietaires: [{ id: 'cn1', nom, lotId: 'l-cn1', solde: -300, statut: 'Relance' }] as never, prestataires: [], echeances: [], taches: [], notifications: [], contrats: [], impayes: [],
        })
        expect(JSON.stringify(contexte)).toContain('En gestion')
        expect(await envoi(fiche(nom), 'Combien de lots compte la résidence ?', 'nom', { autres: { contexte } })).toBe('Combien de lots compte la résidence ?')
      }
    })
  })

  // Décision du 25/12/2026, « demande dans la fenêtre au lieu de refuser » : le mot neutre resté lisible d'une fiche
  // désignée a sa ligne, dans la même fenêtre que les autres doutes ; « Le Goff » ne fait qu'une ligne.
  describe('demander au lieu de refuser (décision du 25/12/2026)', () => {
    /** Contexte de l'agent : ces fiches débitrices, mandat au statut « En gestion ». */
    const contexteDe = (noms: readonly string[]) =>
      construireContexteAgent({
        aujourdhui: '2026-06-04', mode: 'reel', coproprieteSelectionnee: 'Le Clos des Vignes',
        copros: [{ id: 'c1', nom: 'Le Clos des Vignes', code: 'CV', statut: 'En gestion', lots: 40, budget: 1, depense: 1, impayes: 1, fondsTravaux: 1, ordonnance: new Date(2026, 2, 12), echeance: new Date(2027, 2, 12), dureeMois: 12 }] as never,
        lots: noms.map((_nom, i) => ({ id: `l-cd${i}`, coproprieteId: 'c1', numero: String(12 + i) })) as never,
        coproprietaires: noms.map((nom, i) => ({ id: `cd${i}`, nom, lotId: `l-cd${i}`, solde: -300, statut: 'Relance' })) as never,
        prestataires: [], echeances: [], taches: [], notifications: [], contrats: [], impayes: [],
      })
    type Repondre = (ecrit: string) => ChoixNom | undefined
    /** Envoi sur une base de ces seules fiches : lignes de la fenêtre (null : pas ouverte), texte parti ou « refusé », texte rétabli. */
    const demander = async (noms: readonly string[], message: string, repondre: ChoixNom | Record<string, ChoixNom> | Repondre, { ctx = false, memoire, autres = {} }: { ctx?: boolean; memoire?: Map<string, ChoixNom>; autres?: Record<string, unknown> } = {}) => {
      await viderBaseEssai()
      for (const [i, nom] of noms.entries()) await coproprietaire(`cd${i}`, nom)
      oublierNomsConnus()
      const { appels, espion } = espionnerFetch()
      const choisir = (ecrit: string) => (typeof repondre === 'string' ? repondre : typeof repondre === 'function' ? repondre(ecrit) : repondre[ecrit])
      const confirmer = vi.fn<Confirmer>(async (doutes) => {
        expect(espion).not.toHaveBeenCalled()
        return new Map(doutes.flatMap(({ ecrit }): Array<[string, ChoixNom]> => [[ecrit, choisir(ecrit) ?? 'ordinaire']]))
      })
      const corps = { agent: 'lea', message, ...(ctx ? { contexte: contexteDe(noms) } : {}), ...autres }
      const issue = await posterIA('agent', corps, { confirmer, memoire }).catch((err: unknown) => err)
      if (issue instanceof Error && !(issue instanceof ErreurPreparationLocale)) throw issue
      const parti = issue instanceof Error ? 'refusé' : String(appels[0].corps.message)
      expect(espion).toHaveBeenCalledTimes(issue instanceof Error ? 0 : 1)
      // R2 : jamais deux fenêtres pour un envoi.
      expect(confirmer.mock.calls.length).toBeLessThanOrEqual(1)
      return { lignes: confirmer.mock.calls[0]?.[0].map(({ ecrit }) => ecrit) ?? null, parti, retabli: issue instanceof Error ? null : (issue as { retablir: (texte: string) => string }).retablir(parti) }
    }
    const DISCUSSION = [{ role: 'user', content: 'Quel est son solde ?' }, { role: 'assistant', content: 'Le solde est de 300 €.' }]

    it.each([
      ['LE GOFF YANN', true, 'Relancer Le Goff pour le solde.', { 'Le Goff': 'nom' }, 'Relancer Copropriétaire 1 pour le solde.'],
      ['LE GOFF YANN', true, 'Relancer Le Goff pour le solde.', { 'Le Goff': 'ordinaire' }, 'Relancer Le Goff pour le solde.'],
      ['DA SILVA CAROLINE', true, 'Relancer Da Silva pour le solde.', { 'Da Silva': 'nom' }, 'Relancer Copropriétaire 1 pour le solde.'],
      ['VAN DEN BERG JAN', true, 'Relancer Van den Berg pour le solde.', { 'Van den Berg': 'nom' }, 'Relancer Copropriétaire 1 pour le solde.'],
      ['Yann Le Goff', false, 'Relancer Le-Goff pour le solde.', { 'Le-Goff': 'nom' }, 'Relancer Copropriétaire 1 pour le solde.'],
      ['MARTIN PAUL - EN VENTE', true, 'Relancer Martin pour le solde.', { Martin: 'nom' }, 'Relancer Copropriétaire 1 pour le solde.'],
      ['LE GOFF YANN', false, 'Le Goff a payé. Le lot 12 est vendu.', { 'Le Goff': 'nom', Le: 'ordinaire' }, 'Copropriétaire 1 a payé. Le lot 12 est vendu.'],
      ['LÊ Minh', false, 'Minh a appelé hier. Lê doit 300 €.', { Minh: 'nom', Lê: 'nom' }, 'Copropriétaire 1 a appelé hier. Copropriétaire 1 doit 300 €.'],
      ['Paul Monsieur', false, 'Paul a appelé hier. Monsieur doit 300 €.', { Paul: 'nom', Monsieur: 'nom' }, 'Copropriétaire 1 a appelé hier. Copropriétaire 1 doit 300 €.'],
      // R3 : « Goff » seul ailleurs garde sa ligne ; en minuscules, sans indice, « goff » a la sienne comme avant.
      ['Yann Le Goff', false, 'Le Goff a payé. Goff rappellera.', { 'Le Goff': 'nom', Goff: 'nom' }, 'Copropriétaire 1 a payé. Copropriétaire 1 rappellera.'],
      ['Yann Le Goff', false, 'relancer le goff demain', { goff: 'nom' }, 'relancer le Copropriétaire 1 demain'],
      ['LE GOFF YANN', false, 'LE GOFF, Yann a appelé.', { 'LE GOFF, Yann': 'nom' }, 'Copropriétaire 1 a appelé.'],
      // R1 : le nom de famille d'une seconde personne ; « Lê » avec son accent, quand la fiche écrit « LE ».
      ['MARTIN PAUL & LE MINH', false, 'Martin a appelé. Le doit 300 €.', { Martin: 'nom', Le: 'nom' }, 'Copropriétaire 1 a appelé. Copropriétaire 1 doit 300 €.'],
      ['LE THI ANNE', true, 'Lê doit 300 €.', { Lê: 'nom' }, 'Copropriétaire 1 doit 300 €.'],
      // R4 : une graphie de R1 tranchée « C'est un nom » ne récrit pas le passage plus long tranché « Mot ordinaire » (S4).
      ['LE GOFF YANN', false, 'Yves a vu Le Goff. Le doit 300 €. Yann rappellera.', { 'Le Goff': 'ordinaire', Le: 'nom', Yann: 'ordinaire' }, 'Yves a vu Le Goff. Copropriétaire 1 doit 300 €. Yann rappellera.'],
    ] as ReadonlyArray<readonly [string, boolean, string, Record<string, ChoixNom>, string]>)('« %s » (contexte : %s), « %s », réponses %j', async (nom, ctx, message, reponses, attendu) => {
      const { lignes, parti, retabli } = await demander([nom], message, reponses, { ctx })
      expect({ lignes: lignes?.toSorted(), parti }).toEqual({ lignes: Object.keys(reponses).toSorted(), parti: attendu })
      if (Object.values(reponses).includes('nom')) expect(retabli).toContain(nom)
      else expect(retabli).toBe(message)
    })

    it('R1, R2 : « LÊ Minh » remplacée d’office, « Le solde… » dans la discussion — une fenêtre pour « Le » seul ; « Mot ordinaire » n’est plus redemandé', async () => {
      const memoire = new Map<string, ChoixNom>()
      const autres = { historique: DISCUSSION }
      expect(await demander(['LÊ Minh'], 'Et depuis ?', 'ordinaire', { ctx: true, memoire, autres })).toMatchObject({ lignes: ['Le'], parti: 'Et depuis ?' })
      expect([...memoire]).toEqual([['Le', 'ordinaire']])
      expect(await demander(['LÊ Minh'], 'Le lot 12 est vendu ?', 'nom', { ctx: true, memoire, autres })).toMatchObject({ lignes: null, parti: 'Le lot 12 est vendu ?' })
      // C1 : la réponse sur « Le » ne vaut pas pour « Lê ».
      expect(await demander(['LÊ Minh'], 'Lê a payé ?', 'nom', { ctx: true, memoire, autres })).toMatchObject({ lignes: ['Lê'], parti: 'Copropriétaire 1 a payé ?', retabli: 'LÊ Minh a payé ?' })
      expect(await demander(['LÊ Minh'], 'Relancer Lê.', 'ordinaire', { ctx: true, memoire, autres })).toMatchObject({ lignes: null, parti: 'Relancer Copropriétaire 1.' })
    })

    it('R1 : un mot neutre porté par plusieurs fiches part « A ou B » (C2), même si sa fiche est tranchée « Mot ordinaire » ; ses extraits sont ses autres endroits', async () => {
      const noms = ['LÊ Minh', 'Gwendal Lê']
      expect((await demander(noms, 'Minh a appelé hier. Lê doit 300 €.', 'nom')).parti).toBe('Copropriétaire 1 a appelé hier. Copropriétaire 1 ou Copropriétaire 2 doit 300 €.')
      expect((await demander(['LÊ Minh'], 'Minh a appelé hier. Lê doit 300 €.', { Lê: 'nom' })).parti).toBe('Minh a appelé hier. Copropriétaire 1 doit 300 €.')
      expect((await demander(['Yann Le Goff', 'Yves Legoff'], 'Le Goff a appelé.', 'nom')).parti).toBe('Copropriétaire 1 ou Copropriétaire 2 a appelé.')
      expect((await demander(['LE DÛ Minh', 'Awen Le Dû'], 'Le Dû a appelé.', 'nom')).parti).toBe('Copropriétaire 1 ou Copropriétaire 2 a appelé.')
      // La seconde fiche porte « Le » comme article de « Le Dû » : elle est rendue aussi.
      expect((await demander(['Mme Gwendal Le Dû née Kerbrat', 'Awen Le Dû'], 'Gwendal Le Dû a appelé. Le doit 300 €.', 'nom')).retabli).toBe('Mme Gwendal Le Dû née Kerbrat a appelé. Mme Gwendal Le Dû née Kerbrat ou Awen Le Dû doit 300 €.')
      await viderBaseEssai()
      await coproprietaire('cd0', 'LE GOFF YANN')
      oublierNomsConnus()
      const confirmer = trancher('nom')
      await posterIA('agent', { agent: 'lea', message: 'Le Goff a payé. Le lot 12 est vendu.' }, { confirmer })
      expect(confirmer.mock.calls[0][0]).toEqual([
        { ecrit: 'Le Goff', extraits: ['Le Goff a payé. Le lot'], autres: 0, origine: 'saisie', nomSeulement: false },
        { ecrit: 'Le', extraits: ['Le Goff a payé. Le lot 12 est vendu.'], autres: 0, origine: 'saisie', nomSeulement: false },
      ])
    })

    it('R4 : « Le » gardé « Mot ordinaire » ou « C’est un nom » d’un tour précédent ne contredit pas « Le Goff »', async () => {
      const message = 'Le Goff a payé. Le lot 12 est vendu.'
      const garde = (choix: ChoixNom) => new Map<string, ChoixNom>([['Le', choix]])
      expect(await demander(['LE GOFF YANN'], message, 'nom', { memoire: garde('ordinaire') })).toMatchObject({ lignes: ['Le Goff'], parti: 'Copropriétaire 1 a payé. Le lot 12 est vendu.' })
      expect(await demander(['LE GOFF YANN'], message, 'ordinaire', { memoire: garde('ordinaire') })).toMatchObject({ lignes: ['Le Goff'], parti: message })
      expect(await demander(['LE GOFF YANN'], message, 'ordinaire', { memoire: garde('nom') })).toMatchObject({ lignes: ['Le Goff'], parti: 'Le Goff a payé. Copropriétaire 1 lot 12 est vendu.' })
      // Un passage ordinaire d'une autre fiche couvre aussi le mot neutre : pas de ligne pour « La » de « La Marche ».
      expect(await demander(['LA Minh', 'Yves Lamarche'], 'Minh a vu La Marche.', { Minh: 'nom', 'La Marche': 'ordinaire' })).toMatchObject({ lignes: ['Minh', 'La Marche'], parti: 'Copropriétaire 1 a vu La Marche.' })
    })

    it('R5 : les mots-outils d’une mention détachée d’un nom complet ne donnent pas de ligne', async () => {
      const suite = 'En réponse à son courrier, le lot 12 est vendu. Par ailleurs, la cave est louée. Au cours de la visite, une fuite a été vue.'
      for (const nom of ['MARTIN PAUL - EN VENTE', 'M. MARTIN (EN VENTE)', 'Mme Martin - En vente', 'Paul Martin (Par son avocat)', 'MARTIN PAUL AU 3E']) {
        expect(await demander([nom], `Martin a appelé. ${suite}`, 'nom')).toMatchObject({ lignes: ['Martin'], parti: `Copropriétaire 1 a appelé. ${suite}` })
      }
    })

    it('R6 : « Monsieur », « Madame », « Née », « Est », « Plus », « Où » portés comme nom ont leur ligne ; la civilité de tête et les minuscules, non', async () => {
      for (const [nom, prenom, famille] of [['Minh Madame', 'Minh', 'Madame'], ['Gwendal Mademoiselle', 'Gwendal', 'Mademoiselle'], ['Paul Né', 'Paul', 'Né'], ['Minh Née', 'Minh', 'Née'], ['Mme Minh Monsieur', 'Minh', 'Monsieur']]) {
        expect(await demander([nom], `${prenom} a appelé hier. ${famille} doit 300 €.`, 'nom')).toMatchObject({ lignes: [prenom, famille], parti: 'Copropriétaire 1 a appelé hier. Copropriétaire 1 doit 300 €.' })
      }
      for (const nom of ['Monsieur Yann Kerbrat', 'MONSIEUR ET MADAME KERBRAT', 'M. Kerbrat']) {
        expect(await demander([nom], 'Kerbrat a écrit. Madame, Monsieur, voici le relevé.', 'nom')).toMatchObject({ lignes: ['Kerbrat'], parti: 'Copropriétaire 1 a écrit. Madame, Monsieur, voici le relevé.' })
      }
      expect(await demander(['Paul Monsieur'], 'Paul a appelé hier, ce monsieur est pressé.', 'nom')).toMatchObject({ lignes: ['Paul'] })
      for (const [nom, famille] of [['Minh Est', 'Est'], ['Minh Plus', 'Plus'], ['Minh Où', 'Où'], ['Mme OÙ Minh', 'Où']]) {
        await viderBaseEssai()
        await poser('prestataires', { id: 'pd1', nom, metier: 'Plombier', ville: 'Rocheville', siret: '' })
        oublierNomsConnus()
        const { appels } = espionnerFetch()
        const confirmer = trancher('nom')
        await posterIA('agent', { agent: 'lea', message: `Minh a appelé hier. ${famille} doit 300 €.` }, { confirmer })
        expect(confirmer.mock.calls[0][0].map(({ ecrit }) => ecrit)).toEqual(['Minh', famille])
        expect(appels[0].corps.message).toBe('Prestataire 1 a appelé hier. Prestataire 1 doit 300 €.')
      }
    })

    it('fiche dont le nom finit par une mention entre parenthèses : citée en entier, une ligne et un pseudonyme, à ce tour comme au suivant', async () => {
      for (const [nom, court] of [['KERBRAT YANN (usufruitier)', 'Kerbrat'], ['Paul Martin (locataire)', 'Martin']]) {
        const message = `Le solde de ${nom} est de 300 €.`
        expect(await demander([nom], message, 'nom')).toMatchObject({ lignes: [nom], parti: 'Le solde de Copropriétaire 1 est de 300 €.', retabli: message })
        const historique = [{ role: 'user', content: `Quel est le solde de ${court} ?` }, { role: 'assistant', content: message }]
        expect(await demander([nom], 'Et depuis ?', 'nom', { memoire: new Map([[court, 'nom']]), autres: { historique } })).toMatchObject({ lignes: [nom], parti: 'Et depuis ?' })
      }
    })

    it('fiche seulement remplacée d’office : la particule d’un nom propre n’a une ligne qu’avec une majuscule au milieu d’une phrase', async () => {
      expect(await demander(['LE GOFF YANN'], 'Le lot 12 est vendu. La cave est louée.', 'nom', { ctx: true })).toMatchObject({ lignes: null })
      expect(await demander(['LE Minh'], 'Relancer Le pour le solde. Le lot 12 est vendu.', { Le: 'ordinaire' }, { ctx: true })).toMatchObject({ lignes: ['Le'] })
    })

    // Reprise des contrôles : la clé « lot » du contexte se lisait comme le nom de famille d'une fiche « - LOT 7 » dès que
    // « Garnier, lot » avait sa ligne ; et cette ligne, qui n'admet que « C'est un nom », contredisait « lot » déjà tranché.
    it.each([
      ['GARNIER THIERRY - LOT 7', 'Garnier'],
      ['LE GOFF YANN - LOT 7', 'Le Goff'],
      ['Paul Martin (lot 7)', 'Martin'],
    ])('reprise des contrôles : discussion sur « %s », avec le contexte et la mémoire — le numéro de lot cité avec le nom ne fait pas refuser l’envoi', async (nom, court) => {
      const memoire = new Map<string, ChoixNom>()
      const tour = (message: string, reponses: Record<string, ChoixNom>, garde = memoire) => demander([nom], message, reponses, { ctx: true, memoire: garde })
      const relance = `Relancer ${court}, lot 7, pour le solde.`
      expect(await tour(`${court} a-t-il payé ?`, { [court]: 'nom' })).toMatchObject({ lignes: [court], parti: 'Copropriétaire 1 a-t-il payé ?' })
      expect(await tour(relance, { [`${court}, lot`]: 'nom' })).toMatchObject({ lignes: [`${court}, lot`], parti: 'Relancer Copropriétaire 1 7, pour le solde.' })
      expect(await tour('Qui a visité le lot 7 ?', { lot: 'ordinaire' })).toMatchObject({ lignes: ['lot'], parti: 'Qui a visité le lot 7 ?' })
      expect(await tour(relance, {})).toMatchObject({ lignes: null, parti: 'Relancer Copropriétaire 1, lot 7, pour le solde.', retabli: `Relancer ${nom}, lot 7, pour le solde.` })
      // « lot » seul déjà tranché : le nom a sa ligne, le mot ordinaire ne change pas (S4) ; tout « Mot ordinaire » est refusé (C3).
      const lot = () => new Map<string, ChoixNom>([['lot', 'ordinaire']])
      expect(await tour(relance, { [court]: 'nom' }, lot())).toMatchObject({ lignes: [court], parti: 'Relancer Copropriétaire 1, lot 7, pour le solde.' })
      expect(await tour(relance, { [court]: 'ordinaire' }, lot())).toMatchObject({ lignes: [court], parti: 'refusé' })
      expect(await tour(`Relancer ${court}, lot 7. Et le lot 7 ?`, { [`${court}, lot`]: 'nom', lot: 'ordinaire' }, new Map())).toMatchObject({ parti: 'Relancer Copropriétaire 1, lot 7. Et le lot 7 ?' })
    })

    // Dernier contrôle : « Garnier, lot » cité en premier, puis « lot » tranché « Mot ordinaire » : « Garnier », relu dans
    // l'historique et jamais tranché seul, faisait refuser chaque message suivant.
    it.each([
      ['GARNIER THIERRY - LOT 7', 'Garnier'],
      ['LE GOFF YANN - LOT 7', 'Le Goff'],
      ['Paul Martin (lot 7)', 'Martin'],
    ])('dernier contrôle : « %s » cité d’abord avec son lot, puis « lot » mot ordinaire — la discussion continue', async (nom, court) => {
      const relance = `Relancer ${court}, lot 7, pour le solde.`
      const historique = [{ role: 'user', content: relance }, { role: 'assistant', content: 'Bien noté.' }]
      for (const ctx of [true, false]) {
        const memoire = new Map<string, ChoixNom>()
        const tour = (message: string, autres: Record<string, unknown> = { historique }) => demander([nom], message, { [`${court}, lot`]: 'nom', lot: 'ordinaire', [court]: 'nom' }, { ctx, memoire, autres })
        expect(await tour(relance, {})).toMatchObject({ lignes: [`${court}, lot`], parti: 'Relancer Copropriétaire 1 7, pour le solde.' })
        expect(await tour('Qui a visité le lot 12 ?')).toMatchObject({ lignes: ['lot'], parti: 'Qui a visité le lot 12 ?' })
        expect(await tour('Et le lot 3 ?')).toMatchObject({ lignes: null, parti: 'Et le lot 3 ?' })
        // Le nom cité seul, hors de la suite, garde sa question : la réponse donnée pour la suite ne vaut que pour elle.
        expect(await tour(`${court} a-t-il payé ?`)).toMatchObject({ lignes: [court], parti: 'Copropriétaire 1 a-t-il payé ?' })
      }
    })

    // Relecture de la page de validation : le même mot est un nom, puis un adjectif. Les deux réponses justes faisaient
    // refuser l'envoi. En minuscules, « Mot ordinaire » est suivi ; avec une majuscule, le refus reste (M-A).
    it.each([
      ['Paul Blanc', 'Blanc a rappelé : peut-on repeindre le mur en blanc ?', { Blanc: 'nom', blanc: 'ordinaire' }, 'Copropriétaire 1 a rappelé : peut-on repeindre le mur en blanc ?'],
      ['Yann Kerbrat', 'Kerbrat a payé. KERBRAT est à jour.', { Kerbrat: 'nom', KERBRAT: 'ordinaire' }, 'refusé'],
      // Forme encodée : la ligne montrée s'y lit « petit », la réponse vaut pour elle.
      ['Rose Petit', 'Petit a payé. Le pe&shy;tit mur est abîmé.', { Petit: 'nom', petit: 'ordinaire' }, 'Copropriétaire 1 a payé. Le pe&shy;tit mur est abîmé.'],
    ] as ReadonlyArray<readonly [string, string, Record<string, ChoixNom>, string]>)('même mot, nom puis mot ordinaire en minuscules : « %s », « %s », réponses %j → « %s »', async (nom, message, reponses, attendu) => {
      for (const ctx of [true, false]) expect(await demander([nom], message, reponses, { ctx })).toMatchObject({ lignes: Object.keys(reponses), parti: attendu })
    })

    it('même mot, nom à un tour et mot ordinaire en minuscules à l’autre : la discussion continue dans les deux ordres', async () => {
      const [dette, mur] = ['Petit doit combien ?', 'Le petit mur est abîmé.']
      for (const [premier, second] of [[dette, mur], [mur, dette]]) {
        const memoire = new Map<string, ChoixNom>()
        const historique = [{ role: 'user', content: premier }, { role: 'assistant', content: 'Bien noté.' }]
        const tour = (message: string, autres = {}) => demander(['Rose Petit'], message, { Petit: 'nom', petit: 'ordinaire' }, { memoire, autres })
        const parti = (message: string) => (message === dette ? 'Copropriétaire 1 doit combien ?' : mur)
        expect(await tour(premier)).toMatchObject({ parti: parti(premier) })
        expect(await tour(second, { historique })).toMatchObject({ parti: parti(second) })
        expect(await tour('Et le petit local ?', { historique })).toMatchObject({ lignes: null, parti: 'Et le petit local ?' })
      }
    })

    // Le même mot sous une autre graphie, demandée pour la première fois : ce qui est déjà tranché « Mot ordinaire » avec
    // une majuscule ne fait pas refuser l'envoi avant la question.
    it.each([
      ['Rose Petit', ['Petit local à nettoyer.', 'Les petits murs aussi.'], [['Petit'], ['petits']]],
      ['Paul Blanc', ['Le mur blanc.', 'Blanc cassé pour le hall.', 'Les volets blancs aussi.'], [['blanc'], ['Blanc'], ['blancs']]],
    ] as ReadonlyArray<readonly [string, readonly string[], readonly string[][]]>)('« %s », le même mot ordinaire sous plusieurs graphies, un tour chacune : %j — une question par graphie, jamais un refus', async (nom, tours, lignes) => {
      const memoire = new Map<string, ChoixNom>()
      const historique: Array<{ role: string; content: string }> = []
      for (const [rang, message] of tours.entries()) {
        expect(await demander([nom], message, 'ordinaire', { memoire, autres: { historique: [...historique] } })).toMatchObject({ lignes: lignes[rang], parti: message })
        historique.push({ role: 'user', content: message }, { role: 'assistant', content: 'Bien noté.' })
      }
    })

    // Même relecture : un prénom courant ne fait pas ouvrir la fenêtre ; cité à côté du nom de famille tranché « C'est un
    // nom », il faisait refuser l'envoi après la seule réponse juste. Il a sa ligne, dans la même fenêtre.
    it.each([
      [['Pascal Durand'], 'Pascal a rappelé. Durand doit 300 €.', { Durand: 'nom', Pascal: 'nom' }, 'Copropriétaire 1 a rappelé. Copropriétaire 1 doit 300 €.'],
      [['Pascal Durand', 'Pascal Kerbrat'], 'Pascal a rappelé. Durand doit 300 €.', { Durand: 'nom', Pascal: 'nom' }, 'Copropriétaire 1 ou Copropriétaire 2 a rappelé. Copropriétaire 1 doit 300 €.'],
      [['Jean Durand'], 'Durand a trouvé un jean à la cave.', { Durand: 'nom', jean: 'ordinaire' }, 'Copropriétaire 1 a trouvé un jean à la cave.'],
      [['Pascal Durand'], 'Pascal a rappelé. Durand doit 300 €.', { Durand: 'ordinaire', Pascal: 'ordinaire' }, 'Pascal a rappelé. Durand doit 300 €.'],
      // M-A : avec une majuscule, « Mot ordinaire » à côté du nom remplacé reste refusé.
      [['Pascal Durand'], 'Pascal a rappelé. Durand doit 300 €.', { Durand: 'nom', Pascal: 'ordinaire' }, 'refusé'],
    ] as ReadonlyArray<readonly [readonly string[], string, Record<string, ChoixNom>, string]>)('prénom courant et nom de famille cités séparément : %j, « %s », réponses %j → « %s »', async (noms, message, reponses, attendu) => {
      for (const ctx of [true, false]) expect(await demander(noms, message, reponses, { ctx })).toMatchObject({ lignes: Object.keys(reponses), parti: attendu })
    })

    it('prénom courant cité seul à un tour, nom de famille au suivant : la discussion continue, sans seconde question', async () => {
      const memoire = new Map<string, ChoixNom>()
      const historique: Array<{ role: string; content: string }> = []
      const tour = async (message: string) => {
        const issue = await demander(['Pascal Durand'], message, 'nom', { memoire, autres: { historique: [...historique] } })
        historique.push({ role: 'user', content: message }, { role: 'assistant', content: 'Bien noté.' })
        return issue
      }
      expect(await tour('Pascal a rappelé.')).toMatchObject({ lignes: null, parti: 'Pascal a rappelé.' })
      expect(await tour('Durand doit combien ?')).toMatchObject({ lignes: ['Durand', 'Pascal'], parti: 'Copropriétaire 1 doit combien ?' })
      expect(await tour('Et Pascal ?')).toMatchObject({ lignes: null, parti: 'Et Copropriétaire 1 ?' })
      // Nom de famille gardé d'un tour précédent, prénom jamais demandé : une ligne, pas un refus.
      expect(await demander(['Pascal Durand'], 'Durand a payé, Pascal aussi.', 'nom', { memoire: new Map([['Durand', 'nom']]) })).toMatchObject({ lignes: ['Pascal'], parti: 'Copropriétaire 1 a payé, Copropriétaire 1 aussi.' })
    })

    // Contrôle du 25/12/2026 : « Paul », qui n'ouvre pas la fenêtre seul, tranché « C'est un nom » à côté de « blanc » ordinaire,
    // partait en clair sous une forme qui ne se récrit pas (C5).
    it.each([
      ['Repeindre le mur en blanc. Voir dossierPaul.pdf.', { blanc: 'ordinaire', Paul: 'nom' }, 'refusé'],
      ['Le mur blanc est sale. Pa&shy;ul confirme.', { blanc: 'ordinaire', Paul: 'nom' }, 'refusé'],
      ['Repeindre le mur en blanc. Voir dossierPaul.pdf.', { blanc: 'ordinaire', Paul: 'ordinaire' }, 'Repeindre le mur en blanc. Voir dossierPaul.pdf.'],
      ['Blanc cassé pour le hall. Paul confirme.', { Blanc: 'ordinaire', Paul: 'nom' }, 'Blanc cassé pour le hall. Copropriétaire 1 confirme.'],
    ] as ReadonlyArray<readonly [string, Record<string, ChoixNom>, string]>)('prénom courant tranché « C’est un nom », nom de famille ordinaire : « %s », réponses %j → « %s »', async (message, reponses, attendu) => {
      for (const ctx of [true, false]) expect(await demander(['Paul Blanc'], message, reponses, { ctx })).toMatchObject({ lignes: Object.keys(reponses), parti: attendu })
    })

    it('prénom courant gardé « C’est un nom » : une autre graphie a sa ligne au tour suivant, une forme collée fait refuser l’envoi', async () => {
      const memoire = new Map<string, ChoixNom>([['blanc', 'ordinaire'], ['Paul', 'nom']])
      const historique = [{ role: 'user', content: 'Le mur blanc est sale. Demander l’avis de Paul.' }, { role: 'assistant', content: 'Bien noté.' }]
      expect(await demander(['Paul Blanc'], 'Paul a répondu. PAUL est d’accord.', 'nom', { memoire: new Map(memoire), autres: { historique } }))
        .toMatchObject({ lignes: ['PAUL'], parti: 'Copropriétaire 1 a répondu. Copropriétaire 1 est d’accord.' })
      expect(await demander(['Paul Blanc'], 'Voir dossierPaul.pdf.', 'nom', { memoire: new Map(memoire), autres: { historique } })).toMatchObject({ lignes: null, parti: 'refusé' })
    })

    // Une suite (« KERBRAT, Yann ») ne retient que les mots de son propre nom : « Pascal », d'une autre fiche, a sa ligne.
    it('prénom courant et nom de famille, une autre personne citée « NOM, Prénom » dans l’envoi ou plus tôt : la question est posée', async () => {
      const noms = ['Pascal Durand', 'Yann Kerbrat']
      const message = 'Pascal a rappelé. Durand doit 300 €. Relancer KERBRAT, Yann.'
      expect(await demander(noms, message, 'nom')).toMatchObject({ lignes: ['Durand', 'KERBRAT, Yann', 'Pascal'], parti: 'Copropriétaire 1 a rappelé. Copropriétaire 1 doit 300 €. Relancer Copropriétaire 2.' })
      const memoire = new Map<string, ChoixNom>([['KERBRAT, Yann', 'nom'], ['Durand', 'nom']])
      const historique = [{ role: 'user', content: 'Relancer KERBRAT, Yann.' }, { role: 'user', content: 'Durand doit combien ?' }]
      expect(await demander(noms, 'Pascal a rappelé.', 'nom', { memoire, autres: { historique } })).toMatchObject({ lignes: ['Pascal'], parti: expect.stringMatching(/^Copropriétaire \d a rappelé\.$/) })
    })

    it('la même personne citée « NOM, Prénom » plus tôt : son prénom devant un autre nom fait refuser l’envoi, sans fenêtre', async () => {
      const historique = [{ role: 'user', content: 'Relance DUFFOUR, Jean.' }, { role: 'assistant', content: 'Bien noté.' }]
      expect(await demander(['Jean Duffour'], 'Jean Moulin a appelé', 'nom', { memoire: new Map([['DUFFOUR, Jean', 'nom']]), autres: { historique } })).toMatchObject({ lignes: null, parti: 'refusé' })
    })

    it('mot gardé « C’est un nom » qui n’est écrit que dans un nom de copropriété : ce nom ne change pas', async () => {
      await viderBaseEssai()
      await coproprietaire('cd0', 'Yves Moulin')
      await poser('coproprietes', { id: 'co-moulin', code: 'JM', nom: 'Résidence Jean Moulin', adresse: '', nbLots: 40 })
      oublierNomsConnus()
      const { appels } = espionnerFetch()
      const memoire = new Map<string, ChoixNom>([['Moulin', 'nom']])
      const message = 'La copropriété Jean Moulin est en travaux.'
      await posterIA('agent', { agent: 'lea', message }, { confirmer: trancher('nom'), memoire })
      await posterIA('agent', { agent: 'lea', message: 'Moulin a rappelé.' }, { confirmer: trancher('nom'), memoire })
      expect(appels.map(({ corps }) => corps.message)).toEqual([message, 'Copropriétaire 1 a rappelé.'])
    })

    it('mot collé dans un nom de fichier : une seule fois dans les extraits, avec la phrase autour', async () => {
      const extraits = async (nom: string, message: string) => {
        await viderBaseEssai()
        await coproprietaire('cd0', nom)
        oublierNomsConnus()
        espionnerFetch()
        const confirmer = trancher('ordinaire')
        await posterIA('agent', { agent: 'lea', message }, { confirmer }).catch(() => null)
        return confirmer.mock.calls[0][0].map((doute) => [doute.ecrit, doute.extraits])
      }
      const fichier = 'Pièce dossierDurand.pdf jointe au courrier.'
      expect(await extraits('Pascal Durand', fichier)).toEqual([['Durand', [fichier]]])
      const prenom = 'Durand a payé : dossierPascal.pdf'
      expect(await extraits('Pascal Durand', prenom)).toEqual([['Durand', [prenom]], ['Pascal', [prenom]]])
      // Pas l'endroit d'un autre mot qui commence pareil.
      expect(await extraits('Paul Blanc', 'Paulette trouve le mur blanc trop sale. Voir aussi dossierPaul.pdf en pièce jointe.')).toContainEqual(['Paul', ['trop sale. Voir aussi dossierPaul.pdf en pièce jointe.']])
    })

    it('sans fenêtre, le refus cite le mot qui bloque, à son endroit, pas celui qui n’aurait eu qu’une ligne', async () => {
      await viderBaseEssai()
      await coproprietaire('cd0', 'Pascal Durand')
      oublierNomsConnus()
      espionnerFetch()
      const erreur = (await echec(posterIA('agent', { agent: 'lea', message: 'Pascal a rappelé ?', historique: [{ role: 'user', content: 'Durand doit 300 €.' }] }))) as ErreurPreparationLocale
      expect([erreur.origine, erreur.motsEnCause]).toEqual(['conversation', ['Durand']])
    })

    // Dernière relecture (26/12/2026) : la ligne d'un mot écrit en morceaux était montrée, puis sa réponse ignorée.
    it.each(['Ro-se', 'R-o-s-e', 'RO-SE', 'Ro/se', 'Ro_se', 'Ro%20se'])('prénom courant écrit en morceaux, « %s », tranché « C’est un nom » : il ne part plus tel quel, ni au tour suivant', async (ecrit) => {
      const memoire = new Map<string, ChoixNom>()
      const message = `${ecrit} a rappelé pour le petit mur.`
      expect(await demander(['Rose Petit'], message, { petit: 'ordinaire', [ecrit]: 'nom' }, { memoire })).toMatchObject({ parti: 'Copropriétaire 1 a rappelé pour le petit mur.', retabli: 'Rose Petit a rappelé pour le petit mur.' })
      const historique = [{ role: 'user', content: message }]
      expect(await demander(['Rose Petit'], `${ecrit} doit 300 €.`, 'nom', { memoire, autres: { historique } })).toMatchObject({ lignes: null, parti: 'Copropriétaire 1 doit 300 €.' })
    })

    it.each([
      [['Rose Petit'], 'Ro&shy;se a rappelé pour le petit mur.', ['petit']],
      [['Paul Fils - LOT 12'], 'Le dossier de Paul. dossierFils.pdf a rappelé.', ['Paul']],
      [['Paul Fils - LOT 12'], 'Le dossier de Paul. F&shy;ils a rappelé.', ['Paul']],
      [['Paul Fils - LOT 12'], 'Le dossier de Paul. F&#105;ls a rappelé.', ['Paul']],
    ] as ReadonlyArray<readonly [readonly string[], string, readonly string[]]>)('%j, « %s » : mot encodé ou collé tranché « C’est un nom », l’envoi est refusé', async (noms, message, ordinaires) => {
      const { lignes, parti } = await demander(noms, message, (ecrit) => (ordinaires.includes(ecrit) ? 'ordinaire' : 'nom'))
      expect(lignes?.length).toBeGreaterThan(1)
      expect(parti).toBe('refusé')
    })

    it.each([
      ['M. et Mme Pascal Durand', 'Prévenir Durand et le conseil.', { Durand: 'nom' }, 'Prévenir Copropriétaire 1 et le conseil.'],
      ['M. et Mme Pascal Durand', 'Pascal a rappelé. Prévenir Durand et le conseil.', { Durand: 'nom', Pascal: 'nom' }, 'Copropriétaire 1 a rappelé. Prévenir Copropriétaire 1 et le conseil.'],
      ['M. ou Mme Pascal Durand', 'Prévenir Durand ou le conseil.', { Durand: 'nom' }, 'Prévenir Copropriétaire 1 ou le conseil.'],
      ['M. & Mme DURAND Pascal', 'Prévenir Durand et le conseil.', { Durand: 'nom' }, 'Prévenir Copropriétaire 1 et le conseil.'],
      ['M. Durand et son épouse', 'Prévenir Durand et le conseil.', { Durand: 'nom' }, 'Prévenir Copropriétaire 1 et le conseil.'],
      ['Mme et M. Jean Petit', 'Le petit et le grand hall sont sales.', { petit: 'ordinaire' }, 'Le petit et le grand hall sont sales.'],
      ['M. et Mme Paul Blanc', 'Peindre le mur en blanc et gris, Paul est d’accord.', { blanc: 'ordinaire', Paul: 'nom' }, 'Peindre le mur en blanc et gris, Copropriétaire 1 est d’accord.'],
      // « Ou » reste un nom de famille derrière une seule civilité.
      ['M. Ou Pascal', 'Ou Pascal a rappelé.', { 'Ou Pascal': 'nom' }, 'Copropriétaire 1 a rappelé.'],
    ] as ReadonlyArray<readonly [string, string, Record<string, ChoixNom>, string]>)('« et », « ou » de la civilité d’un couple ne sont pas un nom : « %s », « %s »', async (nom, message, reponses, attendu) => {
      const { lignes, parti } = await demander([nom], message, reponses)
      expect({ lignes: lignes?.toSorted(), parti }).toEqual({ lignes: Object.keys(reponses).toSorted(), parti: attendu })
    })

    // Relecture du 26/12/2026 : sans prénom, « Le Dû » de « M. et Mme Le Dû » partait sans question, collé ou coupé.
    it.each(['M. et Mme Le Dû', 'Mme et M. Le Dû', 'M. & Mme Le Dû', 'MR ET MME LE DÛ', 'M. Le Dû', 'Consorts Le Dû', 'M. et Mme Awen Le Dû', 'M. & Mme Awen Le Dû', 'Awen Le Dû - LOT 12', 'Awen Le Dû et son épouse', 'Awen Le Dû (locataire)'])(
      'nom de famille fait de mots courants, fiche « %s » : jamais envoyé sans question',
      async (nom) => {
        for (const message of ['Relancer Le Dû pour le solde.', 'Relancer Le\nDû pour le solde.', 'Le&nbsp;Dû a rappelé.', 'Voir la pièce LeDû.pdf.']) {
          const { parti } = await demander([nom], message, 'nom')
          expect(parti, message).not.toMatch(/D[ûu](?!\p{L})/u)
        }
      },
    )

    // Relecture du 26/12/2026 (a70099695) : la première suite de petits mots de la fiche cachait les autres (« de la »,
    // puis « Le Dû »), et une mention passait pour un nom de famille.
    it.each([
      ['Indivision de la famille Le Dû', 'Le Dû'],
      ['Mme Marie Le Bien née Le Dû', 'Le Dû'],
      ['Mme Marie Le Bien née Le Dû', 'Le Bien'],
      ['M. Le Dû et Mme Le Bien', 'Le Bien'],
      ['Paul Le Dû et Linh Le Van', 'Le Van'],
      ['Mme KERBRAT Anne représentée par son fils Awen Le Dû', 'Le Dû'],
      ['Gérante de la boutique Awen Le Dû', 'Le Dû'],
      ['Succession de LE DÛ Paul', 'Le Dû'],
      ['Héritiers de LE DÛ Paul', 'Le Dû'],
      ['Indivision de la famille LE DÛ Paul', 'Le Dû'],
      ['LOT 12 - LE DÛ Paul', 'Le Dû'],
      ['Awen Le Dû par son fils', 'Le Dû'],
      ['Paul Le Dû héritier de la succession', 'Le Dû'],
      ['Awen Le Dû, son fils', 'Le Dû'],
      ['AWEN LE DÛ EN VENTE', 'Le Dû'],
      ['M. Kerbrat Yann / Mme Le Dû Marie', 'Le Dû'],
      // Un nom qui commence par un mot courant n'est pas une mention.
      ['M. Son Le - LOT 3', 'Son Le'],
      ['Tu Le Van - LOT 12', 'Tu Le'],
      ['Mme Ma Le (locataire)', 'Ma Le'],
      ['Awen Le Dû c/o sa fille', 'Le Dû'],
      ['Awen Le Dû chez sa fille', 'Le Dû'],
      ['Awen Le Van ne paie pas', 'Le Van'],
      ['Paul De Vos', 'De Vos'],
      ['Linh Do Que', 'Do Que'],
      ['Héritiers de Van Est', 'Van Est'],
      ['Marie Le Sans pour le lot 12', 'Le Sans'],
      ['Jean-Louis TU VAN EN VENTE', 'Tu Van'],
      ['Maria De La O', 'De La'],
      // Plusieurs personnes dans la même fiche, séparées par une civilité, une virgule, une barre ou un tiret.
      ['Mme Kerbrat Anne / M. Le Dû Paul', 'Le Dû'],
      ['Mme Kerbrat Anne M. Le Dû Paul', 'Le Dû'],
      ['KERBRAT Yann - LE DÛ Marie', 'Le Dû'],
      ['Paul Le Dû, Anne Le Bien, Linh Le Van', 'Le Bien'],
      ['Paul Le Dû pas à jour', 'Le Dû'],
      ['Paul Le Dû rez-de-chaussée', 'Le Dû'],
      ['Mme Le Dû de La Tour', 'Le Dû'],
      // Nom d'usage double.
      ['Paul Le Dû-Kerbrat', 'Le Dû'],
      ['Kerbrat-Le Dû Anne', 'Le Dû'],
      ['Paul Le Dû-Saint-Martin', 'Le Dû'],
      ['Anne Le Dû--Kerbrat', 'Le Dû'],
      ['Kerbrat-Martin-Le Dû Paul', 'Le Dû'],
    ])('fiche « %s » : « %s » n’est jamais envoyé sans question', async (nom, cite) => {
      for (const ecrit of [cite, cite.replace(' ', '')]) {
        const message = `Relancer pour la pièce ${ecrit}.pdf.`
        const { lignes, parti } = await demander([nom], message, 'nom')
        expect({ lignes, parti }).toEqual({ lignes: [ecrit], parti: message.replace(ecrit, 'Copropriétaire 1') })
      }
    })

    it.each([
      ['Indivision de la famille Kerbrat', 'RÉFECTION DE LA TOITURE : prépare un courrier.'],
      ['Mme Kerbrat, gérante de la boutique', 'Le courrier de La Poste est revenu.'],
      ['Paul Kerbrat gérant de la société', 'ENTRETIEN DE LA TOITURE'],
      ['Paul Kerbrat représenté par la société', 'TRAVAUX PAR LA COPROPRIÉTÉ'],
      ['Paul Kerbrat héritier de la succession', 'ENTRETIEN DE LA TOITURE'],
      ['Kerbrat Anne (de la 2e tranche)', 'ENTRETIEN DE LA TOITURE'],
      ['M. Kerbrat (tout le 3e étage)', 'TOUT LE BÂTIMENT EST CONCERNÉ'],
      ['Paul Kerbrat - plus de 3 mois de retard', 'PLUS DE DÉTAILS DEMAIN'],
      ['Mme Kerbrat, au moins 2 lots', 'AU MOINS TROIS DEVIS'],
      ['Paul Le Dû usufruitier pour le tout', 'DEVIS POUR LE PORTAIL'],
      ['Awen Le Dû - lots 12 et 13 en plus', 'TRAVAUX EN PLUS'],
      ['Paul Kerbrat et Anne Kerbrat tous les 2', 'TOUS LES LOTS'],
      ['Mme Kerbrat sous la tutelle de son fils', 'FUITE SOUS LA TOITURE'],
      ['Awen Le Van sous la tutelle de son fils', 'FUITE SOUS LA TOITURE'],
      ['Awen Le Dû sous tutelle', 'Nettoyage du Sous-Sol à prévoir.'],
      ['Mme Anne Kerbrat pour le lot 12', 'DEVIS POUR LE HALL'],
      ['MME KERBRAT ANNE PAR SON FILS', 'TRAVAUX PAR SON PLOMBIER'],
      ['Commune de Saint-Jean-de-la-Ruelle', 'RÉFECTION DE LA TOITURE'],
      ['Commune de Saint-Jean-de-la-Ruelle', 'Avis de passage de La Poste du 12 mars.'],
    ])('mention de la fiche « %s » : « %s » part tel quel, sans question', async (nom, message) => {
      expect(await demander([nom], message, 'nom')).toEqual({ lignes: null, parti: message, retabli: message })
    })

    // Relecture du 26/12/2026 (335f56b25) : « DU SOUS », « UN DES » n'avaient que « C'est un nom », le texte était récrit.
    it.each([
      ['KERBRAT ANNE (LOCAL DU SOUS-SOL)', 'TRAVAUX DU SOUS-SOL'],
      ['Kerbrat Anne - voir le sous-locataire', 'LE SOUS-SOL EST INONDÉ'],
      ['Kerbrat Anne (l’un des héritiers)', 'FUITE DANS UN DES LOTS'],
      ['Kerbrat Anne au nom de ses 2 enfants mineurs', 'LE SYNDIC REND COMPTE DE SES DILIGENCES'],
      ['Institut du Bien-Être', 'Adresse du Bien : 3 rue Haute'],
      ['Paul De La', 'Avis de passage de La Poste du 12 mars.'],
    ])('petits mots de la fiche « %s » : « %s » tranché « Mot ordinaire » part tel quel', async (nom, message) => {
      const { lignes, parti } = await demander([nom], message, 'ordinaire')
      expect({ question: lignes !== null, parti }).toEqual({ question: true, parti: message })
    })

    // Relecture du 26/12/2026 (1ba977a2c) : le nom entier partait « Copropriétaire 1 DE VOS », ou l'envoi était refusé.
    it.each([
      ['Paul De Vos - LOT 12', 'RELEVÉ DE VOS CHARGES\nDESTINATAIRE : PAUL DE VOS', 'RELEVÉ DE VOS CHARGES\nDESTINATAIRE : Copropriétaire 1'],
      ['DE VOS Paul (locataire)', 'RELEVÉ DE VOS CHARGES\nDESTINATAIRE : DE VOS PAUL', 'RELEVÉ DE VOS CHARGES\nDESTINATAIRE : Copropriétaire 1'],
      ['Awen Le Dû et son épouse', 'Le Dû est de 300 €. Awen Le Dû a payé.', 'Le Dû est de 300 €. Copropriétaire 1 a payé.'],
    ])('fiche « %s » : ses petits mots tranchés « Mot ordinaire » ailleurs, le nom entier part sous pseudonyme', async (nom, message, attendu) => {
      const repondre: Repondre = (ecrit) => (/^(?:de vos|le dû)$/iu.test(ecrit) ? 'ordinaire' : 'nom')
      expect(await demander([nom], message, repondre)).toMatchObject({ parti: attendu })
      // En deux tours aussi : la réponse gardée ne laisse pas le nom à côté du pseudonyme.
      const memoire = new Map<string, ChoixNom>()
      const [premier, second] = message.split(/(?<=CHARGES|€\.)\s/u)
      expect(await demander([nom], premier, repondre, { memoire })).toMatchObject({ parti: premier })
      expect(await demander([nom], second, repondre, { memoire })).toMatchObject({ parti: attendu.split(/(?<=CHARGES|€\.)\s/u)[1] })
    })

    it.each([
      ['Paul Le Dû', 'Dossier Le Dû :\nPaul a appelé hier.'],
      ['Awen Le Dû', 'Relancer Le Dû. Awen, son fils, paiera.'],
      ['Paul Le Dû', 'Nom;Prénom;Lot\nLe Dû;Paul;12\nKerbrat;Marie;14'],
      ['Paul Le Dû', 'Nom : Le Dû\nPrénom : Paul'],
      ['Paul Le Dû', 'Le Dû a écrit. Paul aussi.'],
      ['Paul Le Dû-Kerbrat', 'Dossier Le Dû :\nPaul a appelé hier.'],
    ])('fiche « %s », « %s » : le prénom après une fin de phrase ou de ligne pose la question, sans refus', async (nom, message) => {
      const { lignes, parti } = await demander([nom], message, 'nom')
      expect(lignes).not.toBeNull()
      expect(parti).toMatch(/Copropriétaire 1/)
      expect(parti).not.toMatch(/Dû|Paul|Awen/u)
    })

    it('refus : cite aussi le mot gardé « C’est un nom » écrit collé, pas seulement l’autre', async () => {
      await viderBaseEssai()
      await coproprietaire('cc0', 'Yann Fils')
      await coproprietaire('cc1', 'Awen Kerbrat')
      oublierNomsConnus()
      espionnerFetch()
      const erreur = await echec(posterIA('agent', { agent: 'lea', message: 'Voir dossierFils.pdf et relancer Kerbrat.' }, { confirmer: vi.fn<Confirmer>(), memoire: new Map([['Fils', 'nom']]) }))
      expect((erreur as ErreurPreparationLocale).motsEnCause).toEqual(['Fils', 'Kerbrat'])
    })

    it('« Le Dû » gardé « C’est un nom » : « Awen Le Dû a rappelé. » garde sa question au tour suivant', async () => {
      for (const nom of ['Awen Le Dû et son épouse', 'LE DÛ Awen et son fils']) {
        const memoire = new Map<string, ChoixNom>([['Le Dû', 'nom']])
        expect(await demander([nom], 'Awen Le Dû a rappelé.', 'nom', { memoire }), nom).toMatchObject({ parti: 'Copropriétaire 1 a rappelé.' })
      }
      expect(await demander(['Marie Le Dû et son épouse'], 'Marie a appelé hier. Le Dû doit 300 €.', 'nom')).toMatchObject({ parti: 'Copropriétaire 1 a appelé hier. Copropriétaire 1 doit 300 €.' })
    })

    it.each([
      ['Jeanne Durand', 'Relancer Durand. Je sais que Jean ne doit rien.', 'Relancer Copropriétaire 1. Je sais que Jean ne doit rien.'],
      ['Michelle Durand', 'Durand a écrit. Michel, le gardien, confirme.', 'Copropriétaire 1 a écrit. Michel, le gardien, confirme.'],
      ['Michelle Durand', 'Durand a écrit. J’ai vu Michel. Le gardien confirme.', 'Copropriétaire 1 a écrit. J’ai vu Michel. Le gardien confirme.'],
    ])('prénom suivi d’un petit mot : « %s », « %s » — ce n’est pas un prénom plus long écrit en morceaux', async (nom, message, attendu) => {
      expect(await demander([nom], message, 'nom')).toMatchObject({ lignes: ['Durand'], parti: attendu })
    })

    it('prénom coupé par une espace, tranché « C’est un nom » : refus, jamais récrit comme un seul mot', async () => {
      expect(await demander(['Pascal Durand'], 'Durand a écrit. Vu Pas\ncal hier.', 'nom')).toMatchObject({ parti: 'refusé' })
      expect(await demander(['Rose Petit'], 'Vu Ro\nse pour le petit mur.', { petit: 'ordinaire', 'Ro\nse': 'nom' })).toMatchObject({ parti: 'refusé' })
      expect(await demander(['Anna Durand'], 'Durand a écrit. Je sais que Ann a payé.', 'nom')).toMatchObject({ parti: 'refusé' })
    })

    it('reprise des contrôles : un mot du nom lui-même déjà tranché « Mot ordinaire » — refus sans fenêtre, jamais une fenêtre sans issue', async () => {
      expect(await demander(['Rose Petit'], 'Petit, Rose a payé.', 'nom', { memoire: new Map([['Petit', 'ordinaire']]) })).toMatchObject({ lignes: null, parti: 'refusé' })
    })

    // Reprise des contrôles : « de Sousa » (préposition et nom, ou nom à particule) désignait la seule fiche à particule ; le
    // nom d'une société à deux mots propres n'était pas compté. C2 : toutes les fiches possibles, « A ou B ».
    it.each([
      [['DE SOUSA MARIA', 'SOUSA JOSÉ'], 'Quel est le solde de Sousa ?', 'Sousa', 'Quel est le solde de Copropriétaire 1 ou Copropriétaire 2 ?'],
      [['Pierre de Kerlan', 'Yann Kerlan'], 'Le dossier de Kerlan est clos.', 'Kerlan', 'Le dossier de Copropriétaire 1 ou Copropriétaire 2 est clos.'],
      [['Alain du Bois', 'Lise Bois'], 'Le courrier du Bois est parti.', 'Bois', 'Le courrier du Copropriétaire 1 ou Copropriétaire 2 est parti.'],
      [['Jean d’Ormesson', 'Lise Ormesson'], 'Le dossier d’Ormesson est clos.', 'Ormesson', 'Le dossier de Copropriétaire 1 ou Copropriétaire 2 est clos.'],
      [['LE GOFF YANN', 'LE GOFF KERBRAT SARL'], 'Relancer Le Goff.', 'Le Goff', 'Relancer Copropriétaire 1 ou Copropriétaire 2.'],
      [['Anne Goff', 'LE GOFF KERBRAT SARL'], 'Relancer Le Goff.', 'Goff', 'Relancer Le Copropriétaire 1 ou Copropriétaire 2.'],
      // Écrit avec sa majuscule, ou sans homonyme, le nom à particule reste un passage de sa seule fiche (R3).
      [['DE SOUSA MARIA', 'SOUSA JOSÉ'], 'Relancer De Sousa.', 'De Sousa', 'Relancer Copropriétaire 1.'],
      [['LE GOFF YANN', 'Anne Goff'], 'Relancer Le Goff.', 'Le Goff', 'Relancer Copropriétaire 1.'],
      [['Pierre de Kerlan'], 'Le dossier de Kerlan est clos.', 'de Kerlan', 'Le dossier Copropriétaire 1 est clos.'],
    ])('reprise des contrôles, nom à particule et homonymes : %j, « %s » → une ligne « %s »', async (noms, message, ligne, parti) => {
      for (const ctx of [true, false]) expect(await demander(noms, message, 'nom', { ctx })).toMatchObject({ lignes: [ligne], parti })
    })

    // Reprise des contrôles : règles du 25/12/2026 qu'aucun essai ne protégeait (chacune pouvait être retirée sans échec).
    it.each([
      // R2 : « Le » récrit désigne aussi « LE DU », dont « Du » a sa ligne dans la même fenêtre.
      [['LÊ Minh', 'LE DU'], false, 'Minh a payé. Relancer Le et Du.', { Minh: 'nom', Le: 'nom', Du: 'nom' }, 'Copropriétaire 1 a payé. Relancer Copropriétaire 1 ou Copropriétaire 2 et Copropriétaire 2.'],
      // Titre d'une fiche seulement remplacée d'office ; article d'un nom de famille de deux mots.
      [['Paul Maître'], true, 'Le dossier de Maître est clos.', {}, 'Le dossier de Maître est clos.'],
      [['Awen Le Dû'], true, 'Le lot 12 est vendu.', {}, 'Le lot 12 est vendu.'],
      // R6 : « née », « où » et « société » en minuscules sont du texte ; « ne » sans accent n'est pas « Né ».
      [['Minh Née'], false, 'Minh est née à Brest.', { Minh: 'nom' }, 'Copropriétaire 1 est née à Brest.'],
      [['Yann Kerbrat (ne paie pas)'], false, 'Kerbrat a appelé. Ne pas relancer.', { Kerbrat: 'nom' }, 'Copropriétaire 1 a appelé. Ne pas relancer.'],
      // R3 : la particule est dans la suite du nom écrit à l'envers.
      [['Yann Le Goff'], false, 'LE GOFF, Yann a appelé.', { 'LE GOFF, Yann': 'nom' }, 'Copropriétaire 1 a appelé.'],
      // Mention entre parenthèses d'une fiche dont le nom de famille est aussi un prénom ; métier d'une mention (« son avocat »).
      [['Paul Martin (locataire)'], false, 'Martin a payé. Le locataire a écrit.', { Martin: 'nom', locataire: 'ordinaire' }, 'Copropriétaire 1 a payé. Le locataire a écrit.'],
      [['Minh SA (par son avocat)'], false, 'Minh a appelé hier. Sa doit 300 €.', { Minh: 'nom', Sa: 'nom' }, 'Copropriétaire 1 a appelé hier. Copropriétaire 1 doit 300 €.'],
    ] as ReadonlyArray<readonly [string[], boolean, string, Record<string, ChoixNom>, string]>)('règles sans essai jusque-là : %j (contexte : %s), « %s », réponses %j', async (noms, ctx, message, reponses, parti) => {
      const issue = await demander(noms, message, reponses, { ctx })
      expect({ lignes: issue.lignes ?? [], parti: issue.parti }).toEqual({ lignes: Object.keys(reponses), parti })
    })
  })

  // Dernière reprise du 25/12/2026, cas 2 : deux passages qui se chevauchent au même endroit, même en partie, recevaient
  // des réponses contraires et l'envoi partait, un passage tranché « Mot ordinaire » récrit (« La Marche pied » → « La
  // Copropriétaire 1 »). Règle : réponses contraires, ou deux noms qui se coupent, l'envoi est refusé.
  describe('réponses contraires sur des passages qui se chevauchent (décision du 25/12/2026)', () => {
    // Base préparée une fois par essai tant que les fiches ne changent pas : la vider avant chacune des seize réponses
    // prenait plus de 30 s sur une machine lente de GitHub.
    let enPlace: string | null = null
    beforeEach(() => {
      enPlace = null
    })
    /** Envoi sur une base de ces seules fiches : lignes de la fenêtre (ou null) et texte parti, ou « refusé ». */
    const envoi = async (noms: readonly string[], message: string, repondre: (ecrit: string, rang: number) => ChoixNom, memoire?: Map<string, ChoixNom>, autres: Record<string, unknown> = {}) => {
      if (enPlace !== noms.join('|')) {
        await viderBaseEssai()
        for (const [i, nom] of noms.entries()) await coproprietaire(`cc${i}`, nom)
        oublierNomsConnus()
        enPlace = noms.join('|')
      }
      const { appels, espion } = espionnerFetch()
      const confirmer = vi.fn<Confirmer>(async (doutes) => new Map(doutes.map(({ ecrit }, rang) => [ecrit, repondre(ecrit, rang)])))
      const erreur = await echec(posterIA('agent', { agent: 'lea', message, ...autres }, { confirmer, memoire }))
      if (erreur !== null && !(erreur instanceof ErreurPreparationLocale)) throw erreur
      expect(espion).toHaveBeenCalledTimes(erreur === null ? 1 : 0)
      return { lignes: confirmer.mock.calls[0]?.[0].map(({ ecrit }) => ecrit) ?? null, parti: erreur === null ? String(appels[0].corps.message) : 'refusé' }
    }
    const tout = (choix: ChoixNom) => () => choix

    it.each([
      [['Yves Lamarche', 'Paul Marchepied'], 'Rappeler La Marche pied demain.', 2],
      [['Paul Marchepied', 'Yves Lamarche'], 'Rappeler La-Marche-pied demain.', 2],
      [['Yves Legoff', 'Paul Goffic'], 'Rappeler Le Goff ic demain.', 2],
      [['Yves Lamarche', 'Paul Marchepied', 'Anne Piednoir'], 'Rappeler La Marche Pied Noir demain.', 3],
      [['Yves Lamarche', 'Paul Marchepied'], 'Rappeler La&nbsp;Marche&nbsp;pied demain.', 2],
      [['Yves Lamarche', 'Paul Marchepied'], 'Rappeler La<br>Marche<br>pied demain.', 3],
      [['Yves Lamarche', 'Paul Marchepied'], 'Rappeler La Mar-\nche pied demain.', 4],
    ])('%s, « %s » : tout « Mot ordinaire » laisse partir le texte tel quel, toute autre réponse fait refuser l’envoi', async (noms, message, nombre) => {
      const { lignes, parti } = await envoi(noms, message, tout('ordinaire'))
      expect({ nombre: lignes?.length, parti }).toEqual({ nombre, parti: message })
      const partis: string[] = []
      for (let reponses = 1; reponses < 2 ** nombre; reponses++) {
        const issue = await envoi(noms, message, (_ecrit, rang) => ((reponses >> rang) & 1 ? 'nom' : 'ordinaire'))
        if (issue.parti !== 'refusé') partis.push(`${reponses.toString(2)} → ${issue.parti}`)
      }
      expect(partis).toEqual([])
    })

    it('le chevauchement compte où qu’il soit dans l’envoi, conversation comprise', async () => {
      const noms = ['Yves Lamarche', 'Paul Marchepied']
      const historique = [{ role: 'user', content: 'Rappeler La Marche pied demain.' }]
      const marche = (choix: ChoixNom) => (ecrit: string): ChoixNom => (ecrit === 'La Marche' ? choix : 'ordinaire')
      expect(await envoi(noms, 'La Marche a appelé.', marche('nom'), undefined, { historique })).toEqual({ lignes: ['La Marche', 'Marche pied'], parti: 'refusé' })
      expect((await envoi(noms, 'La Marche a appelé.', marche('ordinaire'), undefined, { historique })).parti).toBe('La Marche a appelé.')
      // Les mêmes graphies à deux endroits séparés ne se contredisent pas.
      expect((await envoi(noms, 'La Marche a appelé. Marche pied à réparer.', marche('nom'))).parti).toBe('Copropriétaire 1 a appelé. Marche pied à réparer.')
    })

    it('réponse gardée plus tôt dans la discussion : la question ne s’ouvre que si une réponse laisse partir l’envoi', async () => {
      const noms = ['Yves Lamarche', 'Paul Marchepied']
      const message = 'Rappeler La Marche pied demain.'
      const garde = (choix: ChoixNom) => new Map<string, ChoixNom>([['La Marche', choix]])
      expect(await envoi(noms, message, tout('ordinaire'), garde('ordinaire'))).toEqual({ lignes: ['Marche pied'], parti: message })
      expect(await envoi(noms, message, tout('nom'), garde('ordinaire'))).toEqual({ lignes: ['Marche pied'], parti: 'refusé' })
      expect(await envoi(noms, message, tout('ordinaire'), garde('nom'))).toEqual({ lignes: null, parti: 'refusé' })
      const contraires = new Map<string, ChoixNom>([['La Marche', 'ordinaire'], ['Marche pied', 'nom']])
      expect(await envoi(noms, message, tout('nom'), contraires)).toEqual({ lignes: null, parti: 'refusé' })
    })

    it('un passage contenu dans un autre : deux « C’est un nom » récrivent le plus long ; réponses contraires, refus', async () => {
      const noms = ['Yves Lamarche', 'Paul Marche']
      const deux = (long: ChoixNom, court: ChoixNom) => (ecrit: string) => (ecrit === 'Marche' ? court : long)
      for (const ecrit of ['La Marche', 'LaMarche']) {
        const message = `Rappeler ${ecrit} demain.`
        expect((await envoi(noms, message, deux('nom', 'nom'))).parti).toBe('Rappeler Copropriétaire 1 demain.')
        expect((await envoi(noms, message, deux('ordinaire', 'ordinaire'))).parti).toBe(message)
        expect((await envoi(noms, message, deux('nom', 'ordinaire'))).parti).toBe('refusé')
        expect((await envoi(noms, message, deux('ordinaire', 'nom'))).parti).toBe('refusé')
      }
      // Ligne en double d'un nom collé : la suite n'admet que « C'est un nom », sa réponse l'emporte.
      expect(await envoi(['Ondine Kervaliec'], 'OndineKervaliec a appelé.', deux('nom', 'nom'))).toEqual({ lignes: ['OndineKervaliec', 'Ondine', 'Kervaliec'], parti: 'Copropriétaire 1 a appelé.' })
      expect((await envoi(['Ondine Kervaliec'], 'OndineKervaliec a appelé.', (ecrit) => (ecrit === 'Kervaliec' ? 'ordinaire' : 'nom'))).parti).toBe('Copropriétaire 1 a appelé.')
    })
  })
})

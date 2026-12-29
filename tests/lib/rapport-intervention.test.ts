// @vitest-environment node
/**
 * Texte du rapport d'intervention (lib/rapport-fin-intervention.ts, lib/rapport-ia.ts), remis au client : 28/12/2026. Il affirmait des choses inconnues
 * (« conformément au devis signé », « dans les règles de l'art », « chantier nettoyé », durée prévue donnée pour réelle),
 * seulement en français. Il ne dit plus que le jour, l'adresse, l'artisan et ce que celui-ci a écrit ; l'IA met sa note au
 * propre sans en changer les mots. Tous les exemples sont inventés.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { GROQ_MODEL_PRIMARY } from '@/lib/constants'
import { ditLaNote, genererTexteRapport } from '@/lib/rapport-ia'
import { texteSansIA, type DonneesChantier } from '@/lib/rapport-fin-intervention'

const appelerIA = vi.hoisted(() => vi.fn())
vi.mock('@/lib/ai/relais', () => ({ appelerIA }))
vi.mock('@/lib/logger', async () => (await import('../helpers/mocks-routes-api')).loggerSilencieux())

const jour = '2026-12-28'
const fr: DonneesChantier = { langue: 'fr', jour, adresse: '1 rue de l’Exemple, Marseille', artisan: 'Atelier Exemple' }
const pt: DonneesChantier = { langue: 'pt', jour, adresse: 'Rua do Exemplo 1, Lisboa', artisan: 'Oficina Exemplo Lda.' }

describe('texte sans IA', () => {
  it('dit le jour, l’adresse et l’artisan, dans la langue demandée', () => {
    expect(texteSansIA(fr)).toEqual({
      introduction: 'Intervention réalisée le lundi 28 décembre 2026, à l\'adresse suivante : 1 rue de l’Exemple, Marseille.',
      travaux_realises: '',
      observations: '',
      conclusion: 'Intervention réalisée par Atelier Exemple.',
      source: 'fallback_structurel',
      genere_par_ia: false,
    })
    expect(texteSansIA(pt)).toMatchObject({
      introduction: 'Intervenção realizada a 28 de dezembro de 2026, na seguinte morada: Rua do Exemplo 1, Lisboa.',
      conclusion: 'Intervenção realizada por Oficina Exemplo Lda.',
    })
  })

  it('ne parle pas de ce qu’il ne connaît pas', () => {
    expect(texteSansIA({ langue: 'fr', jour })).toMatchObject({
      introduction: 'Intervention réalisée le lundi 28 décembre 2026.', travaux_realises: '', conclusion: 'Intervention réalisée.',
    })
    expect(texteSansIA({ langue: 'pt', jour, adresse: null, artisan: ' ', note: '  ' })).toMatchObject({
      introduction: 'Intervenção realizada a 28 de dezembro de 2026.', travaux_realises: '', conclusion: 'Intervenção realizada.',
    })
  })

  it('reprend la note de l’artisan telle quelle', () => {
    expect(texteSansIA({ ...fr, note: ' joint changé,\n2 colliers ' }).travaux_realises).toBe('joint changé,\n2 colliers')
  })

  it('premier du mois : « 1er » en français, « 1 » en portugais', () => {
    expect(texteSansIA({ langue: 'fr', jour: '2027-01-01' }).introduction).toBe('Intervention réalisée le vendredi 1er janvier 2027.')
    expect(texteSansIA({ langue: 'pt', jour: '2027-01-01' }).introduction).toBe('Intervenção realizada a 1 de janeiro de 2027.')
  })
})

describe('contrôle du texte de l’IA : les mots de la note, dans le même ordre', () => {
  it.each([
    ['joint evier cuisine changé, 2 colliers posés, siphon a changer', 'Joint de l’évier de la cuisine changé, 2 colliers posés.', 'Siphon à changer.'],
    ['evac evier bouchée, passé le furet 5m, ca coule bien', 'Passé le furet sur 5 m.', 'Évac. de l’évier bouchée. Ça coule bien.'],
    ['j’ai changer 1 robinet et netoyé la cuve', 'J’ai changé 1 robinet et nettoyé la cuve.', ''],
    ['mousse enlevée sur 10m2, cable 2.5 refait', 'Mousse enlevée sur 10 m². Câble de 2,5 refait.', ''],
    ['fuite trouvé, 2 joint changé, manoeuvre vanne', 'Fuite trouvée, 2 joints changés, manœuvre de la vanne.', ''],
    ['pas pu finir, eau coupée, revenir jeudi', '', 'Pas pu finir : eau coupée. Revenir jeudi.'],
    ['vedante torneira trocado, falta trocar sifao', 'Vedante da torneira trocado.', 'Falta trocar o sifão.'],
    ['caldeira nao acende, membrana substituida', 'Membrana substituída.', 'A caldeira não acende.'],
    ['tubo c/ fuga reparado s/ cortar parede, torneira n fecha', 'Tubo com fuga reparado sem cortar a parede.', 'A torneira não fecha.'],
    ['resistance + joint changés, ca coule +', 'Résistance et joint changés.', 'Ça ne coule plus.'],
  ])('accepté : « %s »', (note, travaux, observations) => {
    expect(ditLaNote(travaux, observations, note)).toBe(true)
  })

  it.each([
    ['devis', 'joint changé', 'Joint changé, conformément au devis signé.'],
    ['nettoyage', 'joint changé', 'Joint changé. Chantier nettoyé.'],
    ['résultat', 'joint changé', 'Joint changé, tout fonctionne.'],
    ['absence de défaut', 'joint changé', 'Joint changé. Aucune anomalie.'],
    ['matériau', 'joint changé', 'Joint en caoutchouc changé.'],
    ['synonyme', 'joint changé', 'Joint remplacé.'],
    ['absence de défaut, en portugais', 'vedante trocado', 'Vedante trocado, sem fugas.'],
    ['geste jamais fait', 'eau coupée', 'J’ai coupé l’eau.'],
    ['geste jamais fait', 'tubo com fuga', 'Tubo com fuga refeito.'],
    ['défaut donné pour passé', 'siphon usé', 'Le siphon était usé.'],
    ['constat donné pour réparé', 'joint robinet changé, siphon usé', 'Joint du robinet et siphon usé changés.'],
    ['constat donné pour réparé', 'sifão trocado, lavatório entupido', 'Sifão do lavatório entupido trocado.'],
    ['ce qui reste à faire donné pour fait', 'siphon a changer', 'Siphon changé.'],
    ['ce qui reste à faire donné pour fait', 'peça encomendada, montagem quinta', 'Peça encomendada e montada na quinta.'],
    ['ce qui reste à faire n’est plus dit', 'joint changé, siphon a surveiller', 'Joint changé.'],
    ['négation perdue', 'maquina nao funciona', 'A máquina funciona.'],
    ['négation déplacée', 'robinet pas réparé, siphon changé', 'Robinet réparé, siphon pas changé.'],
    ['nombres échangés', '2 prises et 3 spots posés', '3 prises et 2 spots posés.'],
    ['mesure ajoutée', 'cable refait', 'Câble refait sur 3 m.'],
    ['mesure perdue', 'cable refait sur 1 m', 'Câble refait.'],
    ['unité changée', 'fissure 3mm', 'Fissure de 3 m.'],
    ['signe perdu', 'chambre froide a -18', 'Chambre froide à 18.'],
    ['autre objet', 'portão pintado', 'Porta pintada.'],
    ['autre objet', 'tampo da cozinha trocado', 'Tampa da cozinha trocada.'],
    ['« n », non en portugais, perdu', 'torneira n fecha', 'A torneira fecha.'],
    ['« s/ », sans en portugais, perdu', 'água s/ pressão', 'Água com pressão.'],
    ['« + », plus, perdu', 'ca coule +', 'Ça coule.'],
    ['doute perdu', 'fuite compteur ?', 'Fuite du compteur.'],
    ['cause ajoutée', 'tableau disjoncte, four ancien', 'Tableau disjoncte, dû au four ancien.'],
    ['prix ajouté', 'deplacement 45', 'Déplacement : 45 €.'],
    ['autre alphabet', 'joint changé', 'Joint changé. 保证无泄漏。'],
    ['signes de mise en forme', 'joint changé', '**Joint changé**'],
  ])('refusé : %s, « %s »', (_cas, note, texte) => {
    expect(ditLaNote(texte, '', note)).toBe(false)
    expect(ditLaNote('', texte, note)).toBe(false)
  })

  it('un morceau de la note reste entier : « pas pu changer siphon » ne se coupe pas entre les deux', () => {
    expect(ditLaNote('Siphon, joint changé.', 'Pas pu changer.', 'pas pu changer siphon, joint changé')).toBe(false)
    expect(ditLaNote('Joint changé.', 'Pas pu changer le siphon.', 'pas pu changer siphon, joint changé')).toBe(true)
  })
})

describe('note mise au propre par l’IA', () => {
  const repondre = (travaux_realises: unknown, observations: unknown = '') =>
    appelerIA.mockResolvedValueOnce({ choices: [{ message: { content: JSON.stringify({ travaux_realises, observations }) } }] })
  const actifInitial = process.env.RAPPORT_IA_ACTIF
  beforeEach(() => {
    process.env.RAPPORT_IA_ACTIF = 'true'
    appelerIA.mockReset()
  })
  afterEach(() => {
    if (actifInitial === undefined) delete process.env.RAPPORT_IA_ACTIF
    else process.env.RAPPORT_IA_ACTIF = actifInitial
  })

  it('l’IA écrit les travaux et les observations, le logiciel le reste', async () => {
    repondre(' Joint de l’évier changé. ', ' Siphon usé, à changer bientôt. ')
    expect(await genererTexteRapport({ ...fr, note: 'joint evier changé, siphon usé a changer bientot' })).toEqual({
      ...texteSansIA(fr), travaux_realises: 'Joint de l’évier changé.', observations: 'Siphon usé, à changer bientôt.', source: 'groq', genere_par_ia: true,
    })
  })

  it.each([fr, pt])('l’exemple de la consigne passe le contrôle (%#)', async (donnees) => {
    repondre('')
    await genererTexteRapport({ ...donnees, note: 'note' })
    const exemple = /^Exempl[eo] ?:.+$/m.exec(appelerIA.mock.lastCall![0].messages[0].content)![0]
    const [note, travaux, observations] = [...exemple.matchAll(/« ?(.+?) ?»/g)].map(([, texte]) => texte)
    expect(ditLaNote(travaux, observations, note)).toBe(true)
  })

  it.each([
    [fr, 'joint changé', 'Joint changé.', 'en français', { contexte: 'rapport-ia' }],
    // En portugais, jamais le petit modèle de repli.
    [pt, 'vedante trocado', 'Vedante trocado.', 'português de Portugal', { contexte: 'rapport-ia', fallbackModel: GROQ_MODEL_PRIMARY }],
  ])('elle ne reçoit que la note, ni l’adresse ni l’artisan (%#)', async (donnees, note, texte, langue, options) => {
    repondre(texte)
    expect((await genererTexteRapport({ ...donnees, note })).travaux_realises).toBe(texte)
    const [{ messages }, recues] = appelerIA.mock.lastCall!
    expect(messages[0].content).toContain(`"""\n${note}\n"""`)
    expect(messages[0].content).toContain(langue)
    expect(messages[0].content).not.toMatch(/Exempl[eo]\b.*(?:Marseille|Lisboa)|Atelier|Oficina/)
    expect(recues).toEqual(options)
  })

  it('sans note, ou assistant éteint, elle n’est pas appelée', async () => {
    expect(await genererTexteRapport({ ...fr, note: ' ' })).toEqual(texteSansIA(fr))
    process.env.RAPPORT_IA_ACTIF = 'false'
    expect((await genererTexteRapport({ ...fr, note: 'joint changé' })).travaux_realises).toBe('joint changé')
    expect(appelerIA).not.toHaveBeenCalled()
  })

  it('note sans aucun mot : une réponse vide ne l’efface pas', async () => {
    repondre('')
    expect((await genererTexteRapport({ ...fr, note: '...' })).travaux_realises).toBe('...')
  })

  it('n’écrit que des signes connus du PDF (ni espace fine, ni trait insécable, ni signe moins)', async () => {
    repondre('2\u202Fjoints changés,\nrobinet\u00A0thermo\u2011mitigeur réglé à \u22125.')
    expect((await genererTexteRapport({ ...fr, note: '2 joints changés, robinet thermo-mitigeur reglé a -5' })).travaux_realises)
      .toBe('2 joints changés, robinet thermo-mitigeur réglé à -5.')
  })

  it.each([
    ['panne', () => appelerIA.mockRejectedValueOnce(new Error('coupé'))],
    ['réponse illisible', () => appelerIA.mockResolvedValueOnce({ choices: [{ message: { content: 'Voici le rapport' } }] })],
    ['réponse absente', () => appelerIA.mockResolvedValueOnce({ choices: [] })],
    ['réponse « null »', () => appelerIA.mockResolvedValueOnce({ choices: [{ message: { content: 'null' } }] })],
    ['textes vides', () => repondre(' ', '')],
    ['travaux en liste', () => repondre(['joint changé'])],
    ['ajout dans les travaux', () => repondre('Joint changé. Chantier nettoyé.')],
    ['ajout dans les observations', () => repondre('Joint changé.', 'Aucune anomalie.')],
  ])('%s : la note est reprise telle quelle', async (_cas, preparer) => {
    preparer()
    expect(await genererTexteRapport({ ...fr, note: 'joint changé' })).toEqual({ ...texteSansIA(fr), travaux_realises: 'joint changé' })
  })
})

import { describe, expect, it } from 'vitest'
import { bloque, motsEnCause } from '@/lib/administrateur-judiciaire/ia/controle-envoi'
import { creerRepertoireNoms, type NomsConnus } from '@/lib/administrateur-judiciaire/ia/pseudonymes'

/**
 * Contrôle final qui bloque (décision du 19/12/2026, « bloquer si doute ») : lecture indépendante du remplacement.
 * Données fictives seulement.
 */

const NOMS: NomsConnus = {
  coproprietaires: ['Ondine Kervaliec', 'Jean Duffour', 'Minh Le', 'Anne Le', 'Basile Roc', 'Pierre Morlaix', 'Pierre de Kerlan'],
  prestataires: ['Atelier Brumaire SARL', 'A.B.C. Plomberie', 'L’Atelier du Zinc', 'Net Hall Propreté', 'Sécurité Incendie 92'],
  personnes: ['Solène Arzhuraz'],
  complets: [{ role: 'Copropriétaire', nom: 'SCI Les Tilleuls' }, { role: 'Personne', nom: 'TREVOUX YANNIG' }, { role: 'Personne', nom: 'TOTAL' }],
  proteges: ['Résidence Roc-sur-Mer', 'Résidence Les Tilleuls', 'Morlaix', 'Tribunal judiciaire de Morlaix'],
}
const repertoire = creerRepertoireNoms(NOMS)
const lus = (valeur: unknown) => motsEnCause(repertoire, valeur)
const refuse = (valeur: unknown) => lus(valeur).some(bloque)
const mots = (valeur: unknown) => lus(valeur).filter(bloque).map(({ mot }) => mot)

describe('contrôle final de l’envoi à l’IA', () => {
  it('mot distinctif d’un nom connu : bloque, en toute casse, avec ou sans accents, et rend le mot tel qu’il est enregistré', () => {
    for (const texte of ['Relance Kervaliec', 'relance kervaliec', 'RELANCE KERVALIEC', 'vu arzhuraz', 'Solene a appelé', 'M. Trevoux a payé', 'SCI Tilleuls']) {
      expect(refuse({ message: texte }), texte).toBe(true)
    }
    expect(mots({ message: 'solene puis KERVALIEC' })).toEqual(['Solène', 'Kervaliec'])
  })

  it('à travers tous les séparateurs, encodés compris, les balises en toute casse, les ligatures et les caractères invisibles', () => {
    const formes = [
      '2026-12-Kervaliec.pdf', 'Facture_kervaliec', 'x%20kervaliec%2Cy', 'x&nbsp;kervaliec', 'x<BR>kervaliec</P>', '<Kervaliec>', 'ker\u00ADvaliec', 'Du\uFB00our',
      'Sol&egrave;ne', 'Sol%C3%A8ne', String.raw`vu\nkervaliec`, String.raw`vu\tkervaliec`, String.raw`Sol\u00e8ne`, 'Relance de Ker-\nvaliec envoyée',
      'ondine\u4E2Dkervaliec', '%254Bervaliec', 'Sol%25C3%25A8ne', 'Ｋｅｒｖａｌｉｅｃ',
    ]
    for (const texte of formes) expect(refuse({ message: texte }), texte).toBe(true)
  })

  it('nom collé à d’autres lettres : coupe à la majuscule, mots d’un même nom collés', () => {
    for (const texte of ['FactureKervaliec.pdf', 'ondinekervaliec', 'kervaliecondine', 'leminh', 'ondine\u20DDkervaliec']) expect(refuse({ message: texte }), texte).toBe(true)
    // Limite écrite : nom collé en minuscules à un mot qui n'est pas du même nom.
    expect(refuse({ message: 'facturekervaliec' })).toBe(false)
  })

  it('suite de deux mots d’un nom, en tout ordre : bloque même si aucun des deux ne bloque seul', () => {
    for (const texte of ['anne le', 'Le, Anne', 'pierre / morlaix', 'Morlaix. Pierre']) expect(refuse({ message: texte }), texte).toBe(true)
    expect(lus({ message: 'vu Anne puis le lot' }).some(bloque)).toBe(false)
  })

  it('mots neutres, particules, prénoms courants et mots de métier : ne bloquent pas seuls', () => {
    for (const texte of ['le lot de la cave', 'une pierre de taille', 'Jean a appelé', 'devis de plomberie', 'l’atelier du plombier', 'SCI et SARL', 'un jean et une pierre']) {
      expect(refuse({ message: texte }), texte).toBe(false)
    }
    // Le prénom courant est signalé à part, pour la mesure (point à valider) : il ne bloque pas.
    expect(lus({ message: 'Jean a appelé' })).toEqual([{ mot: 'Jean', regle: 'prénom' }])
  })

  it('raison sociale : son seul mot propre bloque ; si elle en a plusieurs, il en faut deux voisins ; deux mots de métier sont du texte ordinaire', () => {
    for (const texte of ['Brumaire a livré', 'couverture en zinc', 'devis ABC', 'Net Hall a nettoyé', 'hall, net']) expect(refuse({ message: texte }), texte).toBe(true)
    for (const texte of ['Hall d’entrée (RDC)', 'prix net', 'contrôle sécurité incendie', 'atelier de plomberie']) expect(refuse({ message: texte }), texte).toBe(false)
    // Source « nom complet seulement » sans forme juridique : un mot seul ne bloque pas, deux mots voisins si.
    for (const texte of ['virement trevoux', 'Total des charges : 1 200 €', 'TOTAL HT']) expect(refuse({ message: texte }), texte).toBe(false)
    for (const texte of ['virement yannig trevoux', 'TREVOUX-YANNIG']) expect(refuse({ message: texte }), texte).toBe(true)
    // Signalé pour la mesure, sans bloquer.
    expect(lus({ message: 'Hall d’entrée' })).toEqual([{ mot: 'Hall', regle: 'mot', secondaire: true }])
  })

  it('nom protégé cité en entier (copropriété avec ou sans « Résidence », mot composé, ville, tribunal) : ne bloque pas', () => {
    for (const texte of ['Résidence Roc-sur-Mer : fuite', 'à Roc-sur-Mer jeudi', 'DEVIS ROC SUR MER', 'élaguer les tilleuls', 'des tilleuls', 'Résidence Les Tilleuls', 'audience à Morlaix', 'Tribunal judiciaire de Morlaix']) {
      expect(refuse({ message: texte }), texte).toBe(false)
    }
    // Hors de son nom protégé, le mot est celui d'une personne : doute, donc refus.
    for (const texte of ['un roc', 'Roc a payé', 'sur la mer, un roc']) expect(refuse({ message: texte }), texte).toBe(true)
  })

  it('lit toutes les chaînes et toutes les clés d’objet, à toute profondeur ; ignore les jetons de masquage', () => {
    expect(refuse({ contexte: { notes: [{ libelle: 'x', sous: { Kervaliec: 1 } }] } })).toBe(true)
    expect(refuse({ historique: [{ role: 'user', content: 'ok' }, { role: 'assistant', content: 'voir Arzhuraz' }] })).toBe(true)
    const zinc = creerRepertoireNoms({ ...NOMS, prestataires: ['EDF'] })
    expect(motsEnCause(zinc, { message: 'Écrire à <email:3edf9a01>' })).toEqual([])
  })

  it('un texte sans nom connu ne donne rien', () => {
    expect(lus({ message: 'Copropriétaire 1 doit 300 € ; Prestataire 2 a livré ; Personne 3 a écrit le 12/03.', nomFichier: 'Pièce 1.pdf' })).toEqual([])
  })
})

/** Reprise du 22/12/2026 : défauts relevés par les deux contrôles indépendants du tour « bloquer si doute ». */
describe('contrôle final — casse, noms de famille qui sont des mots courants, décodage', () => {
  const base = (noms: Partial<NomsConnus>) => creerRepertoireNoms({ coproprietaires: [], prestataires: [], personnes: [], complets: [], proteges: [], ...noms })
  const refuseAvec = (noms: Partial<NomsConnus>, message: string) => motsEnCause(base(noms), { message }).some(bloque)

  it('casse irrégulière : le mot se lit aussi sans coupe à la majuscule ; un nom enregistré avec une majuscule intérieure bloque sous sa graphie exacte', () => {
    for (const texte of ['KErvaliec a payé', 'kERVALIEC a payé', 'KervaLiec a payé', 'KeRvAlIeC a payé', 'KERVALIECondine']) expect(refuse({ message: texte }), texte).toBe(true)
    const noms = { coproprietaires: ['Yann McDonald', 'Paul LeGoff'] }
    for (const texte of ['McDonald a payé', 'Relance McDonald', 'mcdonald', 'MCDONALD', 'LeGoff a payé', 'Legoff a payé', 'FactureMcDonald.pdf', 'DevisLeGoffSigné']) expect(refuseAvec(noms, texte), texte).toBe(true)
  })

  it('fiche « NOM Prénom » : le mot en capitales est le nom de famille, même s’il est un prénom courant ; sans indice, les deux bloquent', () => {
    const noms = { coproprietaires: ['MARTIN Paul', 'THOMAS Bernard', 'Michel Simon'] }
    for (const texte of ['Martin a payé 300 euros', 'MARTIN doit 300 euros', 'Thomas conteste sa dette', 'Michel a écrit', 'Simon a écrit']) expect(refuseAvec(noms, texte), texte).toBe(true)
    for (const texte of ['Paul a appelé', 'Bernard conteste']) expect(refuseAvec(noms, texte), texte).toBe(false)
  })

  it('le payeur d’un relevé « NOM PRÉNOM » ne fait pas bloquer le prénom d’une fiche', () => {
    const noms: Partial<NomsConnus> = { coproprietaires: ['Pierre Leroy', 'Rose Lambert'], complets: [{ role: 'Personne', nom: 'M LEROY PIERRE' }, { role: 'Personne', nom: 'MME LAMBERT ROSE' }, { role: 'Personne', nom: 'M MARTIN JEAN' }] }
    for (const texte of ['Une pierre est tombée du mur.', 'Marbre rose du hall : ponçage.', 'Jean a rappelé hier', 'Le jean et la marie-louise du cadre']) expect(refuseAvec(noms, texte), texte).toBe(false)
    for (const texte of ['Leroy a payé', 'virement martin jean', 'pierre leroy']) expect(refuseAvec(noms, texte), texte).toBe(true)
  })

  it('nom de famille d’une personne qui est un mot de métier : il bloque seul ; pour une raison sociale, il reste neutre', () => {
    const noms = { coproprietaires: ['Yann Charpentier', 'Luc Jardin', 'Anne France', 'Marie Conseil'], prestataires: ['Charpente Ouest SARL'] }
    for (const texte of ['Charpentier a payé', 'Jardin doit 300 euros', 'France a écrit hier', 'Conseil conteste', 'le charpentier est passé']) expect(refuseAvec(noms, texte), texte).toBe(true)
    for (const texte of ['travaux de charpente', 'façade ouest']) expect(refuseAvec(noms, texte), texte).toBe(false)
  })

  it('prestataire qui est une personne (sans forme juridique) : son nom de famille bloque seul, le prénom courant ne compte pas', () => {
    const noms = { prestataires: ['Yann Trevoux', 'Pierre Stervinou', 'Jean Lozach Couvreur', 'Entreprise Guivarch', 'Plomberie Riou Frères', 'Paul Martin SARL'] }
    for (const texte of ['Trevoux a envoyé son devis', 'Stervinou a envoyé son devis', 'Lozach a envoyé son devis', 'Guivarch a livré', 'Riou a livré', 'Martin a livré']) expect(refuseAvec(noms, texte), texte).toBe(true)
    for (const texte of ['une pierre', 'Jean a appelé', 'le couvreur passe', 'Paul a appelé']) expect(refuseAvec(noms, texte), texte).toBe(false)
  })

  it('texte brut lu aussi (un faux encodage ne coupe pas le nom), balises et entités de césure retirées sans espace, césure recollée en toute casse, texte de courriel brut', () => {
    const noms = { coproprietaires: ['Ondine Kervaliec', 'Gwen Baudouin'], complets: [{ role: 'Personne' as const, nom: 'Succession Tréguidel' }] }
    const formes = [
      'tantièmes 25%Baudouin', 'Relance Ker<b>valiec</b> envoyée', 'Relance <a href="x">Ker</a>valiec', 'Kerva&shy;liec', 'Kerva&zwnj;liec', 'Kerva&#173;liec',
      'Relance de KER-\nVALIEC envoyée', 'Relance Tr=C3=A9guidel envoyée', 'Kerva=\nliec', 'Kerva=\r\nliec', '&amp;#75;ervaliec', '%25254Bervaliec',
    ]
    for (const texte of formes) expect(refuseAvec(noms, texte), texte).toBe(true)
    // Le trait d'union d'une fin de ligne ne colle pas le nom au mot qui le précède.
    expect(refuseAvec(noms, 'anti-\nKervaliec')).toBe(true)
  })

  it('initiale collée au nom, pluriel', () => {
    for (const texte of ['okervaliec a payé', 'les Kervaliecs ont payé', 'les KERVALIECS']) expect(refuse({ message: texte }), texte).toBe(true)
    // Un mot court n'est pas lu derrière une initiale (« broc » n'est pas « B. Roc »).
    expect(refuse({ message: 'un broc' })).toBe(false)
  })

  it('nom protégé qui porte le nom entier d’une fiche : cité en entier, il ne bloque pas ; le nom hors de lui, si', () => {
    const noms = { coproprietaires: ['Jean Moulin'], prestataires: ['Horizon'], proteges: ['Résidence Jean Moulin', 'Résidence Horizon'] }
    // « Horizon » seul est aussi la copropriété citée sans « Résidence » : il part (limite L7, nom qui est aussi un nom protégé).
    for (const texte of ['AG de la Résidence Jean Moulin', 'Résidence Horizon : fuite', 'vue jusqu’à l’horizon']) expect(refuseAvec(noms, texte), texte).toBe(false)
    for (const texte of ['jean, moulin', 'moulin jean', 'Moulin a payé']) expect(refuseAvec(noms, texte), texte).toBe(true)
  })

  it('mot collé : la lecture reste rapide sur une suite de lettres répétées', () => {
    const repertoireSigle = base({ prestataires: ['A.A. Plomberie'] })
    const debut = performance.now()
    motsEnCause(repertoireSigle, { message: `${'a'.repeat(60)}b ${'a'.repeat(200)}b` })
    expect(performance.now() - debut).toBeLessThan(200)
  })
})

import { describe, expect, it } from 'vitest'
import { bloque, motsEnCause, type OptionsControle } from '@/lib/administrateur-judiciaire/ia/controle-envoi'
import { creerRepertoireNoms, pseudonymiserAvecRepertoire, type NomsConnus, type RepertoireNoms } from '@/lib/administrateur-judiciaire/ia/pseudonymes'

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
    expect(lus({ message: 'Jean a appelé' })).toEqual([{ mot: 'Jean', regle: 'prénom', ecrit: 'Jean', extrait: 'Jean a appelé' }])
  })

  it('raison sociale : son seul mot propre bloque ; si elle en a plusieurs, il en faut deux voisins ; deux mots de métier sont du texte ordinaire', () => {
    for (const texte of ['Brumaire a livré', 'couverture en zinc', 'devis ABC', 'Net Hall a nettoyé', 'hall, net']) expect(refuse({ message: texte }), texte).toBe(true)
    for (const texte of ['Hall d’entrée (RDC)', 'prix net', 'contrôle sécurité incendie', 'atelier de plomberie']) expect(refuse({ message: texte }), texte).toBe(false)
    // Source « nom complet seulement » sans forme juridique : un mot seul ne bloque pas, deux mots voisins si.
    for (const texte of ['virement trevoux', 'Total des charges : 1 200 €', 'TOTAL HT']) expect(refuse({ message: texte }), texte).toBe(false)
    for (const texte of ['virement yannig trevoux', 'TREVOUX-YANNIG']) expect(refuse({ message: texte }), texte).toBe(true)
    // Signalé pour la mesure, sans bloquer.
    expect(lus({ message: 'Hall d’entrée' })).toEqual([{ mot: 'Hall', regle: 'mot', secondaire: true, ecrit: 'Hall', extrait: 'Hall d’entrée' }])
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

  // Reprise n° 2 du contrôle adverse (M2) : « Bernard » et « Michel », qui sont aussi des noms de famille répandus,
  // bloquent de nouveau dans une fiche de deux mots pleins (ils partaient depuis la reprise n° 2 du 22/12/2026).
  it('fiche « NOM Prénom » : le mot en capitales est le nom de famille, même s’il est un prénom courant ; sans indice, c’est le dernier mot ; un prénom qui est aussi un nom de famille répandu bloque toujours (M2)', () => {
    const noms = { coproprietaires: ['MARTIN Paul', 'THOMAS Bernard', 'Michel Simon'] }
    for (const texte of ['Martin a payé 300 euros', 'MARTIN doit 300 euros', 'Thomas conteste sa dette', 'Simon a écrit', 'michel simon', 'Bernard conteste', 'Michel a écrit']) expect(refuseAvec(noms, texte), texte).toBe(true)
    for (const texte of ['Paul a appelé']) expect(refuseAvec(noms, texte), texte).toBe(false)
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

/** Reprise n° 2 du 22/12/2026 : défauts relevés par les deux contrôles indépendants de la première reprise. */
describe('contrôle final — reprise n° 2 : deux mots, nom écrit en morceaux, codages, clés du code', () => {
  const base = (noms: Partial<NomsConnus>) => creerRepertoireNoms({ coproprietaires: [], prestataires: [], personnes: [], complets: [], proteges: [], ...noms })
  const refuseAvec = (noms: Partial<NomsConnus>, message: string) => motsEnCause(base(noms), { message }).some(bloque)

  it('règle des deux mots : un nom de famille neutre en bout de nom bloque avec chaque prénom, quel que soit le nombre de prénoms', () => {
    const noms = { coproprietaires: ['Jean-Pierre Le', 'LE Thi Hoa', 'Pierre de Kerlan'] }
    for (const texte of ['Pierre Le a payé', 'Jean Le a payé', 'Le, Pierre', 'le jean-pierre', 'Hoa Le a payé', 'LE Thi']) expect(refuseAvec(noms, texte), texte).toBe(true)
    // Une particule au milieu du nom n'est pas un nom de famille : « pierre de » reste du texte ordinaire.
    for (const texte of ['une pierre de taille', 'le lot de la cave', 'vu Jean puis le lot']) expect(refuseAvec(noms, texte), texte).toBe(false)
  })

  it('règle des deux mots : un mot propre d’une société et un de ses mots de métier, en tout ordre', () => {
    const noms = { prestataires: ['Net Hall Propreté', 'Atlantic Plomberie SARL'] }
    for (const texte of ['Hall Propreté a écrit', 'propreté, hall', 'Net Propreté passe jeudi', 'plomberie atlantic']) expect(refuseAvec(noms, texte), texte).toBe(true)
    for (const texte of ['propreté du hall', 'prix net', 'devis de plomberie']) expect(refuseAvec(noms, texte), texte).toBe(false)
  })

  it('nom de famille enregistré en un mot, écrit en morceaux (particule détachée, apostrophe, trait d’union, retour à la ligne, épelé)', () => {
    const noms = { coproprietaires: ['Erwan Legoff', 'Soizic Lhostis', 'Maël Lozach', 'Nolwenn McDonald', 'DELAFONTAINE Katell', 'Ondine Kervaliec'] }
    const formes = [
      'Le Goff a payé', 'LE GOFF doit', 'le-goff doit combien', 'Le-Goff doit', 'L\'Hostis a payé', 'L’Hostis a payé', 'Lozac\'h a payé', 'Lozac’h a payé',
      'De La Fontaine a payé', 'De Lafontaine a payé', 'Mc Donald a payé', 'MC DONALD', 'Ker-valiec doit', 'Ker/valiec', 'Ker\u00A0valiec', 'Ker\u2011valiec', 'Kerva\nliec',
      'K-e-r-v-a-l-i-e-c doit', 'K e r v a l i e c doit', 'K.E.R.V.A.L.I.E.C',
    ]
    for (const texte of formes) expect(refuseAvec(noms, texte), texte).toBe(true)
    // Le mot en cause est rendu tel qu'il est enregistré.
    expect(motsEnCause(base(noms), { message: 'Le Goff a payé' }).filter(bloque)).toEqual([{ mot: 'Legoff', regle: 'collé', lu: 'Le Goff', ecrit: 'Le Goff', extrait: 'Le Goff a payé' }])
  })

  it('morceaux qui ne sont que des mots-outils (« si mon ») : pas un nom écrit en morceaux', () => {
    const noms = { coproprietaires: ['Paul Simon', 'Luc Dubois'] }
    expect(refuseAvec(noms, 'si mon voisin est d’accord')).toBe(false)
    // Reprise n° 3 du 23/12/2026 : article et mot courant en minuscules, séparés par une espace : plus un refus (essai
    // inversé en connaissance de cause, point P1-j). Avec une majuscule hors début de phrase, le doute reste.
    expect(refuseAvec(noms, 'traitement du bois')).toBe(false)
    expect(refuseAvec(noms, 'Relance : voir Du Bois demain')).toBe(true)
  })

  it('octets qui ne sont pas de l’UTF-8 : lus en Latin-1 ; hexadécimal en minuscules ; texte mal décodé ; accent posé à côté de la lettre', () => {
    const noms = { coproprietaires: ['Yves Tréguidel', 'Ondine Kervaliec', 'Émile Évenou'] }
    const formes = [
      'Tr=E9guidel doit 300 euros', 'Tr%E9guidel doit 300 euros', 'Tr=c3=a9guidel doit', '=4bervaliec doit', 'TrÃ©guidel doit', 'Ã‰venou doit', 'Tre´guidel doit', 'Tr´eguidel doit',
      '&#75ervaliec doit', 'Tr&eacuteguidel doit', String.raw`\x4Bervaliec doit`, '%u004Bervaliec doit', 'Ker<!-- -->valiec doit', 'Ker<!--x-->valiec', 'Kervalıec doit',
    ]
    for (const texte of formes) expect(refuseAvec(noms, texte), texte).toBe(true)
    for (const texte of ['total=de la somme', 'remise de 100% accordée', 'a = b + c']) expect(refuseAvec(noms, texte), texte).toBe(false)
  })

  // Reprise n° 2 du contrôle adverse (M2) : « Michel » est aussi un nom de famille répandu, il bloque de nouveau.
  it('prénom d’une fiche faite de prénoms courants : le dernier mot tient la place du nom de famille ; un prénom qui est aussi un nom de famille répandu bloque aussi (M2)', () => {
    const noms = { coproprietaires: ['Nathalie Martin', 'Michel Simon'] }
    for (const texte of ['Bonne journée, Nathalie', 'Cordialement, Nathalie']) expect(refuseAvec(noms, texte), texte).toBe(false)
    for (const texte of ['Martin a payé', 'Simon a écrit', 'simon michel', 'Nathalie Martin', 'Michel a écrit']) expect(refuseAvec(noms, texte), texte).toBe(true)
  })

  // Reprise n° 2 du contrôle adverse (m-3), choix figé : la règle du sigle (M-B) vaut aussi pour un nom de famille de
  // trois ou quatre lettres écrit en capitales dans une fiche « Prénom NOM » ; rien ne distingue « BRUN » de « NPAI ».
  it('reprise n° 2 du contrôle adverse (m-3) : nom de famille de trois ou quatre lettres en capitales dans une fiche « Prénom NOM » — le prénom bloque aussi (choix figé)', () => {
    const noms = { coproprietaires: ['Pierre BRUN', 'Marie ROY'] }
    for (const texte of ['Pierre a appelé', 'Cordialement, Marie', 'BRUN a payé', 'Roy a payé']) expect(refuseAvec(noms, texte), texte).toBe(true)
    // Cinq lettres ou plus : c'est le nom de famille, le prénom part.
    expect(refuseAvec({ coproprietaires: ['Pierre BRUNET'] }, 'Pierre a appelé')).toBe(false)
  })

  it('clés produites par le code : non lues ; toute autre clé reste lue', () => {
    const repertoireCles = base({ coproprietaires: ['Wei Lu', 'Jeanne Mode', 'Paul Jour', 'Luc Note'] })
    const corps = { dateDuJour: '2026-12-22', contexte: { mode: 'réel', notificationsRecentes: [{ titre: 'x', lu: true }], prestataires: [{ note: 4 }] } }
    const clesDuCode = new Set(['dateDuJour', 'contexte', 'mode', 'notificationsRecentes', 'titre', 'lu', 'prestataires', 'note'])
    expect(motsEnCause(repertoireCles, corps).some(bloque)).toBe(true)
    expect(motsEnCause(repertoireCles, corps, { clesDuCode })).toEqual([])
    expect(motsEnCause(repertoireCles, { contexte: { Lu: 1 } }, { clesDuCode }).some(bloque)).toBe(true)
    expect(motsEnCause(repertoireCles, { contexte: { titre: 'Lu a payé' } }, { clesDuCode }).some(bloque)).toBe(true)
  })

  it('durée : un historique de courriels en HTML (liens encodés, entités, césures) se lit vite', () => {
    const noms = { coproprietaires: Array.from({ length: 1000 }, (_v, i) => `Prenom${i} Nomdefamille${String.fromCodePoint(97 + (i % 26))}${String.fromCodePoint(97 + ((i * 7) % 26))}x${i % 10 === 0 ? 'y' : 'z'}`) }
    const paragraphe = '<p>Bonjour,&nbsp;la fuite du 3<sup>e</sup> &eacute;tage persiste&nbsp;; voir <a href="https://exemple.fr/doc%20sign%C3%A9.pdf?x=1&amp;y=2">le devis sign&eacute;</a> de l’entre-\nprise S.A.R.L. du b&acirc;timent.</p>\n'
    const historique = Array.from({ length: 20 }, (_v, i) => ({ role: i % 2 ? 'assistant' : 'user', content: paragraphe.repeat(30) }))
    const repertoireGrand = base(noms)
    motsEnCause(repertoireGrand, { message: 'x' })
    const debut = performance.now()
    expect(motsEnCause(repertoireGrand, { historique }).some(bloque)).toBe(false)
    const duree = performance.now() - debut
    console.info(`[contrôle final, historique HTML] ${JSON.stringify(historique).length} caractères lus en ${Math.round(duree)} ms`)
    // Mesuré seul : voir la ligne ci-dessus. Borne large : la suite entière tourne en parallèle sur une machine chargée.
    expect(duree).toBeLessThan(4000)
  })
})

/** Reprise n° 3 du 23/12/2026 : défauts relevés par les deux contrôles indépendants de la reprise n° 2. */
describe('contrôle final — reprise n° 3 : fiche sans indice sûr, échappements, nom en morceaux, profondeur', () => {
  const base = (noms: Partial<NomsConnus>) => creerRepertoireNoms({ coproprietaires: [], prestataires: [], personnes: [], complets: [], proteges: [], ...noms })
  const refuseAvec = (noms: Partial<NomsConnus>, message: string) => motsEnCause(base(noms), { message }).some(bloque)

  it('fiche sans indice sûr du nom de famille (capitales partout, virgule, mention, mot après le nom, plus de deux mots) : tous ses prénoms courants bloquent', () => {
    const fiches = [
      'MARTIN NATHALIE', 'M. MARTIN NATHALIE', 'Nathalie Martin (indivision)', 'Nathalie Martin et son épouse', 'Nathalie Martin - lot 12', 'M. et Mme Martin Nathalie et Gilles',
      'Indivision Martin Bernard', 'Martin, Nathalie', 'Martin Nathalie Gilles', 'Nathalie Martin épouse Bernard',
    ]
    for (const fiche of fiches) {
      for (const texte of ['Martin n’a pas réglé ses charges du trimestre.', 'Relance à faire : MARTIN doit 3 000 €.']) expect(refuseAvec({ coproprietaires: [fiche] }, texte), `${fiche} : ${texte}`).toBe(true)
    }
    // Un prestataire enregistré comme une personne, tout en capitales.
    expect(refuseAvec({ prestataires: ['MARTIN PAUL'] }, 'Martin doit passer jeudi.')).toBe(true)
    // Le prix : dans ces fiches, le prénom bloque aussi.
    expect(refuseAvec({ coproprietaires: ['MARTIN NATHALIE'] }, 'Cordialement, Nathalie')).toBe(true)
  })

  it('fiche « Prénom Nom » nue (civilité, initiale, particule et prénom composé admis) : seul le dernier mot plein tient la place du nom de famille', () => {
    for (const fiche of ['Nathalie Martin', 'Mme Nathalie Martin', 'Nathalie P. Martin', 'Nathalie de Martin', 'Anne-Nathalie Martin']) {
      expect(refuseAvec({ coproprietaires: [fiche] }, 'Martin a payé'), fiche).toBe(true)
      expect(refuseAvec({ coproprietaires: [fiche] }, 'Cordialement, Nathalie'), fiche).toBe(false)
    }
    // Prénom composé relié par un trait d'union : un seul prénom, le nom de famille reste le dernier mot.
    const noms = { coproprietaires: ['Yves-Marie Trémeur', 'Jean-Pierre Le', 'Anne Le'] }
    for (const texte of ['Bonne journée, Yves', 'Jean a appelé', 'une pierre de taille', 'vu Anne puis le lot']) expect(refuseAvec(noms, texte), texte).toBe(false)
    // Reprise n° 3 du contrôle adverse (R5) : « Marie » est aussi un nom de famille répandu ; comme « Martin » de
    // « Jean-Martin Trémeur » depuis M2, il bloque seul dans une fiche de deux unités, prénom composé compris.
    expect(refuseAvec(noms, 'Cordialement, Marie')).toBe(true)
  })

  it('échappement « \\uXXXX » : quatre chiffres exactement, la lettre a à f qui suit reste une lettre du nom ; forme à accolades', () => {
    const noms = { coproprietaires: ['Ondine Kervaliec', 'Luc Médard', 'Enora Lefèbvre', 'Soazig Créach'] }
    const formes = [
      String.raw`Relance \u004bervaliec envoyée.`, String.raw`\u004Bervaliec`, String.raw`M\u00e9dard doit 3 000 €.`, String.raw`{"debiteur":"Lef\u00e8bvre","solde":1200}`,
      String.raw`Cr\u00e9ach doit 3 000 €.`, String.raw`\u{4B}ervaliec doit`, String.raw`M\u{e9}dard doit`, String.raw`M\u{0000e9}dard doit`,
    ]
    for (const texte of formes) expect(refuseAvec(noms, texte), texte).toBe(true)
  })

  it('entité numérique à zéros de tête, « &shy » sans point-virgule, balise écrite en entités, lettres que la décomposition ne replie pas', () => {
    const noms = { coproprietaires: ['Ondine Kervaliec', 'Jan Wałęsa', 'Søren Østergård', 'Milan Đorđević', 'Yves Lebœuf', 'Paul Besançon', 'Gwenn Cloâtre', 'Tugdual Hénaff'] }
    const formes = [
      '&#0000000075;ervaliec doit', '&#x000000004B;ervaliec doit', 'Ker&shyvaliec doit', 'Ker&lt;b&gt;valiec&lt;/b&gt; doit', 'Ker&LT;b&GT;valiec doit',
      'Walesa a payé', 'WALESA', 'Ostergard a payé', 'Dordevic a payé', 'Leboeuf a payé', 'Lebœuf a payé', 'LEBŒUF',
      'Besan=E7on doit', 'Clo%E2tre doit', 'H=EAnaff doit',
    ]
    for (const texte of formes) expect(refuseAvec(noms, texte), texte).toBe(true)
    // Le jeton d'une donnée masquée, écrit en entités, n'est pas lu non plus.
    expect(motsEnCause(base({ prestataires: ['EDF'] }), { message: 'Écrire à &lt;email:3edf9a01&gt;' })).toEqual([])
  })

  it('nom écrit en morceaux : recollé seulement si un morceau porte une majuscule hors début de phrase ou si le séparateur n’est pas une espace', () => {
    const noms = { coproprietaires: ['Erwan Legoff', 'Sylvie Laporte', 'Jean Lemaire', 'Luc Dubois', 'Paul Legrand', 'Ondine Kervaliec', 'Yves Delacour'], prestataires: ['A.B.C. Plomberie'] }
    const partent = [
      'La porte du garage ne ferme plus depuis mardi.', 'Remplacement de la serrure de la porte d’entrée.', 'Le maire a pris un arrêté de péril.', 'Traitement du bois de la charpente.',
      'Peux-tu vérifier le grand livre de l’exercice 2025 ?', 'Le grand livre est à jour.', 'le grand-livre', 'Objet : La porte du local', 'Accès par le portillon de la cour.',
      'Ravalement des bâtiments A, B, C voté.', 'Lots a, b, c', 'lots a b c',
    ]
    for (const texte of partent) expect(refuseAvec(noms, texte), texte).toBe(false)
    const refuses = [
      'Le Goff a payé', 'LE GOFF doit', 'VIR SEPA LE GOFF', 'Relance : voir Le goff demain', 'Le-Goff doit', 'le-goff doit', 'le/goff', 'le\ngoff', 'La Porte a payé', 'relance Du Bois',
      'De La Cour a payé', 'Kerva liec'.replace(' ', '\u00A0'), 'Ker valiec'.replace(' ', '/'), 'Escaliers A B C D : peinture', 'devis A-B-C', 'K e r v a l i e c doit', 'k e r v a l i e c doit', 'K-e-r-v-a-l-i-e-c',
    ]
    for (const texte of refuses) expect(refuseAvec(noms, texte), texte).toBe(true)
    // Limites écrites (L1) : en minuscules et séparés par une espace, les morceaux d'un nom partent ; des lettres séparées
    // par des virgules ne sont pas une épellation.
    for (const texte of ['le goff doit combien', 'kerva liec doit', 'K, e, r, v, a, l, i, e, c']) expect(refuseAvec(noms, texte), texte).toBe(false)
    // L'ancienne règle (tout recoller) reste signalée pour la mesure, sans bloquer (point P1-j) ; le passage lu est rendu.
    expect(motsEnCause(base(noms), { message: 'la porte du garage' })).toEqual([{ mot: 'Laporte', regle: 'collé', secondaire: true, lu: 'la porte', ecrit: 'la porte', extrait: 'la porte du garage' }])
    expect(motsEnCause(base(noms), { message: 'voir La Porte' }).filter(bloque)).toEqual([{ mot: 'Laporte', regle: 'collé', lu: 'La Porte', ecrit: 'La Porte', extrait: 'voir La Porte' }])
    // Reprise n° 2 du contrôle adverse (M3) : le mot collé désigne le nom entier qu'il fait, plus seulement sa tête.
    expect(motsEnCause(base(noms), { message: 'pièce ondinekervaliec' }).filter(bloque)).toEqual([{ mot: 'Ondine Kervaliec', regle: 'collé', lu: 'ondinekervaliec', ecrit: 'ondinekervaliec', extrait: 'pièce ondinekervaliec' }])
  })

  it('nom de famille fait de mots neutres seulement (« Le Dû », « Le Bien ») : sa suite bloque quand le second mot porte une majuscule', () => {
    const noms = { coproprietaires: ['Paul Le Dû', 'Erwan Le Bien'] }
    for (const texte of ['Le Dû conteste sa quote-part.', 'Relance LE DU envoyée.', 'voir Le Dû', 'Le Bien conteste']) expect(refuseAvec(noms, texte), texte).toBe(true)
    for (const texte of ['Il reste à réclamer le dû.', 'Le dû est de 300 €.', 'le bien immobilier', 'Le bien est vendu.', 'ni le ni la']) expect(refuseAvec(noms, texte), texte).toBe(false)
  })

  it('« sa », « ei » : une forme juridique seulement en capitales, ou en tête ou en fin de nom', () => {
    // « sa » au milieu d'une fiche de personne n'en fait pas une société : son nom de famille bloque seul.
    expect(refuseAvec({ coproprietaires: ['M. Kervaliec Yann et sa fille'] }, 'Kervaliec doit 3 000 €.')).toBe(true)
    // Témoins : société à deux mots propres, forme juridique en capitales ou en fin de nom — un seul mot ne bloque pas.
    for (const fiche of ['Pradigou Lanvern SA', 'SA Pradigou Lanvern', 'Pradigou SA Lanvern', 'Pradigou Lanvern sa']) expect(refuseAvec({ prestataires: [fiche] }, 'Lanvern a écrit'), fiche).toBe(false)
  })

  it('au-delà de la profondeur maximale : le contrôle échoue (l’envoi est refusé) au lieu d’ignorer ce qu’il ne lit pas', () => {
    const imbriquer = (niveaux: number, valeur: unknown): unknown => (niveaux === 0 ? valeur : { n: imbriquer(niveaux - 1, valeur) })
    const repertoireProfond = base({ coproprietaires: ['Ondine Kervaliec'] })
    expect(motsEnCause(repertoireProfond, imbriquer(40, 'kervaliec doit 300')).some(bloque)).toBe(true)
    expect(() => motsEnCause(repertoireProfond, imbriquer(60, 'kervaliec doit 300'))).toThrow(RangeError)
    expect(() => motsEnCause(repertoireProfond, imbriquer(60, ['rien']))).toThrow(RangeError)
  })
})

/** Reprise n° 4 du 23/12/2026 : défauts relevés par les deux contrôles indépendants de la reprise n° 3. */
describe('contrôle final — reprise n° 4 : fiche « Nom + initiale », couples, civilité devant un nom encodé, décodages', () => {
  const base = (noms: Partial<NomsConnus>) => creerRepertoireNoms({ coproprietaires: [], prestataires: [], personnes: [], complets: [], proteges: [], ...noms })
  const refuseAvec = (noms: Partial<NomsConnus>, message: string) => motsEnCause(base(noms), { message }).some(bloque)

  it('fiche « Nom + initiale » ou « Nom + particule » : rien ne montre le nom de famille, le prénom courant bloque', () => {
    const fiches: ReadonlyArray<readonly [string, string]> = [
      ['MARTIN P.', 'Martin'], ['Martin P.', 'Martin'], ['M. MARTIN P.', 'Martin'], ['Mme Martin N', 'Martin'], ['Martin J.-P.', 'Martin'], ['BERNARD A', 'Bernard'], ['Thomas de', 'Thomas'],
    ]
    for (const [fiche, nom] of fiches) {
      for (const texte of [`${nom} doit 3 000 €.`, `Relance : ${nom.toUpperCase()} doit 3 000 €.`]) expect(refuseAvec({ coproprietaires: [fiche] }, texte), `${fiche} : ${texte}`).toBe(true)
    }
    // Témoins : un nom de famille qui est une particule courante (« Le », « Lê ») reste gardé par la règle des deux mots.
    for (const fiche of ['Anne Le', 'Jean-Pierre Le', 'Paul Do']) {
      for (const texte of ['vu Anne puis le lot', 'Jean a appelé', 'Paul a écrit']) expect(refuseAvec({ coproprietaires: [fiche] }, texte), `${fiche} : ${texte}`).toBe(false)
    }
    expect(refuseAvec({ coproprietaires: ['Anne Le'] }, 'Anne Le a payé')).toBe(true)
  })

  it('« SA » dans une fiche tout en capitales : une forme juridique seulement en tête ou en fin de nom', () => {
    for (const fiche of ['KERVALIEC YANN ET SA FILLE', 'M. KERVALIEC YANN OU SA FEMME']) expect(refuseAvec({ coproprietaires: [fiche] }, 'Kervaliec doit 3 000 €.'), fiche).toBe(true)
    // Témoins : société à deux mots propres, tout en capitales, forme juridique en tête ou en fin de nom.
    for (const fiche of ['PRADIGOU LANVERN SA', 'SA PRADIGOU LANVERN']) expect(refuseAvec({ prestataires: [fiche] }, 'Lanvern a écrit'), fiche).toBe(false)
  })

  it('civilités de tête d’un couple et « Succession » : la fiche reste une fiche « Prénom Nom », son prénom ne bloque pas', () => {
    const fiches = [
      'M. et Mme Nathalie Martin', 'Monsieur et Madame Nathalie Martin', 'Mme et M. Nathalie Martin', 'M et Mme Nathalie Martin', 'MR ET MME Nathalie Martin', 'M. ou Mme Nathalie Martin',
      'M. & Mme Nathalie Martin', 'M./Mme Nathalie Martin', 'Succession Nathalie Martin', 'Succession de Mme Nathalie Martin',
    ]
    for (const fiche of fiches) {
      for (const texte of ['Cordialement, Nathalie', 'Bonjour Nathalie,']) expect(refuseAvec({ coproprietaires: [fiche] }, texte), `${fiche} : ${texte}`).toBe(false)
      expect(refuseAvec({ coproprietaires: [fiche] }, 'Martin a payé'), fiche).toBe(true)
    }
    // Le format d'un logiciel de syndic, nom de famille en capitales : inchangé.
    expect(refuseAvec({ coproprietaires: ['M. et Mme KERVALIEC Jean'] }, 'Bonjour Jean,')).toBe(false)
    // Doute gardé (point P1-e) : une indivision ou des consorts peuvent réunir plusieurs familles, tous les prénoms bloquent.
    for (const fiche of ['Indivision Nathalie Martin', 'Consorts Martin Nathalie', 'M. et Mme Martin Nathalie et Gilles']) {
      for (const texte of ['Cordialement, Nathalie', 'Martin a payé']) expect(refuseAvec({ coproprietaires: [fiche] }, texte), `${fiche} : ${texte}`).toBe(true)
    }
  })

  it('LIMITE écrite (L7) : un prestataire d’un seul mot qui est un mot de métier ou un mot-outil ne bloque pas', () => {
    for (const [fiche, texte] of [['Confort', 'Confort doit passer jeudi.'], ['Atlantique', 'Atlantique doit passer jeudi.'], ['Plus', 'Plus doit passer jeudi.']] as const) {
      expect(refuseAvec({ prestataires: [fiche] }, texte), fiche).toBe(false)
    }
    // Témoins : un prénom courant, ou le mot d'une personne de la base, bloque.
    expect(refuseAvec({ prestataires: ['Martin'] }, 'Martin doit passer jeudi.')).toBe(true)
    expect(refuseAvec({ prestataires: ['Petit'], coproprietaires: ['Rose Petit'] }, 'Petit doit passer jeudi.')).toBe(true)
  })

  it('entité encodée deux fois, entités et lettres barrées de plus, « \\U » et octal, autres balises', () => {
    const noms = { coproprietaires: ['Yves Tréguidel', 'Ondine Kervaliec', 'Jan Wałęsa', 'Gudrun Sigurðsson', 'Luc Médard'] }
    const formes = [
      'Tr&amp;amp;#233;guidel doit', 'Tr&amp;amp;amp;eacute;guidel doit', 'Wa&lstrok;&eogon;sa a payé', 'Sigur&eth;sson a payé', 'Sigurdsson a payé', 'SIGURÐSSON',
      String.raw`\U0000004Bervaliec doit`, String.raw`M\303\251dard doit`, String.raw`\113ervaliec doit`, String.raw`M\351dard doit`,
      'Ker<?x y?>valiec doit', 'Ker<![CDATA[valiec]]> doit', 'Ker<b>va< /b>liec doit', 'Ker<<b>b>valiec doit', 'Ker<!<!-- -->-- -->valiec doit',
    ]
    for (const texte of formes) expect(refuseAvec(noms, texte), texte).toBe(true)
    for (const texte of [String.raw`chemin C:\100\200 du dossier`, 'R&D et S&P', 'si a < b alors c > d']) expect(refuseAvec(noms, texte), texte).toBe(false)
  })

  it('morceaux recollés d’un mot collé : le pluriel d’un nom à majuscule intérieure se lit dans un mot plus long', () => {
    // Seule la lecture des morceaux recollés le voit : « mc » et « donalds » ne font pas un nom écrit en morceaux.
    expect(refuseAvec({ coproprietaires: ['Yann McDonald'] }, 'ListeDesMcDonalds.pdf')).toBe(true)
  })

  it('civilité devant un nom encodé ou coupé : le remplacement de la personne citée ne cache pas le début du nom', () => {
    const noms = { coproprietaires: ['Maël Tréguidel', 'Luc Médard', 'Anne Lefèbvre', 'Hervé Hénaff', 'Paul Besançon', 'Ondine Kervaliec'], complets: [{ role: 'Personne' as const, nom: 'TREVOUX YANNIG' }] }
    const repertoireCite = base(noms)
    const refuseApresRemplacement = (message: string) => {
      const { donnees, citees } = pseudonymiserAvecRepertoire({ message }, repertoireCite)
      return { envoye: donnees.message, refuse: motsEnCause(repertoireCite, donnees, { citees }).some(bloque) }
    }
    const formes = [
      'Relance de Mme Tr&eacute;guidel reçue.', 'Mme Tr=E9guidel a écrit', 'Mme Tr=C3=A9guidel a écrit', 'Mme Tr&#233;guidel a écrit', String.raw`{"debiteur":"M. M\u00e9dard"}`, 'Mme TrÃ©guidel a écrit',
      'Mme Tre´guidel a écrit', 'Monsieur H&eacute;naff a écrit', 'Madame Lef&egrave;bvre a écrit', 'Maître Besan&ccedil;on a écrit', 'Mme Ker<b>valiec</b> a écrit', 'Mme Ker&shy;valiec a écrit',
      'Relance de Mme Tré-\nguidel reçue.', 'Mme Ker valiec a écrit', 'Mme Ker\nvaliec a écrit', 'Client : M. Tr=E9guidel',
    ]
    for (const texte of formes) expect(refuseApresRemplacement(texte), texte).toMatchObject({ refuse: true })
    // Témoins : une personne citée absente de la base, ou connue par une source secondaire, part sous son pseudonyme.
    const partent: ReadonlyArray<readonly [string, string]> = [
      ['Mme Velasque a payé.', 'Personne 1 a payé.'], ['<b>Mme Velasque</b> a payé', '<b>Personne 1</b> a payé'], ['Mme Velasque&nbsp;a payé', 'Personne 1&nbsp;a payé'],
      ['M. Trevoux a payé.', 'Personne 1 a payé.'], ['MM. Velasque et Ystarion sont venus', 'MM. Personne 1 et Personne 2 sont venus'],
    ]
    for (const [texte, envoye] of partent) expect(refuseApresRemplacement(texte), texte).toEqual({ envoye, refuse: false })
    // Un numéro de pseudonyme déjà écrit dans les données n'est celui de personne : rien n'y est rétabli.
    expect(refuseApresRemplacement('La personne 1 du lot 9, puis Mme Velasque')).toEqual({ envoye: 'La personne 1 du lot 9, puis Personne 2', refuse: false })
  })
})

describe('contrôle final — reprise n° 5 : initiale collée au nom, capitales jugées après le doute, mot d’un lot', () => {
  const base = (noms: Partial<NomsConnus>) => creerRepertoireNoms({ coproprietaires: [], prestataires: [], personnes: [], complets: [], proteges: [], ...noms })
  const refuseAvec = (noms: Partial<NomsConnus>, valeur: unknown) => motsEnCause(base(noms), valeur).some(bloque)
  const textes = (nom: string) => [`${nom} n’a pas réglé ses charges.`, `relancer ${nom.toLowerCase()} demain`, `Relance : ${nom.toUpperCase()} doit 3 000 €.`]

  it('civilité ou initiale collée au nom sans point (« M.MARTIN PAUL ») : ce n’est pas une initiale, le prénom courant bloque', () => {
    for (const [fiche, nom] of [['M.MARTIN PAUL', 'Martin'], ['M.MARTIN Paul', 'Martin'], ['A.MARTIN PAUL', 'Martin'], ['J.P.MARTIN Paul', 'Martin'], ['M.BERNARD THOMAS', 'Bernard']] as const) {
      for (const texte of textes(nom)) expect(refuseAvec({ coproprietaires: [fiche] }, { message: texte }), `${fiche} : ${texte}`).toBe(true)
    }
    // Témoins : des initiales pointées, la dernière avec ou sans point, restent des initiales (fiche « Prénom Nom »).
    for (const fiche of ['Nathalie J.P Martin', 'Nathalie J.-P. Martin', 'Nathalie J.P. Martin', 'Nathalie P. Martin']) {
      expect(refuseAvec({ coproprietaires: [fiche] }, { message: 'Martin a payé' }), fiche).toBe(true)
      expect(refuseAvec({ coproprietaires: [fiche] }, { message: 'Cordialement, Nathalie' }), fiche).toBe(false)
    }
  })

  it('mention ou mot voisin en capitales à côté d’un nom en minuscules : le doute est jugé d’abord, tous les prénoms courants bloquent', () => {
    const fiches = [
      ['Paul Martin - LOT 12', 'Martin'], ['Martin Paul (LOT 12)', 'Martin'], ['Paul Martin (USUFRUITIER)', 'Martin'], ['Paul Martin BAT A', 'Martin'],
      ['Nathalie Martin née KERVALIEC', 'Martin'], ['Paul MARTIN et Marie Thomas', 'Thomas'], ['M. MARTIN née Thomas', 'Thomas'],
    ] as const
    for (const [fiche, nom] of fiches) {
      for (const texte of textes(nom)) {
        expect(refuseAvec({ coproprietaires: [fiche] }, { message: texte }), `${fiche} : ${texte}`).toBe(true)
        expect(refuseAvec({ coproprietaires: [fiche] }, { contexte: { notes: { [texte]: 1 } } }), `${fiche}, clé d'objet : ${texte}`).toBe(true)
      }
    }
    // Témoins : sans doute, les capitales restent un indice sûr (« MARTIN Paul », « Paul MARTIN ») ; le prénom écrit en
    // minuscules part.
    for (const fiche of ['MARTIN Paul', 'Paul MARTIN', 'M. et Mme MARTIN Paul']) {
      expect(refuseAvec({ coproprietaires: [fiche] }, { message: 'Martin a payé' }), fiche).toBe(true)
      expect(refuseAvec({ coproprietaires: [fiche] }, { message: 'Cordialement, Paul' }), fiche).toBe(false)
    }
  })

  // Tour 6 (décision du 23/12/2026) : essai inversé. L'exception de la reprise n° 5 (le mot d'un lot suivi d'un numéro ou
  // d'une lettre ne bloquait pas seul) est retirée : elle laissait partir « Lot » porté comme nom (« Jean Paul Lot 3 »).
  it('mot d’un lot suivi d’un numéro ou d’une lettre (« LOT 12 », « BAT A », « APPT 3 ») : il bloque seul, comme tout mot propre de la fiche (tour 6)', () => {
    for (const [fiche, texte] of [['Paul Bernard - LOT 12', 'Relancer le lot 4 avant jeudi.'], ['Paul Martin BAT A', 'Accès au bat A par la cour.'], ['Paul Martin APPT 3', 'L’appt 3 est vide.'], ['Erwan Kerbrat (Bât. B, lot n° 4)', 'Le bât. C est en travaux.']] as const) {
      expect(refuseAvec({ coproprietaires: [fiche] }, { message: texte }), `${fiche} : ${texte}`).toBe(true)
    }
    // Témoins : écrit aussi comme un nom, ou avec moins de deux autres mots pleins, il reste un mot du nom ; une autre
    // fiche qui le porte comme nom le fait bloquer.
    for (const fiche of ['Paul Lot', 'Paul Lot - lot 12', 'Paul Lot 12']) expect(refuseAvec({ coproprietaires: [fiche] }, { message: 'Lot a payé ses charges.' }), fiche).toBe(true)
    expect(refuseAvec({ coproprietaires: ['Paul Bernard - LOT 12', 'Yann Lot'] }, { message: 'Relancer le lot 4 avant jeudi.' })).toBe(true)
  })
})

describe('contrôle final — tour 6 (décision du 23/12/2026) : fiches qui ne montrent pas sûrement leur nom de famille', () => {
  const base = (noms: Partial<NomsConnus>) => creerRepertoireNoms({ coproprietaires: [], prestataires: [], personnes: [], complets: [], proteges: [], ...noms })
  const textes = (nom: string) => [`${nom} n’a pas réglé ses charges.`, `relancer ${nom.toLowerCase()} demain`, `Relance : ${nom.toUpperCase()} doit 3 000 €.`]
  /** Le mot cité seul est signalé par une règle qui bloque (le mot rendu est la graphie de la fiche, comparée sans la casse). */
  const signale = (fiche: string, valeur: unknown, nom: string) =>
    motsEnCause(base({ coproprietaires: [fiche] }), valeur).some((lu) => bloque(lu) && lu.mot.toLowerCase() === nom.toLowerCase())

  it('initiales collées ou séparées, deux lettres en capitales, mention ou fonction après le nom, initiale finale, mot d’un lot porté comme nom : le mot cité seul bloque, à chaque place et en clé d’objet', () => {
    const fiches = [
      // Le sigle que la lecture fabrique avec les lettres seules (« JP » de « J.P.Martin ») n'est pas un mot écrit.
      ['J.P.Martin', 'Martin'], ['J.-P.Martin', 'Martin'], ['A.B.Thomas', 'Thomas'], ['M. P.Martin', 'Martin'], ['J. P. Martin', 'Martin'],
      // Un mot de deux lettres en capitales à côté d'un prénom courant n'est pas un nom de famille sûr.
      ['JP Martin', 'Martin'], ['Martin JP', 'Martin'],
      // Une mention ou une fonction n'est jamais le nom de famille.
      ['Mme Martin BAT A', 'Martin'], ['M. Martin SYNDIC', 'Martin'], ['Martin USUFRUITIER', 'Martin'], ['Thomas LOCATAIRE', 'Thomas'],
      // Initiale en fin de fiche : jugée avant la règle des capitales.
      ['MARTIN Paul P.', 'Martin'], ['MARTIN Paul P.', 'Paul'],
      // Mot d'un lot porté comme nom de famille.
      ['Jean Paul Lot 3', 'Lot'], ['Yann Kervaliec et Marie Lot A.', 'Lot'],
    ] as const
    const echecs: string[] = []
    for (const [fiche, nom] of fiches) {
      for (const texte of textes(nom)) {
        if (!signale(fiche, { message: texte }, nom)) echecs.push(`${fiche} : ${texte}`)
        if (!signale(fiche, { contexte: { notes: { [texte]: 1 } } }, nom)) echecs.push(`${fiche}, clé d'objet : ${texte}`)
      }
    }
    expect(echecs).toEqual([])
  })

  it('témoins : fiche « Prénom Nom » sûre, initiales pointées devant le nom, nom de famille neutre — le prénom courant part', () => {
    for (const fiche of ['Nathalie Martin', 'Nathalie J.P. Martin', 'M. et Mme Nathalie Martin', 'MARTIN Paul']) {
      expect(signale(fiche, { message: 'Martin a payé' }, 'Martin'), fiche).toBe(true)
    }
    for (const [fiche, prenom] of [['Nathalie Martin', 'Nathalie'], ['Nathalie J.P. Martin', 'Nathalie'], ['MARTIN Paul', 'Paul'], ['Anne Le', 'Anne']] as const) {
      expect(signale(fiche, { message: `Cordialement, ${prenom}` }, prenom), fiche).toBe(false)
    }
  })
})

/**
 * Décision du 23/12/2026 : quand il ne reste que des mots douteux, la personne est consultée (ia/envoi-ia.ts). Le choix
 * porte sur la graphie EXACTE écrite (casse et accents compris) : le contrôle la rend pour chaque signalement, avec un
 * extrait à montrer, et laisse passer les graphies tranchées « mot ordinaire » (`admis`).
 */
describe('contrôle final — graphie écrite, extrait et graphies admises (décision du 23/12/2026)', () => {
  const base = (noms: Partial<NomsConnus>) => creerRepertoireNoms({ coproprietaires: [], prestataires: [], personnes: [], complets: [], proteges: [], ...noms })
  const petit = base({ coproprietaires: ['Rose Petit'] })
  const kervaliec = base({ coproprietaires: ['Ondine Kervaliec'] })
  const bloquants = (repertoireLu: RepertoireNoms, message: string, options?: OptionsControle) => motsEnCause(repertoireLu, { message }, options).filter(bloque)

  it('graphie écrite rendue pour chaque règle', () => {
    expect(bloquants(petit, 'Reprendre le petit mur du jardin.')).toEqual([{ mot: 'Petit', regle: 'mot', ecrit: 'petit', extrait: 'Reprendre le petit mur du jardin.' }])
    expect(bloquants(petit, 'PETIT')).toEqual([{ mot: 'Petit', regle: 'mot', ecrit: 'PETIT', extrait: 'PETIT' }])
    expect(motsEnCause(base({ coproprietaires: ['Sylvie Laporte'] }), { message: 'la porte du garage' })).toMatchObject([{ mot: 'Laporte', regle: 'collé', ecrit: 'la porte' }])
    expect(bloquants(kervaliec, 'Relance KERVALIEC, Ondine demain')).toContainEqual(expect.objectContaining({ regle: 'suite', ecrit: 'KERVALIEC, Ondine' }))
    // Même mot sous deux graphies : deux signalements ; la même graphie deux fois : un seul.
    expect(bloquants(petit, 'Petit a appelé pour le petit mur ; le petit mur attendra.').map(({ mot, ecrit }) => [mot, ecrit])).toEqual([['Petit', 'Petit'], ['Petit', 'petit']])
  })

  it('extrait : le passage et au plus quatre mots de part et d’autre, tels qu’ils sont écrits, espaces repliées', () => {
    const [signale] = bloquants(petit, 'un deux trois quatre cinq six le petit mur du jardin a été refait hier\nsoir.')
    expect(signale.extrait).toBe('quatre cinq six le petit mur du jardin a')
    const [suite] = bloquants(kervaliec, 'Relance\nKERVALIEC,\u00A0Ondine').filter(({ regle }) => regle === 'suite')
    expect(suite.extrait).toBe('Relance KERVALIEC, Ondine')
  })

  it('admis : la graphie tranchée « mot ordinaire » n’est plus rendue, une autre graphie du même mot si ; jamais une suite de deux mots d’un nom', () => {
    expect(motsEnCause(petit, { message: 'le petit mur, M. PETIT' }, { admis: new Set(['petit']) })).toEqual([{ mot: 'Petit', regle: 'mot', ecrit: 'PETIT', extrait: 'le petit mur, M. PETIT' }])
    expect(motsEnCause(petit, { message: 'le petit mur' }, { admis: new Set(['petit']) })).toEqual([])
    // Une suite reste rendue même si sa graphie est admise : un nom complet lisible n'est pas un doute.
    const admis = new Set(['KERVALIEC, Ondine', 'KERVALIEC', 'Ondine'])
    expect(bloquants(kervaliec, 'Relance KERVALIEC, Ondine demain', { admis }).map(({ regle, ecrit }) => [regle, ecrit])).toEqual([['suite', 'KERVALIEC, Ondine']])
  })
})

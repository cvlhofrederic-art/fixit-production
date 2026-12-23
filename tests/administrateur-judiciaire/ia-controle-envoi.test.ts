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

  it('fiche « NOM Prénom » : le mot en capitales est le nom de famille, même s’il est un prénom courant ; sans indice, c’est le dernier mot (reprise n° 2 : « Michel » de « Michel Simon » ne bloque plus seul)', () => {
    const noms = { coproprietaires: ['MARTIN Paul', 'THOMAS Bernard', 'Michel Simon'] }
    for (const texte of ['Martin a payé 300 euros', 'MARTIN doit 300 euros', 'Thomas conteste sa dette', 'Simon a écrit', 'michel simon']) expect(refuseAvec(noms, texte), texte).toBe(true)
    for (const texte of ['Paul a appelé', 'Bernard conteste', 'Michel a écrit']) expect(refuseAvec(noms, texte), texte).toBe(false)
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
    expect(motsEnCause(base(noms), { message: 'Le Goff a payé' }).filter(bloque)).toEqual([{ mot: 'Legoff', regle: 'collé', lu: 'Le Goff' }])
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

  it('prénom d’une fiche faite de prénoms courants : seul le dernier mot tient la place du nom de famille', () => {
    const noms = { coproprietaires: ['Nathalie Martin', 'Michel Simon'] }
    for (const texte of ['Bonne journée, Nathalie', 'Cordialement, Nathalie', 'Michel a écrit']) expect(refuseAvec(noms, texte), texte).toBe(false)
    for (const texte of ['Martin a payé', 'Simon a écrit', 'simon michel', 'Nathalie Martin']) expect(refuseAvec(noms, texte), texte).toBe(true)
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
    for (const texte of ['Bonne journée, Yves', 'Cordialement, Marie', 'Jean a appelé', 'une pierre de taille', 'vu Anne puis le lot']) expect(refuseAvec(noms, texte), texte).toBe(false)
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
    expect(motsEnCause(base(noms), { message: 'la porte du garage' })).toEqual([{ mot: 'Laporte', regle: 'collé', secondaire: true, lu: 'la porte' }])
    expect(motsEnCause(base(noms), { message: 'voir La Porte' }).filter(bloque)).toEqual([{ mot: 'Laporte', regle: 'collé', lu: 'La Porte' }])
    expect(motsEnCause(base(noms), { message: 'pièce ondinekervaliec' }).filter(bloque)).toEqual([{ mot: 'Ondine', regle: 'collé', lu: 'ondinekervaliec' }])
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

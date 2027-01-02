import { describe, expect, it } from 'vitest'
import {
  AU_MILIEU,
  DEVIS_COLLE,
  FICHES,
  FICHES_SANS_INDICE,
  FIXES,
  FORMATS_DE_FICHE,
  HOMONYMES,
  HORS_BASE,
  LARGEURS_DE_LIGNE,
  LIGNES_TOTAL,
  LIMITES,
  LISTES,
  MEMES_PERSONNES,
  MENTIONS_DE_LOT,
  MOTS_COURANTS_CABINET,
  NOMS_ARTICLES,
  NOMS_CABINET,
  NOMS_CORPUS,
  NOMS_REALISTES,
  ORDINAIRES,
  PARAGRAPHES_COLLES,
  PHRASES_ARTICLES,
  PHRASES_CABINET,
  PHRASES_REALISTES,
  PLACES,
  PRENOMS_HORS_LISTE,
  PRESTATAIRES_MOT_ORDINAIRE,
  PRESTATAIRES_PAYES,
  SIGNATURES_CABINET,
  TOURNURES_JUDICIAIRES,
  baseAuFormat,
  couperEnLignes,
  formesDe,
  pseudonymesDans,
  retabliAttendu,
  secretsDans,
  serrer,
} from './corpus-pseudonymes'
import { bloque, motsEnCause, type MotEnCause } from '@/lib/administrateur-judiciaire/ia/controle-envoi'
import { PRENOMS_COURANTS } from '@/lib/administrateur-judiciaire/ia/mots-courants'
import { contientNomComplet, creerRepertoireNoms, pseudonymiserAvecRepertoire, type NomsConnus, type Pseudonymisation } from '@/lib/administrateur-judiciaire/ia/pseudonymes'

/**
 * Corpus d'invariants, module pur (cf. corpus-pseudonymes.ts) : remplacement des formes sûres, puis contrôle final qui
 * bloque. Les adresses e-mail sont masquées par la couche d'envoi : elles sont lues par ia-envoi-corpus.test.tsx.
 */

const TOUTES = FICHES
const VIDE: NomsConnus = { coproprietaires: [], prestataires: [], personnes: [], complets: [], proteges: [] }
const repertoire = creerRepertoireNoms(NOMS_CORPUS)
const lire = (message: string) => pseudonymiserAvecRepertoire({ message }, repertoire)
/**
 * Vrai si la couche d'envoi refuserait ces données : nom complet resté lisible, ou signalement du contrôle final.
 * `citees` (reprise n° 4) : ce que le remplacement a écrit à la place des personnes citées, comme la couche d'envoi le
 * donne au contrôle.
 */
const refuse = (donnees: unknown, citees?: Pseudonymisation<unknown>['citees']) => contientNomComplet(repertoire, donnees) || motsEnCause(repertoire, donnees, { citees }).some(bloque)
/**
 * Signalement de l'ancienne règle du nom écrit en morceaux (tout recoller, même « du bois » en minuscules) : gardé pour
 * la mesure, il ne bloque plus depuis la reprise n° 3 du 23/12/2026 (point P1-j).
 */
const ancienneRegleDesMorceaux = (lu: MotEnCause) => lu.regle === 'collé' && lu.secondaire === true

describe('corpus des pseudonymes — module pur', () => {
  const debut = performance.now()
  let cas = 0

  it.each(FICHES.map((fiche) => [fiche.nom, fiche] as const))('%s : chaque forme, à chaque place (I1, I2, I4) et en clé d’objet', (_nom, fiche) => {
    const echecs: string[] = []
    for (const forme of formesDe(fiche).filter(({ email }) => !email)) {
      for (const [place, phrase] of PLACES) {
        cas += 1
        const texte = phrase(forme.texte)
        const { donnees, retablir, citees } = lire(texte)
        const fuite = secretsDans(forme.secrets, donnees.message).length > 0
        const refusee = refuse(donnees, citees)
        const ou = `${forme.libelle}, ${place} : « ${texte} » → « ${donnees.message} »`
        if (forme.issue === 'part') {
          if (refusee || donnees.message !== texte) echecs.push(`I4, ${refusee ? 'refusé' : 'altéré'} — ${ou}`)
          continue
        }
        if (fuite && !refusee) echecs.push(`I1, ni remplacé ni refusé — ${ou}`)
        // Une clé d'objet n'est jamais réécrite : la forme y fait refuser l'envoi.
        if (!refuse({ [texte]: 1 })) echecs.push(`I1, clé d'objet non vue par le contrôle final — ${ou}`)
        if (forme.issue !== 'remplacé') continue
        if (fuite) echecs.push(`I1, forme sûre non remplacée — ${ou}`)
        if (refusee) echecs.push(`I4, forme sûre refusée après remplacement — ${ou}`)
        // I2 : la phrase rétablie entière, pas seulement le nom (un mot ajouté ou perdu autour du nom serait vu).
        if (serrer(retablir(donnees.message)) !== retabliAttendu(phrase, forme)) echecs.push(`I2, « ${retablir(donnees.message)} » — ${ou}`)
      }
    }
    expect(echecs).toEqual([])
  })

  it('I3 : chaque fiche a son pseudonyme, quelles que soient la casse et la jointure ; il rend son nom', () => {
    const jointures = [' ', '-', '_', '.']
    const casses = [(t: string) => t, (t: string) => t.toUpperCase(), (t: string) => t.toLowerCase()]
    // Un prestataire d'un seul mot n'est remplacé que sous la graphie exacte de sa fiche : il n'a pas de graphie sûre dans toutes les casses.
    const FICHES = TOUTES.filter(({ graphies }) => graphies.length > 0)
    for (const jointure of jointures) {
      for (const casse of casses) {
        const segments = FICHES.map((fiche) => AU_MILIEU(casse(fiche.graphies[0].join(jointure))))
        const { donnees, retablir } = lire(segments.join('\n'))
        const pseudonymes = donnees.message.split('\n').map(pseudonymesDans)
        expect(pseudonymes.map((liste) => liste.length), donnees.message).toEqual(FICHES.map(() => 1))
        expect(new Set(pseudonymes.flat()).size).toBe(FICHES.length)
        expect(pseudonymes.map(([pseudonyme]) => retablir(pseudonyme))).toEqual(FICHES.map(({ nom }) => nom))
        expect(refuse(donnees)).toBe(false)
      }
    }
  })

  it('I3 : le nom exact d’une fiche n’est jamais pris par la variante d’une autre, dans les deux ordres', () => {
    const vide = { coproprietaires: [], prestataires: [], personnes: [], complets: [], proteges: [] }
    for (const { role, noms } of HOMONYMES) {
      for (const ordre of [noms, [noms[1], noms[0]]]) {
        const { donnees, retablir } = pseudonymiserAvecRepertoire({ message: `${noms[0]} doit 10 € ; ${noms[1]} doit 20 €` }, creerRepertoireNoms({ ...vide, [role]: ordre }))
        const [a, b] = pseudonymesDans(donnees.message)
        expect(a, `${ordre.join(' | ')} : ${donnees.message}`).not.toBe(b)
        expect([retablir(a), retablir(b)]).toEqual(noms)
      }
    }
  })

  it('I3 : une même personne enregistrée dans les deux ordres par deux sources n’a qu’un pseudonyme', () => {
    const vide = { coproprietaires: [], prestataires: [], personnes: [], complets: [], proteges: [] }
    for (const { coproprietaire, secondaire } of MEMES_PERSONNES) {
      const noms = { ...vide, coproprietaires: [coproprietaire], complets: [{ role: 'Personne' as const, nom: secondaire }] }
      const { donnees, retablir } = pseudonymiserAvecRepertoire({ message: `${coproprietaire} doit 300 €. Virement ${secondaire} 300 €.`, payeur: secondaire }, creerRepertoireNoms(noms))
      expect(donnees, secondaire).toEqual({ message: 'Copropriétaire 1 doit 300 €. Virement Copropriétaire 1 300 €.', payeur: 'Copropriétaire 1' })
      expect(retablir('Copropriétaire 1')).toBe(coproprietaire)
    }
  })

  it.each(LISTES.map((liste) => [liste.quoi, liste] as const))('I3, %s : chaque nom de la liste garde son pseudonyme', (_quoi, { texte, noms }) => {
    const { donnees, retablir } = lire(texte)
    const pseudonymes = pseudonymesDans(donnees.message)
    expect(pseudonymes.map((pseudonyme) => retablir(pseudonyme)), donnees.message).toEqual(noms)
    expect(new Set(pseudonymes).size).toBe(new Set(noms).size)
    expect(secretsDans(noms.flatMap((nom) => nom.split(/[ -]/u).map(serrer)), donnees.message)).toEqual([])
    expect(refuse(donnees)).toBe(false)
  })

  it('I1, noms absents de la base : nom de l’écran, champ de nom du contexte, champ de nom entier (étape 0)', () => {
    const ecran = pseudonymiserAvecRepertoire({ message: HORS_BASE.ecran.message }, repertoire, { nomsEcran: [HORS_BASE.ecran.nom] })
    expect(secretsDans(HORS_BASE.ecran.secrets, ecran.donnees)).toEqual([])
    expect(pseudonymesDans(ecran.donnees.message)).toEqual(['Personne 1', 'Personne 1', 'Personne 1'])
    expect(ecran.retablir('Personne 1')).toBe(HORS_BASE.ecran.nom)
    // Sans le canal, le nom est inconnu : il part (L4). Le canal seul le fait reconnaître.
    expect(secretsDans(HORS_BASE.ecran.secrets, lire(HORS_BASE.ecran.message).donnees)).toEqual(HORS_BASE.ecran.secrets)

    const contexte = { coproprietairesDebiteurs: [{ nom: HORS_BASE.contexte.nom, solde: -120 }] }
    const duContexte = pseudonymiserAvecRepertoire({ contexte, message: HORS_BASE.contexte.message }, repertoire, { contexte })
    expect(secretsDans(HORS_BASE.contexte.secrets, duContexte.donnees)).toEqual([])
    expect(duContexte.donnees.contexte.coproprietairesDebiteurs[0].nom).toBe('Copropriétaire 1')
    expect(pseudonymesDans(duContexte.donnees.message)).toEqual(['Copropriétaire 1', 'Copropriétaire 1'])
    expect(duContexte.retablir('Copropriétaire 1')).toBe(HORS_BASE.contexte.nom)

    const entier = { dossiersImpayes: [{ debiteur: HORS_BASE.champEntier.nom, montant: 300 }] }
    const duChamp = pseudonymiserAvecRepertoire({ contexte: entier, message: HORS_BASE.champEntier.message }, repertoire, { contexte: entier })
    expect(secretsDans(HORS_BASE.champEntier.secrets, duChamp.donnees)).toEqual([])
    expect(duChamp.donnees.contexte.dossiersImpayes[0].debiteur).toBe('Copropriétaire 1')
  })

  it('I4, I5 et faux refus : une phrase ordinaire part intacte ou fait refuser l’envoi, jamais altérée ; taux mesuré', () => {
    const constats: string[] = []
    const signalements = new Map<string, MotEnCause[]>()
    for (const { texte, refus } of ORDINAIRES) {
      const { donnees } = lire(texte)
      // I5 : le remplacement ne touche à aucune de ces phrases.
      expect(donnees.message).toBe(texte)
      const lus = motsEnCause(repertoire, donnees)
      signalements.set(texte, lus)
      // Mots distincts : un même mot sous deux graphies (« Saint-Michel », « Saint Michel ») fait deux signalements.
      const mots = [...new Set(lus.filter(bloque).map(({ mot }) => mot))]
      if (JSON.stringify(mots.length ? mots : null) !== JSON.stringify(refus)) constats.push(`{ texte: ${JSON.stringify(texte)}, refus: ${JSON.stringify(mots.length ? mots : null)} }`)
    }
    expect(constats).toEqual([])
    const total = ORDINAIRES.length
    const compter = (garde: (lus: MotEnCause[]) => boolean) => ORDINAIRES.filter(({ texte }) => garde(signalements.get(texte) ?? [])).length
    const refusees = compter((lus) => lus.some(bloque))
    const avecPrenoms = compter((lus) => lus.some((lu) => bloque(lu) || lu.regle === 'prénom'))
    const toutMotSecondaire = compter((lus) => lus.some((lu) => lu.regle !== 'prénom' && !ancienneRegleDesMorceaux(lu)))
    const avecAncienneRegle = compter((lus) => lus.some((lu) => bloque(lu) || ancienneRegleDesMorceaux(lu)))
    const taux = (n: number) => `${n}/${total} (${Math.round((100 * n) / total)} %)`
    console.info(
      `[faux refus, phrases ordinaires] règle retenue : ${taux(refusees)} ; si un prénom courant seul bloquait : ${taux(avecPrenoms)} ; ` +
        `si tout mot propre d'une raison sociale bloquait seul : ${taux(toutMotSecondaire)} ; avec l'ancienne règle du nom écrit en morceaux : ${taux(avecAncienneRegle)}`,
    )
    // Chiffres figés : les changer, c'est changer la règle (README, points à valider). Reprise n° 3 du 23/12/2026 : cinq
    // phrases ajoutées, dont trois refusées (signature « Sylvie », salutation « Laurent », couleur « orange »). Reprise n° 3
    // du contrôle adverse (R5), coût mesuré : « Marie », aussi nom de famille répandu, bloque seul (fiche « Marie
    // Trémeur ») — « Cordialement, Marie » et « la marie-louise du cadre » font refuser (18 → 20 sur 81).
    expect({ total, refusees, avecPrenoms, toutMotSecondaire, avecAncienneRegle }).toEqual({ total: 81, refusees: 20, avecPrenoms: 25, toutMotSecondaire: 30, avecAncienneRegle: 21 })
  })

  it('faux refus, base réaliste (les 40 noms de famille les plus portés) : mesure rapportée au référent métier', () => {
    const realiste = creerRepertoireNoms(NOMS_REALISTES)
    const refus = new Map<string, number>()
    let refusees = 0
    let avecAncienneRegle = 0
    for (const texte of PHRASES_REALISTES) {
      const { donnees } = pseudonymiserAvecRepertoire({ message: texte }, realiste)
      // Jamais altérée : au pire, refusée.
      expect(donnees.message).toBe(texte)
      const lus = motsEnCause(realiste, donnees)
      const mots = lus.filter(bloque).map(({ mot }) => mot)
      if (mots.length > 0) refusees += 1
      // Ce que l'ancienne règle du nom écrit en morceaux refusait en plus (« du bois », « le grand livre ») : point P1-j.
      if (lus.some((lu) => bloque(lu) || ancienneRegleDesMorceaux(lu))) avecAncienneRegle += 1
      for (const mot of mots) refus.set(mot, (refus.get(mot) ?? 0) + 1)
    }
    const taux = (n: number) => `${n}/${PHRASES_REALISTES.length} (${Math.round((100 * n) / PHRASES_REALISTES.length)} %)`
    console.info(`[faux refus, base réaliste] ${taux(refusees)} ; avec l'ancienne règle du nom écrit en morceaux : ${taux(avecAncienneRegle)} : ${JSON.stringify(Object.fromEntries(refus))}`)
    // Chiffres figés : ce sont ceux des points P1-g et P1-j (README, corps de la PR). Reprise n° 3 du 23/12/2026 : huit
    // phrases ajoutées — six signatures ou salutations par un prénom qui est aussi un nom de famille de la base, toutes
    // refusées, et deux phrases sur le grand livre, qui partent ; « du bois », « le grand hall » et « du pont » partent aussi.
    // Reprise n° 3 du contrôle adverse (R5), coût mesuré : « Philippe », aussi nom de famille répandu, bloque seul (20 → 21).
    expect({ total: PHRASES_REALISTES.length, refusees, avecAncienneRegle, mots: Object.fromEntries(refus) }).toEqual({
      total: 58, refusees: 21, avecAncienneRegle: 26,
      mots: { Petit: 4, Blanc: 3, Fontaine: 1, Roux: 1, Bonnet: 1, Philippe: 1, Martin: 1, Michel: 2, Laurent: 2, Bernard: 1, Otis: 1, Thomas: 1, François: 1, Vincent: 1, David: 1 },
    })
    // Un texte libre de la base qui porte un tel mot fait refuser toute question, même « Bonjour ».
    expect(motsEnCause(realiste, { message: 'Bonjour', contexte: { notificationsRecentes: [{ description: 'Fuite dans le petit local vélos' }] } }).filter(bloque)).toEqual([{ mot: 'Petit', regle: 'mot', ecrit: 'petit', extrait: 'Fuite dans le petit local vélos' }])
  })

  it('faux refus, nom écrit en morceaux : ancienne et nouvelle règle sur une base « article + mot courant » (point P1-j)', () => {
    const articles = creerRepertoireNoms(NOMS_ARTICLES)
    const refusees: string[] = []
    let avecAncienneRegle = 0
    for (const texte of PHRASES_ARTICLES) {
      const { donnees } = pseudonymiserAvecRepertoire({ message: texte }, articles)
      expect(donnees.message).toBe(texte)
      const lus = motsEnCause(articles, donnees)
      if (lus.some(bloque)) refusees.push(texte)
      if (lus.some((lu) => bloque(lu) || ancienneRegleDesMorceaux(lu))) avecAncienneRegle += 1
    }
    console.info(`[faux refus, base « article + mot courant »] nouvelle règle : ${refusees.length}/${PHRASES_ARTICLES.length} ; ancienne règle : ${avecAncienneRegle}/${PHRASES_ARTICLES.length}`)
    // Chiffres figés (point P1-j) : l'ancienne règle refusait presque tout ; la nouvelle ne refuse que les deux tournures
    // écrites en capitales.
    expect({ total: PHRASES_ARTICLES.length, avecAncienneRegle, refusees }).toEqual({
      total: 20, avecAncienneRegle: 20,
      refusees: ['Escaliers A B C D : peinture des contremarches.', 'DEVIS — REMPLACEMENT DE LA PORTE DU GARAGE'],
    })
  })

  it.each(LIMITES.map((limite) => [limite.limite, limite.quoi, limite] as const))('limite attendue %s — %s', (_numero, _quoi, { texte, envoye }) => {
    const { donnees } = lire(texte)
    expect(donnees.message).toBe(envoye)
    expect(refuse(donnees)).toBe(false)
  })

  it('faux refus, tournures judiciaires et texte collé ligne à ligne (base « article + mot courant », point P1-m)', () => {
    const articles = creerRepertoireNoms(NOMS_ARTICLES)
    const refuses = (texte: string) => {
      const { donnees, citees } = pseudonymiserAvecRepertoire({ message: texte }, articles)
      expect(donnees.message).toBe(texte)
      return motsEnCause(articles, donnees, { citees }).filter(bloque).map(({ lu, mot }) => lu ?? mot)
    }
    const judiciaires = TOURNURES_JUDICIAIRES.filter((texte) => refuses(texte).length > 0)
    // Le devis, une ligne par poste, tel qu'il est collé ; chaque paragraphe sur une seule ligne, puis coupé en lignes.
    const devis = refuses(DEVIS_COLLE)
    const surUneLigne = PARAGRAPHES_COLLES.map((texte) => refuses(texte).length)
    const coupes = PARAGRAPHES_COLLES.map((texte) => LARGEURS_DE_LIGNE.map((largeur) => refuses(couperEnLignes(texte, largeur)).join(', ')))
    const nombre = coupes.flat().filter(Boolean).length
    console.info(`[faux refus, tournures judiciaires] ${judiciaires.length}/${TOURNURES_JUDICIAIRES.length} ; [texte collé] devis : ${devis.length ? 'refusé' : 'part'} ; paragraphes coupés en lignes : ${nombre}/${coupes.flat().length} refusés`)
    // Chiffres figés (point P1-m), faux refus mesurés et non corrigés : les corriger ferait partir un nom en clair.
    // - « le Maire », « la Cour » : la majuscule sur le second mot est l'indice d'un nom écrit en deux mots (« M. Le
    //   Maire » est une graphie de « Lemaire ») ; 4 tournures sur 6 avec « Lemaire » et « Lacour » dans la base.
    // - Un article et le mot qui le suit, séparés par un retour à la ligne, bloquent comme un nom coupé en deux
    //   (« Kerva⏎liec », « Le⏎Goff ») : rien ne les distingue. 7 collages sur 10 ; le devis, une ligne par poste, part.
    expect({ judiciaires, devis, surUneLigne, coupes }).toEqual({
      judiciaires: [
        'Monsieur le Maire a pris un arrêté de péril.',
        'La Cour d’appel de Rennes a confirmé le jugement.',
        'Un pourvoi est formé devant la Cour de cassation.',
        'Le Maire et le Préfet ont été informés de la situation.',
      ],
      devis: [],
      surUneLigne: [0, 0],
      coupes: [
        ['la place, Le bon', '', 'la salle', '', 'le grand'],
        ['Le bon', 'la porte, Le maire', 'le gros', 'Le bon', ''],
      ],
    })
  })

  it('faux refus, signature par le prénom selon le format de la fiche (point P1-e)', () => {
    const mesure = Object.fromEntries(
      FORMATS_DE_FICHE.map(([format, ecrire]) => {
        const { noms, signatures } = baseAuFormat(ecrire)
        const base = creerRepertoireNoms(noms)
        return [format, signatures.filter((texte) => motsEnCause(base, { message: texte }).some(bloque)).length]
      }),
    )
    console.info(`[faux refus, signature par le prénom, sur 10] ${JSON.stringify(mesure)}`)
    // Chiffres figés (point P1-e) : une civilité de couple ou « Succession » en tête ne change rien (reprise n° 4) ; une
    // fiche qui ne montre pas sûrement son nom de famille fait refuser toutes les signatures par son prénom. Reprise du
    // contrôle adverse du 23/12/2026 (M-B), coût mesuré : « M. et Mme ROUX Jean » — un nom de famille de quatre lettres
    // en capitales à côté d'un prénom courant peut être un sigle (« NPAI », « DCD ») : le prénom bloque (0 → 1 sur 10).
    // Reprise n° 3 du contrôle adverse (R5), coût mesuré : « Bonjour Philippe, » — « Philippe », aussi nom de famille
    // répandu, bloque seul dans une fiche de deux mots (0 → 1 sur 10 dans les trois formats « Prénom Nom »).
    expect(mesure).toEqual({
      'Prénom Nom': 1, 'M. et Mme Prénom Nom': 1, 'Succession Prénom Nom': 1, 'M. et Mme NOM Prénom': 1,
      'NOM PRÉNOM': 10, 'Prénom Nom (indivision)': 10, 'Indivision Prénom Nom': 10, 'Prénom Prénom Nom': 10, 'Prénom Nom et son épouse': 10,
    })
  })

  it.each(FIXES.map((fixe) => [fixe.quoi, fixe] as const))('forme fixée — %s', (_quoi, { texte, envoye, retabli }) => {
    const { donnees, retablir, citees } = lire(texte)
    if (envoye === null) {
      expect(refuse(donnees, citees), donnees.message).toBe(true)
      return
    }
    expect(donnees.message).toBe(envoye)
    expect(refuse(donnees, citees)).toBe(false)
    expect(serrer(retablir(donnees.message))).toBe(serrer(retabli ?? texte))
  })

  it('reprise n° 5 : fiche sans indice sûr de son nom de famille, seule dans sa base — le mot cité seul fait refuser, à chaque place et en clé d’objet (I1)', () => {
    const echecs: string[] = []
    for (const { fiche, mot } of FICHES_SANS_INDICE) {
      const base = creerRepertoireNoms({ ...VIDE, coproprietaires: [fiche] })
      for (const ecrit of [mot, mot.toLowerCase(), mot.toUpperCase()]) {
        for (const [place, phrase] of PLACES) {
          cas += 1
          const texte = phrase(ecrit)
          const { donnees, citees } = pseudonymiserAvecRepertoire({ message: texte }, base)
          if (!(contientNomComplet(base, donnees) || motsEnCause(base, donnees, { citees }).some(bloque))) echecs.push(`${fiche}, ${place} : « ${texte} » → « ${donnees.message} »`)
        }
        if (!motsEnCause(base, { [AU_MILIEU(ecrit)]: 1 }).some(bloque)) echecs.push(`${fiche}, clé d'objet : « ${ecrit} »`)
      }
    }
    expect(echecs).toEqual([])
    // Témoins : des initiales pointées (« J.P », « J.-P. ») restent des initiales ; la fiche se lit « Prénom Nom ».
    for (const fiche of ['Nathalie J.P Martin', 'Nathalie J.-P. Martin', 'Nathalie J.P. Martin', 'Nathalie P. Martin']) {
      const base = creerRepertoireNoms({ ...VIDE, coproprietaires: [fiche] })
      expect(motsEnCause(base, { message: 'Martin a payé' }).some(bloque), fiche).toBe(true)
      expect(motsEnCause(base, { message: 'Cordialement, Nathalie' }).some(bloque), fiche).toBe(false)
    }
  })

  // Tour 6 (décision du 23/12/2026) : essai inversé, l'exception du mot d'un lot est retirée (cf. MENTIONS_DE_LOT).
  it('tour 6 : mot d’un lot écrit dans une fiche (« LOT 12 ») — il bloque seul comme tout mot propre de la fiche, le texte reste intact', () => {
    const constats = MENTIONS_DE_LOT.map(({ fiche, texte }) => {
      const base = creerRepertoireNoms({ ...VIDE, coproprietaires: [fiche] })
      const { donnees } = pseudonymiserAvecRepertoire({ message: texte }, base)
      // I4 : jamais altéré.
      expect(donnees.message, texte).toBe(texte)
      const mots = motsEnCause(base, donnees).filter(bloque).map(({ mot }) => mot)
      return { fiche, texte, refus: mots.length > 0 ? mots : null }
    })
    expect(constats).toEqual(MENTIONS_DE_LOT)
  })

  it('reprise n° 5 : prestataire d’un seul mot payé sous le même mot — jamais réécrit, l’envoi est refusé (I4, retour sur B1 de la reprise n° 4)', () => {
    for (const { prestataire, payeur, texte } of PRESTATAIRES_PAYES) {
      const base = creerRepertoireNoms({ ...VIDE, prestataires: [prestataire], complets: [{ role: 'Personne', nom: payeur }] })
      const { donnees, citees } = pseudonymiserAvecRepertoire({ message: texte }, base)
      expect(donnees.message, `${prestataire} + ${payeur}`).toBe(texte)
      expect(motsEnCause(base, donnees, { citees }).some(bloque), `${prestataire} + ${payeur} : ${texte}`).toBe(true)
    }
  })

  it('tour 6 : prestataire d’un seul mot en tête de phrase, de ligne, après « : » ou dans une suite de capitales — jamais réécrit, signalé (I4) ; au milieu d’une phrase, remplacé', () => {
    const echecs: string[] = []
    for (const { prestataire, texte, envoye } of PRESTATAIRES_MOT_ORDINAIRE) {
      const base = creerRepertoireNoms({ ...VIDE, prestataires: [prestataire] })
      const { donnees, citees, retablir } = pseudonymiserAvecRepertoire({ message: texte }, base)
      const signale = motsEnCause(base, donnees, { citees }).some(bloque)
      const ou = `${prestataire} : « ${texte} » → « ${donnees.message} »`
      if (envoye === null && (donnees.message !== texte || !signale)) echecs.push(`${donnees.message === texte ? 'non signalé' : 'réécrit'} — ${ou}`)
      if (envoye !== null && (donnees.message !== envoye || signale || retablir(donnees.message) !== texte)) echecs.push(`témoin — ${ou}`)
    }
    expect(echecs).toEqual([])
  })

  it('faux refus, base du cabinet (200 noms de famille, toute la base lue sans filtre par copropriété) : mesure (points P1-g, L14)', () => {
    const cabinet = creerRepertoireNoms(NOMS_CABINET)
    const mesurer = (textes: readonly string[]) => {
      const mots = new Map<string, number>()
      let refusees = 0
      for (const texte of textes) {
        const { donnees, citees } = pseudonymiserAvecRepertoire({ message: texte }, cabinet)
        expect(donnees.message, texte).toBe(texte)
        const lus = motsEnCause(cabinet, donnees, { citees }).filter(bloque)
        if (lus.length > 0) refusees += 1
        for (const { mot } of lus) mots.set(mot, (mots.get(mot) ?? 0) + 1)
      }
      return { total: textes.length, refusees, mots: Object.fromEntries(mots) }
    }
    const mesure = { courants: mesurer(PHRASES_CABINET), motsCourants: mesurer(MOTS_COURANTS_CABINET), signatures: mesurer(SIGNATURES_CABINET), realistes: mesurer(PHRASES_REALISTES) }
    console.info(`[faux refus, base du cabinet] ${JSON.stringify(mesure)}`)
    expect(NOMS_CABINET.coproprietaires).toHaveLength(200)
    // Chiffres figés : ceux des points P1-g et L14 (README, corps de la PR).
    expect(mesure).toEqual({
      courants: { total: 60, refusees: 10, mots: { Lemaire: 2, Petit: 3, Blanc: 5 } },
      motsCourants: { total: 20, refusees: 18, mots: { Carré: 2, Léger: 2, Boucher: 1, Brun: 2, Marchand: 1, Paris: 2, Barré: 1, Berger: 1, Fontaine: 1, Bonnet: 1, Cousin: 1, Charpentier: 1, Roche: 1, Boulanger: 1 } },
      signatures: { total: 13, refusees: 7, mots: { Michel: 1, Simon: 1, Thomas: 1, Martin: 1, Bernard: 1, Pierre: 1, Jean: 1 } },
      realistes: { total: 58, refusees: 21, mots: { Petit: 4, Blanc: 3, Fontaine: 1, Roux: 1, Bonnet: 1, Philippe: 1, Martin: 1, Michel: 2, Laurent: 2, Bernard: 1, Otis: 1, Thomas: 1, François: 1, Vincent: 1, David: 1 } },
    })
  })

  it('COMPORTEMENT FIGÉ (points P1-a, P1-e, P1-h, L7, L14), à trancher, non changé par la reprise n° 5', () => {
    const issueDe = (noms: Partial<NomsConnus>, message: string) => {
      const base = creerRepertoireNoms({ ...VIDE, ...noms })
      const { donnees, citees } = pseudonymiserAvecRepertoire({ message }, base)
      if (contientNomComplet(base, donnees) || motsEnCause(base, donnees, { citees }).some(bloque)) return 'refus'
      return donnees.message === message ? 'part' : donnees.message
    }
    // P1-a : un prénom usuel absent des 185 prénoms courants est un mot propre ; la signature par ce prénom est refusée
    // dès que la personne qui écrit est dans la base (fiche « Prénom Nom » de l'équipe), 63 prénoms sur 63.
    expect(PRENOMS_HORS_LISTE.filter((prenom) => PRENOMS_COURANTS.has(serrer(prenom)))).toEqual([])
    const signatures = PRENOMS_HORS_LISTE.map((prenom) => issueDe({ personnes: [`${prenom} Durand`], coproprietaires: ['Jean Kerbrat', 'Anne Le Floch'] }, `Bonjour,\nVoici le projet de réponse.\nCordialement,\n${prenom}`))
    expect({ total: signatures.length, refusees: signatures.filter((issue) => issue === 'refus').length }).toEqual({ total: 63, refusees: 63 })
    // P1-h : prestataire « Total Energies » (deux mots propres, aucune forme juridique) : « Total » bloque seul, toute
    // ligne de devis qui porte « total » est refusée. Prestataire « Total » seul : tour 6 (décision du 23/12/2026), plus
    // aucune ligne réécrite — « Total » en tête de ligne ou après un tiret n'est pas une forme sûre (L15 fermée : deux
    // lignes devenaient « Prestataire 1 HT … », « Prestataire 1 des charges … »).
    expect(Object.fromEntries(['Total Energies', 'TOTAL ENERGIES', 'Total'].map((prestataire) => [prestataire, LIGNES_TOTAL.map((ligne) => issueDe({ prestataires: [prestataire] }, ligne))]))).toEqual({
      'Total Energies': ['refus', 'refus', 'refus', 'refus', 'refus', 'refus'],
      'TOTAL ENERGIES': ['refus', 'refus', 'refus', 'refus', 'refus', 'refus'],
      Total: ['refus', 'refus', 'refus', 'refus', 'refus', 'refus'],
    })
    // P1-e : fiche « Prénom + initiale » (« Pierre D. ») : le prénom courant tient la place du nom de famille, il bloque
    // seul, même en minuscules (« en pierre de taille », « marbre rose », « un jean »).
    const textes = ['Mur de clôture en pierre de taille.', 'Escalier en pierre à reprendre.', 'Carrelage en marbre rose.', 'Le gardien porte un jean.', 'Cordialement, Pierre', 'Rendez-vous rue Saint-Pierre.']
    expect(Object.fromEntries(['Pierre D.', 'Rose K.', 'Jean M.'].map((fiche) => [fiche, textes.map((texte) => issueDe({ personnes: [fiche] }, texte))]))).toEqual({
      'Pierre D.': ['refus', 'refus', 'part', 'part', 'refus', 'refus'],
      'Rose K.': ['part', 'part', 'refus', 'part', 'part', 'part'],
      'Jean M.': ['part', 'part', 'part', 'refus', 'part', 'part'],
    })
    // Ancienne LIMITE (L7, « Ce qui bloque ») : une fiche de couple ou de succession saisie « Nom Prénom » sans capitales
    // se lit « Prénom Nom » : son vrai nom de famille, cité seul, partait en clair. Reprise n° 2 du contrôle adverse (M2) :
    // fermée quand ce nom est un prénom courant qui est aussi un nom de famille répandu (« Martin ») ; elle reste pour les
    // autres (« Pascal Paul » : « Pascal » part).
    for (const fiche of ['M. et Mme Martin Paul', 'Monsieur et Madame Martin Paul', 'M./Mme Martin Paul', 'Succession Martin Paul', 'Martin Paul']) {
      expect(issueDe({ coproprietaires: [fiche] }, 'Martin doit 3 000 €.'), fiche).toBe('refus')
      expect(issueDe({ coproprietaires: [fiche] }, 'Paul doit 3 000 €.'), fiche).toBe('refus')
    }
    expect(issueDe({ coproprietaires: ['M. et Mme Pascal Paul'] }, 'Pascal doit 3 000 €.')).toBe('part')
  })

  it('durée : le corpus du module tient en quelques secondes', () => {
    const duree = performance.now() - debut
    console.info(`[corpus des pseudonymes, module pur] ${cas} cas en ${Math.round(duree)} ms`)
    expect(cas).toBeGreaterThan(50_000)
    // Mesuré seul les 24 et 25/12/2026 : 23 à 43 s pour 58 000 cas, selon la charge du poste (chaque texte est lu sous
    // plusieurs lectures). Borne large (décision du 25/12/2026) : elle arrête un corpus qui s'emballe, pas un poste chargé.
    expect(duree).toBeLessThan(120_000)
  }, 140_000)
})

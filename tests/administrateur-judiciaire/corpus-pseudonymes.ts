import type { NomsConnus, RolePseudonyme } from '@/lib/administrateur-judiciaire/ia/pseudonymes'

/**
 * Corpus d'invariants des pseudonymes (19/12/2026), piloté par table. Un jeu fictif de fiches ; chaque nom est engendré
 * sous toutes ses formes (graphie, civilité, casse, jointure des mots, décor) ; deux essais le lisent : le module pur
 * (ia-pseudonymes-corpus.test.ts) et l'envoi réel avec `fetch` espionné (ia-envoi-corpus.test.tsx).
 *
 * Invariants :
 * - I1 : aucune forme reconnaissable du nom ne part, ou l'envoi est bloqué avant `fetch` — jamais « ni remplacé ni bloqué » ;
 * - I2 : le rétablissement rend le nom enregistré (l'adresse, pour une adresse e-mail) ;
 * - I3 : deux personnes distinctes ne reçoivent jamais le même pseudonyme ;
 * - I4 : un envoi qui partait part encore (une forme remplacée n'est pas bloquée) ;
 * - I5 : un nom protégé qui n'est pas un nom de la base reste intact.
 * Ce que le module ne sait pas traiter est écrit ici comme LIMITE ATTENDUE, avec son numéro (README du module et corps
 * de la PR) : une limite levée ou une fuite nouvelle fait échouer le corpus. Tous les noms sont inventés.
 */

export interface FicheCorpus {
  /** Nom tel qu'il est enregistré dans la base. */
  nom: string
  /** Famille de sources de la base (db/noms-connus.ts). */
  source: 'copropriétaire' | 'identité morale' | 'prestataire' | 'contact avec civilité' | 'contact sans civilité' | 'payeur de relevé'
  role: RolePseudonyme
  /** Graphies du nom complet : ordre des mots, initiale, points du sigle, forme juridique. */
  graphies: ReadonlyArray<readonly string[]>
  /** Civilités essayées devant le nom (« » : sans civilité). */
  civilites: readonly string[]
  /** Fragments repliés et serrés (sans séparateur) qui ne doivent jamais partir. */
  secrets: readonly string[]
  /** Autres graphies du nom complet, écrites telles quelles : signe du nom remplacé ou retiré (« & », apostrophe), libellé entier. */
  autresGraphies?: readonly string[]
  /**
   * Mots du nom cités seuls. `seul` : limite attendue quand le mot est écrit sans civilité avec une majuscule (null :
   * il est remplacé). Avec une civilité, il est toujours remplacé : par le pseudonyme de la fiche pour une personne
   * reconnue par ses parties (copropriétaire, contact avec civilité), comme une personne citée (« Personne N », rétabli
   * tel qu'il a été écrit) pour une source secondaire ou un prestataire.
   */
  parties?: ReadonlyArray<{ mot: string; seul: string | null; civilites?: readonly string[] }>
}

export const FICHES: readonly FicheCorpus[] = [
  {
    nom: 'Ondine Kervaliec', source: 'copropriétaire', role: 'Copropriétaire',
    graphies: [['Ondine', 'Kervaliec'], ['Kervaliec', 'Ondine']],
    civilites: ['', 'Mme', 'Madame'], secrets: ['kervaliec', 'ondine'],
    parties: [{ mot: 'Kervaliec', seul: null }, { mot: 'Ondine', seul: null }],
  },
  {
    // Initiale intercalée.
    nom: 'Jean P. Duffour', source: 'copropriétaire', role: 'Copropriétaire',
    graphies: [['Jean', 'P.', 'Duffour'], ['Jean', 'P', 'Duffour'], ['Jean', 'Duffour'], ['Duffour', 'Jean', 'P.'], ['Duffour', 'Jean']],
    civilites: ['', 'M.'], secrets: ['duffour', 'jean'],
    parties: [{ mot: 'Duffour', seul: null }, { mot: 'Jean', seul: null }],
  },
  {
    // Nom à ligature possible (« ﬃ », « ﬀ »).
    nom: 'Gaëlle Loffic', source: 'copropriétaire', role: 'Copropriétaire',
    graphies: [['Gaëlle', 'Loffic'], ['Loffic', 'Gaëlle'], ['Gaelle', 'Loffic']],
    civilites: ['', 'Mlle'], secrets: ['loffic', 'gaelle'],
    parties: [{ mot: 'Loffic', seul: null }, { mot: 'Gaëlle', seul: null }],
  },
  {
    // Prénom qui est un mot courant, nom de famille qui est une ville protégée : seul le nom complet est un secret.
    nom: 'Pierre Morlaix', source: 'copropriétaire', role: 'Copropriétaire',
    graphies: [['Pierre', 'Morlaix'], ['Morlaix', 'Pierre']],
    civilites: ['', 'M.'], secrets: ['pierremorlaix', 'morlaixpierre'],
    // « Morlaix » seul est protégé (ville, tribunal) : limite L7 ; « Pierre » seul est remplacé (faux remplacement possible, L7).
    parties: [{ mot: 'Morlaix', seul: 'L7' }, { mot: 'Pierre', seul: null }],
  },
  {
    // Prénom de trois lettres : « Léa. Stanguen » reste deux phrases (ATTENDUS).
    nom: 'Léa Stanguen', source: 'copropriétaire', role: 'Copropriétaire',
    graphies: [['Léa', 'Stanguen'], ['Stanguen', 'Léa']],
    civilites: ['', 'Mme'], secrets: ['stanguen'],
    parties: [{ mot: 'Stanguen', seul: null }, { mot: 'Léa', seul: null }],
  },
  {
    // Personne morale à forme juridique pointée (identité D2 qui tient une position).
    nom: 'S.C.I. Pradigou Lanvern', source: 'identité morale', role: 'Copropriétaire',
    graphies: [['S.C.I.', 'Pradigou', 'Lanvern'], ['S.C.I', 'Pradigou', 'Lanvern'], ['SCI', 'Pradigou', 'Lanvern'], ['Pradigou', 'Lanvern']],
    civilites: [''], secrets: ['pradigou', 'lanvern'],
    parties: [{ mot: 'Pradigou', seul: 'L12', civilites: ['M.'] }],
  },
  {
    // Personne morale au nom courant, qui est aussi celui d'une copropriété protégée : seul son nom entier la désigne.
    nom: 'SCI Les Tilleuls', source: 'identité morale', role: 'Copropriétaire',
    graphies: [['SCI', 'Les', 'Tilleuls'], ['S.C.I.', 'Les', 'Tilleuls']],
    civilites: [''], secrets: ['scilestilleuls'],
  },
  {
    nom: 'Atelier Brumaire SARL', source: 'prestataire', role: 'Prestataire',
    graphies: [['Atelier', 'Brumaire', 'SARL'], ['Atelier', 'Brumaire', 'S.A.R.L.'], ['Atelier', 'Brumaire']],
    civilites: [''], secrets: ['brumaire'],
    parties: [{ mot: 'Brumaire', seul: 'L1', civilites: ['M.', 'Mme'] }],
  },
  {
    // Abréviation pointée.
    nom: 'Ets. Lostanvec', source: 'prestataire', role: 'Prestataire',
    graphies: [['Ets.', 'Lostanvec'], ['Ets', 'Lostanvec'], ['E.T.S.', 'Lostanvec']],
    civilites: [''], secrets: ['lostanvec'],
    parties: [{ mot: 'Lostanvec', seul: 'L1', civilites: ['Mme'] }],
  },
  {
    // Abréviation enregistrée sans son point, citée avec lui.
    nom: 'Sté Pradivel', source: 'prestataire', role: 'Prestataire',
    graphies: [['Sté', 'Pradivel'], ['Sté.', 'Pradivel'], ['Ste', 'Pradivel']],
    civilites: [''], secrets: ['pradivel'],
  },
  {
    // Sigle pointé.
    nom: 'A.B.C. Plomberie', source: 'prestataire', role: 'Prestataire',
    graphies: [['A.B.C.', 'Plomberie'], ['A.B.C', 'Plomberie'], ['ABC', 'Plomberie'], ['A', 'B', 'C', 'Plomberie']],
    civilites: [''], secrets: ['abcplomberie'], autresGraphies: ['ABC. Plomberie'],
  },
  {
    // Sigle enregistré en capitales, cité avec ses points.
    nom: 'DEF Toiture', source: 'prestataire', role: 'Prestataire',
    graphies: [['DEF', 'Toiture'], ['D.E.F.', 'Toiture'], ['D.E.F', 'Toiture']],
    civilites: [''], secrets: ['deftoiture'], autresGraphies: ['DEF. Toiture'],
  },
  {
    // Signe dans le nom : « & » écrit « et », collé ou omis.
    nom: 'Kerbrat & Fils', source: 'prestataire', role: 'Prestataire',
    graphies: [['Kerbrat', 'et', 'Fils'], ['Kerbrat', 'Fils']],
    civilites: [''], secrets: ['kerbrat'], autresGraphies: ['Kerbrat & Fils', 'Kerbrat&Fils', 'Kerbrat &Fils'],
    parties: [{ mot: 'Kerbrat', seul: 'L1', civilites: ['M.'] }],
  },
  {
    // Apostrophe dans le nom : typographique, droite, remplacée par une espace ou un tiret bas.
    nom: 'L’Atelier du Zinc', source: 'prestataire', role: 'Prestataire',
    graphies: [['L', 'Atelier', 'du', 'Zinc']],
    civilites: [''], secrets: ['atelierduzinc'], autresGraphies: ['L’Atelier du Zinc', "L'Atelier du Zinc", "L'Atelier_du_Zinc"],
  },
  {
    // Prestataire d'un seul mot, fait de lettres qu'un jeton hexadécimal peut porter (« <email:3edf9a01> »).
    nom: 'EDF', source: 'prestataire', role: 'Prestataire',
    graphies: [['EDF']],
    civilites: [''], secrets: ['edf'],
  },
  {
    nom: 'Solène Arzhuraz', source: 'contact avec civilité', role: 'Personne',
    graphies: [['Solène', 'Arzhuraz'], ['Arzhuraz', 'Solène']],
    civilites: ['', 'Mme'], secrets: ['arzhuraz', 'solene'],
    parties: [{ mot: 'Arzhuraz', seul: null }, { mot: 'Solène', seul: null }],
  },
  {
    nom: 'Gurvan Lesneven', source: 'contact sans civilité', role: 'Personne',
    graphies: [['Gurvan', 'Lesneven'], ['Lesneven', 'Gurvan']],
    civilites: ['', 'M.'], secrets: ['gurvanlesneven', 'lesnevengurvan'],
    parties: [{ mot: 'Lesneven', seul: 'L12' }, { mot: 'Gurvan', seul: 'L12' }],
  },
  {
    nom: 'TREVOUX YANNIG', source: 'payeur de relevé', role: 'Personne',
    graphies: [['TREVOUX', 'YANNIG'], ['Yannig', 'Trevoux']],
    civilites: ['', 'M.'], secrets: ['trevouxyannig', 'yannigtrevoux'],
    parties: [{ mot: 'Trevoux', seul: 'L12', civilites: ['M.', 'Mme'] }],
  },
  {
    // Libellé de couple d'un relevé bancaire : le prénom et le nom se citent sans lui.
    nom: 'M. OU MME FALHUN CORENTIN', source: 'payeur de relevé', role: 'Personne',
    graphies: [['FALHUN', 'CORENTIN'], ['Corentin', 'Falhun']],
    civilites: ['', 'M.', 'Mme'], secrets: ['falhuncorentin', 'corentinfalhun'],
    autresGraphies: ['M. OU MME FALHUN CORENTIN', 'M. ou Mme Falhun Corentin', 'M. et Mme Falhun Corentin'],
    parties: [{ mot: 'Falhun', seul: 'L12', civilites: ['M.', 'Mme'] }],
  },
]

/** Figurant de la base, hors gabarit : son nom de famille est un mot courant, lu dans « Roc-sur-Mer ». */
export const FIGURANT = 'Basile Roc'

/** Noms protégés de la base : copropriété, métier, ville, tribunal. */
export const PROTEGES: readonly string[] = ['Résidence Roc-sur-Mer', 'Résidence Les Tilleuls', 'Couvreur', 'Morlaix', 'Tribunal judiciaire de Morlaix']

const nomsDe = (source: FicheCorpus['source']) => FICHES.filter((fiche) => fiche.source === source).map(({ nom }) => nom)

/** Répertoire du corpus, tel que `lireNomsConnus` le rend pour la base de l'essai d'envoi (même classement). */
export const NOMS_CORPUS: NomsConnus = {
  coproprietaires: [...nomsDe('copropriétaire'), FIGURANT],
  prestataires: nomsDe('prestataire'),
  personnes: nomsDe('contact avec civilité'),
  complets: FICHES.filter(({ source }) => ['identité morale', 'contact sans civilité', 'payeur de relevé'].includes(source)).map(({ role, nom }) => ({ role, nom })),
  proteges: [...PROTEGES],
}

/** Texte replié et serré : minuscules, sans accents, ligatures dépliées, caractères invisibles retirés, plus aucun séparateur. */
export const serrer = (texte: string): string =>
  texte
    .normalize('NFKC')
    .normalize('NFD')
    .replaceAll(/\p{M}|\p{Cf}/gu, '')
    .toLowerCase()
    .replaceAll('œ', 'oe')
    .replaceAll(/[^\p{L}\p{N}]+/gu, '')

/** Jeton d'une donnée masquée (« <email:3edf9a01> ») : huit chiffres hexadécimaux tirés au sort, où « edf » peut se lire. */
const JETON_MASQUE = /<(?:email|phone|iban|address):[a-f0-9]{8}>/g

/** Secrets encore lisibles dans `valeur` (I1), hors des jetons de masquage. */
export const secretsDans = (secrets: readonly string[], valeur: unknown): string[] => {
  const serre = serrer((typeof valeur === 'string' ? valeur : JSON.stringify(valeur)).replaceAll(JETON_MASQUE, ' '))
  return secrets.filter((secret) => serre.includes(secret))
}

const CASSES: ReadonlyArray<readonly [string, (texte: string) => string]> = [
  ['Majuscule', (texte) => texte],
  ['MAJUSCULES', (texte) => texte.toUpperCase()],
  ['minuscules', (texte) => texte.toLowerCase()],
]

/**
 * Jointure des mots du nom. « collé » : aucun séparateur (limite L1). `reduite` : tout autre signe qu'une espace, un
 * trait d'union, un tiret bas ou un point collé ; lue avec chaque casse, sans civilité, décors « nu » et « nom de
 * fichier » seulement (la classe est la même : aucune lettre ni aucun chiffre entre les mots).
 */
const JOINTURES: ReadonlyArray<{ libelle: string; texte: string; reduite?: boolean }> = [
  { libelle: 'espace', texte: ' ' },
  { libelle: 'trait d’union', texte: '-' },
  { libelle: 'tiret bas', texte: '_' },
  { libelle: 'point', texte: '.' },
  { libelle: 'collé', texte: '' },
  { libelle: 'virgule', texte: ', ', reduite: true },
  { libelle: 'barre oblique', texte: '/', reduite: true },
  { libelle: 'tiret demi-cadratin', texte: '–', reduite: true },
  { libelle: 'tiret cadratin entouré d’espaces', texte: ' — ', reduite: true },
  { libelle: 'point-virgule', texte: ';', reduite: true },
  { libelle: 'plus', texte: '+', reduite: true },
  { libelle: 'espace d’une adresse web', texte: '%20', reduite: true },
  { libelle: 'crochets', texte: '][', reduite: true },
]

/** Ligatures d'un texte collé depuis un PDF. */
const ligaturer = (texte: string) => texte.replaceAll('ffi', '\uFB03').replaceAll('ff', '\uFB00').replaceAll('fi', '\uFB01')
/** Césure invisible (U+00AD) au milieu du mot le plus long. */
const cesurer = (texte: string) => {
  const mot = [...texte.matchAll(/\p{L}{4,}/gu)].sort((a, b) => b[0].length - a[0].length)[0]
  if (!mot) return texte
  const coupe = mot.index + Math.floor(mot[0].length / 2)
  return `${texte.slice(0, coupe)}\u00AD${texte.slice(coupe)}`
}

interface Decor {
  libelle: string
  poser: (nom: string) => string
  /** N'a pas de sens après une civilité. */
  sansCivilite?: boolean
  /** Garde les jointures réduites. */
  reduit?: boolean
  /** Le nom suit un trait d'union : un mot seul n'y est pas lu dans un texte (L1) ; il l'est dans un nom de fichier. */
  relie?: boolean
}

/** Décor du nom. */
const DECORS: readonly Decor[] = [
  { libelle: 'nu', poser: (nom) => nom, reduit: true },
  { libelle: 'chiffre collé après', poser: (nom) => `${nom}2026` },
  { libelle: 'chiffre collé avant', poser: (nom) => `12${nom}`, sansCivilite: true },
  { libelle: 'nom de fichier', poser: (nom) => `${nom}.pdf`, reduit: true },
  { libelle: 'ligature', poser: ligaturer },
  { libelle: 'césure invisible', poser: cesurer },
]

/** Décors d'un mot du nom cité seul : en plus, le mot relié à ce qui le précède par un trait d'union (« 2026-12-Nom.pdf »). */
const DECORS_DE_PARTIE: readonly Decor[] = [
  ...DECORS,
  { libelle: 'relié par un trait d’union', poser: (nom) => `2026-12-${nom}`, sansCivilite: true, relie: true },
  { libelle: 'nom de fichier relié par un trait d’union', poser: (nom) => `2026-12-${nom}.pdf`, sansCivilite: true, relie: true },
]

export interface Forme {
  fiche: FicheCorpus
  /** Le nom, sous cette forme. */
  texte: string
  libelle: string
  /** Adresse e-mail : masquée par la couche d'envoi (jeton), pas par le module pur. */
  email: boolean
  /** Fragments serrés qui ne doivent pas partir (I1) : ceux de la fiche, ou le mot cité seul. */
  secrets: readonly string[]
  /** Texte serré que le rétablissement doit rendre (I2) : le nom de la fiche, ou la forme elle-même pour une personne citée. */
  rend: string
  /** Limite attendue (numéro du README) : la forme part en clair et le contrôle final ne la voit pas. */
  limite: string | null
  /** Limite attendue quand la forme est une clé d'objet (les adresses e-mail n'y sont pas masquées). */
  limiteEnCle: string | null
  /** Limite attendue dans le nom du fichier d'une facture (ses mots y sont décollés). */
  limiteEnFichier: string | null
}

const sansPointFinal = (mot: string) => mot.replace(/\.$/u, '')
const sansAccents = (texte: string) => texte.normalize('NFD').replaceAll(/\p{M}/gu, '')
const estPrincipale = (fiche: FicheCorpus) => fiche.source === 'copropriétaire' || fiche.source === 'contact avec civilité'

/**
 * Toutes les formes d'une fiche.
 * - Nom complet : graphie × jointure × casse × décor × civilité (aussi collée à un chiffre), autres graphies, adresses
 *   e-mail (avec et sans accents). Seule limite attendue : les mots collés sans aucun séparateur (L1) ; dans une adresse
 *   e-mail, ils sont masqués avec elle, sauf quand l'adresse est une clé d'objet.
 * - Mot du nom cité seul (`parties`) : casse × décor × civilité. Limites attendues : sans civilité, en minuscules (L1),
 *   relié par un trait d'union dans un texte (L1), ou selon la fiche (`seul` : L7, L12, L1) ; après une civilité en
 *   minuscules, pour une source secondaire ou un prestataire (L1).
 */
export function formesDe(fiche: FicheCorpus): Forme[] {
  const formes = new Map<string, Forme>()
  const ajouter = (texte: string, libelle: string, options: Partial<Forme> = {}) => {
    if (formes.has(texte)) return
    formes.set(texte, { fiche, texte, libelle, email: false, secrets: fiche.secrets, rend: serrer(fiche.nom), limite: null, limiteEnCle: null, limiteEnFichier: null, ...options })
  }
  const partout = (limite: string | null) => ({ limite, limiteEnCle: limite, limiteEnFichier: limite })
  for (const graphie of fiche.graphies) {
    for (const jointure of JOINTURES) {
      const joint = (jointure.texte === ' ' ? graphie : graphie.map(sansPointFinal)).join(jointure.texte)
      const limite = jointure.texte === '' ? 'L1' : null
      for (const [nomCasse, casse] of CASSES) {
        for (const decor of DECORS.filter(({ reduit }) => reduit || !jointure.reduite)) {
          const nom = decor.poser(casse(joint))
          // Un décor sans effet (pas de ligature possible) donne la forme nue : une seule fois.
          for (const civilite of jointure.reduite ? [''] : fiche.civilites) {
            // Les mots collés après une civilité se lisent « civilité + nom cité » : hors gabarit.
            if (civilite && (decor.sansCivilite || jointure.texte === '')) continue
            const libelle = `« ${graphie.join(' ')} », ${nomCasse}, ${jointure.libelle}, ${decor.libelle}${civilite ? `, après « ${civilite} »` : ''}`
            ajouter(civilite ? `${casse(civilite)} ${nom}` : nom, libelle, partout(limite))
            if (civilite && decor.libelle === 'nu') ajouter(`12${casse(civilite)} ${nom}`, `${libelle}, chiffre collé avant la civilité`, partout(limite))
          }
        }
      }
      // Adresse e-mail : mots reliés par « . », « - », « _ » ou collés ; sans accents, puis avec.
      if (!jointure.reduite && jointure.texte !== ' ') {
        const sansPoints = graphie.map((mot) => mot.replaceAll('.', ''))
        const locale = sansPoints.map(sansAccents).join(jointure.texte)
        const enEmail = { email: true, limite: null, limiteEnCle: limite, limiteEnFichier: null }
        ajouter(`${locale.toLowerCase()}@exemple.fr`, `« ${graphie.join(' ')} », adresse e-mail, ${jointure.libelle}`, enEmail)
        ajouter(`${locale}@Exemple.fr`, `« ${graphie.join(' ')} », adresse e-mail à majuscules, ${jointure.libelle}`, enEmail)
        ajouter(`${sansPoints.join(jointure.texte).toLowerCase()}@exemple.fr`, `« ${graphie.join(' ')} », adresse e-mail à lettres accentuées, ${jointure.libelle}`, enEmail)
      }
    }
  }
  for (const graphie of fiche.autresGraphies ?? []) {
    for (const [nomCasse, casse] of CASSES) {
      for (const decor of DECORS.filter(({ reduit }) => reduit)) ajouter(decor.poser(casse(graphie)), `autre graphie « ${graphie} », ${nomCasse}, ${decor.libelle}`)
    }
  }
  for (const { mot, seul, civilites = fiche.civilites } of fiche.parties ?? []) {
    const secrets = [serrer(mot)]
    for (const [nomCasse, casse] of CASSES) {
      for (const decor of DECORS_DE_PARTIE) {
        const nom = decor.poser(casse(mot))
        const libelle = `mot « ${mot} » cité seul, ${nomCasse}, ${decor.libelle}`
        // Sans civilité : un nom propre (majuscule initiale), hors des limites de la fiche.
        const sansCivilite = nomCasse === 'minuscules' ? 'L1' : seul
        const enTexte = sansCivilite ?? (decor.relie ? 'L1' : null)
        ajouter(nom, libelle, { secrets, limite: enTexte, limiteEnCle: enTexte, limiteEnFichier: sansCivilite })
        if (decor.sansCivilite) continue
        for (const civilite of civilites.filter(Boolean)) {
          // Personne reconnue par ses parties : civilité lue quelle que soit la casse. Sinon, personne citée (étape 3) :
          // la civilité s'écrit avec sa majuscule.
          const limite = estPrincipale(fiche) || nomCasse !== 'minuscules' ? null : 'L1'
          const texte = `${casse(civilite)} ${nom}`
          const rend = estPrincipale(fiche) ? serrer(fiche.nom) : serrer(texte)
          ajouter(texte, `${libelle}, après « ${civilite} »`, { secrets, rend, ...partout(limite) })
          if (decor.libelle === 'nu') ajouter(`12${texte}`, `${libelle}, après « ${civilite} » collée à un chiffre`, { secrets, rend, ...partout(limite) })
        }
      }
    }
  }
  return [...formes.values()]
}

/** Place du nom dans la phrase. Aucun mot porteur n'est un nom du corpus. */
export const PLACES: ReadonlyArray<readonly [string, (nom: string) => string]> = [
  ['début', (nom) => `${nom} doit 120 € au syndicat.`],
  ['milieu', (nom) => `Relance vers ${nom} envoyée hier.`],
  ['fin', (nom) => `Il faut rappeler ${nom}`],
]

export const AU_MILIEU = PLACES[1][1]

/**
 * LIMITES ATTENDUES hors gabarit : texte envoyé tel quel (ou sous la forme écrite ici), sans blocage. Chaque numéro
 * renvoie au tableau « Limites connues » de docs/administrateur-judiciaire/README.md et au corps de la PR. Les numéros
 * de pseudonyme sont ceux d'un envoi qui ne porte que ce texte.
 */
export const LIMITES: ReadonlyArray<{ limite: string; quoi: string; texte: string; envoye: string }> = [
  { limite: 'L1', quoi: 'nom seul en minuscules', texte: 'kervaliec doit combien ?', envoye: 'kervaliec doit combien ?' },
  { limite: 'L1', quoi: 'nom collé à une lettre', texte: 'Pièce FactureKervaliec jointe', envoye: 'Pièce FactureKervaliec jointe' },
  { limite: 'L1', quoi: 'nom d’un seul mot relié par un trait d’union', texte: 'Pièce 2026-12-Kervaliec jointe', envoye: 'Pièce 2026-12-Kervaliec jointe' },
  { limite: 'L1', quoi: 'prestataire d’un seul mot relié par un trait d’union', texte: 'Pièce 2026-12-EDF jointe', envoye: 'Pièce 2026-12-EDF jointe' },
  { limite: 'L1', quoi: 'deux mots du nom en minuscules séparés par un point suivi d’une espace (fin de phrase)', texte: 'vu ondine. kervaliec ensuite', envoye: 'vu ondine. kervaliec ensuite' },
  { limite: 'L1', quoi: 'deux mots du nom en minuscules séparés par une autre fin de phrase (« ! », « ? », « … »)', texte: 'vu ondine ! kervaliec ? ondine… kervaliec', envoye: 'vu ondine ! kervaliec ? ondine… kervaliec' },
  { limite: 'L1', quoi: 'source secondaire : ses deux mots séparés par une fin de phrase, même avec des majuscules', texte: 'Virement Trevoux. Yannig a payé', envoye: 'Virement Trevoux. Yannig a payé' },
  { limite: 'L1', quoi: 'prestataire cité par un seul mot de sa raison sociale', texte: 'Voir Lostanvec demain, puis Brumaire', envoye: 'Voir Lostanvec demain, puis Brumaire' },
  { limite: 'L1', quoi: 'abréviation enregistrée sans point, citée épelée', texte: 'Devis S.T.E. Pradivel reçu', envoye: 'Devis S.T.E. Pradivel reçu' },
  { limite: 'L1', quoi: 'civilité d’une ou deux lettres sans point collée à un chiffre, devant un nom lu par sa seule civilité', texte: 'Pièce 2026M Lesneven jointe', envoye: 'Pièce 2026M Lesneven jointe' },
  { limite: 'L2', quoi: 'entrepreneur absent de la base, sans civilité, dans un devis', texte: 'Devis Couverture Velasque Frères — 1 200 €', envoye: 'Devis Couverture Velasque Frères — 1 200 €' },
  { limite: 'L4', quoi: 'nom absent de la base, sans civilité', texte: 'Appeler Ystarion Velasque demain', envoye: 'Appeler Ystarion Velasque demain' },
  { limite: 'L6', quoi: 'nom effacé de la base : reconnu seulement avec sa civilité', texte: 'Tugdual Penhoadic a vendu ; M. Penhoadic a vendu', envoye: 'Tugdual Penhoadic a vendu ; Personne 1 a vendu' },
  { limite: 'L7', quoi: 'nom de famille qui est aussi un nom protégé (ville), cité sans civilité', texte: 'Morlaix a écrit hier', envoye: 'Morlaix a écrit hier' },
  { limite: 'L7', quoi: 'mot courant qui est aussi un prénom de la base, avec une majuscule : remplacé à tort', texte: 'Pierre tombée du mur', envoye: 'Copropriétaire 1 tombée du mur' },
  { limite: 'L7', quoi: 'unité « m » séparée du chiffre par une espace, devant un mot courant qui est aussi un prénom : lue comme une civilité', texte: 'mur de 3 m pierre apparente', envoye: 'mur de 3 Copropriétaire 1 apparente' },
  { limite: 'L7', quoi: 'prénom et nom de deux propositions séparées par une virgule : lus comme un seul nom', texte: 'Rendez-vous avec Léa, Stanguen viendra aussi', envoye: 'Rendez-vous avec Copropriétaire 1 viendra aussi' },
  { limite: 'L12', quoi: 'contact sans civilité cité par son seul nom de famille', texte: 'Lesneven rappelle jeudi', envoye: 'Lesneven rappelle jeudi' },
  { limite: 'L12', quoi: 'payeur d’un relevé cité par un seul de ses deux mots', texte: 'Virement Trevoux reçu, puis Falhun', envoye: 'Virement Trevoux reçu, puis Falhun' },
  { limite: 'L13', quoi: 'nom coupé par un trait d’union en fin de ligne', texte: 'Relance de Ker-\nvaliec envoyée', envoye: 'Relance de Ker-\nvaliec envoyée' },
]

/**
 * Formes fixées, hors gabarit, qui ne sont pas des limites : texte envoyé attendu, mot pour mot (un envoi par texte).
 * `retabli` : texte rendu par le rétablissement, s'il n'est pas le texte d'origine (un mot du nom rend le nom entier).
 */
export const ATTENDUS: ReadonlyArray<{ quoi: string; texte: string; envoye: string; retabli?: string }> = [
  {
    quoi: 'prénom court, point, espace, nom : deux phrases, deux pseudonymes',
    texte: 'Rendez-vous avec Léa. Stanguen viendra aussi.',
    envoye: 'Rendez-vous avec Copropriétaire 1. Copropriétaire 1 viendra aussi.',
    retabli: 'Rendez-vous avec Léa Stanguen. Léa Stanguen viendra aussi.',
  },
  { quoi: 'jeton d’une adresse masquée qui porte les lettres d’un prestataire', texte: 'Écrire à <email:3edf9a01> ; EDF relance', envoye: 'Écrire à <email:3edf9a01> ; Prestataire 1 relance' },
  { quoi: 'civilité collée à un chiffre devant un nom absent de la base', texte: 'Pièce 20261203Mme Velasque jointe', envoye: 'Pièce 20261203 Personne 1 jointe' },
  { quoi: 'civilité collée au nom par son point', texte: 'Voir M.Velasque puis M.Lesneven', envoye: 'Voir Personne 1 puis Personne 2' },
  { quoi: 'personne morale au nom courant : son nom entier seulement', texte: 'SCI Les Tilleuls doit 300 € ; élaguer les tilleuls', envoye: 'Copropriétaire 1 doit 300 € ; élaguer les tilleuls' },
]

/** I5 : noms protégés qui ne sont pas un nom de la base, et mots courants en minuscules : intacts. */
export const INTACTS: readonly string[] = [
  'Résidence Roc-sur-Mer : la toiture fuit',
  'Livraison à Roc-sur-Mer jeudi',
  'Le couvreur passe à Morlaix lundi',
  'Audience au tribunal judiciaire de Morlaix',
  'une pierre est tombée ; un roc aussi',
  'Couvreur à prévenir avant le 12',
  'Où en est la Résidence Les Tilleuls ?',
  'Réparer la roue du moulin ; élaguer les tilleuls',
  'Ravalement de la Résidence Les Tilleuls voté',
  'mur de 2m pierre apparente, 150m roc',
  'Assureur M.A.I.F. prévenu',
]

/** I4 et I5 : noms de fichier sans aucun nom connu, ou au nom composé protégé, qui partent tels qu'ils ont été choisis. */
export const FICHIERS_INTACTS: readonly string[] = [
  '2026-12_facture.v2.pdf',
  'facture-plomberie.png',
  'Scan_0042.PDF',
  'releve.couvreur-Morlaix_2026.pdf',
  'PV_AG_Roc-sur-Mer_2026.pdf',
  'Facture Résidence Roc-sur-Mer.pdf',
  'DEVIS-ROC-SUR-MER.pdf',
  'Facture élagage Les Tilleuls.pdf',
  'Facture-elagage-Les-Tilleuls.pdf',
]

/** Limites attendues dans le nom du fichier d'une facture : envoyé tel quel (ou sous la forme écrite ici), sans blocage. */
export const FICHIERS_LIMITES: ReadonlyArray<{ limite: string; quoi: string; nomFichier: string; envoye?: string }> = [
  { limite: 'L3', quoi: 'nom seul en minuscules (L1)', nomFichier: 'facture-kervaliec.pdf' },
  { limite: 'L3', quoi: 'nom collé à d’autres lettres (L1)', nomFichier: 'FactureKervaliec.pdf' },
  { limite: 'L3', quoi: 'mots du nom collés (L1)', nomFichier: 'ondinekervaliec-2026.pdf' },
  { limite: 'L3', quoi: 'nom absent de la base (L4)', nomFichier: 'Facture-Ystarion-Velasque.pdf' },
  { limite: 'L3', quoi: 'civilité d’une ou deux lettres sans point collée à un chiffre (L1)', nomFichier: '2026M_Lesneven.pdf' },
  { limite: 'L7', quoi: 'nom composé que la base ne protège pas : décollé, son mot qui est aussi un prénom de la base est remplacé', nomFichier: 'Devis_Saint-Jean-de-Luz.pdf', envoye: 'Devis Saint Copropriétaire 1 de Luz.pdf' },
]

/** I3 : deux fiches dont l'une a pour variante le nom exact de l'autre ; chacune garde son pseudonyme, dans les deux ordres. */
export const HOMONYMES: ReadonlyArray<{ role: 'coproprietaires' | 'prestataires'; noms: readonly [string, string] }> = [
  { role: 'coproprietaires', noms: ['Jean P. Duffour', 'Jean Duffour'] },
  { role: 'coproprietaires', noms: ['Jean P. Duffour', 'Duffour Jean'] },
  // Deux fiches de la même table aux noms inversés : deux personnes (seule une source secondaire se rattache, MEMES_PERSONNES).
  { role: 'coproprietaires', noms: ['Gwenhael Stervinou', 'Stervinou Gwenhael'] },
  { role: 'prestataires', noms: ['Atelier Brumaire SARL', 'Atelier Brumaire'] },
  { role: 'prestataires', noms: ['A.B.C. Plomberie', 'ABC Plomberie'] },
  { role: 'prestataires', noms: ['Ets. Lostanvec', 'Ets Lostanvec'] },
]

/** I3, à l'inverse : une même personne enregistrée dans les deux ordres par deux sources ; un seul pseudonyme. */
export const MEMES_PERSONNES: ReadonlyArray<{ coproprietaire: string; secondaire: string }> = [
  { coproprietaire: 'Yann Kerdoncuff', secondaire: 'M KERDONCUFF YANN' },
  { coproprietaire: 'Yann Kerdoncuff', secondaire: 'KERDONCUFF Yann' },
  { coproprietaire: 'Yann Erwan Kerdoncuff', secondaire: 'KERDONCUFF YANN ERWAN' },
]

/** Pseudonymes écrits dans un texte envoyé. */
export const pseudonymesDans = (texte: string): string[] => texte.match(/(?:Copropriétaire|Prestataire|Personne) \d+/gu) ?? []

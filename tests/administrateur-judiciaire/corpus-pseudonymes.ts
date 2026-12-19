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
}

export const FICHES: readonly FicheCorpus[] = [
  {
    nom: 'Ondine Kervaliec', source: 'copropriétaire', role: 'Copropriétaire',
    graphies: [['Ondine', 'Kervaliec'], ['Kervaliec', 'Ondine']],
    civilites: ['', 'Mme', 'Madame'], secrets: ['kervaliec', 'ondine'],
  },
  {
    // Initiale intercalée.
    nom: 'Jean P. Duffour', source: 'copropriétaire', role: 'Copropriétaire',
    graphies: [['Jean', 'P.', 'Duffour'], ['Jean', 'P', 'Duffour'], ['Jean', 'Duffour'], ['Duffour', 'Jean', 'P.'], ['Duffour', 'Jean']],
    civilites: ['', 'M.'], secrets: ['duffour', 'jean'],
  },
  {
    // Nom à ligature possible (« ﬃ », « ﬀ »).
    nom: 'Gaëlle Loffic', source: 'copropriétaire', role: 'Copropriétaire',
    graphies: [['Gaëlle', 'Loffic'], ['Loffic', 'Gaëlle'], ['Gaelle', 'Loffic']],
    civilites: ['', 'Mlle'], secrets: ['loffic', 'gaelle'],
  },
  {
    // Prénom qui est un mot courant, nom de famille qui est une ville protégée : seul le nom complet est un secret.
    nom: 'Pierre Morlaix', source: 'copropriétaire', role: 'Copropriétaire',
    graphies: [['Pierre', 'Morlaix'], ['Morlaix', 'Pierre']],
    civilites: ['', 'M.'], secrets: ['pierremorlaix', 'morlaixpierre'],
  },
  {
    // Personne morale à forme juridique pointée (identité D2 qui tient une position).
    nom: 'S.C.I. Pradigou Lanvern', source: 'identité morale', role: 'Copropriétaire',
    graphies: [['S.C.I.', 'Pradigou', 'Lanvern'], ['S.C.I', 'Pradigou', 'Lanvern'], ['SCI', 'Pradigou', 'Lanvern'], ['Pradigou', 'Lanvern']],
    civilites: [''], secrets: ['pradigou', 'lanvern'],
  },
  {
    nom: 'Atelier Brumaire SARL', source: 'prestataire', role: 'Prestataire',
    graphies: [['Atelier', 'Brumaire', 'SARL'], ['Atelier', 'Brumaire', 'S.A.R.L.'], ['Atelier', 'Brumaire']],
    civilites: [''], secrets: ['brumaire'],
  },
  {
    // Abréviation pointée.
    nom: 'Ets. Lostanvec', source: 'prestataire', role: 'Prestataire',
    graphies: [['Ets.', 'Lostanvec'], ['Ets', 'Lostanvec']],
    civilites: [''], secrets: ['lostanvec'],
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
    civilites: [''], secrets: ['abcplomberie'],
  },
  {
    // Sigle enregistré en capitales, cité avec ses points.
    nom: 'DEF Toiture', source: 'prestataire', role: 'Prestataire',
    graphies: [['DEF', 'Toiture'], ['D.E.F.', 'Toiture'], ['D.E.F', 'Toiture']],
    civilites: [''], secrets: ['deftoiture'],
  },
  {
    nom: 'Solène Arzhuraz', source: 'contact avec civilité', role: 'Personne',
    graphies: [['Solène', 'Arzhuraz'], ['Arzhuraz', 'Solène']],
    civilites: ['', 'Mme'], secrets: ['arzhuraz', 'solene'],
  },
  {
    nom: 'Gurvan Lesneven', source: 'contact sans civilité', role: 'Personne',
    graphies: [['Gurvan', 'Lesneven'], ['Lesneven', 'Gurvan']],
    civilites: ['', 'M.'], secrets: ['gurvanlesneven', 'lesnevengurvan'],
  },
  {
    nom: 'TREVOUX YANNIG', source: 'payeur de relevé', role: 'Personne',
    graphies: [['TREVOUX', 'YANNIG'], ['Yannig', 'Trevoux']],
    civilites: ['', 'M.'], secrets: ['trevouxyannig', 'yannigtrevoux'],
  },
]

/** Figurant de la base, hors gabarit : son nom de famille est un mot courant, lu dans « Roc-sur-Mer ». */
export const FIGURANT = 'Basile Roc'

/** Noms protégés de la base : copropriété, métier, ville, tribunal. */
export const PROTEGES: readonly string[] = ['Résidence Roc-sur-Mer', 'Couvreur', 'Morlaix', 'Tribunal judiciaire de Morlaix']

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

/** Secrets de la fiche encore lisibles dans `valeur` (I1). */
export const secretsDans = (fiche: FicheCorpus, valeur: unknown): string[] => {
  const serre = serrer(typeof valeur === 'string' ? valeur : JSON.stringify(valeur))
  return fiche.secrets.filter((secret) => serre.includes(secret))
}

const CASSES: ReadonlyArray<readonly [string, (texte: string) => string]> = [
  ['Majuscule', (texte) => texte],
  ['MAJUSCULES', (texte) => texte.toUpperCase()],
  ['minuscules', (texte) => texte.toLowerCase()],
]

/** Jointure des mots du nom. « collé » : aucun séparateur (limite L1). */
const JOINTURES: ReadonlyArray<readonly [string, string]> = [
  ['espace', ' '],
  ['trait d’union', '-'],
  ['tiret bas', '_'],
  ['point', '.'],
  ['collé', ''],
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

/** Décor du nom ; `sansCivilite` : n'a pas de sens après une civilité. */
const DECORS: ReadonlyArray<{ libelle: string; poser: (nom: string) => string; sansCivilite?: boolean }> = [
  { libelle: 'nu', poser: (nom) => nom },
  { libelle: 'chiffre collé après', poser: (nom) => `${nom}2026` },
  { libelle: 'chiffre collé avant', poser: (nom) => `12${nom}`, sansCivilite: true },
  { libelle: 'nom de fichier', poser: (nom) => `${nom}.pdf` },
  { libelle: 'ligature', poser: ligaturer },
  { libelle: 'césure invisible', poser: cesurer },
]

export interface Forme {
  fiche: FicheCorpus
  /** Le nom, sous cette forme. */
  texte: string
  libelle: string
  /** Adresse e-mail : masquée par la couche d'envoi (jeton), pas par le module pur. */
  email: boolean
  /** Limite attendue (numéro du README) : la forme part en clair et le contrôle final ne la voit pas. */
  limite: string | null
  /** Limite attendue quand la forme est une clé d'objet (les adresses e-mail n'y sont pas masquées). */
  limiteEnCle: string | null
}

const sansPointFinal = (mot: string) => mot.replace(/\.$/u, '')
const sansAccents = (texte: string) => texte.normalize('NFD').replaceAll(/\p{M}/gu, '')

/**
 * Toutes les formes d'une fiche : graphie × casse × jointure × décor × civilité, plus le nom dans une adresse e-mail.
 * Seule limite attendue du gabarit : les mots du nom collés sans aucun séparateur (L1) ; dans une adresse e-mail, ils
 * sont masqués avec elle, sauf quand l'adresse est une clé d'objet.
 */
export function formesDe(fiche: FicheCorpus): Forme[] {
  const formes = new Map<string, Forme>()
  const ajouter = (texte: string, libelle: string, email: boolean, colle: string | null) => {
    if (!formes.has(texte)) formes.set(texte, { fiche, texte, libelle, email, limite: email ? null : colle, limiteEnCle: colle })
  }
  for (const graphie of fiche.graphies) {
    for (const [nomJointure, jointure] of JOINTURES) {
      const joint = (jointure === ' ' ? graphie : graphie.map(sansPointFinal)).join(jointure)
      const limite = jointure === '' ? 'L1' : null
      for (const [nomCasse, casse] of CASSES) {
        for (const decor of DECORS) {
          const nom = decor.poser(casse(joint))
          // Un décor sans effet (pas de ligature possible) donne la forme nue : une seule fois.
          for (const civilite of fiche.civilites) {
            // Les mots collés après une civilité se lisent « civilité + nom cité » : hors gabarit.
            if (civilite && (decor.sansCivilite || jointure === '')) continue
            const libelle = `« ${graphie.join(' ')} », ${nomCasse}, ${nomJointure}, ${decor.libelle}${civilite ? `, après « ${civilite} »` : ''}`
            ajouter(civilite ? `${casse(civilite)} ${nom}` : nom, libelle, false, limite)
          }
        }
      }
      // Adresse e-mail : sans accents ni points intérieurs, mots reliés par « . », « - », « _ » ou collés.
      if (jointure !== ' ') {
        const locale = graphie.map((mot) => sansAccents(mot).replaceAll('.', '')).join(jointure)
        ajouter(`${locale.toLowerCase()}@exemple.fr`, `« ${graphie.join(' ')} », adresse e-mail, ${nomJointure}`, true, limite)
        ajouter(`${locale}@Exemple.fr`, `« ${graphie.join(' ')} », adresse e-mail à majuscules, ${nomJointure}`, true, limite)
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
 * renvoie au tableau « Limites connues » de docs/administrateur-judiciaire/README.md et au corps de la PR.
 */
export const LIMITES: ReadonlyArray<{ limite: string; quoi: string; texte: string; envoye: string }> = [
  { limite: 'L1', quoi: 'nom seul en minuscules', texte: 'kervaliec doit combien ?', envoye: 'kervaliec doit combien ?' },
  { limite: 'L1', quoi: 'nom et prénom en minuscules séparés par une virgule', texte: 'liste : kervaliec, ondine ; suite', envoye: 'liste : kervaliec, ondine ; suite' },
  { limite: 'L1', quoi: 'nom collé à une lettre', texte: 'Pièce FactureKervaliec jointe', envoye: 'Pièce FactureKervaliec jointe' },
  { limite: 'L1', quoi: 'nom d’un seul mot relié par un trait d’union', texte: 'Pièce 2026-12-Kervaliec jointe', envoye: 'Pièce 2026-12-Kervaliec jointe' },
  { limite: 'L1', quoi: 'deux mots du nom en minuscules reliés par un point suivi d’une espace', texte: 'vu ondine. kervaliec ensuite', envoye: 'vu ondine. kervaliec ensuite' },
  { limite: 'L1', quoi: 'prestataire cité par un seul mot de sa raison sociale', texte: 'Voir Lostanvec demain, puis Brumaire', envoye: 'Voir Lostanvec demain, puis Brumaire' },
  { limite: 'L2', quoi: 'entrepreneur absent de la base, sans civilité, dans un devis', texte: 'Devis Couverture Velasque Frères — 1 200 €', envoye: 'Devis Couverture Velasque Frères — 1 200 €' },
  { limite: 'L4', quoi: 'nom absent de la base, sans civilité', texte: 'Appeler Ystarion Velasque demain', envoye: 'Appeler Ystarion Velasque demain' },
  { limite: 'L6', quoi: 'nom effacé de la base : reconnu seulement avec sa civilité', texte: 'Tugdual Penhoadic a vendu ; M. Penhoadic a vendu', envoye: 'Tugdual Penhoadic a vendu ; Personne 1 a vendu' },
  { limite: 'L7', quoi: 'nom de famille qui est aussi un nom protégé (ville), cité sans civilité', texte: 'Morlaix a écrit hier', envoye: 'Morlaix a écrit hier' },
  { limite: 'L7', quoi: 'mot courant qui est aussi un prénom de la base, avec une majuscule : remplacé à tort', texte: 'Pierre tombée du mur', envoye: 'Copropriétaire 1 tombée du mur' },
  { limite: 'L12', quoi: 'contact sans civilité cité par son seul nom de famille', texte: 'Lesneven rappelle jeudi', envoye: 'Lesneven rappelle jeudi' },
  { limite: 'L12', quoi: 'payeur d’un relevé cité par un seul de ses deux mots', texte: 'Virement Trevoux reçu', envoye: 'Virement Trevoux reçu' },
  { limite: 'L13', quoi: 'nom coupé par un trait d’union en fin de ligne', texte: 'Relance de Ker-\nvaliec envoyée', envoye: 'Relance de Ker-\nvaliec envoyée' },
]

/** I5 : noms protégés qui ne sont pas un nom de la base, et mots courants en minuscules : intacts. */
export const INTACTS: readonly string[] = [
  'Résidence Roc-sur-Mer : la toiture fuit',
  'Livraison à Roc-sur-Mer jeudi',
  'Le couvreur passe à Morlaix lundi',
  'Audience au tribunal judiciaire de Morlaix',
  'une pierre est tombée ; un roc aussi',
  'Couvreur à prévenir avant le 12',
]

/** I4 : noms de fichier sans aucun nom connu, qui partent tels qu'ils ont été choisis. */
export const FICHIERS_INTACTS: readonly string[] = ['2026-12_facture.v2.pdf', 'facture-plomberie.png', 'Scan_0042.PDF', 'releve.couvreur-Morlaix_2026.pdf']

/** Limites attendues dans le nom du fichier d'une facture (L3) : envoyé tel quel, sans blocage. */
export const FICHIERS_LIMITES: ReadonlyArray<{ limite: string; quoi: string; nomFichier: string }> = [
  { limite: 'L3', quoi: 'nom seul en minuscules (L1)', nomFichier: 'facture-kervaliec.pdf' },
  { limite: 'L3', quoi: 'nom collé à d’autres lettres (L1)', nomFichier: 'FactureKervaliec.pdf' },
  { limite: 'L3', quoi: 'mots du nom collés (L1)', nomFichier: 'ondinekervaliec-2026.pdf' },
  { limite: 'L3', quoi: 'nom absent de la base (L4)', nomFichier: 'Facture-Ystarion-Velasque.pdf' },
]

/** I3 : deux fiches dont l'une a pour variante le nom exact de l'autre ; chacune garde son pseudonyme, dans les deux ordres. */
export const HOMONYMES: ReadonlyArray<{ role: 'coproprietaires' | 'prestataires'; noms: readonly [string, string] }> = [
  { role: 'coproprietaires', noms: ['Jean P. Duffour', 'Jean Duffour'] },
  { role: 'coproprietaires', noms: ['Jean P. Duffour', 'Duffour Jean'] },
  { role: 'prestataires', noms: ['Atelier Brumaire SARL', 'Atelier Brumaire'] },
  { role: 'prestataires', noms: ['A.B.C. Plomberie', 'ABC Plomberie'] },
  { role: 'prestataires', noms: ['Ets. Lostanvec', 'Ets Lostanvec'] },
]

/** Pseudonymes écrits dans un texte envoyé. */
export const pseudonymesDans = (texte: string): string[] => texte.match(/(?:Copropriétaire|Prestataire|Personne) \d+/gu) ?? []

import { LIBELLES_FORMAT_RELEVE, textePourEcran } from '@/components/administrateur-judiciaire/modules/finances/tresorerie/analyse-releve'
import { libelleCompte } from '@/components/administrateur-judiciaire/modules/finances/tresorerie/ChoixCompteBancaire'
import type { CompteAffiche } from '@/components/administrateur-judiciaire/modules/finances/tresorerie/comptes-bancaires-vue'
import type { ControleAnnulationImport } from '@/lib/administrateur-judiciaire/db/annulation-releve'
import { dateIsoVersFr } from '@/lib/administrateur-judiciaire/domain/dates'
import type { ConstatAnnulation } from '@/lib/administrateur-judiciaire/domain/import/annulation-releve'
import { formaterMontantMineur } from '@/lib/administrateur-judiciaire/domain/import/releve-compte'
import { estReleveAnnule, MOTIFS_ANNULATION_RELEVE, type ImportGarde } from '@/lib/administrateur-judiciaire/domain/import/releves-importes'

/**
 * Liste « Relevés importés » du panneau « Importer un relevé » (décision du 28/11/2026 du référent métier, point
 * #858 · 9, choix A) : ce que l'écran montre de chaque relevé gardé de la copropriété, et les phrases de la confirmation
 * d'une annulation. Fonctions pures, aucune règle : les règles de l'annulation sont dans le domaine
 * (domain/import/annulation-releve.ts).
 * - Tous les relevés gardés de la copropriété, toutes fiches de compte confondues, clôturées comprises, annulés compris
 *   (ils restent dans la liste, marqués « Annulé »).
 * - Ordre : dernier import d'abord (jour de l'import, puis instant du premier relevé enregistré de l'import), et, dans
 *   un même import, l'ordre du fichier. Chaque relevé d'un import a son propre instant d'enregistrement : c'est
 *   `importId` qui les relie ; un relevé gardé avant ce champ forme un import à lui seul.
 * - « Annuler tout l'import » (décision du 02/12/2026, point 913 · 4, choix A) : proposé une fois par fichier, sur son
 *   premier relevé en place dans l'ordre de l'affichage, si le fichier a encore au moins deux relevés en place. Son nom
 *   et l'annonce de sa réussite disent la période de ces relevés (retour de la relecture du 02/12/2026) : deux imports du
 *   même jour sur le même compte ne se distinguaient pas.
 * - Décisions du 03/12/2026 : la confirmation dit pourquoi des lignes ne comptaient pas dans le solde du compte (point
 *   913 · b3, choix B) ; « …7849 » ne se coupe plus dans la fenêtre ni dans le message de réussite (point 913 · b5, choix A).
 * - Décision du 02/12/2026 (point #913 · 5, choix A) : un import CSV gardé est une ligne de la liste comme un relevé :
 *   format « CSV » et nom du fichier (`fichier`, dit sous le format), période de ses lignes, nombre de lignes, jour de
 *   l'import, même bouton, même confirmation, mêmes messages. Il n'a pas de solde : « — » dans les deux colonnes.
 * 🔵 Choix à valider : ordre, colonnes, dix relevés montrés d'abord, relevés annulés montrés ; pour un CSV, nom du
 *   fichier sous le format, « — » pour les soldes, rien pour un texte collé.
 */

/** Nombre de relevés montrés avant « Voir les N relevés ». */
export const RELEVES_MONTRES = 10

/**
 * Jour depuis lequel un import CSV fait depuis l'écran est gardé, au format ISO : la phrase sous le titre de la liste
 * le dit en JJ/MM/AAAA (réponse du 09/12/2026 du référent métier, point #985 · c1, choix B).
 * Date de mise en ligne de #985, à ajuster le jour de la fusion.
 */
export const DATE_DEBUT_CONSERVATION_CSV = '2026-12-10'

/** Relevé ou import CSV gardé tel que l'écran le reçoit : avec l'instant de son enregistrement quand il vient de la base. */
export type ReleveListe = ImportGarde & { createdAt?: string }

/** Solde d'un import CSV, qui n'en porte pas. */
const SANS_SOLDE = '—'

/** Ligne de la liste : les textes d'un relevé gardé. */
export interface LigneReleveImporte {
  id: string
  /** « Compte principal · …7849 », « · clôturé » pour une fiche clôturée ; « Compte inconnu » si la fiche n'est pas lue. */
  compte: string
  /** « du 01/10/2026 au 31/10/2026 ». */
  periode: string
  format: string
  /** Nom du fichier d'un import CSV, dit sous son format ; null : relevé structuré, ou CSV collé sans fichier. */
  fichier: string | null
  /** « 12 », « 10 sur 12 » pour un relevé repris en partie, « aucune ». */
  lignes: string
  ancienSolde: string
  nouveauSolde: string
  /** Jour de l'import, JJ/MM/AAAA. */
  importeLe: string
  /** Relevé annulé : son jour (JJ/MM/AAAA) et son motif, précision comprise ; null : relevé en place. */
  annulation: { le: string; motif: string } | null
  /** Nom complet du bouton d'annulation, pour les lecteurs d'écran. */
  nomBouton: string
  /** « Annuler tout l'import » : l'import, et le nom complet du bouton ; null : pas proposé sur cette ligne. */
  importEntier: { importId: string; nomBouton: string } | null
  releve: ReleveListe
}

/** Symbole de l'euro à la place du code « EUR », comme « Relevés lus » ; autre devise : son code. */
const montant = (montantMineur: number, decimales: number, devise: string): string =>
  formaterMontantMineur(montantMineur, decimales, devise).replace(/\u00a0EUR$/, '\u00a0€')

function nombreDeLignes(releve: Pick<ImportGarde, 'nombreMouvements' | 'nombreMouvementsRepris'>): string {
  if (releve.nombreMouvementsRepris < releve.nombreMouvements) return `${releve.nombreMouvementsRepris} sur ${releve.nombreMouvements}`
  return releve.nombreMouvements === 0 ? 'aucune' : String(releve.nombreMouvements)
}

function nomDeLaFiche(releve: Pick<ImportGarde, 'banqueId'>, comptes: readonly CompteAffiche[]): string {
  const fiche = comptes.find((compte) => compte.id === releve.banqueId)
  if (!fiche) return 'Compte inconnu'
  return fiche.actif ? libelleCompte(fiche) : `${libelleCompte(fiche)} · clôturé`
}

/** « du 01/10/2026 au 31/10/2026 ». */
export const periodeDuReleve = (releve: Pick<ImportGarde, 'dateOuverture' | 'dateCloture'>): string =>
  `du ${dateIsoVersFr(releve.dateOuverture)} au ${dateIsoVersFr(releve.dateCloture)}`

/** Période couverte par des relevés, au moins un : de la première ouverture à la dernière clôture. */
function periodeCouverte(releves: readonly Pick<ImportGarde, 'dateOuverture' | 'dateCloture'>[]): string {
  const dates = releves.flatMap((releve) => [releve.dateOuverture, releve.dateCloture]).sort((a, b) => a.localeCompare(b))
  return dates.length > 0 ? periodeDuReleve({ dateOuverture: dates[0], dateCloture: dates[dates.length - 1] }) : ''
}

/** Nom du fichier et soldes : ceux d'un relevé structuré ; pour un import CSV, son fichier et aucun solde. */
function fichierEtSoldes(releve: ImportGarde): Pick<LigneReleveImporte, 'fichier' | 'ancienSolde' | 'nouveauSolde'> {
  if (releve.format === 'csv') return { fichier: releve.nomFichier, ancienSolde: SANS_SOLDE, nouveauSolde: SANS_SOLDE }
  return {
    fichier: null,
    ancienSolde: montant(releve.soldeOuvertureMineur, releve.decimales, releve.devise),
    nouveauSolde: montant(releve.soldeClotureMineur, releve.decimales, releve.devise),
  }
}

function ligne(releve: ReleveListe, comptes: readonly CompteAffiche[]): LigneReleveImporte {
  const compte = nomDeLaFiche(releve, comptes),
    periode = periodeDuReleve(releve),
    annulation = releve.annulation ?? null
  return {
    id: releve.id,
    compte,
    periode,
    format: LIBELLES_FORMAT_RELEVE[releve.format],
    lignes: nombreDeLignes(releve),
    ...fichierEtSoldes(releve),
    importeLe: dateIsoVersFr(releve.dateImport),
    annulation: annulation && {
      le: dateIsoVersFr(annulation.le),
      motif: annulation.precision ? `${MOTIFS_ANNULATION_RELEVE[annulation.motif]} · ${annulation.precision}` : MOTIFS_ANNULATION_RELEVE[annulation.motif],
    },
    nomBouton: `Annuler le relevé ${periode}, ${compte}`,
    importEntier: null,
    releve,
  }
}

/** Lignes avec « Annuler tout l'import » sur le premier relevé en place de chaque fichier qui en a au moins deux. */
function avecImportsEntiers(lignes: readonly LigneReleveImporte[]): LigneReleveImporte[] {
  const enPlace = new Map<string, LigneReleveImporte[]>()
  for (const uneLigne of lignes) {
    const { importId } = uneLigne.releve
    if (importId && !estReleveAnnule(uneLigne.releve)) enPlace.set(importId, [...(enPlace.get(importId) ?? []), uneLigne])
  }
  return lignes.map((uneLigne) => {
    const { importId } = uneLigne.releve,
      duFichier = (importId && enPlace.get(importId)) || []
    if (!importId || duFichier.length < 2 || duFichier[0] !== uneLigne) return uneLigne
    const periode = periodeCouverte(duFichier.map(({ releve }) => releve)),
      nomBouton = `Annuler tout l’import du ${uneLigne.importeLe}, ${duFichier.length} relevés ${periode}, ${uneLigne.compte}`
    return { ...uneLigne, importEntier: { importId, nomBouton } }
  })
}

/** Lignes de la liste, dans l'ordre de l'affichage (voir l'en-tête). */
export function lignesRelevesImportes(releves: readonly ReleveListe[], comptes: readonly CompteAffiche[]): LigneReleveImporte[] {
  const cle = (releve: ReleveListe): string => releve.importId ?? releve.id
  // Instant de l'import : celui de son premier relevé enregistré.
  const instants = new Map<string, string>()
  for (const releve of releves) {
    const instant = releve.createdAt ?? '',
      connu = instants.get(cle(releve))
    if (connu === undefined || instant < connu) instants.set(cle(releve), instant)
  }
  const instant = (releve: ReleveListe): string => instants.get(cle(releve)) ?? ''
  const triees = [...releves]
    .sort(
      (a, b) =>
        b.dateImport.localeCompare(a.dateImport) || instant(b).localeCompare(instant(a)) || cle(b).localeCompare(cle(a)) || a.rang - b.rang,
    )
    .map((releve) => ligne(releve, comptes))
  return avecImportsEntiers(triees)
}

/** « CFONB 120 · 12 lignes · importé le 20/11/2026 », sous le nom du relevé dans la confirmation. */
export function resumeDuReleve({ format, releve, importeLe }: LigneReleveImporte, constat: Pick<ConstatAnnulation, 'lignes'>): string {
  return `${format} · ${compterLignes(constat.lignes)} · importé le ${importeLe}${reprisEnPartie(releve) ? ' (repris en partie)' : ''}`
}

const reprisEnPartie = (releve: Pick<ImportGarde, 'nombreMouvements' | 'nombreMouvementsRepris'>): boolean =>
  releve.nombreMouvementsRepris < releve.nombreMouvements

/** « aucune ligne », « 1 ligne », « 12 lignes ». */
function compterLignes(nombre: number): string {
  if (nombre === 0) return 'aucune ligne'
  return nombre > 1 ? `${nombre} lignes` : '1 ligne'
}

/** Fin commune aux deux confirmations. */
const REIMPORT = 'Le fichier pourra être importé de nouveau, sur ce compte ou sur un autre. Sans retour depuis cet écran.'

/** Pourquoi des lignes ne comptaient pas dans le solde du compte, avec les mots déjà employés par l'écran pour elles. */
const tenuesPourComprises = (nombre: number): string =>
  nombre > 1 ? 'elles sont tenues pour déjà comprises dans le solde d’ouverture.' : 'elle est tenue pour déjà comprise dans le solde d’ouverture.'

/**
 * Ce que deviennent les lignes annulées, au moins une. Celles datées du jour du solde d'ouverture du compte ou d'avant
 * n'entraient pas dans son solde (retour de la relecture du 02/12/2026) : seules les autres sont dites n'y compter plus.
 * La raison est dite (décision du 03/12/2026, point 913 · b3, choix B) : tenues pour déjà comprises dans ce solde
 * d'ouverture.
 */
function sortieDuSolde({ lignes, lignesDansLeSolde }: Pick<ConstatAnnulation, 'lignes' | 'lignesDansLeSolde'>): string {
  const horsSolde = lignes - lignesDansLeSolde,
    raison = tenuesPourComprises(horsSolde)
  if (lignesDansLeSolde === 0)
    return lignes > 1
      ? `Elles ne sont plus affichées. Elles ne comptaient pas dans le solde du compte\u00A0: ${raison}`
      : `Elle n’est plus affichée. Elle ne comptait pas dans le solde du compte\u00A0: ${raison}`
  if (lignes === 1) return 'Elle ne compte plus dans le solde du compte et n’est plus affichée.'
  if (horsSolde === 0) return 'Elles ne comptent plus dans le solde du compte et ne sont plus affichées.'
  const verbe = lignesDansLeSolde > 1 ? 'ne comptent plus' : 'ne compte plus',
    autres = horsSolde > 1 ? `Les ${horsSolde} autres n’y comptaient pas` : 'L’autre n’y comptait pas'
  return `Elles ne sont plus affichées\u00A0; ${lignesDansLeSolde} d’entre elles ${verbe} dans le solde du compte. ${autres}\u00A0: ${raison}`
}

/** Arrêté en cours qui couvre ce qui est annulé ; `lignes` : celles qui sortent de son solde compta. */
function phraseArreteEnCours(date: string, lignes: number): string {
  const recalcul = lignes === 0 ? '.' : '\u00A0: son solde compta sera recalculé.'
  return `Un arrêté est en cours sur ce compte, au ${dateIsoVersFr(date)}${recalcul} Vérifier son solde banque.`
}

/** Autre relevé repris en partie ; `source` : d'où venaient déjà ses mouvements. */
const phraseRepriseEnPartie = (source: string): string =>
  `Un autre relevé de ce compte a été repris en partie\u00A0: ses mouvements déjà venus de ${source} ne seront pas rétablis. ` +
  'Pour les retrouver\u00A0: annuler aussi cet autre relevé, puis importer de nouveau les deux fichiers.'

/** Ce que fait l'annulation, dit avant de confirmer : une phrase par paragraphe, selon le constat du domaine. */
export function phrasesConfirmation(constat: ConstatAnnulation): string[] {
  const phrases = [`${effetReleve(constat)} Le relevé reste dans la liste, marqué «\u00A0Annulé\u00A0». ${REIMPORT}`]
  if (constat.arreteEnCours) phrases.push(phraseArreteEnCours(constat.arreteEnCours, constat.lignesArreteEnCours))
  if (constat.repriseEnPartie) phrases.push(phraseRepriseEnPartie('ce relevé-ci'))
  return phrases
}

function effetReleve(constat: ConstatAnnulation): string {
  const { lignes } = constat
  if (lignes === 0) return 'Ce relevé n’a aucune ligne. Son solde de clôture ne sera plus proposé dans «\u00A0Nouvel arrêté\u00A0».'
  const annulees = lignes > 1 ? `Les ${lignes} lignes de ce relevé sont annulées` : 'La ligne de ce relevé est annulée'
  return `${annulees} par des écritures contraires. ${sortieDuSolde(constat)}`
}

/** Les mêmes phrases pour « Annuler tout l'import ». */
export function phrasesConfirmationImport(constat: ControleAnnulationImport): string[] {
  const { dejaAnnules } = constat,
    phrases = [`${effetImport(constat)} Les relevés restent dans la liste, marqués «\u00A0Annulé\u00A0». ${REIMPORT}`]
  if (dejaAnnules === 1) phrases.push('1 relevé de cet import est déjà annulé\u00A0: il ne change pas.')
  if (dejaAnnules > 1) phrases.push(`${dejaAnnules} relevés de cet import sont déjà annulés\u00A0: ils ne changent pas.`)
  if (constat.arreteEnCours) phrases.push(phraseArreteEnCours(constat.arreteEnCours, constat.lignesArreteEnCours))
  if (constat.repriseEnPartie) phrases.push(phraseRepriseEnPartie('cet import'))
  return phrases
}

function effetImport(constat: ControleAnnulationImport): string {
  const { lignes } = constat,
    releves = constat.releves.length
  if (lignes === 0)
    return `Les ${releves} relevés de cet import n’ont aucune ligne. Leurs soldes de clôture ne seront plus proposés dans «\u00A0Nouvel arrêté\u00A0».`
  const annulees = lignes > 1 ? `Leurs ${lignes} lignes sont annulées` : 'Leur seule ligne est annulée'
  return `Les ${releves} relevés de cet import sont annulés en une fois. ${annulees} par des écritures contraires. ${sortieDuSolde(constat)}`
}

/** Textes de la fenêtre de confirmation, pour un relevé ou pour tout un import. */
export interface TextesAnnulation {
  /** Titre de la fenêtre, et libellé du bouton qui confirme. */
  titre: string
  /** « Relevé du 01/10/2026 au 31/10/2026 », « Import du 20/11/2026 ». */
  objet: string
  /** Fiches de compte touchées. */
  comptes: string
  resume: string
  phrases: readonly string[]
}

export const textesAnnulationReleve = (uneLigne: LigneReleveImporte, constat: ConstatAnnulation): TextesAnnulation => ({
  titre: 'Annuler le relevé',
  objet: `Relevé ${uneLigne.periode}`,
  comptes: uneLigne.compte,
  resume: resumeDuReleve(uneLigne, constat),
  phrases: phrasesConfirmation(constat),
})

/** Ce qu'un import annulé a de commun : son jour, la période de ses relevés et les fiches de compte touchées (une seule en pratique). */
function reperesImport(constat: ControleAnnulationImport, comptes: readonly CompteAffiche[]): { objet: string; periode: string; comptes: string } {
  const releves = constat.releves.map(({ releve }) => releve)
  return {
    objet: `Import du ${releves.length > 0 ? dateIsoVersFr(releves[0].dateImport) : '—'}`,
    periode: periodeCouverte(releves),
    comptes: [...new Set(releves.map((releve) => nomDeLaFiche(releve, comptes)))].join(', '),
  }
}

/** « · dont 2 relevés repris en partie » ; vide : aucun. */
function dontReprisEnPartie(releves: readonly ImportGarde[]): string {
  const nombre = releves.filter(reprisEnPartie).length
  if (nombre === 0) return ''
  return ` · dont ${nombre} ${nombre > 1 ? 'relevés repris' : 'relevé repris'} en partie`
}

/** Textes de « Annuler tout l'import » : nombre de relevés et de lignes, période couverte, comptes touchés. */
export function textesAnnulationImport(constat: ControleAnnulationImport, comptes: readonly CompteAffiche[]): TextesAnnulation {
  const releves = constat.releves.map(({ releve }) => releve),
    formats = [...new Set(releves.map((releve) => LIBELLES_FORMAT_RELEVE[releve.format]))].join(', '),
    { objet, periode, comptes: touches } = reperesImport(constat, comptes)
  return {
    titre: 'Annuler tout l’import',
    objet,
    comptes: touches,
    resume: `${formats} · ${releves.length} relevés, ${periode} · ${compterLignes(constat.lignes)}${dontReprisEnPartie(releves)}`,
    phrases: phrasesConfirmationImport(constat),
  }
}

/** Message et annonce d'une annulation réussie de tout un import. Dans le message, « …7849 » ne se coupe pas (textePourEcran). */
export function resultatAnnulationImport(
  constat: ControleAnnulationImport,
  comptes: readonly CompteAffiche[],
  fait: { releves: number; lignes: number },
): { desc: string; annonce: string } {
  const { objet, periode, comptes: touches } = reperesImport(constat, comptes),
    releves = `${fait.releves} relevés`
  return {
    desc: `${objet}\u00A0: ${releves} annulés (${compterLignes(fait.lignes)}) sur «\u00A0${textePourEcran(touches)}\u00A0». Ils restent dans la liste, marqués «\u00A0Annulé\u00A0».`,
    annonce: `${objet} annulé\u00A0: ${releves} ${periode}.`,
  }
}

/** Texte du message d'une annulation réussie ; « …7849 » ne s'y coupe pas (textePourEcran). */
export function descriptionAnnulation({ periode, compte }: LigneReleveImporte, lignes: number): string {
  let annulees = 'aucune ligne à annuler'
  if (lignes > 0) annulees = lignes > 1 ? `${lignes} lignes annulées` : '1 ligne annulée'
  return `Relevé ${periode} : ${annulees} sur «\u00A0${textePourEcran(compte)}\u00A0». Il reste dans la liste, marqué « Annulé ».`
}

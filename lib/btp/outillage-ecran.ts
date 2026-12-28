// ═══════════════════════════════════════════════════════════════════════════════
// OUTILLAGE ET VÉHICULES BTP — règles de l'écran, communes à l'écran actuel et au design final : noms des emplacements,
// choix proposés, saisie d'un élément ou d'une vérification. Aucun accès au réseau ici.
// ═══════════════════════════════════════════════════════════════════════════════

import {
  CATEGORIES_OUTIL, LIMITES_OUTIL,
  type CategorieOutil, type ContexteOutillage, type EtatOutil, type LigneVerifiee, type LigneVerifieeSaisie, type OutilEcran,
  type OutilSaisi, type TypeOutil, type VerificationEcran,
} from './outillage-regles'
import {
  DEPOT, champsDe, emplacementDe, emplacementDuChoix, memeEmplacement, valeurChoix, type Emplacement, type PointSaisi,
} from './outillage-emplacements'
import { libellesMembres } from './outillage-textes'

/** Éléments par identifiant : pour retrouver le véhicule d'un outil. */
export type ElementsParId = ReadonlyMap<string, OutilEcran>

const parNom = (a: { nom: string }, b: { nom: string }) => a.nom.localeCompare(b.nom, 'pt')

// ── Noms des emplacements ───────────────────────────────────────────────────

const STATUTS_FERMES = new Set(['Terminé', 'Annulé'])

export const nomDepot = (isPt: boolean) => (isPt ? 'Armazém' : 'Dépôt')

const pourComparer = (s: string) => s.toLowerCase().replace(/\s+/g, ' ')

/**
 * Nom d'une obra dans les listes (demande du 29/11/2026) : le client d'abord, « Sr. Silva · Moradia Gaia » ; le titre
 * seul s'il n'y a pas de client ou s'il le contient déjà (« Moradia Sr. Silva »), sans tenir compte des majuscules.
 */
export function nomObra(l: Readonly<{ titre: string; client?: string }>): string {
  const client = (l.client ?? '').trim()
  const titre = l.titre.trim()
  if (client && titre && !pourComparer(titre).includes(pourComparer(client))) return `${client} · ${titre}`
  return titre || client || '—'
}

/** Tri des obras par nom affiché ; une obra sans titre ni client (« — ») en dernier. */
export const triObras = (a: string, b: string) => Number(a === '—') - Number(b === '—') || a.localeCompare(b, 'pt')

/** Nom d'un emplacement : « Armazém » (`depot`, que le design final nomme autrement), le titre de l'obra, le nom du ponto de obra ou de la viatura. */
export function nomEmplacement(e: Emplacement, contexte: ContexteOutillage, isPt: boolean, parId: ElementsParId, depot = nomDepot(isPt)): string {
  if (e.type === 'depot') return depot
  if (e.type === 'chantier') {
    const obra = contexte.lieux.find(l => l.id === e.id)
    return obra ? nomObra(obra) : (isPt ? 'Obra apagada' : 'Chantier supprimé')
  }
  if (e.type === 'point') return contexte.points.find(p => p.id === e.id)?.nom || (isPt ? 'Ponto de obra apagado' : 'Point supprimé')
  return parId.get(e.id)?.nom || (isPt ? 'Viatura retirada' : 'Véhicule retiré')
}

/** Où est un élément : son emplacement et, pour un outil rangé dans une viatura, celui de la viatura. */
export function lieuDe(o: OutilEcran, contexte: ContexteOutillage, isPt: boolean, parId: ElementsParId): { type: Emplacement['type']; texte: string } {
  const e = emplacementDe(o)
  const nom = nomEmplacement(e, contexte, isPt, parId)
  const vehicule = e.type === 'viatura' ? parId.get(e.id) : undefined
  return { type: e.type, texte: vehicule ? `${nom} · ${nomEmplacement(emplacementDe(vehicule), contexte, isPt, parId)}` : nom }
}

/** L'élément est-il à cet emplacement, directement ou dans une viatura qui s'y trouve ? */
export function estA(o: OutilEcran, e: Emplacement, parId: ElementsParId): boolean {
  if (memeEmplacement(emplacementDe(o), e)) return true
  const vehicule = o.viaturaId ? parId.get(o.viaturaId) : undefined
  return vehicule !== undefined && memeEmplacement(emplacementDe(vehicule), e)
}

/** Nombre d'éléments à un emplacement, contenu des véhicules qui s'y trouvent compris. */
export const nombreA = (e: Emplacement, outils: readonly OutilEcran[], parId: ElementsParId): number =>
  outils.filter(o => estA(o, e, parId)).length

export interface ObraOccupee { id: string; nom: string; nombre: number }

/** Obras où il y a du matériel, avec le nombre d'éléments, par nom. */
export const obrasOccupees = (contexte: ContexteOutillage, parId: ElementsParId): ObraOccupee[] => contexte.lieux
  .map(l => ({ id: l.id, nom: nomObra(l), nombre: nombreA({ type: 'chantier', id: l.id }, contexte.outils, parId) }))
  .filter(l => l.nombre > 0)
  .sort((a, b) => triObras(a.nom, b.nom))

// ── Choix d'un emplacement ──────────────────────────────────────────────────

export interface OptionsEmplacement {
  /** Emplacement choisi : son obra reste proposée même terminée. */
  valeur: string
  /** Un véhicule ne va pas dans un véhicule : sans la liste des viaturas. */
  sansViaturas?: boolean
  /** Viatura à ne pas proposer (celle qu'on est en train de vider ou de modifier). */
  exclure?: string
  /** Filtre : ne montre que ce qui existe, et toutes les obras, même terminées. */
  filtre?: boolean
}

export interface GroupeEmplacements {
  type: 'chantier' | 'point' | 'viatura'
  libelle: string
  /** Ce que dit le groupe quand il n'a rien à proposer : où le remplir. */
  vide: string
  choix: Array<{ valeur: string; nom: string; reference: string | null }>
}

/**
 * Groupes proposés après l'armazém : obras (nommées par leur client), pontos de obra et viaturas (ces deux derniers après
 * la migration 20261128e). Hors filtre, un groupe vide reste : on voit qu'on peut ranger une ferramenta dans une viatura
 * ou sur une obra même quand il n'y en a pas encore.
 */
export function groupesDEmplacements(contexte: ContexteOutillage, isPt: boolean, { valeur, sansViaturas, exclure, filtre }: OptionsEmplacement): GroupeEmplacements[] {
  const actuel = emplacementDuChoix(valeur)
  const ouverte = (l: { id: string; statut: string }) => filtre || !STATUTS_FERMES.has(l.statut) || (actuel?.type === 'chantier' && actuel.id === l.id)
  const vehicules = contexte.outils.filter(o => o.type === 'vehicule')
  const obras: GroupeEmplacements = {
    type: 'chantier', libelle: isPt ? 'Obras' : 'Chantiers',
    vide: isPt ? 'Nenhuma obra em curso: crie-a em Obras' : 'Aucun chantier en cours : créez-le dans Chantiers',
    choix: contexte.lieux.filter(ouverte)
      .map(l => ({ valeur: valeurChoix({ type: 'chantier', id: l.id }), nom: nomObra(l), reference: null }))
      .sort((a, b) => triObras(a.nom, b.nom)),
  }
  const points: GroupeEmplacements = {
    type: 'point', libelle: isPt ? 'Pontos de obra' : 'Points de chantier',
    vide: isPt ? 'Nenhum ponto de obra: crie-o em Locais' : 'Aucun point de chantier : créez-le dans Lieux',
    choix: contexte.points.map(p => ({ valeur: valeurChoix({ type: 'point', id: p.id }), nom: p.nom, reference: null })),
  }
  const viaturas: GroupeEmplacements = {
    type: 'viatura', libelle: isPt ? 'Viaturas' : 'Véhicules',
    vide: isPt ? 'Nenhuma viatura: adicione-a em Viaturas' : 'Aucun véhicule : ajoutez-le dans Véhicules',
    choix: vehicules.filter(v => v.id !== exclure).sort(parNom)
      .map(v => ({ valeur: valeurChoix({ type: 'viatura', id: v.id }), nom: v.nom, reference: v.reference })),
  }
  // « Aucune viatura » seulement si la société n'en a vraiment aucune : une liste vidée par `exclure` (la viatura qu'on
  // décharge est la seule) cache simplement le groupe.
  const viaturasUtiles = !sansViaturas && (viaturas.choix.length > 0 || vehicules.length === 0)
  const possibles = contexte.pointsDisponibles ? [obras, points, ...(viaturasUtiles ? [viaturas] : [])] : [obras]
  return possibles.filter(g => g.choix.length > 0 || !filtre)
}

// ── Dernière vérification d'un élément ──────────────────────────────────────

export interface MentionOutil { vendredi: string; manque: boolean; enPanne: boolean; compte: string }

/** Ce que dit de cet élément la vérification la plus récente qui le cite (les vérifications arrivent de la plus récente). */
export function derniereMention(outilId: string, verifications: readonly VerificationEcran[]): MentionOutil | null {
  for (const v of verifications) {
    const ligne = v.lignes.find(l => l.outilId === outilId)
    // « 3/4 » pour un lot dont une partie seulement manque.
    const compte = ligne && ligne.attendus > 1 && ligne.presents < ligne.attendus ? ` ${ligne.presents}/${ligne.attendus}` : ''
    if (ligne) return { vendredi: v.vendredi, manque: ligne.presents < ligne.attendus, enPanne: ligne.enPanne, compte }
  }
  return null
}

export const aSignaler = (l: Pick<LigneVerifiee, 'presents' | 'attendus' | 'enPanne'>) => l.presents < l.attendus || l.enPanne

/** Lignes d'une vérification passée : ce qui manquait ou était en panne d'abord. */
export const lignesSignaleesDAbord = (lignes: readonly LigneVerifiee[]): LigneVerifiee[] =>
  [...lignes.filter(aSignaler), ...lignes.filter(l => !aSignaler(l))]

// ── Véhicules ───────────────────────────────────────────────────────────────

/** Ferramentas qu'on peut charger dans une viatura : celles qui n'y sont pas déjà, par nom. */
export const chargeablesDans = (viaturaId: string, outils: readonly OutilEcran[]): OutilEcran[] =>
  outils.filter(o => o.type === 'outil' && o.viaturaId !== viaturaId).sort(parNom)

/** Nom du responsable d'une viatura ; null si personne, `inactif` si sa fiche n'est plus dans la liste. */
export function responsableDe(v: Pick<OutilEcran, 'responsableId'>, contexte: ContexteOutillage, isPt: boolean): { nom: string } | 'inactif' | null {
  if (!v.responsableId) return null
  const nom = libellesMembres(contexte.membres ?? [], isPt).get(v.responsableId)
  return nom ? { nom } : 'inactif'
}

/** Personnes proposées comme responsable. `horsListe` : le responsable choisi n'y est plus (fiche désactivée ou supprimée). */
export function responsablesProposes(contexte: ContexteOutillage, responsableId: string, isPt: boolean): { choix: Array<{ id: string; nom: string }>; horsListe: boolean } {
  const membres = contexte.membres ?? []
  // Deux employés au même nom se distinguent par leur fonction.
  const libelles = libellesMembres(membres, isPt)
  return {
    choix: membres.map(m => ({ id: m.id, nom: libelles.get(m.id) ?? m.nom })),
    horsListe: responsableId !== '' && !membres.some(m => m.id === responsableId),
  }
}

// ── Saisie d'un outil, d'un véhicule, d'un point ────────────────────────────

export interface BrouillonOutil {
  categorie: CategorieOutil | null; nom: string; reference: string; quantite: string; emplacement: string; etat: EtatOutil; notes: string
  /** Viatura : fiche employé responsable (vide = personne). */
  responsableId: string
}

export const categorieChoisie = (valeur: string): CategorieOutil | null =>
  ((CATEGORIES_OUTIL as readonly string[]).includes(valeur) ? valeur as CategorieOutil : null)

export const brouillonDe = (o: OutilEcran): BrouillonOutil => ({
  categorie: o.categorie, nom: o.nom, reference: o.reference ?? '', quantite: String(o.quantite),
  emplacement: valeurChoix(emplacementDe(o)), etat: o.etat, notes: o.notes ?? '', responsableId: o.responsableId ?? '',
})

/** Brouillon d'un nouvel élément, à l'emplacement et dans la catégorie proposés. */
export function brouillonNeuf(emplacement = valeurChoix(DEPOT), categorie: CategorieOutil | null = null): BrouillonOutil {
  return { categorie, nom: '', reference: '', quantite: '1', emplacement, etat: 'ok', notes: '', responsableId: '' }
}

export type DefautDeSaisie = 'categorie' | 'nom' | 'quantite' | 'emplacement'

/**
 * Brouillon prêt à envoyer, ou le premier champ à corriger. La catégorie n'est obligatoire que pour une ferramenta
 * nouvelle : un outil saisi avant les catégories se modifie (déplacement, panne) sans être forcé de la choisir.
 */
export function saisieDeLOutil(type: TypeOutil, nouveau: boolean, b: BrouillonOutil): { outil: OutilSaisi } | { defaut: DefautDeSaisie } {
  const vehicule = type === 'vehicule'
  const quantite = Number(b.quantite)
  const emplacement = emplacementDuChoix(b.emplacement)
  if (!vehicule && nouveau && !b.categorie) return { defaut: 'categorie' }
  if (!b.nom.trim()) return { defaut: 'nom' }
  if (!Number.isInteger(quantite) || quantite < 1 || quantite > LIMITES_OUTIL.quantiteMax) return { defaut: 'quantite' }
  if (!emplacement) return { defaut: 'emplacement' }
  return {
    outil: {
      type, categorie: vehicule ? null : b.categorie, nom: b.nom.trim(), reference: b.reference.trim() || null,
      quantite, ...champsDe(emplacement), etat: b.etat, notes: b.notes.trim() || null,
      ...(vehicule ? { responsableId: b.responsableId || null } : {}),
    },
  }
}

/** Point prêt à envoyer, ou null sans nom. */
export const saisieDuPoint = (nom: string, adresse: string): PointSaisi | null =>
  (nom.trim() ? { nom: nom.trim(), adresse: adresse.trim() || null } : null)

/** Nombre d'éléments vraiment déplacés : la route ne compte pas ceux qui y étaient déjà. */
export const nombreDeplaces = (reponse: Readonly<Record<string, unknown>>, demandes: number): number =>
  (typeof reponse.deplaces === 'number' ? reponse.deplaces : demandes)

// ── Saisie d'une vérification ───────────────────────────────────────────────

/** Ce que le responsable dit d'un élément. presents vide : pas encore marqué. */
export interface ReponseVerification { presents: number | null; enPanne: boolean; remarque: string }

export const REPONSE_VIDE: ReponseVerification = { presents: null, enPanne: false, remarque: '' }

/** Nombre présent lu dans le champ d'un lot : entier entre 0 et la quantité ; vide ou illisible = pas marqué. */
export function presentsSaisis(texte: string, quantite: number): number | null {
  const n = texte === '' ? Number.NaN : Math.max(0, Math.min(quantite, Math.floor(Number(texte))))
  return Number.isFinite(n) ? n : null
}

/** Un élément marqué incomplet, ou en panne : c'est là qu'une remarque a un sens. */
export const demandeUneRemarque = (r: ReponseVerification, quantite: number): boolean => (r.presents !== null && r.presents < quantite) || r.enPanne

/** Lignes à envoyer, dans l'ordre de la liste affichée. Une remarque cachée (élément de nouveau présent) ne part pas. */
export const lignesDeLaVerification = (outils: readonly OutilEcran[], reponseDe: (id: string) => ReponseVerification): LigneVerifieeSaisie[] =>
  outils.map(o => {
    const r = reponseDe(o.id)
    const presents = r.presents ?? 0
    const remarque = presents < o.quantite || r.enPanne ? r.remarque.trim() || null : null
    return { outilId: o.id, presents, enPanne: r.enPanne, remarque }
  })

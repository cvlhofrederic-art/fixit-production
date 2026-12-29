'use client'

import { useMemo, type Dispatch, type SetStateAction } from 'react'
import {
  correspondRecherche, groupeDe, parGroupe,
  type ChantierOutillage, type ContexteOutillage, type LigneVerifieeSaisie, type OutilEcran,
} from '@/lib/btp/outillage-regles'
import { surLeChantier } from '@/lib/btp/outillage-emplacements'
import { REPONSE_VIDE, lignesDeLaVerification, type ReponseVerification } from '@/lib/btp/outillage-ecran'
import { libelleGroupe } from '@/lib/btp/outillage-textes'

// Vérification du vendredi, partagée par l'écran actuel et par le design final. La liste d'un chantier comprend les
// ferramentas rangées dans une viatura qui s'y trouve (elles la suivent).

/** Au-delà de ce nombre d'éléments sur le chantier, une recherche aide à en retrouver un. */
const SEUIL_RECHERCHE = 8

export interface VerificationOutillage {
  /**
   * Éléments d'un chantier dans l'ordre de l'écran (catégories, puis nom) : la liste envoyée suit celle que le
   * responsable a sous les yeux.
   */
  outilsDuChantier: (chantierId: string) => OutilEcran[]
  /** Nom de la viatura où une ferramenta est rangée. */
  nomViatura: (id: string) => string
  /** Chantiers vérifiés pour la semaine en cours. */
  faites: ChantierOutillage[]
  /** Éléments manquants dans les vérifications de la semaine. */
  manquantsSemaine: number
  /** Le compte ne peut rien vérifier tant qu'une seule fiche employé ne porte pas son adresse. */
  ficheEnDefaut: 'fiche_ambigue' | 'fiche_absente' | null
}

export function useVerificationOutillage(contexte: ContexteOutillage): VerificationOutillage {
  const { chantiers, outils, gestion, rattachement } = contexte
  const listes = useMemo(() => new Map(chantiers.map(c => [c.id, parGroupe(surLeChantier(outils, c.id)).flatMap(g => g.outils)])), [chantiers, outils])
  const noms = useMemo(() => new Map(outils.filter(o => o.type === 'vehicule').map(o => [o.id, o.nom])), [outils])
  const faites = chantiers.filter(c => c.etat === 'faite')
  const sansFiche = rattachement === 'ambigu' ? 'fiche_ambigue' : 'fiche_absente'
  return {
    outilsDuChantier: id => listes.get(id) ?? [],
    nomViatura: id => noms.get(id) ?? '?',
    faites,
    manquantsSemaine: faites.reduce((total, c) => total + (c.derniere?.manquants ?? 0), 0),
    ficheEnDefaut: gestion || rattachement === 'relie' ? null : sansFiche,
  }
}

/** Ce que le responsable a déjà coché et écrit pour un chantier. */
export interface SaisieVerification { reponses: Readonly<Record<string, ReponseVerification>>; observations: string; recherche: string }

export const SAISIE_VERIFICATION_VIDE: SaisieVerification = { reponses: {}, observations: '', recherche: '' }

export interface FormulaireVerification {
  reponse: (id: string) => ReponseVerification
  changer: (id: string, valeur: Partial<ReponseVerification>) => void
  ecrireObservations: (observations: string) => void
  rechercher: (recherche: string) => void
  /** La liste est assez longue pour une recherche. Sans ce champ, plus rien n'est masqué (liste rechargée plus courte). */
  avecRecherche: boolean
  rechercheActive: boolean
  /** Éléments que garde la recherche : elle ne fait que masquer, la validation porte toujours sur toute la liste. */
  visibles: OutilEcran[]
  groupes: ReturnType<typeof parGroupe<OutilEcran>>
  /** Plusieurs catégories sur le chantier : chacune a son titre. */
  avecTitres: boolean
  /** Éléments pas encore marqués. */
  restants: number
  /** Chantier sans outil : la vérification ne part qu'avec une observation (sinon elle ne dirait rien). */
  observationManquante: boolean
  /** Marque présents les éléments affichés seulement : jamais un élément que le responsable n'a pas sous les yeux. */
  toutPresent: () => void
  aEnvoyer: () => { lignes: LigneVerifieeSaisie[]; observations: string | null }
}

/** Formulaire d'un chantier. La saisie appartient à l'écran, qui choisit de la garder ou non quand le formulaire se ferme. */
export function useFormulaireVerification({ outils, isPt, nomDuGroupe = libelleGroupe, saisie, setSaisie }: Readonly<{
  outils: OutilEcran[]
  isPt: boolean
  /** Noms des catégories, si l'écran a les siens. */
  nomDuGroupe?: typeof libelleGroupe
  saisie: SaisieVerification
  setSaisie: Dispatch<SetStateAction<SaisieVerification>>
}>): FormulaireVerification {
  const avecRecherche = outils.length > SEUIL_RECHERCHE
  const filtre = avecRecherche ? saisie.recherche : ''
  const visibles = outils.filter(o => correspondRecherche(filtre, [o.nom, o.reference, nomDuGroupe(groupeDe(o), isPt)]))
  const reponse = (id: string) => saisie.reponses[id] ?? REPONSE_VIDE
  const observations = saisie.observations.trim() || null

  return {
    reponse,
    changer: (id, valeur) => setSaisie(s => ({ ...s, reponses: { ...s.reponses, [id]: { ...(s.reponses[id] ?? REPONSE_VIDE), ...valeur } } })),
    ecrireObservations: texte => setSaisie(s => ({ ...s, observations: texte })),
    rechercher: texte => setSaisie(s => ({ ...s, recherche: texte })),
    avecRecherche,
    rechercheActive: filtre.trim() !== '',
    visibles,
    groupes: parGroupe(visibles),
    avecTitres: parGroupe(outils).length > 1,
    restants: outils.filter(o => reponse(o.id).presents === null).length,
    observationManquante: outils.length === 0 && observations === null,
    toutPresent: () => setSaisie(s => ({
      ...s,
      reponses: { ...s.reponses, ...Object.fromEntries(visibles.map(o => [o.id, { ...(s.reponses[o.id] ?? REPONSE_VIDE), presents: o.quantite }])) },
    })),
    aEnvoyer: () => ({ lignes: lignesDeLaVerification(outils, reponse), observations }),
  }
}

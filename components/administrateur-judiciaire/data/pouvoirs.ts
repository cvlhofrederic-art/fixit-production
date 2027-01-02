interface ReponsePouvoir {
  verdict: string
  pill: 'sage' | 'amber' | 'rust' | 'gold'
  why: string
}

/** Réponse du vérificateur « Puis-je décider seul ? » pour un type de décision. */
export interface DecisionPouvoir extends ReponsePouvoir {
  q: string
  /** Réponse, si elle diffère, pour un mandat dont le régime n'est pas reconnu (référent métier, 28/12/2026, #1089 · 7 A). */
  mandatNonReconnu?: ReponsePouvoir
}

const SELON_ORDONNANCE: ReponsePouvoir = {
  verdict: 'Selon ordonnance',
  pill: 'gold',
  why: "Dépend des pouvoirs conférés par le juge dans l'ordonnance de désignation.",
}

const HORS_POUVOIRS_PROPRES: ReponsePouvoir = {
  verdict: 'AG requise',
  pill: 'amber',
  why: "Décision de l'assemblée — hors pouvoirs propres du mandataire de justice.",
}

/** Matrice des pouvoirs ; la première entrée est la sélection par défaut. */
export const MATRICE_POUVOIRS: DecisionPouvoir[] = [
  {
    q: "Gestion courante, contrats d'entretien",
    verdict: 'Autorisé',
    pill: 'sage',
    why: 'Relève des pouvoirs du syndic (art. 18 L. 1965).',
    mandatNonReconnu: SELON_ORDONNANCE,
  },
  {
    q: 'Travaux urgents de sauvegarde',
    verdict: 'Autorisé',
    pill: 'sage',
    why: 'Mesures conservatoires nécessaires (art. 18 ; jurisprudence constante).',
    mandatNonReconnu: SELON_ORDONNANCE,
  },
  {
    q: 'Recouvrement des impayés / mise en demeure',
    verdict: 'Autorisé',
    pill: 'sage',
    why: 'Pouvoir du syndic ; engagement des poursuites (art. 19, 10-1).',
    mandatNonReconnu: SELON_ORDONNANCE,
  },
  {
    q: "Travaux d'amélioration (art. 30)",
    verdict: 'AG requise',
    pill: 'amber',
    why: "Décision de l'assemblée, sauf si expressément inclus dans la mission par l'ordonnance.",
  },
  {
    q: 'Emprunt collectif',
    verdict: 'AG requise',
    pill: 'amber',
    why: "Majorité spéciale de l'AG (art. 26) — hors pouvoirs propres de l'administrateur.",
    mandatNonReconnu: HORS_POUVOIRS_PROPRES,
  },
  {
    q: 'Vente / constitution de droits réels (art. 26 a et b)',
    verdict: 'Exclu',
    pill: 'rust',
    why: "Expressément exclu des pouvoirs transférables à l'AP par l'art. 29-1.",
    mandatNonReconnu: HORS_POUVOIRS_PROPRES,
  },
  {
    q: 'Action en justice au nom du syndicat',
    ...SELON_ORDONNANCE,
  },
]

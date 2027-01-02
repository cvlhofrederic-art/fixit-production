/** Bourse d'opportunités : ce que rendent les routes /api/marches, tel que les écrans le lisent. */

/** Annonce lue dans la base. Tout peut manquer sauf l'identifiant : une ligne incomplète s'affiche quand même. */
export interface AnnonceMarche {
  id: string
  title?: string | null
  description?: string | null
  category?: string | null
  publisher_name?: string | null
  publisher_type?: string | null
  location_city?: string | null
  concelho?: string | null
  budget_min?: number | null
  budget_max?: number | null
  deadline?: string | null
  urgency?: string | null
  photos?: string[] | null
  candidatures_count?: number | null
  max_candidatures?: number | null
  require_rc_pro?: boolean | null
  require_decennale?: boolean | null
  require_rge?: boolean | null
  require_qualibat?: boolean | null
  preferred_work_mode?: string | null
  status?: string | null
  created_at?: string | null
  /** Site d'où vient une annonce trouvée par la recherche publique. */
  source?: string | null
  source_type?: string | null
  url_source?: string | null
  acheteur?: string | null
  /** Société qui propose la sous-traitance. */
  btp_company_name?: string | null
  /** Candidature du compte pour cette annonce. */
  my_candidature_id?: string | null
}

export interface CandidatureMarche {
  id: string
  marche_id: string
  price?: number | null
  timeline?: string | null
  description?: string | null
  materials_included?: boolean | null
  guarantee?: string | null
  status?: string | null
  created_at?: string | null
  updated_at?: string | null
  /** L'entreprise a déjà évalué cette mission. */
  artisan_evaluated?: boolean | null
  /** Le donneur d'ordre a évalué l'entreprise. */
  publisher_evaluated?: boolean | null
  marche?: AnnonceMarche | null
}

export interface MessageMarche {
  id?: string
  sender_type?: string | null
  sender_name?: string | null
  content?: string | null
  created_at?: string | null
}

export interface EvaluationMarche {
  evaluator_type?: string | null
  note_globale?: number | null
  commentaire?: string | null
  candidature_id?: string | null
  /** Même texte que `commentaire`, sous le nom que lit l'écran d'origine. */
  comment?: string | null
}

/** Annonce rendue par la recherche dans les sources publiques. */
export interface AnnonceTrouvee {
  description?: string
  source?: string
  sourceId?: string
  sourceUrl?: string
  title?: string
  buyer?: string
  location?: string
  budgetMin?: number
  budgetMax?: number
  deadline?: string
  publishedAt?: string
  aiSummary?: string
  scoreTotal?: number
  priority?: string
  scoring?: { scoreTotal?: number; priority?: string; matchedMetiers?: string[] }
}

export interface BilanRecherche {
  totalScanned?: number
  totalFiltered?: number
  sources?: Record<string, number | undefined>
  scannedAt?: string
}

export interface PreferencesMarches {
  marches_opt_in: boolean
  marches_categories: string[]
  marches_work_mode: string
  marches_tarif_journalier: number | null
  marches_tarif_horaire: number | null
  marches_description: string
}

/**
 * Valeurs du filtre « type d'annonce » :
 *   - 'publics' / 'prives'               → société BTP
 *   - 'sous_traitance' / 'client_direct' → artisan
 *   - 'tous'                             → aucun filtre
 */
export type TypeAnnonces = 'tous' | 'publics' | 'prives' | 'sous_traitance' | 'client_direct'

/** Où en est une lecture. « refus » : le serveur répond que ce compte n'y a pas droit. */
export type EtatLecture = 'en-cours' | 'ok' | 'refus' | 'echec'

/** Compte qui consulte la bourse : la fiche de l'artisan ou de la société. */
export interface FicheBourse {
  id?: string
  user_id?: string | null
  company_name?: string | null
  email?: string | null
  city?: string | null
  categories?: string[] | null
  specialite?: string | null
  naf_code?: string | null
}

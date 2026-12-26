/** Recruter des sous-traitants : ce que rend et reçoit /api/marches/sous-traitance, partagé par l'écran d'origine et l'écran final. */

export interface OffrePubliee {
  id: string
  title: string
  description: string
  category: string
  mission_type: 'sous_traitance_complete' | 'renfort_equipe'
  location_city: string
  location_postal?: string
  budget_min?: number
  budget_max?: number
  start_date?: string
  duration_text?: string
  deadline: string
  urgency: 'normal' | 'urgent' | 'emergency'
  candidatures_count: number
  nb_intervenants_souhaite?: number
  require_rc_pro: boolean
  require_decennale: boolean
  require_qualibat: boolean
  status: string
  created_at: string
}

export interface CandidatureRecue {
  id: string
  artisan_id: string
  artisan_user_id: string
  price: number
  timeline: string
  description: string
  disponibilites?: string
  experience_years?: number
  artisan_company_name?: string
  artisan_rating?: number
  artisan_phone?: string
  materials_included: boolean
  guarantee?: string
  status: 'pending' | 'accepted' | 'rejected'
  created_at: string
  profile?: {
    company_name?: string
    rating_avg?: number
    photo_url?: string
    city?: string
    services_offered?: string[]
    rc_pro_valid?: boolean
    decennale_valid?: boolean
    qualibat_valid?: boolean
  }
}

/** Ce qui se tape pour publier une annonce, tel quel. */
export interface SaisieDeLOffre {
  title: string
  description: string
  category: string
  mission_type: string
  location_city: string
  location_postal: string
  location_address: string
  budget_min: string
  budget_max: string
  start_date: string
  duration_text: string
  deadline: string
  urgency: string
  nb_intervenants_souhaite: string
  require_rc_pro: boolean
  require_decennale: boolean
  require_qualibat: boolean
}

export const METIERS_RECHERCHES = [
  { id: 'maconnerie', label: 'Maçonnerie', labelPt: 'Alvenaria', emoji: '🧱' },
  { id: 'construcao', label: 'Construction / Gros-œuvre', labelPt: 'Construção / Estrutura', emoji: '🏗️' },
  { id: 'eletricidade', label: 'Électricité', labelPt: 'Eletricidade', emoji: '⚡' },
  { id: 'canalizacao', label: 'Plomberie', labelPt: 'Canalização', emoji: '🔧' },
  { id: 'pintura', label: 'Peinture', labelPt: 'Pintura', emoji: '🎨' },
  { id: 'carrelage', label: 'Carrelage / Revêtements', labelPt: 'Cerâmica / Revestimentos', emoji: '🪵' },
  { id: 'carpintaria', label: 'Menuiserie / Charpente', labelPt: 'Carpintaria / Estrutura de cobertura', emoji: '🪚' },
  { id: 'telhados', label: 'Couverture / Toiture', labelPt: 'Coberturas / Telhados', emoji: '🏠' },
  { id: 'isolamento', label: 'Isolation', labelPt: 'Isolamento', emoji: '🧱' },
  { id: 'renovacao', label: 'Rénovation générale', labelPt: 'Remodelação geral', emoji: '🔨' },
  { id: 'serralharia', label: 'Serrurerie / Métallerie', labelPt: 'Serralharia', emoji: '🔩' },
  { id: 'climatizacao', label: 'CVC / Climatisation', labelPt: 'AVAC / Climatização', emoji: '❄️' },
  { id: 'impermeabilizacao', label: 'Étanchéité', labelPt: 'Impermeabilização', emoji: '💧' },
  { id: 'demolition', label: 'Démolition / Terrassement', labelPt: 'Demolição / Terraplanagem', emoji: '⛏️' },
  { id: 'vrd', label: 'VRD / Réseaux', labelPt: 'Arruamentos e redes', emoji: '🛤️' },
  { id: 'echafaudage', label: 'Échafaudage', labelPt: 'Andaimes', emoji: '🏗️' },
  { id: 'autre', label: 'Autre', labelPt: 'Outro', emoji: '📋' },
]

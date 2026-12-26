'use client'

import type { Chantiers } from '@/hooks/dashboard/useChantiers'
import type { FicheChantier } from '@/hooks/dashboard/useFicheChantier'
import type { FacturePainel } from '@/lib/btp/painel'
import type { DepenseObra } from '@/lib/btp/rentabilite-obra'
import type { Artisan } from '@/lib/types'
import type { DroitsDuCompte } from '../commun/droits'
import type { Manque } from '../commun/manque'
import AssociationDevis from './AssociationDevis'
import DocumentsPourLEquipe from './DocumentsPourLEquipe'
import FenetreChantier from './FenetreChantier'
import type { FenetreDemandee, LigneChantier } from './lignes'
import ProlongationChantier from './ProlongationChantier'
import SuppressionChantier from './SuppressionChantier'

export interface FenetreProps {
  /** Ses données et ses gestes : créer, modifier, prolonger, supprimer, lier un devis. */
  ecran: Chantiers
  /** Tous les chantiers de la liste. */
  chantiers: readonly LigneChantier[]
  /** Saisie d'un chantier, gardée par l'écran quand sa fenêtre se ferme. */
  fiche: FicheChantier
  /** Chantier de la ligne d'où elle vient ; absent à la création. */
  chantier?: LigneChantier
  /** Dépenses de tous les chantiers, ou pourquoi elles manquent. */
  depenses: readonly DepenseObra[] | Manque
  /** Devis et factures de la page : ils portent l'objet que la table n'a pas. */
  documentsDeLaPage: readonly FacturePainel[]
  artisan: Artisan
  droits: DroitsDuCompte
  fermer: () => void
}

/** La fenêtre demandée, une seule à la fois. */
export default function FenetresDesChantiers({ demande, ...props }: Readonly<Omit<FenetreProps, 'chantier'> & { demande?: FenetreDemandee }>) {
  if (!demande) return null
  if (demande.genre === 'creation') return <FenetreChantier {...props} />
  const { genre, chantier } = demande
  switch (genre) {
    case 'modification': return <FenetreChantier {...props} chantier={chantier} />
    case 'prolongation': return <ProlongationChantier {...props} chantier={chantier} />
    case 'suppression': return <SuppressionChantier {...props} chantier={chantier} />
    case 'documentsEquipe': return <DocumentsPourLEquipe {...props} chantier={chantier} />
    case 'associerDevis': return <AssociationDevis {...props} chantier={chantier} />
  }
}

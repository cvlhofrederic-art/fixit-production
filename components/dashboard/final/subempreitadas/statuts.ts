import type { EtatAnalyse } from '@/lib/btp/analyse-dce'
import type { StatutSousTraitance } from '@/lib/btp/sous-traitance'
import type { Country } from '@/lib/config/companyTypes'
import type { TonStatut } from '../commun/Etiquettes'
import type { COULEURS } from '../commun/traces'

/** Mots d'un état dans les deux langues, et leur couleur. */
interface Habillage {
  pt: string
  fr: string
  ton: TonStatut
}

/** Statuts d'un sous-traitant. `plusieurs` : leur nom au-dessus d'un total. */
export const STATUTS: Readonly<Record<StatutSousTraitance, Habillage & { plusieurs: Record<'pt' | 'fr', string>; couleur: keyof typeof COULEURS }>> = {
  en_attente: { pt: 'Pendente', fr: 'En attente', plusieurs: { pt: 'Pendentes', fr: 'En attente' }, ton: 'warn', couleur: 'a' },
  agréé: { pt: 'Aprovado', fr: 'Approuvé', plusieurs: { pt: 'Aprovados', fr: 'Approuvés' }, ton: 'ok', couleur: 'g' },
  refusé: { pt: 'Recusado', fr: 'Refusé', plusieurs: { pt: 'Recusados', fr: 'Refusés' }, ton: 'bad', couleur: 'r' },
}

export const ETATS: Readonly<Record<EtatAnalyse, Habillage>> = {
  enCours: { pt: 'Em curso', fr: 'En cours', ton: 'yel' },
  interrompue: { pt: 'Interrompida', fr: 'Interrompue', ton: 'warn' },
  terminee: { pt: 'Concluída', fr: 'Terminée', ton: 'ok' },
  erreur: { pt: 'Erro', fr: 'Erreur', ton: 'bad' },
}

/** Pays d'un appel d'offres ; une analyse abîmée peut ne pas en porter. */
export function nomDuPays(pays: Country, isPt: boolean): string {
  if (pays === 'PT') return 'Portugal'
  return isPt ? 'França' : 'France'
}

export const nomDeLEcran = (isPt: boolean): string => (isPt ? 'Subempreitadas e concursos' : "Sous-traitance et appels d'offres")

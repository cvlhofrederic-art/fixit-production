import type { ConditionsDuPro } from '@/hooks/dashboard/useConditionsIntervention'
import { dateDeCle } from '@/lib/agenda/dates'
import { formaterDelaiVisite, formaterPrixVisite, texteVisite, type ConditionsIntervention } from '@/lib/conditions-intervention'
import { conditionsDepuisFormulaire, type ErreurFormulaireConditions, type FormulaireConditions } from '@/lib/conditions-intervention-formulaire'
import { estSousCompteSociete } from '@/lib/documents/identite-documents'
import type { Artisan } from '@/lib/types'
import { apostropheDroite, INSECABLE, jourCourt, jourMois, jourMoisAnnee, joursEntre, POINT } from './formats'
import type { Chiffres } from './Indicateurs'
import { indicateurAbsent } from './manque'

/** Conditions de la société reçues avec le tableau de bord d'un membre de l'équipe ; le titulaire relit les siennes. */
export function conditionsRecues(artisan: Artisan): unknown {
  if (!estSousCompteSociete(artisan) || !('conditions_intervention' in artisan)) return undefined
  return artisan.conditions_intervention ?? null
}

/** Début possible des travaux : tout de suite, à une date à venir, ou non indiqué. */
export function debutDesTravaux({ debut_travaux: debut }: ConditionsIntervention, aujourdhui: string): 'immédiat' | Date | undefined {
  if (!debut) return undefined
  return debut === 'immediat' || debut <= aujourdhui ? 'immédiat' : dateDeCle(debut)
}

function phraseDuDebut(conditions: ConditionsIntervention, aujourdhui: string, isPt: boolean): string | undefined {
  const debut = debutDesTravaux(conditions, aujourdhui)
  if (debut === 'immédiat') return isPt ? 'Disponível de imediato para iniciar a obra' : 'Disponible dès maintenant pour démarrer les travaux'
  if (!debut) return undefined
  return isPt ? `Disponível a partir de ${jourMoisAnnee(debut)} para iniciar a obra` : `Disponible à partir du ${jourMoisAnnee(debut)} pour démarrer les travaux`
}

/** Phrases que lit le client : la visite, le début des travaux, le rapport technique. Vide si le pro n'a rien indiqué. */
export function phrasesDesConditions(conditions: ConditionsIntervention | null, aujourdhui: string, isPt: boolean): string[] {
  if (!conditions) return []
  const visite = texteVisite(conditions, isPt ? 'pt' : 'fr')
  const rapport = isPt ? 'Relatório técnico para a sua seguradora' : 'Rapport technique pour votre assureur'
  return [visite && apostropheDroite(visite), phraseDuDebut(conditions, aujourdhui, isPt), conditions.rapport_assurance && rapport].filter((phrase) => typeof phrase === 'string')
}

const SANS_LE_CHAMP: Readonly<Record<ErreurFormulaireConditions, Partial<FormulaireConditions>>> = {
  delai: { delaiValeur: '' }, prix: { visite: '' }, date: { debutMode: '' },
}

/** Ce que donnerait la saisie en cours, sans le champ encore à corriger : l'aperçu ne disparaît pas le temps de taper un prix. */
export function apercuDeLaSaisie(formulaire: FormulaireConditions, aujourdhui: string): ConditionsIntervention {
  const lu = conditionsDepuisFormulaire(formulaire, aujourdhui)
  if (lu.ok) return lu.conditions
  const reste = apercuDeLaSaisie({ ...formulaire, ...SANS_LE_CHAMP[lu.erreur] }, aujourdhui)
  return lu.erreur === 'prix' ? { ...reste, visite: 'payante' } : reste
}

/** « Disponible dès le » : la première date possible, et ce que coûte la visite. */
export function disponibilite({ pret, enregistrees, aujourdhui }: Pick<ConditionsDuPro, 'pret' | 'enregistrees' | 'aujourdhui'>, isPt: boolean): Chiffres {
  if (!pret) return indicateurAbsent('non lue', isPt)
  const debut = enregistrees ? debutDesTravaux(enregistrees, aujourdhui) : undefined
  const legende = enregistrees ? visiteEnBref(enregistrees, isPt) : undefined
  if (!debut) return { valeur: isPt ? 'Não indicado' : 'Non indiqué', absent: true, legende }
  if (debut === 'immédiat') return { valeur: isPt ? 'De imediato' : 'Dès maintenant', legende, graphique: joursAVenir(new Date(), isPt) }
  // À plus d'un an, le jour et le mois seuls tromperaient d'année.
  return { valeur: joursEntre(new Date(), debut) < 365 ? jourMois(debut) : jourMoisAnnee(debut), legende, graphique: joursAVenir(debut, isPt) }
}

/** « visite sous 48 h, gratuite » : ce que le pro a renseigné, et rien d'autre. */
function visiteEnBref({ delai_visite: delai, visite, visite_prix_ttc: prix }: ConditionsIntervention, isPt: boolean): string | undefined {
  const nom = isPt ? 'visita' : 'visite'
  const tarif = visite && (visite === 'gratuite' ? gratuite(isPt) : payante(prix, isPt))
  if (!delai) return tarif ? `${nom} ${tarif}` : undefined
  const sousDelai = `${nom} ${isPt ? 'em' : 'sous'} ${formaterDelaiVisite(delai, isPt ? 'pt' : 'fr')}`
  return tarif ? `${sousDelai}, ${tarif}` : sousDelai
}

const gratuite = (isPt: boolean): string => (isPt ? 'gratuita' : 'gratuite')
function payante(prix: number | null, isPt: boolean): string {
  const mot = isPt ? 'paga' : 'payante'
  return prix === null ? mot : `${mot} (${formaterPrixVisite(prix)})`
}

const JOURS = 14

/** Les quatorze prochains jours ; celui du début des travaux est marqué de son initiale. */
function joursAVenir(debut: Date, isPt: boolean): NonNullable<Chiffres['graphique']> {
  const aujourdhui = new Date()
  const elements = Array.from({ length: JOURS }, (_, rang) => {
    const jour = new Date(aujourdhui.getFullYear(), aujourdhui.getMonth(), aujourdhui.getDate() + rang)
    const nom = jourCourt(jour, isPt)
    const libre = joursEntre(jour, debut) === 0
    return {
      couleur: libre ? 'b' : undefined, texte: libre ? nom.slice(0, 1) : undefined,
      bulle: <>{`${nom}${INSECABLE}${jourMois(jour)}`}{libre && <>{POINT}<b>{isPt ? 'disponível' : 'disponible'}</b></>}</>,
    }
  })
  return { type: 'cases', elements }
}

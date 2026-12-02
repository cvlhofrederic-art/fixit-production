// Formulaire « Visite et démarrage des travaux » de Mon profil (components/dashboard/ConditionsInterventionCard.tsx),
// partagé par l'artisan et la société BTP : passage de la valeur enregistrée (lib/conditions-intervention.ts) aux
// champs de l'écran, et retour, avec les mêmes bornes que le schéma du serveur (lib/validation.ts).

import {
  CONDITIONS_INTERVENTION_VIDES,
  DELAI_VISITE_MAX,
  dateDuJourLocale,
  estDateIsoValide,
  estPrixVisiteValide,
  type ConditionsIntervention,
  type UniteDelaiVisite,
} from '@/lib/conditions-intervention'

export interface FormulaireConditions {
  /** Nombre saisi ; vide : délai non indiqué. */
  delaiValeur: string
  delaiUnite: UniteDelaiVisite
  visite: '' | 'gratuite' | 'payante'
  /** Prix TTC saisi (« 49 », « 49,50 ») ; utilisé seulement pour une visite payante. */
  prix: string
  deduite: boolean
  debutMode: '' | 'immediat' | 'date'
  /** AAAA-MM-JJ (champ date) ; utilisé seulement pour debutMode « date ». */
  debutDate: string
  rapport: boolean
}

export type ErreurFormulaireConditions = 'delai' | 'prix' | 'date'

function modeDebut(debut: ConditionsIntervention['debut_travaux']): FormulaireConditions['debutMode'] {
  if (debut === null) return ''
  return debut === 'immediat' ? 'immediat' : 'date'
}

/** Même année plus trois, même jour (29 février : 28 février), AAAA-MM-JJ. */
export function dateDansTroisAns(aujourdhui: string): string {
  const annee = Number(aujourdhui.slice(0, 4)) + 3
  const candidate = `${annee}${aujourdhui.slice(4)}`
  return estDateIsoValide(candidate) ? candidate : `${annee}-02-28`
}

export function formulaireDepuisConditions(conditions: ConditionsIntervention | null | undefined): FormulaireConditions {
  const c = conditions ?? CONDITIONS_INTERVENTION_VIDES
  const debut = c.debut_travaux
  return {
    delaiValeur: c.delai_visite ? String(c.delai_visite.valeur) : '',
    delaiUnite: c.delai_visite?.unite ?? 'heures',
    visite: c.visite ?? '',
    prix: c.visite_prix_ttc === null ? '' : String(c.visite_prix_ttc).replace('.', ','),
    deduite: c.visite_deduite,
    debutMode: modeDebut(debut),
    debutDate: debut !== null && debut !== 'immediat' ? debut : '',
    rapport: c.rapport_assurance,
  }
}

const NOMBRE_ENTIER = /^\d{1,2}$/
const PRIX_SAISI = /^\d{1,4}(?:[.,]\d{1,2})?$/

/** Prix saisi en euros (virgule ou point), ou null s'il n'est pas lisible. */
export function lirePrixSaisi(saisie: string): number | null {
  const texte = saisie.trim().replace(/\s/g, '').replace('€', '')
  if (!PRIX_SAISI.test(texte)) return null
  const prix = Number(texte.replace(',', '.'))
  return estPrixVisiteValide(prix) ? prix : null
}

/**
 * Valeur à enregistrer, ou le premier champ à corriger. Une date de début doit être celle du jour ou à venir, dans
 * les trois ans (le serveur refuse au-delà) : une date passée s'afficherait « dès maintenant », ce que le pro n'a pas
 * choisi.
 */
export function conditionsDepuisFormulaire(
  formulaire: FormulaireConditions,
  aujourdhui: string = dateDuJourLocale(),
): { ok: true; conditions: ConditionsIntervention } | { ok: false; erreur: ErreurFormulaireConditions } {
  let delai: ConditionsIntervention['delai_visite'] = null
  const saisieDelai = formulaire.delaiValeur.trim()
  if (saisieDelai !== '') {
    const valeur = NOMBRE_ENTIER.test(saisieDelai) ? Number(saisieDelai) : Number.NaN
    if (!Number.isInteger(valeur) || valeur < 1 || valeur > DELAI_VISITE_MAX) return { ok: false, erreur: 'delai' }
    delai = { valeur, unite: formulaire.delaiUnite }
  }

  const payante = formulaire.visite === 'payante'
  let prix: number | null = null
  if (payante) {
    prix = lirePrixSaisi(formulaire.prix)
    if (prix === null) return { ok: false, erreur: 'prix' }
  }

  let debut: ConditionsIntervention['debut_travaux'] = null
  if (formulaire.debutMode === 'immediat') debut = 'immediat'
  if (formulaire.debutMode === 'date') {
    const date = formulaire.debutDate
    if (!estDateIsoValide(date) || date < aujourdhui || date > dateDansTroisAns(aujourdhui)) return { ok: false, erreur: 'date' }
    debut = formulaire.debutDate
  }

  return {
    ok: true,
    conditions: {
      delai_visite: delai,
      visite: formulaire.visite === '' ? null : formulaire.visite,
      visite_prix_ttc: prix,
      visite_deduite: payante && formulaire.deduite,
      debut_travaux: debut,
      rapport_assurance: formulaire.rapport,
    },
  }
}

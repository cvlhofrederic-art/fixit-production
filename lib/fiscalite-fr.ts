/**
 * Fiscalité française affichée dans la Comptabilité du tableau de bord pro : taux de l'impôt sur les sociétés et échéances.
 * Pendant de lib/fiscalite-pt.ts : chaque pays garde ses règles.
 *
 * Faits vérifiés le 26/12/2026 (service-public.gouv.fr, impots.gouv.fr, BOFiP, urssaf.fr) :
 * - IS : 15 % sur les 42 500 premiers euros de bénéfice d'une PME, 25 % au-delà ; quatre acomptes, les 15 mars, 15 juin,
 *   15 septembre et 15 décembre, d'un quart du dernier IS déclaré (en mars, celui de l'avant-dernier exercice) ; aucun si cet
 *   IS ne dépasse pas 3 000 € ;
 * - liasse fiscale (2065) d'un exercice clos le 31 décembre : deuxième jour ouvré après le 1er mai, et quinze jours de plus
 *   en ligne, soit du 18 au 20 mai selon l'année ;
 * - TVA au réel normal (CA3) : du 15 au 24 du mois qui suit la période, le jour de chaque entreprise étant écrit dans son
 *   espace professionnel. Depuis le 1er janvier 2027, une société qui sort du régime simplifié déclare au trimestre jusqu'à
 *   1 M€ de chiffre d'affaires ; une société déjà au mois y reste, sauf demande. Aucun réglage ne dit le rythme
 *   (settings_btp.regime_tva garde le régime) : l'écran donne les deux ;
 * - indépendant : URSSAF trimestrielle les 30 avril, 31 juillet, 31 octobre et 31 janvier ; déclaration de revenus en ligne
 *   entre fin mai et début juin, selon le département ; solde de la CFE le 15 décembre.
 * L'estimation de l'IS suppose une PME qui a droit au taux réduit.
 */

import type { EcheanceFiscale } from './fiscalite-pt'

/** Taux réduit de l'IS jusqu'à 42 500 € de résultat, taux général au-delà. */
export const BAREME_IS = { reduit: 0.15, general: 0.25, plafond: 42_500 }

/** Les taux appliqués à ce résultat : « 15% », puis « 15% / 25% ». */
export function libelleTauxIs(resultat: number): string {
  return resultat > BAREME_IS.plafond ? '15% / 25%' : '15%'
}

/** Mois de la prochaine CA3 mensuelle, le 24 compris : de 0 (janvier) à 12 (janvier de l'année suivante). */
export const moisDeLaProchaineCa3 = (aujourdhui: Date): number => aujourdhui.getMonth() + (aujourdhui.getDate() > 24 ? 1 : 0)

/** Prochaine déclaration de TVA d'une société : au mois, et au trimestre si elle est plus loin. Dite en français, ou en portugais. */
export function prochaineCa3(aujourdhui: Date, enPortugais = false): { date: string; detail: string } {
  const langue = enPortugais ? 'pt-PT' : 'fr-FR'
  const fenetre = (mois: number) => `15-24 ${new Date(aujourdhui.getFullYear(), mois, 1).toLocaleDateString(langue, { month: 'short' })}`
  const mois = moisDeLaProchaineCa3(aujourdhui)
  const trimestre = Math.ceil(mois / 3) * 3 // janvier, avril, juillet ou octobre
  const [ensemble, ecart] = enPortugais
    ? ['TVA (CA3) mensal ou trimestral', 'TVA (CA3) mensal; trimestral: ']
    : ['TVA (CA3) mensuelle ou trimestrielle', 'TVA (CA3) mensuelle ; trimestrielle : ']
  return { date: fenetre(mois), detail: mois === trimestre ? ensemble : ecart + fenetre(trimestre) }
}

const CA3: EcheanceFiscale = { titre: 'CA3 — Déclaration TVA', detail: 'Chaque mois, ou en janv., avr., juil. et oct.', date: '15-24' }

/** Échéances du « Calendrier fiscal » : celles d'une société (exercice clos le 31 décembre) ou d'un indépendant, avec la TVA s'il la facture. */
export function calendrierFiscalFr(societe: boolean, factureLaTva = societe): EcheanceFiscale[] {
  if (societe) {
    return [
      CA3,
      { titre: 'Acompte IS — 1er versement', detail: 'Un quart du dernier IS déclaré, s\'il dépasse 3\u00a0000\u00a0€', date: '15 mars' },
      { titre: 'Liasse fiscale', detail: 'Dépôt 2065, clôture au 31/12', date: '18-20 mai ⚠️' },
      { titre: 'Acompte IS — 2e versement', detail: 'Puis 15 sept. et 15 déc.', date: '15 juin' },
    ]
  }
  return [
    ...(factureLaTva ? [CA3] : []),
    { titre: 'Déclaration URSSAF', detail: 'Trimestrielle', date: '30 avr.' },
    { titre: 'Déclaration revenus', detail: 'Modèle 2042-C-PRO', date: 'mai-juin ⚠️' },
    { titre: 'Déclaration URSSAF', detail: 'Puis 31 oct. et 31 janv.', date: '31 juil.' },
    { titre: 'CFE — Cotisation foncière', detail: 'Avis d\'imposition', date: '15 déc.' },
  ]
}

/** Les quatre échéances d'une société française qui lit ses écrans en portugais (calendrierFiscalFr(true)). */
export const CALENDRIER_SOCIETE_FR_EN_PORTUGAIS: readonly EcheanceFiscale[] = [
  { titre: 'CA3: declaração de IVA francesa', detail: 'Todos os meses, ou em jan., abr., jul. e out.', date: '15-24' },
  { titre: 'IS: 1.º pagamento por conta', detail: 'Um quarto do último IS declarado, se ultrapassar 3000\u00a0€', date: '15 mar' },
  { titre: 'Liasse fiscale (declaração anual de resultados)', detail: 'Modelo 2065, exercício encerrado a 31/12', date: '18-20 mai ⚠️' },
  { titre: 'IS: 2.º pagamento por conta', detail: 'Depois, a 15 de setembro e a 15 de dezembro', date: '15 jun' },
]

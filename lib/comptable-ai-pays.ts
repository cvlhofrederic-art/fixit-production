// Léa, assistante comptable (app/api/comptable-ai) : une société BTP dont l'écran n'est pas dans la langue de son pays.
// Le pays de sa fiche décide des impôts, des déclarations et des organismes ; la langue de l'écran, des mots de la réponse.
// L'artisan et les sociétés dont l'écran est dans la langue du pays gardent les textes de la route.

import type { Country } from '@/lib/config/companyTypes'
import { estimerIrc } from '@/lib/fiscalite-pt'

type Langue = 'fr' | 'pt'

/** L'écran est-il dans une autre langue que celle du pays de la société ? */
export const autreLangueQueLePays = (pays: Country, langue: Langue): boolean => (pays === 'PT') !== (langue === 'pt')

/** Fin du bloc « pays » des consignes : la langue de la réponse. */
export function consigneLangueReponse(pays: Country, langue: Langue): string {
  if (pays === 'PT') {
    return langue === 'pt'
      ? `VERROU LINGUISTIQUE : réponds en português europeu (pt-PT), PAS en pt-BR.
Canalizador (pas plombier), obras (pas chantier), telemóvel (pas portable),
casa de banho (pas salle de bain), fatura (pas facture).`
      : `VERROU LINGUISTIQUE : réponds en français, même si les données ci-dessous sont en portugais.
Garde le nom portugais des impôts, déclarations et organismes (IVA, IRC, Modelo 22, AT,
Segurança Social, contabilista certificado) et explique-le en français à la première mention.`
  }
  return langue === 'fr'
    ? 'VERROU LINGUISTIQUE : réponds en français.'
    : `VERROU LINGUISTIQUE : réponds en português europeu (pt-PT), PAS en pt-BR, même si les données
ci-dessous sont en français. Garde le nom français des impôts, déclarations et organismes (TVA, IS,
URSSAF, liasse fiscale, expert-comptable) et explique-le en portugais à la première mention.`
}

/** Avertissement ajouté à une réponse de l'IA : le professionnel à consulter est celui du pays. */
const AVERTISSEMENTS: Readonly<Record<Country, string>> = {
  PT: '\n\n---\n*⚠️ Information indicative générée par IA. Consultez un contabilista certificado (comptable au Portugal) pour toute décision fiscale ou comptable.*',
  FR: '\n\n---\n*⚠️ Informação indicativa. Consulte um expert-comptable (contabilista em França) para validação oficial.*',
}
export const avertissementAutreLangue = (pays: Country): string => AVERTISSEMENTS[pays]

/** IS français : taux réduit des PME sur 42 500 €, puis taux normal (même calcul que la Comptabilité). */
const estimerIs = (resultat: number): number =>
  Math.min(Math.max(resultat, 0), 42500) * 0.15 + Math.max(resultat - 42500, 0) * 0.25

/** Réponse de secours, sans IA : les chiffres de la société avec l'impôt de son pays, dans la langue de l'écran. */
export function secoursAutreLangue(
  chiffres: { ventesHt: number; depenses: number }, pays: Country, annee: number,
): string {
  const resultat = chiffres.ventesHt - chiffres.depenses
  const impot = pays === 'PT' ? estimerIrc(resultat, annee) : estimerIs(resultat)
  const euros = (v: number) => new Intl.NumberFormat(pays === 'PT' ? 'fr-FR' : 'pt-PT', { style: 'currency', currency: 'EUR' }).format(v)
  if (pays === 'PT') {
    return `📊 **Vos chiffres ${annee} (société au Portugal)**\n\nLe service d'analyse est indisponible pour le moment. Voici l'essentiel :\n\nCA hors IVA : **${euros(chiffres.ventesHt)}**\n− Charges : **${euros(chiffres.depenses)}**\n= Résultat avant impôt : **${euros(resultat)}**\n− IRC estimé (impôt portugais sur les sociétés, hors derrama) : **${euros(impot)}**\n\n**= Résultat estimé : ${euros(resultat - impot)}**\n\n💡 Réessayez plus tard, ou faites valider vos déclarations par un contabilista certificado.`
  }
  return `📊 **Os seus números de ${annee} (sociedade em França)**\n\nO serviço de análise está indisponível de momento. Eis o essencial:\n\nFaturação sem TVA: **${euros(chiffres.ventesHt)}**\n− Despesas: **${euros(chiffres.depenses)}**\n= Resultado antes de impostos: **${euros(resultat)}**\n− IS estimado (imposto francês sobre as sociedades): **${euros(impot)}**\n\n**= Resultado estimado: ${euros(resultat - impot)}**\n\n💡 Tente mais tarde ou valide as suas declarações com um expert-comptable.`
}

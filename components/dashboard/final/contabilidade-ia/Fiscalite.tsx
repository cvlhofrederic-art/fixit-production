'use client'

import { Calculator, Landmark, Percent, TrendingUp, type LucideIcon } from 'lucide-react'
import { TAUX_NORMAL } from '@/lib/btp/taxe-facture'
import { tauxIrc } from '@/lib/fiscalite-pt'
import { useLocale } from '@/lib/i18n/context'
import { ABSENT, euros, INSECABLE, nombre, pourcent } from '../commun/formats'
import { estManque, phraseDuManque, type Manque } from '../commun/manque'
import type { Contabilidade } from './useContabilidade'

interface CaseProps { icone: LucideIcon; ton: 'y' | 'warn' | 'ok'; libelle: string; valeur: string; titre?: string }

const Case = ({ icone: Icone, ton, libelle, valeur, titre }: Readonly<CaseProps>) => (
  <div title={titre}><span className={`kpi-ic k-${ton}`}><Icone className="i" aria-hidden="true" /></span><small>{libelle}</small><b>{valeur}</b></div>
)

/** Une valeur, ou un tiret et sa raison au survol. */
const valeurOuManque = <T,>(donnee: T | Manque, dire: (lue: T) => string, isPt: boolean) =>
  (estManque(donnee) ? { valeur: ABSENT, titre: phraseDuManque(donnee, isPt) } : { valeur: dire(donnee) })

/** L'impôt et la taxe qu'il faudrait prévoir : des estimations, qu'aucun comptable n'a relues. */
export default function Fiscalite({ donnees }: Readonly<{ donnees: Contabilidade }>) {
  const isPt = useLocale() === 'pt'
  const { impot, resultat, taxe, totaux, mois, pays } = donnees
  const nomDeLImpot = pays === 'PT' ? 'IRC' : 'IS'
  const unite = isPt ? 'MESES DE ATIVIDADE' : "MOIS D'ACTIVITÉ"
  const duree = estManque(mois) || estManque(totaux) || totaux.lignes.length === 0 ? '' : ` · ${nombre(mois, 1)} ${unite}`
  return (
    <article className="card cia-fis">
      <h2 className="oc-h">{`${isPt ? 'FISCALIDADE' : 'FISCALITÉ'} (${nomDeLImpot}${duree})`}</h2>
      <div className="ft-rec ft-ic">
        <Case icone={Percent} ton="y" libelle={isPt ? 'Taxa efetiva' : 'Taux effectif'} {...valeurOuManque(impot, ({ taux }) => pourcent(taux), isPt)} />
        <Case icone={Calculator} ton="y" libelle={isPt ? 'Imposto' : 'Impôt'} {...valeurOuManque(impot, ({ montant }) => euros(montant), isPt)} />
        <Case icone={Landmark} ton="warn" {...taxeEnMots(taxe, isPt)} />
        <Case icone={TrendingUp} ton="ok" libelle={isPt ? 'Líquido após impostos' : 'Net après impôts'} {...valeurOuManque(impot, ({ net }) => euros(net), isPt)} />
      </div>
      <p className="cap">{imposableOuManque(impot, resultat, isPt)}</p>
      {typeof taxe === 'number' && <p className="cap">{calculDeLaTaxe(donnees, isPt)}</p>}
      <p className="cap">{baremeEnMots(donnees, isPt)}{donnees.impotSurLeRevenu && horsBareme(pays, isPt)}</p>
    </article>
  )
}

function imposableOuManque(impot: Contabilidade['impot'], resultat: Contabilidade['resultat'], isPt: boolean): string {
  if (!estManque(impot) && !estManque(resultat)) return imposableEnMots(impot.imposable, resultat.marge, impot.charges, isPt)
  const raison = phraseDuManque(estManque(impot) ? impot : 'non lue', isPt)
  return `${isPt ? 'Lucro tributável' : 'Bénéfice imposable'} · ${raison}`
}

function imposableEnMots(imposable: number, marge: number, charges: number, isPt: boolean): string {
  return isPt
    ? `Lucro tributável ${euros(imposable)} = margem bruta ${euros(marge)} − gerente, encargos fixos e amortizações (${euros(charges)}).`
    : `Bénéfice imposable ${euros(imposable)} = marge brute ${euros(marge)} − gérant, charges fixes et amortissements (${euros(charges)}).`
}

/** Barème appliqué par le calcul ; la derrama, propre à chaque commune, n'y entre pas. */
function baremeEnMots({ pays, annee, mois }: Contabilidade, isPt: boolean): string {
  const unAn = estManque(mois) || mois <= 12 ? '' : dureeEnMots(isPt)
  if (pays === 'FR') {
    const bareme = isPt ? `15 % sobre os primeiros ${euros(42500)} e 25 % acima` : `15 % sur les premiers ${euros(42500)} et 25 % au-delà`
    return `IS ${annee}${isPt ? '' : INSECABLE}: ${bareme}.${unAn}`
  }
  const { reduit: taux, general } = tauxIrc(annee)
  const [reduit, plein] = [nombre(taux * 100), nombre(general * 100)]
  const bareme = isPt
    ? `${reduit} % sobre os primeiros ${euros(50000)} (PME) e ${plein} % acima · derrama municipal até 1,5 %, não incluída.`
    : `${reduit} % sur les premiers ${euros(50000)} (PME) et ${plein} % au-delà · derrama municipale jusqu'à 1,5 %, non comprise.`
  return `IRC ${annee}${isPt ? '' : INSECABLE}: ${bareme}${unAn}`
}

/** EURL, SNC, entreprise individuelle… : leur bénéfice s'ajoute au revenu de la personne, sauf option. */
function horsBareme(pays: Contabilidade['pays'], isPt: boolean): string {
  if (pays === 'PT') return isPt ? ' Esta forma jurídica é tributada em IRS: o cálculo é o de uma sociedade sujeita a IRC.' : " Cette forme juridique est imposée à l'IRS : le calcul est celui d'une société soumise à l'IRC."
  return isPt ? ' Esta forma jurídica é tributada em IR, salvo opção: o cálculo é o de uma sociedade sujeita a IS.' : " Cette forme juridique est imposée à l'impôt sur le revenu, sauf option : le calcul est celui d'une société soumise à l'IS."
}

const dureeEnMots = (isPt: boolean): string => (isPt ? ' Mais de um ano de atividade, estimado como um só exercício.' : " Plus d'un an d'activité, estimé comme un seul exercice.")

function taxeEnMots(taxe: Contabilidade['taxe'], isPt: boolean): Pick<CaseProps, 'libelle' | 'valeur' | 'titre'> {
  const libelle = isPt ? 'IVA a pagar' : 'TVA à payer'
  if (taxe === null) return { libelle, valeur: ABSENT, titre: isPt ? 'Regime de isenção: nenhum IVA a entregar.' : 'Régime de franchise : aucune TVA à reverser.' }
  if (estManque(taxe)) return { libelle, valeur: ABSENT, titre: phraseDuManque(taxe, isPt) }
  // Un crédit se lit dans son nom : un montant négatif « à payer » demanderait une explication au survol.
  if (taxe < 0) return { libelle: isPt ? 'Crédito de IVA' : 'Crédit de TVA', valeur: euros(-taxe) }
  return { libelle, valeur: euros(taxe) }
}

/** Écrit sous le chiffre : Comptabilité & Fiscalité en montre un autre, sans la TVA des dépenses de chantier. */
function calculDeLaTaxe({ annee, pays }: Contabilidade, isPt: boolean): string {
  const taux = `${nombre(TAUX_NORMAL[pays] * 100)} %`
  return isPt
    ? `Estimativa do IVA: faturas de ${annee} menos todas as despesas, obras incluídas, à taxa normal de ${taux}.`
    : `Estimation de la TVA : factures de ${annee} moins toutes les dépenses, chantiers compris, au taux normal de ${taux}.`
}

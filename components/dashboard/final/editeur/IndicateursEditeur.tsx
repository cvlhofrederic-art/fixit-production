import type { ReactNode } from 'react'
import { CalendarClock, FileText, ReceiptText, ShieldCheck, TrendingUp } from 'lucide-react'
import type { EditeurDevisBtp } from '@/hooks/dashboard/devis-btp/useEditeurDevisBtp'
import { ABSENT, compte, euros, INSECABLE, jourMois, joursEntre, POINT, rangDansLaSemaine } from '../commun/formats'
import { Indicateur, RangeeIndicateurs, type Chiffres } from '../commun/Indicateurs'
import type { DonneesMiniGraphique } from '../commun/MiniGraphique'
import { dateLimite, libelleDuTotal, mot } from './chiffres'
import type { DocumentOuvert } from './documentOuvert'
import type { PointDeConformite } from './etats'

const bulle = (nom: string, valeur: string): ReactNode => <>{nom}{POINT}<b>{valeur}</b></>

function chiffresDuTotal({ totaux }: EditeurDevisBtp, isPt: boolean): Chiffres {
  const parts = [
    { valeur: totaux.totalHT, couleur: 'k0', bulle: bulle(isPt ? 'Sem IVA' : 'HT', euros(totaux.totalHT)) },
    { valeur: totaux.totalTva, couleur: 'a', bulle: bulle(isPt ? 'IVA' : 'TVA', euros(totaux.totalTva)) },
  ]
  const vide = [{ valeur: 1, couleur: 'd', bulle: isPt ? 'ainda sem linhas' : 'aucune ligne pour le moment' }]
  // Un avoir a des montants négatifs : ils ne se répartissent pas.
  const elements = totaux.totalTTC > 0 ? parts : vide
  return {
    ton: 'y', valeur: euros(totaux.totalTTC), legende: `${euros(totaux.totalHT)} ${isPt ? 'sem IVA' : 'HT'}`,
    graphique: totaux.totalTTC < 0 ? null : { type: 'parts', elements },
  }
}

/** Le logiciel ne connaît pas les coûts d'un document : la marge ne vient que de l'analyse, lancée à la demande. */
const chiffresDeLaMarge = (isPt: boolean): Chiffres => ({
  ton: 'n', valeur: ABSENT, legende: isPt ? 'análise a pedido' : 'analyse à la demande',
  graphique: { type: 'graduations', pourcentage: 0, maximum: 60, objectif: 30, couleur: 'y', bulle: isPt ? 'objetivo 30 %' : 'objectif 30 %' },
})

function chiffresDeLaConformite(points: readonly PointDeConformite[], isPt: boolean): Chiffres {
  const [bons, manquants] = [points.filter(({ ok }) => ok), points.filter(({ ok }) => !ok)]
  const [premier] = manquants
  return {
    ton: premier ? 'warn' : 'ok', valeur: bons.length, complement: <small className="kpi-de">{`/${points.length}`}</small>,
    legende: premier ? `${isPt ? 'falta:' : 'manque :'} ${premier.libelle}` : mot(isPt, 'tudo pronto', 'tout est prêt'),
    graphique: {
      type: 'pastilles',
      elements: [
        ...bons.map(({ libelle }) => ({ couleur: 'g', bulle: bulle(libelle, isPt ? 'em ordem' : 'en règle') })),
        ...manquants.map(({ libelle }) => ({ couleur: 'a', bulle: bulle(libelle, isPt ? 'em falta' : 'manquant') })),
      ],
    },
  }
}

/** Les semaines qui viennent, celle de la date limite en couleur : six au moins, dix au plus. */
function semaines(limite: Date | null, reste: number, aujourdhui: Date, nom: string, isPt: boolean): DonneesMiniGraphique {
  const lundi = aujourdhui.getDate() - rangDansLaSemaine(aujourdhui)
  const nombre = Math.min(10, Math.max(6, reste > 0 ? Math.ceil((reste + 1) / 7) : 6))
  return {
    type: 'cases',
    elements: Array.from({ length: nombre }, (_, rang) => {
      const debut = new Date(aujourdhui.getFullYear(), aujourdhui.getMonth(), lundi + rang * 7)
      const jours = limite ? joursEntre(debut, limite) : -1
      const semaine = `${isPt ? 'Semana de' : 'Semaine du'}${INSECABLE}${jourMois(debut)}`
      const ici = limite !== null && jours >= 0 && jours < 7
      return { texte: String(debut.getDate()), couleur: ici ? 'b' : undefined, bulle: ici ? bulle(semaine, `${nom} ${jourMois(limite)}`) : semaine }
    }),
  }
}

function legendeDeLaLimite(reste: number, isPt: boolean): string {
  const jours = compte(Math.abs(reste), isPt ? 'dia' : 'jour', isPt ? 'dias' : 'jours', isPt)
  if (reste < 0) return isPt ? `há ${jours}` : `depuis ${jours}`
  return isPt ? `daqui a ${jours}` : `dans ${jours}`
}

function chiffresDeLaLimite(ed: EditeurDevisBtp, { facture, devis, emis, aujourdhui }: DocumentOuvert, isPt: boolean): Chiffres {
  // Émise, une facture garde l'échéance que montre la liste : le délai proposé par le formulaire n'est pas le sien.
  const limite = emis && facture && ed.factureSubType !== 'avoir' ? facture.echeance : dateLimite(ed)
  const reste = limite ? joursEntre(aujourdhui, limite) : 0
  const estDevis = ed.docType === 'devis'
  const nom = estDevis ? mot(isPt, 'fim da validade', 'fin de validité') : mot(isPt, 'vencimento', 'échéance')
  const graphique = semaines(limite, reste, aujourdhui, nom, isPt)
  if (!limite) {
    const avoir = !estDevis && ed.factureSubType === 'avoir'
    return { ton: 'info', valeur: ABSENT, absent: true, legende: avoir ? mot(isPt, 'uma nota de crédito não se paga', 'un avoir ne se paie pas') : mot(isPt, 'por indicar', 'à indiquer'), graphique }
  }
  // Réglé, le document n'attend plus rien de cette date : payé, remboursé, ou devis dont le client a répondu.
  const reglee = facture?.etat === 'payee' || facture?.etat === 'remboursee' || (devis !== null && devis.etat !== 'envoye')
  const payee = facture?.etat === 'payee'
  return {
    ton: reste < 0 && !reglee ? 'bad' : 'info', valeur: jourMois(limite), graphique,
    legende: payee ? mot(isPt, 'fatura paga', 'facture payée') : legendeDeLaLimite(reste, isPt),
  }
}

interface IndicateursEditeurProps {
  ed: EditeurDevisBtp
  ouvert: DocumentOuvert
  points: readonly PointDeConformite[]
  isPt: boolean
}

/** Total, marge, conformité et date limite du document ouvert, calculés sur ce qui est saisi. */
export function IndicateursEditeur({ ed, ouvert, points, isPt }: Readonly<IndicateursEditeurProps>) {
  const devis = ed.docType === 'devis'
  const nomDeLaLimite = devis ? mot(isPt, 'Validade', 'Validité') : mot(isPt, 'Vencimento', 'Échéance')
  return (
    <RangeeIndicateurs libelle={isPt ? 'Indicadores' : 'Indicateurs'} classe="rg">
      <Indicateur icone={devis ? FileText : ReceiptText} libelle={libelleDuTotal(ed, isPt)} {...chiffresDuTotal(ed, isPt)} />
      <Indicateur icone={TrendingUp} libelle={isPt ? 'Margem estimada' : 'Marge estimée'} {...chiffresDeLaMarge(isPt)} />
      <Indicateur icone={ShieldCheck} libelle={isPt ? 'Conformidade' : 'Conformité'} {...chiffresDeLaConformite(points, isPt)} />
      <Indicateur icone={CalendarClock} libelle={nomDeLaLimite} {...chiffresDeLaLimite(ed, ouvert, isPt)} />
    </RangeeIndicateurs>
  )
}

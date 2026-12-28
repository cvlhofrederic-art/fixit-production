import { useId } from 'react'
import { Euro } from 'lucide-react'
import { ChampRemiseGlobale } from '@/components/devis/RemiseCommerciale'
import type { EditeurDevisBtp } from '@/hooks/dashboard/devis-btp/useEditeurDevisBtp'
import { formaterPourcentage, lireRemise } from '@/lib/remise-commerciale'
import { euros } from '../../commun/formats'
import { useCadre } from '../cadre'
import { libelleDuTotal, mot } from '../chiffres'
import { lignesDecrites } from '../etats'
import { Carte } from './Carte'

const nomDeLaRemise = (isPt: boolean): string => mot(isPt, 'Desconto global', 'Remise globale')

interface LigneDuResume {
  /** Couleur du repère : gris, rouge, jaune, orange. */
  repere: 'n' | 'r' | 'y' | 'a'
  libelle: string
  montant: string
}

/** Une ligne par taux de TVA ; hors du régime classique, la mention qui remplace la taxe. */
function lignesDeTva({ totaux, ligneTvaResume, tauxTvaDefaut, tx, ...ed }: EditeurDevisBtp, isPt: boolean): LigneDuResume[] {
  const taxe = isPt ? 'IVA' : 'TVA'
  if (ligneTvaResume) return [{ repere: 'a', libelle: taxe, montant: tx(ligneTvaResume.valeur) }]
  if (totaux.tvaBreakdown.length === 0) {
    const taux = lignesDecrites({ tauxTvaDefaut, ...ed } as EditeurDevisBtp).length === 0 ? tauxTvaDefaut : 0
    return [{ repere: 'a', libelle: `${taxe} ${formaterPourcentage(taux)} %`, montant: euros(0) }]
  }
  return totaux.tvaBreakdown.map(({ rate, base, amount }) => ({
    repere: 'a', libelle: `${taxe} ${formaterPourcentage(rate)} % ${isPt ? 'sobre' : 'sur'} ${euros(base)}`, montant: euros(amount),
  }))
}

function lignesDuResume(ed: EditeurDevisBtp, isPt: boolean): LigneDuResume[] {
  const { totaux } = ed
  const remise = lireRemise(ed.remiseGlobale)
  const taux = remise?.type === 'pourcentage' ? ` (${formaterPourcentage(remise.valeur)} %)` : ''
  return [
    { repere: 'n', libelle: isPt ? 'Subtotal s/ IVA' : 'Sous-total HT', montant: euros(totaux.subTotalBrut) },
    ...(totaux.remise === 0 ? [] : [{ repere: 'r' as const, libelle: `${nomDeLaRemise(isPt)}${taux}`, montant: euros(-totaux.remise) }]),
    { repere: 'y', libelle: isPt ? 'Total s/ IVA' : 'Total HT', montant: euros(totaux.totalHT) },
    ...lignesDeTva(ed, isPt),
  ]
}

/** Part du total que prend chaque montant ; rien pour un total nul ou négatif (avoir). */
function Repartition({ totaux: { subTotalBrut, totalHT, remise, totalTva } }: Readonly<Pick<EditeurDevisBtp, 'totaux'>>) {
  const total = subTotalBrut > 0 ? subTotalBrut + totalTva : 0
  const largeur = (montant: number) => ({ width: `${((montant / total) * 100).toFixed(1)}%` })
  return (
    <div className="rs-b">
      {total > 0 && (
        <>
          <i className="y" style={largeur(totalHT)} />
          {remise > 0 && <i className="r" style={largeur(remise)} />}
          <i className="a" style={largeur(totalTva)} />
        </>
      )}
    </div>
  )
}

/** Remise sur tout le document : saisie en % ou en euros, règles du logiciel ; en lecture, sa valeur. */
function RemiseSurLeTotal() {
  const { ed, lecture } = useCadre()
  const isPt = ed.locale === 'pt'
  const champ = useId()
  const remise = lireRemise(ed.remiseGlobale)
  const nom = nomDeLaRemise(isPt)
  if (lecture) {
    if (!remise) return null
    return <div className="oc-dg">{nom}<b>{remise.type === 'pourcentage' ? `${formaterPourcentage(remise.valeur)} %` : euros(remise.valeur)}</b></div>
  }
  if (!ed.remiseDisponible) return null
  return (
    <div className="oc-dg" role="group" aria-labelledby={champ}>
      <span id={champ}>{nom}</span>
      <ChampRemiseGlobale
        remise={ed.remiseGlobale} onChange={ed.setRemiseGlobale} lignes={ed.totaux.lignesRemise}
        avecTva={ed.tvaEnabled && ed.regimeTva === 'classique'} formaterMontant={euros}
      />
    </div>
  )
}

export function Resume() {
  const { ed } = useCadre()
  const isPt = ed.locale === 'pt'
  const { totaux } = ed
  return (
    <Carte icone={Euro} titre={isPt ? 'RESUMO' : 'RÉSUMÉ'}>
      <div id="oc-res">
        <div className="rs-t"><small>{libelleDuTotal(ed, isPt)}</small><b>{euros(totaux.totalTTC)}</b></div>
        <Repartition totaux={totaux} />
        {lignesDuResume(ed, isPt).map(({ repere, libelle, montant }) => (
          <div key={libelle} className="oc-rv"><span><i className={`rs-d ${repere}`} /><span>{libelle}</span></span><b>{montant}</b></div>
        ))}
        {/* Facture de solde : la remise porte sur les travaux, les acomptes déduits viennent après. */}
        {totaux.remise !== 0 && totaux.baseRemise !== totaux.subTotalBrut && (
          <p className="cap">{ed.tx('calculée sur')} {euros(Math.abs(totaux.baseRemise))} {ed.tx('de travaux, avant déduction des acomptes')}</p>
        )}
      </div>
      <RemiseSurLeTotal />
    </Carte>
  )
}

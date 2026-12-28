'use client'

import { useEffect, useRef, useState } from 'react'
import { CalendarPlus, CircleCheck, Timer } from 'lucide-react'
import { toast } from 'sonner'
import { dateDeCle } from '@/lib/agenda/dates'
import type { ResultatRentabiliteObra } from '@/lib/btp/rentabilite-obra'
import { useLocale } from '@/lib/i18n/context'
import { Champ } from '../commun/Champ'
import { Fenetre } from '../commun/Fenetre'
import { Tuile } from '../commun/Etiquettes'
import { ABSENT, euros, eurosSignes, jourMoisAnnee, pourcent } from '../commun/formats'
import { estManque } from '../commun/manque'
import type { FenetreProps } from './FenetresDesChantiers'
import type { LigneChantier } from './lignes'
import { jugementDe } from './RentabiliteDuChantier'

const JOURS_PROPOSES = '5'
const JOURS_AU_PLUS = 60

const lireJours = (saisie: string): number | undefined => {
  const jours = Number(saisie)
  return Number.isInteger(jours) && jours >= 1 && jours <= JOURS_AU_PLUS ? jours : undefined
}

type ProlongationProps = Pick<FenetreProps, 'ecran' | 'depenses' | 'fermer'> & { chantier: LigneChantier }

/** « Prolonger » : le chantier est fini, ou il lui faut des jours de plus, dont le coût se voit avant de valider. */
export default function ProlongationChantier({ chantier, ecran, depenses, fermer }: Readonly<ProlongationProps>) {
  const isPt = useLocale() === 'pt'
  const [ouverte, setOuverte] = useState(false)
  const [saisie, setSaisie] = useState(JOURS_PROPOSES)
  const [refusee, setRefusee] = useState(false)
  const [cloture, setCloture] = useState(false)
  const jours = lireJours(saisie)
  const { fiche, joursOuvres } = chantier
  const champJours = useRef<HTMLInputElement>(null)
  useEffect(() => { if (ouverte) champJours.current?.focus() }, [ouverte])

  const cloturer = async () => {
    if (cloture) return
    setCloture(true)
    const fait = await ecran.changerStatut(chantier.id, 'Terminé')
    setCloture(false)
    if (!fait) return
    toast.success(isPt ? 'Obra encerrada' : 'Chantier clôturé')
    fermer()
  }
  const valider = async () => {
    setRefusee(jours === undefined)
    if (jours === undefined || !await ecran.prolonger(fiche, jours)) return
    toast.success(isPt ? 'Obra prolongada' : 'Chantier prolongé')
    fermer()
  }
  const prolonger = isPt ? 'Prolongar' : 'Prolonger'
  const horsBornes = isPt ? `Indique entre 1 e ${JOURS_AU_PLUS} dias.` : `Indiquez de 1 à ${JOURS_AU_PLUS} jours.`
  const aCorriger = refusee && jours === undefined
  const [unitePt, uniteFr] = joursOuvres ? ['Dias úteis', 'Jours ouvrés'] : ['Dias de trabalho', 'Jours de travail']
  return (
    <Fenetre
      ecran={isPt ? 'Obras' : 'Chantiers'} titre={prolonger} icone={CalendarPlus} couleur="b"
      action={ouverte ? prolonger : undefined} pret={!cloture} fermer={() => { if (!cloture) fermer() }} valider={valider}
      erreur={aCorriger ? horsBornes : undefined}
    >
      <p className="dlg-q">{isPt ? 'A sua obra terminou?' : 'Votre chantier est terminé ?'}</p>
      <div className="pro-b">
        <button type="button" className="btn" aria-disabled={cloture} onClick={() => { void cloturer() }}><Tuile icone={CircleCheck} teinte="g" grande />{isPt ? 'Sim, encerrar a obra' : 'Oui, clôturer le chantier'}</button>
        <button type="button" className="btn" aria-expanded={ouverte} onClick={() => setOuverte(true)}><Tuile icone={CalendarPlus} teinte="b" grande />{isPt ? 'Não, estimar dias suplementares' : 'Non, estimer des jours supplémentaires'}</button>
      </div>
      {ouverte && (
        <div className="pro-n">
          <Champ
            libelle={isPt ? `${unitePt} suplementares (1 a ${JOURS_AU_PLUS})` : `${uniteFr} supplémentaires (1 à ${JOURS_AU_PLUS})`} icone={Timer} couleur="b"
            type="number" min="1" max={JOURS_AU_PLUS} step="1" inputMode="numeric" ref={champJours} enErreur={aCorriger}
            value={saisie} onChange={(e) => setSaisie(e.target.value)}
          />
          {jours !== undefined && <Previsions chantier={chantier} ecran={ecran} depenses={depenses} jours={jours} isPt={isPt} />}
        </div>
      )}
    </Fenetre>
  )
}

const mainDOeuvre = ({ coutMOPrevu, coutRetard }: ResultatRentabiliteObra): number => coutMOPrevu + coutRetard

const TEINTES: Readonly<Record<string, string>> = { neg: 'r', baixa: 'y', boa: 'g' }

type PrevisionsProps = Pick<ProlongationProps, 'chantier' | 'ecran' | 'depenses'> & { jours: number; isPt: boolean }

/** Ce que ces jours changent : la main-d'œuvre, la rentabilité, puis la nouvelle date de fin et le surcoût. */
function Previsions({ chantier: { fiche }, ecran: { documents, rentabilite, finProlongee }, depenses, jours, isPt }: Readonly<PrevisionsProps>) {
  const fin = finProlongee(fiche, jours)
  const avant = rentabilite.getRenta(fiche)
  // Sans les employés, un coût calculé quand même serait faux ; la rentabilité demande aussi les dépenses.
  const apres = documents.lus.employes ? rentabilite.getRenta(fiche, fin) : null
  const chiffree = estManque(depenses) ? null : apres
  const { fond } = chiffree ? jugementDe(chiffree) : { fond: undefined }
  const surcout = apres && avant ? mainDOeuvre(apres) - mainDOeuvre(avant) : 0
  return (
    <>
      <div className="pro-prev">
        <div className="jn-t tom tom-a"><span className="l">{isPt ? 'Novo custo M.O.' : 'Nouveau coût M.O.'}</span><b>{apres ? euros(mainDOeuvre(apres)) : ABSENT}</b></div>
        <div className={`jn-t tom tom-${fond ? TEINTES[fond] : 'm'}`}>
          <span className="l">{isPt ? 'Nova rentabilidade' : 'Nouvelle rentabilité'}</span>
          <b className={fond}>{chiffree ? `${euros(chiffree.beneficeActuel)} · ${pourcent(chiffree.margePrevuePct)}` : ABSENT}</b>
        </div>
      </div>
      <p className="cap" role="status">
        {isPt ? 'Fim a' : 'Fin le'} {jourMoisAnnee(dateDeCle(fin))}
        {surcout > 0 && ` · ${isPt ? 'mão de obra' : "main-d'œuvre"} ${eurosSignes(surcout)}`}
      </p>
    </>
  )
}

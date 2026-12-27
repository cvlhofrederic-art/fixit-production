'use client'

import { useId, type CSSProperties } from 'react'
import { X } from 'lucide-react'
import { useSimulateurDeChantier } from '@/hooks/dashboard/useComptaBtp'
import type { BTPSettings } from '@/lib/hooks/use-btp-data'
import { useLocale } from '@/lib/i18n/context'
import { classes, COUPER } from '../commun/classes'
import { ABSENT, compte, euros, INSECABLE, nombre, pourcent } from '../commun/formats'
import { estManque, phraseDuManque, type Manque } from '../commun/manque'
import type { Bilan } from './bilan'
import { chantierNomme, type LigneCompta } from './lignes'
import { montantOuTiret, pourcentEnMots } from './mots'

interface SimulateurProps {
  ligne: LigneCompta
  /** Coût d'un ouvrier : sans lui, seul le retard se simule. */
  reglages: BTPSettings | Manque
  /** Faux : ce coût est celui de l'application, la société n'a rien réglé. */
  regle: boolean
  objectif: Bilan['objectif']
  fermer: () => void
}

/** Rien n'est réglé pour ce compte : aucun ouvrier de plus ne peut se chiffrer. */
const SANS_REGLAGES = { cout_horaire_ouvrier: 0, charges_patronales_pct: 0 }

/** Un chantier de près, et ce que changeraient des jours de retard ou des ouvriers en plus. Rien n'est enregistré. */
export default function Simulateur({ ligne, reglages, regle, objectif, fermer }: Readonly<SimulateurProps>) {
  const isPt = useLocale() === 'pt'
  const { facture, cout, benefice, marge, couleur, joursPointes, perteParJour } = ligne
  const couts = estManque(reglages) ? SANS_REGLAGES : reglages
  const simulateur = useSimulateurDeChantier(benefice === null || facture === null ? null : { benefice, ca: facture, perteParJour, joursPointes }, couts)
  const { jours, ouvriers, resultat } = simulateur
  const parHeure = coutDUneHeure(reglages)
  return (
    <article className="card cia-det">
      <div className="card-h">
        <h2 className="card-t strong" style={COUPER}>{couleur && <i className="cia-dot" style={{ background: couleur }} />}{chantierNomme(ligne, ligne.titre)}</h2>
        <button type="button" className="oc-x" aria-label={isPt ? 'Fechar' : 'Fermer'} onClick={fermer}><X className="i" aria-hidden="true" /></button>
      </div>
      <div className="ft-rec cia-rec">
        <div><small>{isPt ? 'Faturação' : 'Facturation'}</small><b>{montantOuTiret(facture)}</b></div>
        <div><small>{isPt ? 'Custos' : 'Coûts'}</small><b>{montantOuTiret(cout)}</b></div>
        <div><small>{isPt ? 'Lucro' : 'Bénéfice'}</small><b>{montantOuTiret(benefice)}</b></div>
        <div><small>{isPt ? 'Margem' : 'Marge'}</small><b>{marge === null ? ABSENT : pourcent(marge)}</b></div>
      </div>
      <p className="cap">{etatEnMots(ligne, isPt)}</p>
      <p className="cap">{equipeEnMots(ligne, isPt)}</p>
      <p className="cap">{depensesEnMots(ligne, isPt)}</p>
      <div className="cia-sim">
        <Curseur libelle={isPt ? 'Dias de atraso' : 'Jours de retard'} maximum={60} valeur={jours} enMots={compte(jours, isPt ? 'dia' : 'jour', isPt ? 'dias' : 'jours', isPt)} changer={simulateur.setJours} />
        <Curseur
          libelle={isPt ? 'Operários adicionais' : 'Ouvriers supplémentaires'} maximum={10} valeur={ouvriers} changer={simulateur.setOuvriers}
          enMots={compte(ouvriers, isPt ? 'operário' : 'ouvrier', isPt ? 'operários' : 'ouvriers', isPt)} manque={estManque(reglages) ? phraseDuManque(reglages, isPt) : undefined}
        />
        <Resultat resultat={resultat} sansMarge={marge === null} objectif={objectif} />
      </div>
      <p className="cap">
        {calculEnMots(ligne, { jours, ouvriers, perte: resultat?.perteRetard ?? 0, renfort: resultat?.coutOuvriers ?? 0, parHeure }, isPt)}
        {coutNonRegle(parHeure, regle, isPt)}
      </p>
    </article>
  )
}

interface ResultatProps extends Pick<SimulateurProps, 'objectif'> { resultat: ReturnType<typeof useSimulateurDeChantier>['resultat']; sansMarge: boolean }

/** Ce que deviendraient le bénéfice et la marge : en rouge sous zéro, ou sous l'objectif. */
function Resultat({ resultat, sansMarge, objectif }: Readonly<ResultatProps>) {
  const isPt = useLocale() === 'pt'
  const [benefice, marge] = [resultat?.benefice, sansMarge ? undefined : resultat?.marge]
  const sousObjectif = marge !== undefined && typeof objectif === 'number' && marge < objectif
  return (
    <div className="cia-res" aria-live="polite">
      <div><small>{isPt ? 'Novo lucro' : 'Nouveau bénéfice'}</small><b className={classes((benefice ?? 0) < 0 && 'bad')}>{montantOuTiret(benefice)}</b></div>
      <div><small>{isPt ? 'Nova margem' : 'Nouvelle marge'}</small><b className={classes(sousObjectif && 'bad')}>{marge === undefined ? ABSENT : pourcent(marge)}</b></div>
    </div>
  )
}

function etatEnMots({ avancement, hommesJours, perteParJour }: LigneCompta, isPt: boolean): string {
  const deuxPoints = isPt ? ':' : `${INSECABLE}:`
  return [
    `${isPt ? 'Avanço' : 'Avancement'} ${avancement === null ? ABSENT : pourcentEnMots(avancement, isPt)}`,
    `${nombre(hommesJours)} ${isPt ? 'homens-dia registados' : 'hommes-jours pointés'}`,
    `${isPt ? 'perda por dia de atraso' : 'perte par jour de retard'}${deuxPoints} ${euros(perteParJour)}`,
  ].join(' · ')
}

function equipeEnMots({ mainDOeuvre, charges, indemnites, parHommeJour }: LigneCompta, isPt: boolean): string {
  return [
    `${isPt ? 'Mão de obra' : "Main-d'œuvre"} ${euros(mainDOeuvre)}`, `${isPt ? 'Encargos' : 'Charges'} ${euros(charges)}`, `${isPt ? 'Subsídios' : 'Indemnités'} ${euros(indemnites)}`,
    `${isPt ? 'Lucro por homem-dia' : 'Bénéfice par homme-jour'} ${montantOuTiret(parHommeJour)}`,
  ].join(' · ')
}

function depensesEnMots({ materiaux, carburant, peages, autres }: LigneCompta, isPt: boolean): string {
  const postes = isPt ? ['Materiais', 'Gasolina', 'Portagens', 'Outras despesas'] : ['Matériaux', 'Carburant', 'Péages', 'Autres dépenses']
  const montants = [materiaux, carburant, peages, autres].map((montant, i) => `${postes[i]} ${montantOuTiret(montant)}`)
  const titre = isPt ? 'Despesas da obra' : `Dépenses du chantier${INSECABLE}`
  return `${titre}: ${montants.join(' · ')}`
}

/** Coût d'une heure d'ouvrier, charges comprises. */
const coutDUneHeure = (reglages: SimulateurProps['reglages']): number | null =>
  (estManque(reglages) ? null : reglages.cout_horaire_ouvrier * (1 + reglages.charges_patronales_pct / 100))

function coutNonRegle(parHeure: number | null, regle: boolean, isPt: boolean): string {
  if (parHeure === null || regle) return ''
  return isPt ? ' Este custo por hora é o valor da aplicação: ainda não foi definido.' : " Ce coût horaire est celui de l'application : il n'est pas encore réglé."
}

function tauxEnMots(parHeure: number | null, isPt: boolean): string {
  if (parHeure === null) return ''
  return `${isPt ? ' e' : ' et'} ${euros(parHeure)}/h`
}

interface Calcul { jours: number; ouvriers: number; perte: number; renfort: number; parHeure: number | null }

/** Ce que fait le calcul : un renfort est payé sur les jours déjà pointés, un au moins. */
function calculEnMots({ joursPointes, perteParJour }: LigneCompta, { jours, ouvriers, perte, renfort, parHeure }: Calcul, isPt: boolean): string {
  const payes = Math.max(1, joursPointes)
  const taux = tauxEnMots(parHeure, isPt)
  if (isPt) {
    return `${compte(jours, 'dia', 'dias', true)} de atraso × ${euros(perteParJour)} = ${euros(perte)} · ${compte(ouvriers, 'operário', 'operários', true)} a 8 h por dia${taux} durante ${compte(payes, 'dia já registado', 'dias já registados', true)} = ${euros(renfort)}.`
  }
  return `${compte(jours, 'jour', 'jours', false)} de retard × ${euros(perteParJour)} = ${euros(perte)} · ${compte(ouvriers, 'ouvrier', 'ouvriers', false)} à 8 h par jour${taux} pendant ${compte(payes, 'jour déjà pointé', 'jours déjà pointés', false)} = ${euros(renfort)}.`
}

interface CurseurProps {
  libelle: string
  maximum: number
  valeur: number
  /** La valeur et son unité, pour un lecteur d'écran. */
  enMots: string
  /** Pourquoi il ne se règle pas. */
  manque?: string
  changer: (valeur: number) => void
}

function Curseur({ libelle, maximum, valeur, enMots, manque, changer }: Readonly<CurseurProps>) {
  const id = useId()
  const rempli: CSSProperties & { '--p': string } = { '--p': `${((valeur / maximum) * 100).toFixed(1)}%` }
  return (
    <label htmlFor={id} title={manque}>
      {libelle} <b>{manque ?? valeur}</b>
      <input
        id={id} type="range" min="0" max={maximum} step="1" value={valeur} style={rempli} aria-label={libelle} aria-valuetext={manque ?? enMots} disabled={manque !== undefined}
        onChange={(e) => changer(Number(e.target.value))}
      />
    </label>
  )
}

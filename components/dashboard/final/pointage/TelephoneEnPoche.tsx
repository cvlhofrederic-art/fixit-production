import { CircleCheck, Smartphone } from 'lucide-react'
import {
  messageAucuneZone, messageAutorisationArrierePlan, messageErreurPointage, messageZonesArrierePlan, messageZonesIncompletes, noticeArrierePlan,
  statutArrierePlan,
} from '@/components/dashboard/btp/pointage/textes'
import type { useArrierePlan } from '@/components/dashboard/btp/pointage/useArrierePlan'
import { classes } from '../commun/classes'
import { Statut } from '../commun/Etiquettes'
import { phrase } from './lignes'

interface TelephoneEnPocheProps {
  arrierePlan: ReturnType<typeof useArrierePlan>
  isPt: boolean
}

/** Ce qui se dit sous l'état : chantiers suivis, base pas à jour, aucun chantier localisé, ou l'information avant d'activer. */
function explication({ etat, zones, surveillees, baseDisponible }: TelephoneEnPocheProps['arrierePlan'], isPt: boolean): string[] {
  if (etat === 'zones_indisponibles') return [messageZonesIncompletes(surveillees ?? 0, zones, isPt)]
  if (etat === 'actif' || etat === 'sans_autorisation') return [messageZonesArrierePlan(zones, isPt)]
  if (!baseDisponible) return [messageErreurPointage('migration_requise_appareils', isPt)]
  return zones === 0 ? [messageAucuneZone(isPt)] : noticeArrierePlan(isPt)
}

function Bascule({ arrierePlan, active, isPt }: Readonly<TelephoneEnPocheProps & { active: boolean }>) {
  const { occupe, zones, baseDisponible } = arrierePlan
  if (active) return <button type="button" className="btn" disabled={occupe} onClick={() => { void arrierePlan.couper() }}>{isPt ? 'Desligar neste telemóvel' : 'Couper sur ce téléphone'}</button>
  return (
    <button type="button" className="btn btn-y" disabled={occupe || !baseDisponible || zones === 0} onClick={() => { void arrierePlan.activer() }}>
      {isPt ? 'Ativar neste telemóvel' : 'Activer sur ce téléphone'}
    </button>
  )
}

/**
 * Pointage téléphone en poche : seulement dans l'appli iPhone, si le gérant a activé le mode automatique et que le compte a
 * sa fiche. L'information se lit avant la demande d'autorisation du téléphone.
 */
export default function TelephoneEnPoche({ arrierePlan, isPt }: Readonly<TelephoneEnPocheProps>) {
  const { etat, occupe, autorisation } = arrierePlan
  if (etat === 'indisponible') return null
  const avertir = etat === 'sans_autorisation' || etat === 'zones_indisponibles'
  const active = etat === 'actif' || avertir
  const refus = !active && (autorisation === 'partielle' || autorisation === 'refusee') ? autorisation : null
  const Etat = etat === 'actif' ? CircleCheck : Smartphone
  return (
    <article className="card">
      <div className="card-h">
        <h2 className="card-t">{isPt ? 'Registo com o telemóvel no bolso' : 'Pointage téléphone en poche'}</h2>
        {etat === 'actif' && <Statut ton="ok">{isPt ? 'Ativo' : 'Actif'}</Statut>}
      </div>
      <p className={classes('rh-st', etat === 'actif' && 'ok')} role={avertir ? 'alert' : undefined}>
        <Etat className="i" aria-hidden="true" /><span>{phrase(statutArrierePlan(etat, isPt))}</span>
      </p>
      {explication(arrierePlan, isPt).map((point) => <p className="cap" key={point}>{phrase(point)}</p>)}
      {refus && <p className="rh-st" role="alert"><Smartphone className="i" aria-hidden="true" /><span>{phrase(messageAutorisationArrierePlan(refus, isPt))}</span></p>}
      {(avertir || refus) && <button type="button" className="btn btn-sm" onClick={() => { void arrierePlan.reglages() }}>{isPt ? 'Abrir as definições' : 'Ouvrir les réglages'}</button>}
      <Bascule arrierePlan={arrierePlan} active={active} isPt={isPt} />
      {occupe && <p className="cap" role="status">{isPt ? 'Um momento…' : 'Un instant…'}</p>}
    </article>
  )
}

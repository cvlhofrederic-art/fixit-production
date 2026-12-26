'use client'

import type { CSSProperties, ReactNode } from 'react'
import { Bell, CloudOff, X } from 'lucide-react'
import { positionPourAlerte, type TypeMotifAlerte } from '@/lib/btp/alerte-meteo'
import type { Pays } from '@/lib/btp/geocodage'
import { libelleStatut } from '@/lib/btp/liste-chantiers'
import { dateDeCle } from '@/lib/agenda/dates'
import { alertesDe, consignesDe, iconeDuTemps, type JourMontre } from '@/lib/btp/meteo-obras'
import { useLocale } from '@/lib/i18n/context'
import { classes } from '../commun/classes'
import { Statut } from '../commun/Etiquettes'
import { jourCourt, nombre } from '../commun/formats'
import { ALERTES, AUCUNE_ALERTE, heureDeLecture, TEMPS, type Suivi } from './alertes'

/** Un nom saisi sans espace ne pousse pas la carte hors de l'écran. */
const COUPE_LES_MOTS: CSSProperties = { overflowWrap: 'anywhere' }

interface CarteMeteoProps {
  suivi: Suivi
  /** Celui de la fiche société : il décide des consignes. */
  pays: Pays
  maintenant: Date
  /** Lieu d'un devis, que ce compte peut ne plus suivre ; absent : un chantier. */
  retirer?: () => void
  /** Ce compte peut corriger la fiche du chantier. */
  corrigeable: boolean
}

/** Prévisions d'un chantier ou d'un lieu de devis : cinq jours, l'alerte la plus grave et ce qu'elle change au travail. */
export function CarteMeteo({ suivi, pays, maintenant, retirer, corrigeable }: Readonly<CarteMeteoProps>) {
  const isPt = useLocale() === 'pt'
  const { lieu, jours, raison, lueA } = suivi
  const titreRetirer = isPt ? 'Retirar este local' : 'Retirer cette adresse'
  const titre = [lieu.numero, lieu.titre].filter(Boolean).join(' · ')
  return (
    <article className="card mt-c">
      <div className="mt-h">
        <div>
          <h3 style={COUPE_LES_MOTS}>{titre}</h3>
          <span className="cap" style={COUPE_LES_MOTS}>
            {adresseEtVille(lieu)}
            {!retirer && <> · {libelleStatut(lieu.statut, isPt)}{lieu.alerteMeteo && <> · <AlerteDeLaVeille localisee={positionPourAlerte(lieu.latitude, lieu.longitude)} isPt={isPt} /></>}</>}
          </span>
        </div>
        <Etat jours={jours} raison={raison} isPt={isPt} />
        {retirer && (
          <button type="button" className="icon-btn sm tf-x" title={titreRetirer} aria-label={`${titreRetirer} ${titre}`} onClick={retirer}>
            <X className="i" aria-hidden="true" />
          </button>
        )}
      </div>
      {jours && <div className="mt-d">{jours.map((jour) => <Jour key={jour.date} jour={jour} isPt={isPt} />)}</div>}
      <p className="mt-imp" style={COUPE_LES_MOTS}>
        {jours ? <Lignes phrases={consignesDe(jours, pays, isPt)} /> : raisonEnMots(raison, { retirer: Boolean(retirer), corrigeable }, isPt)}
      </p>
      {jours && raison && lueA !== undefined && (
        <p className="cap">{isPt ? 'Atualização falhada: previsões de' : 'Actualisation en échec : prévisions de'} {heureDeLecture(lueA, maintenant)}.</p>
      )}
    </article>
  )
}

const Lignes = ({ phrases }: Readonly<{ phrases: readonly string[] }>): ReactNode => phrases.map((phrase, i) => <span key={phrase}>{i > 0 && <br />}{phrase}</span>)

/** « 1 rue des Lilas, Lyon » ; la ville ne se répète pas si l'adresse finit déjà par elle, avec ou sans code postal. */
function adresseEtVille({ adresse, ville }: Suivi['lieu']): string {
  const fin = (adresse.split(',').pop() ?? '').trim().replace(/^[\d\s-]+/, '')
  return fin.toLowerCase() === ville.trim().toLowerCase() ? adresse : [adresse, ville].filter((partie) => partie.trim()).join(', ')
}

/** L'alerte de la veille part de la position de la fiche : sans elle, la case cochée ne sert à rien. */
function AlerteDeLaVeille({ localisee, isPt }: Readonly<{ localisee: boolean; isPt: boolean }>) {
  const cloche = <Bell className="i in" aria-hidden="true" />
  if (localisee) return <>{cloche}{isPt ? 'alerta ativo' : 'alerte active'}</>
  const pourquoi = isPt ? 'Alerta meteorológico sem posição GPS: nenhum alerta é enviado' : 'Alerte météo sans position GPS : aucune alerte ne part'
  return <span title={pourquoi}>{cloche}{isPt ? 'sem GPS' : 'sans GPS'}<span className="ax-sr"> ({pourquoi})</span></span>
}

function Etat({ jours, raison, isPt }: Readonly<Pick<Suivi, 'jours' | 'raison'> & { isPt: boolean }>) {
  if (!jours && !raison) return <Statut ton="mute">{isPt ? 'A carregar…' : 'Chargement…'}</Statut>
  if (!jours) return <Statut ton="mute" icone={CloudOff}>{isPt ? 'Sem previsões' : 'Sans prévisions'}</Statut>
  const [premiere] = alertesDe(jours) as (TypeMotifAlerte | undefined)[]
  const { icone, ton, fr, pt } = premiere ? ALERTES[premiere] : AUCUNE_ALERTE
  return <Statut ton={ton} icone={icone}>{isPt ? pt : fr}</Statut>
}

/** Fond du jour : le vent, sinon le gel, sinon la pluie ou la chaleur. */
function fondDe({ alertes }: JourMontre): string | false {
  if (alertes.length === 0) return false
  if (alertes.includes('vent')) return 'al al-v'
  return alertes.includes('gel') ? 'al al-g' : 'al al-c'
}

function Jour({ jour, isPt }: Readonly<{ jour: JourMontre; isPt: boolean }>) {
  const nom = iconeDuTemps(jour.weatherCode)
  const { icone: Icone, fr, pt } = TEMPS[nom]
  const pluie = nombre(jour.rain, 1)
  return (
    <div className={classes('mt-day', `w-${nom}`, fondDe(jour))}>
      <span className="cap">
        {/* Un seul des deux s'affiche, selon la largeur. */}
        {jour.rang === 0 ? <><span className="mt-lg">{isPt ? 'Hoje' : "Aujourd'hui"}</span><span className="mt-ct">{isPt ? 'Hoje' : 'Auj.'}</span></> : jourCourt(dateDeCle(jour.date), isPt)}
      </span>
      <Icone className="i" aria-hidden="true" /><span className="ax-sr">{isPt ? pt : fr}</span>
      <b>{nombre(jour.tempMax)}°</b>
      <small>{pluie === '0,0' ? `${nombre(jour.windMax)} km/h` : `${pluie} mm`}</small>
    </div>
  )
}

/** À la place des prévisions : ce qui se passe, et ce qui peut y remédier. */
function raisonEnMots(raison: Suivi['raison'], { retirer: deDevis, corrigeable }: { retirer: boolean; corrigeable: boolean }, isPt: boolean): string {
  if (!raison) return isPt ? 'A carregar as previsões…' : 'Chargement des prévisions…'
  if (raison === 'adresse introuvable') return adresseIntrouvable(deDevis, corrigeable, isPt)
  if (raison === 'position invalide') {
    if (!corrigeable) return isPt ? 'Posição GPS incorreta: avise o seu responsável.' : 'Position GPS incorrecte : prévenez votre responsable.'
    return isPt ? 'Posição GPS incorreta: corrija-a na ficha da obra.' : 'Position GPS incorrecte : corrigez-la dans la fiche du chantier.'
  }
  return isPt ? 'Serviço meteorológico indisponível: tente mais tarde com «Atualizar».' : 'Service météo indisponible : réessayez plus tard avec « Actualiser ».'
}

/** Cherchée en vain, une adresse ne l'est de nouveau qu'après un jour ; corrigée, elle l'est aussitôt. */
function adresseIntrouvable(deDevis: boolean, corrigeable: boolean, isPt: boolean): string {
  if (deDevis) {
    return isPt
      ? 'Morada não encontrada: corrija-a no orçamento e importe-o de novo, ou tente novamente amanhã.'
      : 'Adresse non trouvée : corrigez-la dans le devis puis importez-le de nouveau, ou réessayez demain.'
  }
  if (!corrigeable) return isPt ? 'Morada não encontrada: avise o seu responsável.' : 'Adresse non trouvée : prévenez votre responsable.'
  return isPt
    ? 'Morada não encontrada: corrija-a na ficha da obra, ou tente novamente amanhã.'
    : 'Adresse non trouvée : corrigez-la dans la fiche du chantier, ou réessayez demain.'
}

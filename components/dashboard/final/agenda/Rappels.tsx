'use client'

import { useState } from 'react'
import { Bell, BellRing, CalendarDays, Flag } from 'lucide-react'
import { estAppMobile } from '@/lib/app-mobile'
import { dateDeCle } from '@/lib/agenda/dates'
import { HEURE_RAPPEL_FIN, hhmm, type RappelAgenda } from '@/lib/btp/rappels-agenda'
import { Carte } from '../commun/Carte'
import { COUPER } from '../commun/classes'
import { INSECABLE, jourMoisAnnee, nomCourt } from '../commun/formats'
import { estManque, phraseDuManque } from '../commun/manque'
import { cleDuRappel } from './bulles'
import type { BullesDeLEcran } from './DuJour'
import { jourEnBref, rappelEnMots, TYPES } from './lignes'
import { LigneABulle } from './Ouvrable'
import type { DonneesAgenda } from './useDonneesAgenda'

/** Ce qui sonnera cette semaine sur cet appareil, et où. */
export default function Rappels({ donnees, bulles }: Readonly<{ donnees: DonneesAgenda; bulles: BullesDeLEcran }>) {
  const { isPt, rappels } = donnees
  const heure = `${String(HEURE_RAPPEL_FIN).padStart(2, '0')}:00`
  const vide = isPt ? 'Sem lembretes nos próximos 7 dias.' : 'Aucun rappel dans les 7 prochains jours.'
  return (
    <Carte titre={isPt ? 'Lembretes' : 'Rappels'} droite={<><span className="cap">{isPt ? 'próximos 7 dias' : '7 prochains jours'}</span><ActiverLesNotifications isPt={isPt} /></>}>
      {estManque(rappels) && <p className="vazio">{phraseDuManque(rappels, isPt)}</p>}
      {!estManque(rappels) && rappels.length === 0 && <p className="vazio">{vide}</p>}
      {!estManque(rappels) && rappels.length > 0 && (
        <ul className="ag-lb">
          {rappels.map((rappel) => {
            const cle = cleDuRappel(rappel)
            const { icone: Icone, quoi, detail } = rappel.genre === 'evenement' ? duRendezVous(rappel, isPt) : duChantier(rappel, donnees)
            return (
              <LigneABulle key={cle} ouverte={bulles.ouverte === cle} ouvrir={(ancre, pointe) => bulles.ouvrir(cle, ancre, { pointe })}>
                {(ligne) => (
                  <>
                    <span className="ag-lq"><Bell className="i" aria-hidden="true" />{`${jourEnBref(rappel.a, isPt)} · ${hhmm(rappel.a)}`}</span>
                    <span className="c2" style={COUPER}><b {...ligne}><Icone className="i" aria-hidden="true" />{quoi}</b><small>{detail}</small></span>
                  </>
                )}
              </LigneABulle>
            )
          })}
        </ul>
      )}
      <p className="cap">
        {isPt
          ? `Aviso antes de cada marcação, conforme o lembrete escolhido. Fim de obra: aviso 7 dias antes e na véspera, às ${heure}. Os avisos chegam à aplicação Vitfix Pro do telemóvel, ou a este navegador com o painel aberto.`
          : `Alerte avant chaque rendez-vous, selon le rappel choisi. Fin de chantier${INSECABLE}: alerte 7 jours avant et la veille, à ${heure}. Les alertes arrivent dans l'application Vitfix Pro du téléphone, ou dans ce navigateur si le tableau de bord est ouvert.`}
      </p>
    </Carte>
  )
}

type Rappel<Genre extends RappelAgenda['genre']> = Extract<RappelAgenda, { genre: Genre }>

/** « 08:30 · réunion sur place, 1 rue des Lilas · avec Jeanne ». */
function duRendezVous({ evenement }: Rappel<'evenement'>, isPt: boolean) {
  const { type, titre, journeeEntiere, heureDebut, interlocuteur, telephone, adresse, rappelMinutes } = evenement
  const journee = isPt ? 'dia inteiro' : 'toute la journée'
  const alerte = `${isPt ? 'aviso' : 'alerte'} ${rappelEnMots(rappelMinutes, isPt).toLowerCase()}`
  const debut = journeeEntiere ? journee : heureDebut?.slice(0, 5)
  const avec = interlocuteur && `${isPt ? 'com' : 'avec'} ${interlocuteur}`
  const numero = telephone && (interlocuteur ? `(${telephone})` : telephone)
  const contact = [interlocuteur, numero].filter(Boolean).join(' ') || (isPt ? 'contacto por indicar' : 'contact à indiquer')
  const lieu = adresse || (isPt ? 'morada por indicar' : 'adresse à indiquer')
  const quoi = {
    rdv_telephone: () => `${isPt ? 'chamada telefónica para' : 'appel téléphonique à'} ${contact}`,
    rdv_physique: () => [`${isPt ? 'reunião presencial' : 'réunion sur place'}, ${lieu}`, avec].filter(Boolean).join(' · '),
    reunion: () => `${isPt ? 'reunião com' : 'réunion avec'} ${interlocuteur || (isPt ? 'participantes por indicar' : 'participants à indiquer')}`,
    autre: () => avec || (isPt ? 'compromisso' : 'rendez-vous'),
  }[type]()
  return { icone: TYPES[type].icone ?? CalendarDays, quoi: [debut, quoi].filter(Boolean).join(' · '), detail: `${titre} · ${alerte}` }
}

function duChantier({ chantier, jours }: Rappel<'fin-chantier'>, { isPt, chantierDe }: DonneesAgenda) {
  const quand = isPt ? { un: 'amanhã', plus: `daqui a ${jours} dias` } : { un: 'demain', plus: `dans ${jours} jours` }
  const qui = [chantierDe(chantier.chantierId)?.numero, chantier.client].filter(Boolean).join(' · ') || nomCourt(chantier.titre)
  const annonce = isPt ? 'Fim da obra' : 'Fin du chantier'
  const deuxPoints = isPt ? ':' : `${INSECABLE}:`
  const fin = chantier.dateFin ? jourMoisAnnee(dateDeCle(chantier.dateFin)) : ''
  return {
    icone: Flag, quoi: `${annonce} ${jours === 1 ? quand.un : quand.plus}${deuxPoints} ${qui}`,
    detail: `${nomCourt(chantier.titre)} · ${isPt ? 'termina a' : 'se termine le'} ${fin}`,
  }
}

/** Notifications du navigateur : proposées tant qu'elles ne sont ni acceptées ni refusées. L'application a les siennes. */
function ActiverLesNotifications({ isPt }: Readonly<{ isPt: boolean }>) {
  const [aDemander, setADemander] = useState(() => typeof Notification !== 'undefined' && !estAppMobile() && Notification.permission === 'default')
  if (!aDemander) return null
  const demander = () => { void Notification.requestPermission().then((reponse) => setADemander(reponse === 'default')) }
  return <button type="button" className="btn btn-sm" onClick={demander}><BellRing className="i" aria-hidden="true" />{isPt ? 'Ativar as notificações' : 'Activer les notifications'}</button>
}

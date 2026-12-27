'use client'

import { useId } from 'react'
import { FileText, Timer } from 'lucide-react'
import { useSuiviEnregistrements } from '@/hooks/dashboard/useSuiviEnregistrements'
import { useLocale, useTranslation } from '@/lib/i18n/context'
import { ACCEPTATION } from '../commun/acceptation'
import { Champ } from '../commun/Champ'
import { compteInsecable } from '../commun/formats'
import { BoutonEnregistrer } from './Boutons'
import type { Fiche } from './useFiche'

const DUREES = [60, 120, 180, 240, 360, 480]

interface AgendaProps {
  fiche: Fiche
  accepteAuto: boolean
  /** S'enregistre tout de suite, et dit lui-même un échec. */
  basculerAcceptation: () => unknown
  modifiable: boolean
}

/**
 * Réglages de l'agenda. Pour une société, aucun ne change la demande d'un client, qui attend toujours sa validation
 * (app/api/bookings) : les phrases le disent.
 */
export default function Agenda({ fiche, accepteAuto, basculerAcceptation, modifiable }: Readonly<AgendaProps>) {
  const isPt = useLocale() === 'pt'
  const { t } = useTranslation()
  const idEtat = useId()
  const nom = isPt ? 'Validação automática de marcações' : 'Validation automatique des rendez-vous'
  const { envoyer, attendue } = useSuiviEnregistrements(() => accepteAuto)
  const voulue = attendue('acceptation')
  const automatique = voulue === undefined ? accepteAuto : voulue === true
  const basculer = () => { if (voulue === undefined) envoyer('acceptation', !accepteAuto, basculerAcceptation) }

  const { idFormulaire: form } = fiche
  const durees = DUREES.includes(fiche.duree) ? DUREES : [...DUREES, fiche.duree].sort((a, b) => a - b)
  return (
    <article className="card pf-card">
      <h2 className="oc-h">{isPt ? 'Definições da agenda' : "Paramètres de l'agenda"}</h2>
      <div className="at-sw">
        <label className="sw">
          <input type="checkbox" checked={automatique} disabled={!modifiable} aria-label={nom} aria-describedby={idEtat} onChange={basculer} />
          <i />
        </label>
        <div>
          <b>{nom}</b>
          <span className="cap" id={idEtat}>{ACCEPTATION[automatique ? 'automatique' : 'manuel'][isPt ? 'pt' : 'fr']}</span>
        </div>
      </div>
      {automatique && (
        <div>
          <Champ
            genre="liste" form={form} name="duree" icone={Timer} couleur="b" libelle={isPt ? 'Duração do bloqueio por marcação' : 'Durée de blocage par rendez-vous'}
            disabled={!modifiable} value={fiche.duree} onChange={(e) => fiche.changerLaDuree(Number(e.target.value))}
          >
            {durees.map((minutes) => <option key={minutes} value={minutes}>{dureeEnMots(minutes, isPt)}</option>)}
          </Champ>
        </div>
      )}
      <Champ
        genre="texte" rows={3} form={form} {...fiche.champ('auto_reply_message')} readOnly={!modifiable} icone={FileText} couleur="a"
        libelle={isPt ? 'Resposta automática' : 'Réponse automatique'} placeholder={t('proDash.settings.reponseAutoPlaceholder')}
      />
      <small className="cap">{isPt ? 'Texto guardado na sua ficha, ainda não enviado aos clientes.' : 'Texte gardé sur votre fiche, pas encore envoyé aux clients.'}</small>
      {modifiable && <div><BoutonEnregistrer form={form} enCours={fiche.enCours} libelle={isPt ? 'Guardar definições' : 'Enregistrer les paramètres'} /></div>}
    </article>
  )
}

/** Une durée enregistrée ailleurs peut ne pas tomber sur une heure ronde. */
function dureeEnMots(minutes: number, isPt: boolean): string {
  if (minutes % 60 !== 0) return isPt ? `${minutes} minutos` : `${minutes} minutes`
  return isPt ? compteInsecable(minutes / 60, 'hora', 'horas', isPt) : compteInsecable(minutes / 60, 'heure', 'heures', isPt)
}

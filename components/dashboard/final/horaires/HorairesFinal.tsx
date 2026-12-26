'use client'

import { useId } from 'react'
import { CircleCheck, Hourglass, Lightbulb, RefreshCw } from 'lucide-react'
import { toast } from 'sonner'
import type { useAvailability } from '@/hooks/dashboard/useAvailability'
import { useHorairesSociete } from '@/hooks/dashboard/useHorairesSociete'
import type { LectureHoraires } from '@/hooks/dashboard/useLectureHoraires'
import { estSousCompteSociete } from '@/lib/documents/identite-documents'
import { useLocale, useTranslation } from '@/lib/i18n/context'
import type { Service } from '@/lib/types'
import { EcranFinal, EnLecture, EnTeteEcran, type EntreeEcran } from '../commun/EcranFinal'
import { Statut } from '../commun/Etiquettes'
import { EtatVide } from '../commun/EtatVide'
import { usePatienceEpuisee } from '../commun/useFacturation'
import Indicateurs from './Indicateurs'
import { lotsActifs, messageDuRefus, nomDuJour } from './lignes'
import Semaine from './Semaine'

interface HorairesFinalProps extends EntreeEcran {
  /** Prestations de la fiche ; null tant qu'elles ne sont pas lues. */
  services: readonly Service[] | null
  horaires: ReturnType<typeof useAvailability>
  lecture: LectureHoraires
  relire: () => Promise<unknown>
}

/** Écran Horaires du design final : les jours, les heures et les lots que les clients d'une société peuvent réserver. */
export default function HorairesFinal({ artisan, droits, rubrique, aller, services, horaires, lecture, relire }: Readonly<HorairesFinalProps>) {
  const isPt = useLocale() === 'pt'
  const { t } = useTranslation()
  const modifiable = droits.modifie('horaires')
  const patienceEpuisee = usePatienceEpuisee()
  const { semaine, accepteAuto, enregistrement, changerHeure, basculerJour, basculerLot, basculerAcceptation } =
    useHorairesSociete(horaires, (jour) => { toast.error(messageDuRefus(nomDuJour(jour, t), isPt)) })
  const lots = lotsActifs(services, isPt)
  // La page ne lit pas les prestations de la société pour un compte invité : inutile de les attendre.
  const lotsAttendus = services === null && !estSousCompteSociete(artisan)
  const pret = lecture === 'non lue' || (lecture === 'lue' && (!lotsAttendus || patienceEpuisee))
  return (
    <EcranFinal pret={pret}>
      <EnTeteEcran
        titre={isPt ? 'Horários de obra & equipas' : 'Horaires de chantier et équipes'} rubrique={rubrique} aller={aller} lectureSeule={!modifiable}
        suite={<EtatDeLEnregistrement etat={enregistrement} isPt={isPt} />}
      />
      {!pret && <EnLecture />}
      {lecture === 'non lue' && <HorairesNonLus relire={relire} isPt={isPt} />}
      {pret && lecture === 'lue' && (
        <>
          <Indicateurs semaine={semaine} lots={lots} parJour={horaires.dayServices} accepteAuto={accepteAuto} isPt={isPt} />
          <aside className="card mem-tip hr-tip">
            <p><b><Lightbulb className="i" aria-hidden="true" />{isPt ? 'Dica' : 'Astuce'}</b> · {ASTUCE[isPt ? 'pt' : 'fr']}</p>
          </aside>
          <Acceptation automatique={accepteAuto} basculer={basculerAcceptation} modifiable={modifiable} isPt={isPt} />
          <Semaine
            semaine={semaine} lots={lots} services={services ?? []} parJour={horaires.dayServices} modifiable={modifiable} isPt={isPt}
            changerHeure={changerHeure} basculerJour={basculerJour} basculerLot={basculerLot}
          />
        </>
      )}
    </EcranFinal>
  )
}

const ASTUCE = {
  pt: 'Os clientes só podem marcar intervenções nos dias e horas ativos. Escolha os lotes de cada dia para receber apenas os pedidos que a equipa pode fazer nesse dia.',
  fr: "Les clients ne peuvent réserver des interventions que les jours et heures actifs. Choisissez les lots de chaque jour pour ne recevoir que les demandes que l'équipe peut traiter ce jour-là.",
}

function EtatDeLEnregistrement({ etat, isPt }: Readonly<{ etat?: 'en cours' | 'fait'; isPt: boolean }>) {
  if (etat === 'en cours') return <span className="hr-sv on" aria-live="polite">{isPt ? 'A guardar...' : 'Enregistrement...'}</span>
  if (etat === 'fait') return <span className="hr-sv ok" aria-live="polite">{isPt ? 'Guardado' : 'Enregistré'}</span>
  return <span className="hr-sv" aria-live="polite" />
}

/** Rien ne se règle tant que la semaine n'est pas lue : elle passerait pour vide. */
function HorairesNonLus({ relire, isPt }: Readonly<{ relire: () => Promise<unknown>; isPt: boolean }>) {
  return (
    <EtatVide
      carte titre={isPt ? 'Não foi possível ler os horários.' : "Les horaires n'ont pas pu être lus."}
      phrase={isPt ? 'Nada foi alterado. Verifique a ligação e tente novamente.' : "Rien n'est modifié. Vérifiez la connexion, puis réessayez."}
    >
      <button type="button" className="btn btn-y" onClick={() => { void relire() }}><RefreshCw className="i" aria-hidden="true" />{isPt ? 'Tentar novamente' : 'Réessayer'}</button>
    </EtatVide>
  )
}

/**
 * Pour une société, ce réglage ne confirme que les rendez-vous créés par Fixy : la demande d'un client attend toujours sa
 * validation (app/api/bookings). La phrase le dit dans les deux positions.
 */
const PHRASES = {
  automatique: { pt: 'Marcações do Fixy confirmadas, pedidos dos clientes por validar', fr: 'Rendez-vous de Fixy confirmés, demandes des clients à valider' },
  manuel: { pt: 'Validação manual pelo responsável', fr: 'Validation manuelle par le responsable' },
}

interface AcceptationProps {
  automatique: boolean
  basculer: () => void
  modifiable: boolean
  isPt: boolean
}

function Acceptation({ automatique, basculer, modifiable, isPt }: Readonly<AcceptationProps>) {
  const phrase = useId()
  const Icone = automatique ? CircleCheck : Hourglass
  return (
    <article className="card hr-card">
      <h2 className="oc-h">{isPt ? 'Aceitação dos pedidos' : 'Acceptation des demandes'}</h2>
      <div className="hr-ac">
        <p className={automatique ? undefined : 'man'} id={phrase}><Icone className="i" aria-hidden="true" />{PHRASES[automatique ? 'automatique' : 'manuel'][isPt ? 'pt' : 'fr']}</p>
        <button className="btn hr-mode" type="button" aria-pressed={automatique} aria-describedby={phrase} disabled={!modifiable} onClick={basculer}>
          {automatique ? <Statut ton="ok">{isPt ? 'Automático' : 'Automatique'}</Statut> : <Statut ton="mute">{isPt ? 'Manual' : 'Manuel'}</Statut>}
        </button>
      </div>
    </article>
  )
}

'use client'

import { useId, useState } from 'react'
import Image from 'next/image'
import { Camera } from 'lucide-react'
import type { PhotoRapport } from '@/hooks/dashboard/useRapports'
import { lireDateLocale } from '@/lib/agenda/dates'
import { useLocale } from '@/lib/i18n/context'
import { Tuile } from '../commun/Etiquettes'
import { jourMoisAnnee } from '../commun/formats'
import type { BlocProps } from './BlocsDuRapport'

/** Sous une vignette : la légende de la photo, sinon le jour où elle a été prise ; « GPS » si le lieu est connu. */
function legendeDe({ label, taken_at, lat, lng }: PhotoRapport): string {
  const jour = taken_at && jourMoisAnnee(lireDateLocale(taken_at))
  return [label || jour || 'Photo', lat && lng && 'GPS'].filter(Boolean).join(' · ')
}

interface PhotosDuRapportProps extends Pick<BlocProps, 'compte' | 'lectureSeule' | 'toucher'> {
  /** Toutes les photos de chantier sont montrées, pour en ajouter. */
  galerie: boolean
}

/** Photos du rapport : cochées, elles entrent dans le PDF. Décochée, une photo garde sa place jusqu'à la fermeture de la fenêtre. */
export function PhotosDuRapport({ compte, lectureSeule, toucher, galerie }: Readonly<PhotosDuRapportProps>) {
  const isPt = useLocale() === 'pt'
  const idTitre = useId()
  const { photos, photosEnLecture, photosLues, photosLiees, basculerPhoto } = compte
  const [montrees, setMontrees] = useState<readonly string[]>(photosLiees)
  const parId = new Map(photos.map((photo) => [photo.id, photo]))
  const affichees = [...new Set([...montrees, ...photosLiees, ...(galerie ? parId.keys() : [])])]

  const basculer = (id: string) => {
    setMontrees([...new Set([...montrees, id])])
    basculerPhoto(id)
    toucher()
  }
  const enLecture = isPt ? 'A carregar…' : 'Chargement…'
  const nonChargee = isPt ? 'Foto não carregada' : 'Photo non chargée'
  const vignette = (id: string) => {
    const photo = parId.get(id)
    const absente = photosEnLecture ? enLecture : nonChargee
    return (
      <label key={id} className="rl-ft">
        <input type="checkbox" checked={photosLiees.includes(id)} disabled={lectureSeule} onChange={() => basculer(id)} />
        <span className="fo-img g1">
          {photo?.url ? <Image src={photo.url} alt="" width={160} height={120} loading="lazy" unoptimized /> : <Camera className="i" aria-hidden="true" />}
        </span>
        <small>{photo ? legendeDe(photo) : absente}</small>
      </label>
    )
  }
  return (
    // Un groupe, et non une étiquette : le titre nomme toutes les cases.
    <div className="fld" role="group" aria-labelledby={idTitre}>
      <span className="lbl jn-h" id={idTitre}><Tuile icone={Camera} teinte="p" />{isPt ? 'Fotos da obra' : 'Photos du chantier'}</span>
      {affichees.length > 0 ? (
        <>
          <div className="rl-fotos">{affichees.map(vignette)}</div>
          <p className="cap">{isPt ? 'As fotos marcadas entram no PDF.' : 'Les photos cochées figurent dans le PDF.'}</p>
        </>
      ) : <p className="cap" role={galerie ? 'status' : undefined}>{sansPhoto({ galerie, lectureSeule, photosEnLecture, photosLues }, isPt)}</p>}
    </div>
  )
}

type EtatDesPhotos = Pick<PhotosDuRapportProps, 'galerie' | 'lectureSeule'> & Pick<BlocProps['compte'], 'photosEnLecture' | 'photosLues'>

/** À la place des vignettes, quand il n'y en a aucune à montrer. */
function sansPhoto({ galerie, lectureSeule, photosEnLecture, photosLues }: EtatDesPhotos, isPt: boolean): string {
  if (!galerie) {
    const aucune = isPt ? 'Nenhuma foto associada a este relatório.' : 'Aucune photo associée à ce rapport.'
    const conseil = isPt
      ? 'Associe fotos no módulo Fotos de obra, com o botão «Relatório».'
      : 'Associez des photos dans le module Photos de chantier, avec le bouton « Rapport ».'
    return lectureSeule ? aucune : `${aucune} ${conseil}`
  }
  if (photosEnLecture) return isPt ? 'A carregar…' : 'Chargement…'
  if (!photosLues) return isPt ? 'Fotos não carregadas' : 'Photos non chargées'
  return isPt
    ? 'Nenhuma foto de obra disponível. Tire fotos a partir da aplicação móvel.'
    : "Aucune photo de chantier disponible. Prenez des photos depuis l'application mobile."
}

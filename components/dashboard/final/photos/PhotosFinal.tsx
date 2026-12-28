'use client'

import { useMemo, useState } from 'react'
import { Camera } from 'lucide-react'
import { toast } from 'sonner'
import type { EtatLecture } from '@/hooks/dashboard/useLectureDocuments'
import { usePhotosChantier, type LecturePhotos } from '@/hooks/dashboard/usePhotosChantier'
import { useRapportsDesPhotos } from '@/hooks/dashboard/useRapportsDesPhotos'
import { estSousCompteSociete } from '@/lib/documents/identite-documents'
import { useLocale } from '@/lib/i18n/context'
import { PLAFOND_PHOTOS } from '@/lib/photos-chantier'
import type { Booking } from '@/lib/types'
import { EcranFinal, EnLecture, EnTeteEcran, type EntreeEcran } from '../commun/EcranFinal'
import { EtatVide } from '../commun/EtatVide'
import { compte } from '../commun/formats'
import { donneeOuManque, estManque, type Manque } from '../commun/manque'
import { usePatienceEpuisee } from '../commun/useFacturation'
import AjouterPhotos from './AjouterPhotos'
import CommentCaMarche from './CommentCaMarche'
import FenetreDuRapport from './FenetreDuRapport'
import FenetreRendezVous from './FenetreRendezVous'
import GaleriePhotos from './GaleriePhotos'
import IndicateursDesPhotos from './IndicateursDesPhotos'
import { lignesDesPhotos, rendezVousPhotographies, type LignePhoto } from './lignes'
import { nomDeLEcran } from './messages'
import SupprimerPhoto from './SupprimerPhoto'
import Visionneuse from './Visionneuse'

interface PhotosFinalProps extends EntreeEcran {
  /** Demandes et rendez-vous de la page. */
  bookings: Booking[]
  lectureReservations: EtatLecture
}

type Vue = 'grande' | 'rendez-vous' | 'rapport' | 'suppression'

/** Écran Photos de chantier du design final : toutes les photos, et à quel rendez-vous et à quel rapport chacune est reliée. */
export default function PhotosFinal({ artisan, droits, rubrique, aller, bookings, lectureReservations }: Readonly<PhotosFinalProps>) {
  const isPt = useLocale() === 'pt'
  const photos = usePhotosChantier({
    artisan, societe: true, toujoursAJour: true, fichierParFichier: true,
    // À l'ouverture, l'écran le dit à la place de la grille.
    surEchecDeLecture: (dejaLues) => { if (dejaLues) toast.error(isPt ? 'Não foi possível atualizar a lista de fotos.' : "La liste des photos n'a pas pu être mise à jour.") },
  })
  const { rapports, lecture: lectureRapports, relier } = useRapportsDesPhotos({ artisan, societe: true })
  const patienceEpuisee = usePatienceEpuisee()
  const [filtre, setFiltre] = useState('')
  const [ouverte, setOuverte] = useState<{ vue: Vue; ligne: LignePhoto }>()

  const lignes = useMemo(() => lignesDesPhotos({ photos: photos.photos, rendezVous: bookings, rapports }, isPt), [photos.photos, bookings, rapports, isPt])
  const rapportsLus = donneeOuManque(droits.ouvre('rapports'), lectureRapports === 'faite' || lectureRapports === 'incomplète', true as const, lectureRapports === 'incomplète')
  const coupee = photos.photos.length >= PLAFOND_PHOTOS
  const modifiable = droits.modifie('photos_chantier')

  const fermer = () => setOuverte(undefined)
  const ouvrir = (vue: Vue) => (ligne: LignePhoto) => setOuverte({ vue, ligne })
  const ajouter = modifiable && photos.lecture !== 'refusée' && (
    // Les photos ajoutées n'ont pas encore de rendez-vous : un filtre les cacherait.
    <AjouterPhotos envoyer={photos.envoyer} envoi={photos.envoi} apres={() => { setFiltre(''); void photos.recharger() }} />
  )
  const lues = photos.lecture === 'faite'
  // Les rapports arrivent juste après les photos : l'écran s'ouvre une seule fois, avec les deux.
  const pret = photos.lecture !== 'en cours' && (!lues || lectureRapports !== 'en cours' || patienceEpuisee)
  return (
    <EcranFinal pret={pret}>
      <EnTeteEcran
        titre={nomDeLEcran(isPt)} sousTitre={lues ? sousTitreDe(lignes, coupee, isPt) : undefined} rubrique={rubrique} aller={aller}
        lectureSeule={!modifiable} actions={ajouter}
      />
      {!pret && <EnLecture />}
      {pret && !lues && <PhotosNonLues lecture={photos.lecture} relire={() => void photos.recharger()} />}
      {pret && lues && lignes.length === 0 && (
        <>
          <EtatVide
            carte icone={Camera} titre={isPt ? 'Sem fotos' : 'Aucune photo'}
            phrase={modifiable ? phraseSansPhoto(isPt) : undefined}
          />
          <div className="mt"><CommentCaMarche /></div>
        </>
      )}
      {pret && lues && lignes.length > 0 && (
        <>
          <IndicateursDesPhotos lignes={lignes} coupee={coupee} rapportsLus={rapportsLus} />
          <GaleriePhotos
            lignes={lignes} coupee={coupee} rapportsLus={rapportsLus === true} filtre={filtre} onFiltrer={setFiltre}
            gestes={{
              agrandir: ouvrir('grande'), associer: modifiable ? ouvrir('rendez-vous') : undefined, supprimer: modifiable ? ouvrir('suppression') : undefined,
              joindre: droits.modifie('rapports') ? ouvrir('rapport') : undefined,
            }}
          />
        </>
      )}
      {ouverte?.vue === 'grande' && <Visionneuse ligne={ouverte.ligne} fermer={fermer} />}
      {ouverte?.vue === 'rendez-vous' && (
        <FenetreRendezVous
          ligne={ouverte.ligne} rendezVous={bookings} manque={manqueDesRendezVous(estSousCompteSociete(artisan), lectureReservations, isPt)}
          rattacher={photos.rattacher} relire={photos.recharger} fermer={fermer}
        />
      )}
      {ouverte?.vue === 'rapport' && (
        <FenetreDuRapport ligne={ouverte.ligne} rapports={rapports} manque={manqueDesRapports(rapportsLus, isPt)} relier={relier} fermer={fermer} />
      )}
      {ouverte?.vue === 'suppression' && <SupprimerPhoto ligne={ouverte.ligne} supprimer={photos.supprimer} relire={photos.recharger} fermer={fermer} />}
    </EcranFinal>
  )
}

function sousTitreDe(lignes: readonly LignePhoto[], coupee: boolean, isPt: boolean): string {
  const nombre = compte(lignes.length, isPt ? 'foto' : 'photo', isPt ? 'fotos' : 'photos', isPt)
  if (coupee) return isPt ? `As ${nombre} mais recentes` : `Les ${nombre} les plus récentes`
  return `${nombre} · ${compte(rendezVousPhotographies(lignes).length, isPt ? 'marcação' : 'rendez-vous', isPt ? 'marcações' : 'rendez-vous', isPt)}`
}

const phraseSansPhoto = (isPt: boolean): string => (isPt
  ? 'Adicione fotos da obra, depois associe-as a uma marcação e a um relatório'
  : 'Ajoutez des photos du chantier, puis reliez-les à un rendez-vous et à un rapport')

/** Compte invité : la page ne lit pas les rendez-vous de la société pour lui. */
function manqueDesRendezVous(invite: boolean, lecture: EtatLecture, isPt: boolean): string | undefined {
  if (invite) return isPt ? 'As marcações da empresa não são apresentadas nesta conta.' : "Les rendez-vous de la société ne s'affichent pas dans ce compte."
  if (lecture === 'faite') return undefined
  return isPt ? 'Marcações não carregadas.' : 'Rendez-vous non chargés.'
}

function manqueDesRapports(lus: true | Manque, isPt: boolean): string | undefined {
  if (!estManque(lus)) return undefined
  if (lus === 'incomplète') return isPt ? 'Lista incompleta: os relatórios mais antigos não são apresentados.' : 'Liste incomplète : les rapports les plus anciens ne sont pas affichés.'
  return isPt ? 'Relatórios online não carregados.' : 'Rapports en ligne non chargés.'
}

/** À la place de la grille : une lecture refusée n'est pas « aucune photo ». */
function PhotosNonLues({ lecture, relire }: Readonly<{ lecture: LecturePhotos; relire: () => void }>) {
  const isPt = useLocale() === 'pt'
  if (lecture === 'refusée') {
    return <div className="card"><p className="vazio" role="status">{isPt ? 'A sua conta não tem acesso às fotos de obra.' : "Votre compte n'a pas accès aux photos de chantier."}</p></div>
  }
  return (
    <div className="card">
      <p className="vazio" role="alert">{isPt ? 'Não foi possível carregar as fotos.' : "Les photos n'ont pas pu être chargées."}</p>
      <div className="eq-bar"><button type="button" className="btn" onClick={relire}>{isPt ? 'Tentar novamente' : 'Réessayer'}</button></div>
    </div>
  )
}

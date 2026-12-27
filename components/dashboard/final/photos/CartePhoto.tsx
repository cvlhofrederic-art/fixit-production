'use client'

import type { CSSProperties } from 'react'
import { ClipboardList, Clock, Link, MapPin, Trash2 } from 'lucide-react'
import { useLocale } from '@/lib/i18n/context'
import { Statut } from '../commun/Etiquettes'
import type { LignePhoto, RendezVousPhoto } from './lignes'
import { useImageDePhoto } from '../commun/useImageDePhoto'

type Geste = (ligne: LignePhoto) => void

export interface GestesPhoto {
  agrandir: Geste
  /** Absents pour un compte qui ne peut pas modifier les photos. */
  associer?: Geste
  supprimer?: Geste
  /** Absent pour un compte qui ne peut pas modifier les rapports. */
  joindre?: Geste
}

interface CartePhotoProps {
  ligne: LignePhoto
  gestes: GestesPhoto
  /** Faux : on ne sait pas si une photo sans rapport connu est dans un autre. */
  rapportsLus: boolean
}

/** Une photo de la grille : l'image, d'où et de quand elle vient, à quoi elle est reliée, et ce qu'on peut en faire. */
export default function CartePhoto({ ligne, gestes, rapportsLus }: Readonly<CartePhotoProps>) {
  const isPt = useLocale() === 'pt'
  const { url, titre, dateEtHeure, position, rendezVous, rapport } = ligne
  const image = useImageDePhoto(url, '')
  return (
    <figure className="fo-c">
      <button type="button" className={`fo-img ${image.cadre}`} aria-label={`${isPt ? 'Ampliar:' : 'Agrandir\u00a0:'} ${titre}`} onClick={() => gestes.agrandir(ligne)}>
        {image.contenu}
      </button>
      <figcaption>
        {/* Un nom de fichier sans espace se coupe dans la carte, qui le rognerait. */}
        <b style={{ overflowWrap: 'anywhere' }}>{titre}</b>
        {position && <span className="fo-meta"><MapPin className="i" aria-hidden="true" />{position}</span>}
        {dateEtHeure && <span className="fo-meta"><Clock className="i" aria-hidden="true" />{dateEtHeure}</span>}
        <span className="fo-pills">
          {rendezVous ? <EtiquetteRendezVous rendezVous={rendezVous} /> : <Statut ton="bad">{isPt ? 'Não associada' : 'Non associée'}</Statut>}
          {rapport && (
            <span className="pill rel" title={rapport.nom}><ClipboardList className="i" aria-hidden="true" />{rapport.nom}</span>
          )}
          {!rapport && rapportsLus && <Statut ton="warn">{isPt ? 'Nenhum relatório associado' : 'Aucun rapport associé'}</Statut>}
        </span>
        <ActionsPhoto ligne={ligne} gestes={gestes} />
      </figcaption>
    </figure>
  )
}

function EtiquetteRendezVous({ rendezVous: { nom, couleur } }: Readonly<{ rendezVous: RendezVousPhoto }>) {
  // Dans la feuille, cette étiquette est un bouton : ici elle n'ouvre rien, elle ne doit donc pas réagir au pointeur.
  const style: CSSProperties & { '--co': string } = { '--co': couleur, pointerEvents: 'none' }
  return <span className="ob-tag" style={style}><i /><span>{nom}</span></span>
}

function ActionsPhoto({ ligne, gestes: { associer, joindre, supprimer } }: Readonly<Pick<CartePhotoProps, 'ligne' | 'gestes'>>) {
  const isPt = useLocale() === 'pt'
  if (!associer && !joindre && !supprimer) return null
  // « RDV » : en toutes lettres, les trois boutons ne tiennent pas sur la ligne d'une carte étroite.
  const [rendezVous, rapport, supprimerPhoto] = isPt ? ['Marcação', 'Relatório', 'Eliminar a foto'] : ['RDV', 'Rapport', 'Supprimer la photo']
  const surLaPhoto = (action: string) => `${action}${isPt ? ':' : '\u00a0:'} ${ligne.titre}`
  return (
    // Carte très étroite : la corbeille passe dessous au lieu d'être coupée.
    <span className="fo-act" style={{ flexWrap: 'wrap' }}>
      {associer && (
        <button type="button" className="btn btn-sm" aria-label={surLaPhoto(rendezVous)} onClick={() => associer(ligne)}>
          <Link className="i" aria-hidden="true" />{rendezVous}
        </button>
      )}
      {joindre && (
        <button type="button" className="btn btn-sm" aria-label={surLaPhoto(rapport)} onClick={() => joindre(ligne)}>
          <ClipboardList className="i" aria-hidden="true" />{rapport}
        </button>
      )}
      {supprimer && (
        <button type="button" className="icon-btn sm tf-x" aria-label={surLaPhoto(supprimerPhoto)} title={isPt ? 'Eliminar' : 'Supprimer'} onClick={() => supprimer(ligne)}>
          <Trash2 className="i" aria-hidden="true" />
        </button>
      )}
    </span>
  )
}

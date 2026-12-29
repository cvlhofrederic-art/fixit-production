'use client'

import { useId, useRef, type ChangeEvent } from 'react'
import Image from 'next/image'
import { Camera, Eye, FileText, Image as IconeImage, Paperclip, RotateCw, Trash2, X } from 'lucide-react'
import type { PhotoChoisie, SaisieDeConta } from '@/hooks/dashboard/useSaisieConta'
import { MAX_FICHIERS_PAR_CONTA, type ContaEcran, type FichierContaEcran } from '@/lib/btp/contas'
import type { TextesContas } from '@/components/dashboard/btp/contas/textes'
import { COUPER } from '../commun/classes'
import { BoutonAction, Tuile } from '../commun/Etiquettes'
import { estPdf } from './textes'

/** Sans HEIC : iOS convertit alors la photo choisie en JPEG ; le serveur n'accepte que ces quatre types. */
const ACCEPTES = 'image/jpeg,image/png,image/webp,application/pdf'
/** Côté d'une vignette dans la feuille. */
const COTE = 72

interface JustificatifsProps {
  /** Absente : nouvelle dépense. */
  conta: ContaEcran | null
  saisie: SaisieDeConta
  voir: (conta: ContaEcran, fichier: FichierContaEcran) => void
  T: TextesContas
  isPt: boolean
}

/** Photos et PDF de la dépense : ceux qui sont déjà enregistrés, puis ceux qui attendent. */
export function JustificatifsDeLaSaisie({ conta, saisie, voir, T, isPt }: Readonly<JustificatifsProps>) {
  const id = useId()
  const { photos, fichiers, envoi, enPreparation } = saisie
  const images = photos.filter(({ apercu }) => apercu !== null)
  const documents = photos.filter(({ apercu }) => apercu === null)
  const retirer = ({ cle, fichier }: PhotoChoisie) => ({ 'aria-label': `${T.retirerPhoto} ${fichier.name}`, disabled: envoi, onClick: () => saisie.retirerPhoto(cle) })
  return (
    <div className="fld" role="group" aria-labelledby={id} aria-describedby={`${id}-aide`}>
      <span className="lbl" id={id}>{T.photos}</span>
      <BoutonsDeChoix saisie={saisie} T={T} />
      <small className="cap" id={`${id}-aide`}>{T.photosAide}</small>
      {images.length > 0 && (
        <div className="dm-ft">
          {images.map((photo) => (
            <span key={photo.cle}>
              <Image src={photo.apercu ?? ''} alt={photo.fichier.name} width={COTE} height={COTE} unoptimized />
              <button type="button" {...retirer(photo)}><X className="i" aria-hidden="true" /></button>
            </span>
          ))}
        </div>
      )}
      {(documents.length > 0 || fichiers.length > 0) && (
        <ul className="dc-l">
          {conta && fichiers.map((fichier) => (
            <li key={fichier.id}>
              <Tuile icone={estPdf(fichier.type) ? FileText : IconeImage} teinte="b" />
              <span className="c2"><b style={COUPER}>{fichier.nom}</b></span>
              <span className="oc-acts">
                <BoutonAction icone={Eye} libelle={T.voir} objet={fichier.nom} onClick={() => voir(conta, fichier)} />
                {conta.retirable && <BoutonAction icone={Trash2} danger libelle={T.retirerPhoto} objet={fichier.nom} disabled={envoi} onClick={() => { void saisie.retirerExistant(fichier) }} />}
              </span>
            </li>
          ))}
          {documents.map((photo) => (
            <li key={photo.cle}>
              <Tuile icone={FileText} teinte="b" />
              <span className="c2"><b style={COUPER}>{photo.fichier.name}</b><small>{isPt ? 'ainda não enviado' : 'pas encore envoyé'}</small></span>
              <BoutonAction icone={Trash2} danger libelle={T.retirerPhoto} objet={photo.fichier.name} {...retirer(photo)} />
            </li>
          ))}
        </ul>
      )}
      {conta && photos.length > 0 && !envoi && !enPreparation && <NonPartis nombre={photos.length} renvoyer={saisie.renvoyer} isPt={isPt} />}
      {conta?.rembourseLe && fichiers.length > 0 && <small className="cap">{T.justificatifsConserves}</small>}
      {/* L'envoi se voit sur le bouton de la fenêtre ; ici, il ne fait que s'entendre. */}
      <output className={enPreparation ? 'cap' : 'ax-sr'}>{(enPreparation && (isPt ? 'A preparar o comprovativo…' : 'Préparation du justificatif…')) || (envoi && T.enregistrement)}</output>
    </div>
  )
}

/** L'appareil photo, ou la galerie et les PDF. */
function BoutonsDeChoix({ saisie: { envoi, nombreFichiers, choisir }, T }: Readonly<Pick<JustificatifsProps, 'saisie' | 'T'>>) {
  const appareil = useRef<HTMLInputElement>(null)
  const galerie = useRef<HTMLInputElement>(null)
  const complet = envoi || nombreFichiers >= MAX_FICHIERS_PAR_CONTA
  const champ = {
    type: 'file', hidden: true, 'aria-hidden': true, tabIndex: -1,
    onChange: ({ target }: ChangeEvent<HTMLInputElement>) => {
      choisir(target.files)
      // Vidé : le même fichier, retiré puis choisi de nouveau, compte comme un choix.
      target.value = ''
    },
  } as const
  return (
    <div className="gps-l">
      <button type="button" className="btn" disabled={complet} onClick={() => appareil.current?.click()}><Camera className="i" aria-hidden="true" />{T.prendrePhoto}</button>
      <button type="button" className="btn" disabled={complet} onClick={() => galerie.current?.click()}><Paperclip className="i" aria-hidden="true" />{T.choisirFichier}</button>
      <input {...champ} ref={appareil} accept="image/*" capture="environment" />
      <input {...champ} ref={galerie} accept={ACCEPTES} multiple />
    </div>
  )
}

/** Justificatifs d'une dépense enregistrée que le serveur n'a pas pris : rien n'est perdu, ils se renvoient d'un geste. */
function NonPartis({ nombre, renvoyer, isPt }: Readonly<{ nombre: number; renvoyer: () => Promise<void>; isPt: boolean }>) {
  const phrases = isPt
    ? ['1 comprovativo não foi enviado.', `${nombre} comprovativos não foram enviados.`]
    : ["1 justificatif n'est pas parti.", `${nombre} justificatifs ne sont pas partis.`]
  return (
    <div className="gps-l">
      <small className="cap" role="alert">{phrases[nombre === 1 ? 0 : 1]}</small>
      <button type="button" className="btn btn-sm" onClick={() => { void renvoyer() }}><RotateCw className="i" aria-hidden="true" />{isPt ? 'Enviar de novo' : 'Renvoyer'}</button>
    </div>
  )
}

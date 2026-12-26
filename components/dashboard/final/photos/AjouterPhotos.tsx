'use client'

import { useRef } from 'react'
import { Plus } from 'lucide-react'
import { toast } from 'sonner'
import type { PhotosDuCompte } from '@/hooks/dashboard/usePhotosChantier'
import { useLocale } from '@/lib/i18n/context'
import { photosAjoutees, refusDesFichiers, sessionExpiree } from './messages'

interface AjouterPhotosProps extends Pick<PhotosDuCompte, 'envoyer' | 'envoi'> {
  /** Des photos sont ajoutées. */
  apres: () => void
}

/** Temps de lire quelques noms de fichiers et leur raison. */
const DUREE_DU_REFUS = 15_000

/** Bouton d'envoi, un fichier après l'autre : un refus n'arrête pas les suivants, et chacun est expliqué. */
export default function AjouterPhotos({ envoyer, envoi, apres }: Readonly<AjouterPhotosProps>) {
  const isPt = useLocale() === 'pt'
  const champ = useRef<HTMLInputElement>(null)

  const ajouter = async (choisis: FileList | null) => {
    const fichiers = Array.from(choisis ?? [])
    // Vidé tout de suite : le même fichier peut être choisi de nouveau.
    if (champ.current) champ.current.value = ''
    if (fichiers.length === 0) return
    const { issues, arret } = await envoyer(fichiers)
    if (arret === 'session') toast.error(sessionExpiree(isPt))
    else if (arret) toast.error(isPt ? 'Sem ligação: nenhuma foto foi enviada.' : "Connexion coupée : aucune photo n'est partie.")
    refusDesFichiers(issues, isPt).forEach((refus) => toast.error(refus, { duration: DUREE_DU_REFUS }))
    const ajoutees = issues.filter(({ issue }) => issue === 'ajoutée').length
    if (ajoutees === 0) return
    toast.success(photosAjoutees(ajoutees, isPt))
    apres()
  }

  const invite = isPt ? 'Adicionar fotos' : 'Ajouter des photos'
  const enCours = envoi && `${isPt ? 'A enviar…' : 'Envoi…'} ${envoi.faits}/${envoi.total}`
  return (
    <>
      <button type="button" className="btn btn-y" aria-busy={envoi !== null} onClick={() => { if (!envoi) champ.current?.click() }}>
        <Plus className="i" aria-hidden="true" />{enCours ?? invite}
      </button>
      <input type="file" accept="image/*" multiple hidden aria-label={invite} ref={champ} onChange={(e) => void ajouter(e.target.files)} />
    </>
  )
}

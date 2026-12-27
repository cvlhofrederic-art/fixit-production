'use client'

import { useRef, useState, type ChangeEvent, type ReactNode } from 'react'
import Image from 'next/image'
import { ImageIcon, Upload, type LucideIcon } from 'lucide-react'
import { useLocale } from '@/lib/i18n/context'
import { enregistrerLImage, messageImageEnregistree, refusDuFichier, type ImageDuProfil } from '@/lib/images/image-du-profil'
import type { Artisan } from '@/lib/types'
import { dire, enregistrementEnCours } from './messages'

export interface ImagesProps {
  artisan: Artisan
  initials: string
  modifiable: boolean
  /** Complète la fiche que garde la page avec ce qui vient d'être enregistré. */
  completer: (changements: Partial<Artisan>) => void
}

/** Photo de profil et logo, enregistrés dès qu'ils sont choisis. */
export default function Images({ artisan, initials, modifiable, completer }: Readonly<ImagesProps>) {
  const isPt = useLocale() === 'pt'
  const commun = { modifiable, isPt, completer }
  return (
    <div className="pf-up">
      <UneImage
        {...commun} image="profile_photo_url" adresse={artisan.profile_photo_url} cadre="pf-foto" absente={initials} icone={ImageIcon}
        titre={isPt ? 'Foto de perfil' : 'Photo de profil'} limite={isPt ? 'JPG ou PNG, 10 MB no máximo' : 'JPG ou PNG, 10 Mo maximum'} geste={isPt ? 'Alterar' : 'Modifier'}
      />
      <UneImage
        {...commun} image="logo_url" adresse={(artisan as { logo_url?: string | null }).logo_url} cadre="pf-logo" absente={<ImageIcon className="i" aria-hidden="true" />} icone={Upload}
        titre={isPt ? 'Logótipo (orçamentos e faturas)' : 'Logo (devis et factures)'} limite={isPt ? '2 MB no máximo' : '2 Mo maximum'} geste={isPt ? 'Importar' : 'Importer'}
      />
    </div>
  )
}

interface UneImageProps extends Pick<ImagesProps, 'modifiable' | 'completer'> {
  image: ImageDuProfil
  adresse?: string | null
  cadre: 'pf-foto' | 'pf-logo'
  /** Dans le cadre sans image : initiales, ou icône. */
  absente: ReactNode
  icone: LucideIcon
  titre: string
  limite: string
  geste: string
  isPt: boolean
}

/** Sans code, la route ne dit son refus qu'en français. */
function refusDeLImage(erreur: unknown, isPt: boolean): string {
  if (!(erreur instanceof Error) || (isPt && !erreur.cause)) return isPt ? 'Não foi possível guardar a imagem. Tente novamente dentro de alguns minutos.' : "L'image n'a pas pu être enregistrée. Réessayez dans quelques minutes."
  return erreur.message
}

function UneImage({ image, adresse, cadre, absente, icone: Icone, titre, limite, geste, modifiable, completer, isPt }: Readonly<UneImageProps>) {
  const choix = useRef<HTMLInputElement>(null)
  const [apercu, setApercu] = useState<string>()
  const [enCours, setEnCours] = useState(false)
  const [illisible, setIllisible] = useState<string>()
  const montree = apercu ?? adresse

  const recevoir = async (e: ChangeEvent<HTMLInputElement>) => {
    const fichier = e.target.files?.[0]
    // Vidé tout de suite : la même image peut être choisie de nouveau.
    e.target.value = ''
    if (!fichier) return
    const refus = refusDuFichier(fichier, image, isPt)
    if (refus) { dire({ type: 'error', text: refus }); return }
    setEnCours(true)
    try {
      const enregistree = await enregistrerLImage(fichier, image, { isPt, montrer: setApercu })
      if (enregistree) completer({ [image]: enregistree })
      dire({ type: 'success', text: messageImageEnregistree(image, isPt) })
    } catch (erreur) {
      console.error('[profil] image non enregistrée :', erreur)
      // L'image refusée ne reste pas à l'écran : les documents portent encore la précédente.
      setApercu(undefined)
      dire({ type: 'error', text: refusDeLImage(erreur, isPt) })
    } finally {
      setEnCours(false)
    }
  }

  return (
    <div className="pf-u">
      <span className={cadre}>
        {montree && illisible !== montree
          ? <Image src={montree} alt={titre} width={120} height={64} unoptimized onError={() => setIllisible(montree)} />
          : absente}
      </span>
      <div>
        <b>{titre}</b>
        {modifiable && (
          <>
            <small>{limite}</small>
            <button className="btn btn-sm" type="button" aria-label={`${geste} · ${titre}`} aria-disabled={enCours} aria-busy={enCours} onClick={() => { if (!enCours) choix.current?.click() }}>
              <Icone className="i" aria-hidden="true" />{enCours ? enregistrementEnCours(isPt) : geste}
            </button>
            <input type="file" accept="image/png,image/jpeg,image/webp" hidden aria-label={titre} ref={choix} onChange={(e) => { void recevoir(e) }} />
          </>
        )}
      </div>
    </div>
  )
}

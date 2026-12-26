'use client'

import { useState, type ReactNode } from 'react'
import Image from 'next/image'
import { Camera } from 'lucide-react'

interface ImageDePhoto {
  /** Classe du cadre : le jaune du design sans image, un fond neutre derrière elle. */
  cadre: 'g1' | 'com-cena'
  contenu: ReactNode
}

/** Photo d'un chantier et son cadre. Sans adresse, ou si l'image ne se charge pas : l'appareil photo du design. */
export function useImageDePhoto(url: string | undefined, titre: string): ImageDePhoto {
  const [illisible, setIllisible] = useState<string>()
  if (!url || illisible === url) return { cadre: 'g1', contenu: <Camera className="i" aria-hidden="true" /> }
  // La photo prend la forme du cadre, qui la recadre : une photo en hauteur ferait sinon grandir toute sa rangée.
  const image = <Image className="cena" src={url} alt={titre} width={800} height={600} style={{ aspectRatio: '4 / 3' }} unoptimized onError={() => setIllisible(url)} />
  return { cadre: 'com-cena', contenu: image }
}

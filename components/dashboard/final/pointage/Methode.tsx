import type { Methode } from '@/lib/btp/pointages-indicateurs'
import { Categorie } from '../commun/Etiquettes'
import { METHODES } from './lignes'

/** Comment les heures ont été pointées : par le téléphone, sur place, ou à la main. */
export function EtiquetteMethode({ methode, isPt }: Readonly<{ methode: Methode; isPt: boolean }>) {
  const { teinte, pt, fr } = METHODES[methode]
  return <Categorie teinte={teinte}>{isPt ? pt : fr}</Categorie>
}

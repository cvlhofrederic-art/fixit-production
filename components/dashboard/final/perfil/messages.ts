import { toast } from 'sonner'
import type { Annonce } from '@/hooks/dashboard/annonce'
import { messageEchec } from '@/lib/conditions-intervention-messages'
import { apostropheDroite } from '../commun/formats'

export const nomDeLEcran = (isPt: boolean): string => (isPt ? 'O meu perfil' : 'Mon profil')

/** Message d'un enregistrement. Ceux que partage l'ancien design commencent parfois par un symbole, que celui-ci n'emploie pas. */
export function dire({ type, text }: Annonce): void {
  toast[type](apostropheDroite(text.replace(/^\P{L}+/u, '')))
}

/** Un refus sans code n'a pas de texte dans la langue de l'écran : son statut choisit la phrase. */
export function dansSaLangue(annonce: Annonce, isPt: boolean): Annonce {
  const { type, text, statut } = annonce
  if (statut === undefined) return annonce
  if (type === 'error') return { type, text: messageEchec(statut, { error: text }, isPt) }
  return { type, text: isPt ? 'Guardado em parte: alguns campos ainda não estão disponíveis.' : 'Enregistré en partie : certains champs ne sont pas encore disponibles.' }
}

export const enregistrementEnCours = (isPt: boolean): string => (isPt ? 'A guardar…' : 'Enregistrement…')

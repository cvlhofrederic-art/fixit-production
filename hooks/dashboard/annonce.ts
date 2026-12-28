import { toast } from 'sonner'

/** Ce qu'un enregistrement a à dire : l'écran choisit où le montrer. */
export interface Annonce {
  type: 'success' | 'warning' | 'error'
  text: string
  /** Réponse du serveur sans code : `text` n'existe qu'en français ou en anglais. */
  statut?: number
}

export const annoncer = ({ type, text }: Annonce): void => { toast[type](text) }

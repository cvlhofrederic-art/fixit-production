'use client'

import { Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import type { BaseClients } from '@/hooks/dashboard/useClients'
import { useLocale } from '@/lib/i18n/context'
import { Fenetre } from '../commun/Fenetre'
import type { Attaches } from './historique'
import type { LigneClient } from './lignes'

interface SuppressionClientProps extends Pick<BaseClients, 'supprimer'> {
  client: LigneClient
  attaches: Attaches
  fermer: () => void
}

/** Ce que la confirmation ajoute quand ce compte ne lira pas tous les chantiers, devis et factures de la société. */
const RESERVES = {
  ferme: {
    pt: 'A sua conta não tem acesso a todas as obras, orçamentos e faturas: podem existir em nome deste cliente.',
    fr: "Votre compte n'a pas accès à tous les chantiers, devis et factures : il peut en exister au nom de ce client.",
  },
  incomplète: {
    pt: 'A lista de obras está incompleta: podem existir obras mais antigas em nome deste cliente.',
    fr: 'La liste des chantiers est incomplète : il peut exister des chantiers plus anciens au nom de ce client.',
  },
} as const

/** Fenêtre « Supprimer le client » : elle refuse tant qu'un chantier, un devis ou une facture porte son nom. */
export default function SuppressionClient({ client: { id, nom }, attaches, supprimer, fermer }: Readonly<SuppressionClientProps>) {
  const isPt = useLocale() === 'pt'
  const commun = { ecran: isPt ? 'Clientes' : 'Clients', titre: isPt ? 'Eliminar cliente' : 'Supprimer le client', icone: Trash2, couleur: 'r' as const, fermer }

  if (attaches === 'lié' || attaches === 'non lue') {
    const [pt, fr] = attaches === 'lié'
      ? [
        `${nom} tem obras, orçamentos ou faturas associados e não pode ser eliminado.`,
        `${nom} a des chantiers, devis ou factures associés et ne peut pas être supprimé.`,
      ]
      : [
        `As obras, os orçamentos e as faturas não estão todos carregados: não é possível saber se ${nom} pode ser eliminado. Tente novamente mais tarde.`,
        `Les chantiers, devis et factures ne sont pas tous chargés : impossible de savoir si ${nom} peut être supprimé. Réessayez plus tard.`,
      ]
    return <Fenetre {...commun} action={isPt ? 'Fechar' : 'Fermer'}><p>{isPt ? pt : fr}</p></Fenetre>
  }
  const valider = () => {
    supprimer(id)
    toast.success(isPt ? 'Cliente eliminado' : 'Client supprimé')
    fermer()
  }
  return (
    <Fenetre {...commun} action={isPt ? 'Eliminar' : 'Supprimer'} suppression avecAnnuler valider={valider}>
      <p>{isPt ? `Eliminar ${nom} da base de clientes?` : `Supprimer ${nom} de la base clients ?`}</p>
      {attaches !== 'libre' && <p className="cap">{RESERVES[attaches][isPt ? 'pt' : 'fr']}</p>}
    </Fenetre>
  )
}

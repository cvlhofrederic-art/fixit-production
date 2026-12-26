'use client'

import { Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { effetDeLaSuppression } from '@/lib/btp/documents-chantier'
import { useLocale } from '@/lib/i18n/context'
import { Fenetre } from '../commun/Fenetre'
import type { FenetreProps } from './FenetresDesChantiers'
import type { LigneChantier } from './lignes'

type SuppressionProps = Pick<FenetreProps, 'ecran' | 'fermer'> & { chantier: LigneChantier }

/** « Supprimer le chantier » : impossible dès qu'une facture le porte ; ses devis restent, sans chantier. */
export default function SuppressionChantier({ chantier: { id, numero, titre }, ecran: { documents, supprimer }, fermer }: Readonly<SuppressionProps>) {
  const isPt = useLocale() === 'pt'
  const lies = documents.documentsLies[id] ?? []
  const effet = effetDeLaSuppression(lies)
  const numeros = lies.filter(({ type }) => type === (effet ?? 'devis')).map((document) => document.numero).filter(Boolean)
  const nom = <b>{[numero, titre].filter(Boolean).join(' · ')}</b>
  const commun = { ecran: isPt ? 'Obras' : 'Chantiers', titre: isPt ? 'Eliminar obra' : 'Supprimer le chantier', icone: Trash2, couleur: 'r' as const, fermer }

  if (effet === 'facture') {
    const entreParentheses = numeros.length > 0 ? ` (${numeros.join(', ')})` : ''
    return (
      <Fenetre {...commun}>
        <p className="dlg-p">
          {isPt ? <>A obra {nom} já foi faturada{entreParentheses} e não pode ser eliminada.</> : <>Le chantier {nom} a déjà été facturé{entreParentheses} et ne peut pas être supprimé.</>}
        </p>
        <p className="cap">{isPt ? 'Pode passá-la a «Concluída» ou «Anulada».' : 'Vous pouvez le passer à « Terminé » ou « Annulé ».'}</p>
      </Fenetre>
    )
  }
  const valider = async () => {
    // Un refus du serveur est déjà expliqué par un message : la fenêtre reste.
    if (!await supprimer(id)) return
    toast.success(isPt ? 'Obra eliminada' : 'Chantier supprimé')
    fermer()
  }
  const devis = sortDesDevis(documents.lus.documents ? numeros : undefined, isPt)
  return (
    <Fenetre {...commun} action={isPt ? 'Eliminar' : 'Supprimer'} suppression valider={valider}>
      <p className="dlg-p">
        {isPt ? <>A obra {nom} será eliminada. Esta ação não pode ser anulada.</> : <>Le chantier {nom} sera supprimé. Cette action est irréversible.</>}
      </p>
      {devis && <p className="cap">{devis}</p>}
    </Fenetre>
  )
}

/** Ce que deviennent les devis du chantier ; sans leur liste, la règle seule. */
function sortDesDevis(numeros: readonly string[] | undefined, isPt: boolean): string | undefined {
  if (!numeros) {
    return isPt ? 'Os orçamentos associados a esta obra continuam em Orçamentos, sem obra.' : 'Les devis liés à ce chantier restent dans Devis, sans chantier.'
  }
  if (numeros.length === 0) return undefined
  const liste = numeros.join(', ')
  if (numeros.length === 1) {
    return isPt
      ? `O orçamento ${liste} ligado a esta obra fica desassociado: continua em Orçamentos, sem obra.`
      : `Le devis ${liste} lié à ce chantier est dissocié : il reste dans Devis, sans chantier.`
  }
  return isPt
    ? `Os orçamentos ${liste} ligados a esta obra ficam desassociados: continuam em Orçamentos, sem obra.`
    : `Les devis ${liste} liés à ce chantier sont dissociés : ils restent dans Devis, sans chantier.`
}

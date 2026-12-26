'use client'

import { useId } from 'react'
import { Copy } from 'lucide-react'
import { toast } from 'sonner'
import { messageAutoActive, messageErreurPointage } from '@/components/dashboard/btp/pointage/textes'
import { useReglageAuto } from '@/components/dashboard/btp/pointage/useAffectations'
import type { EnvoyerPointage } from '@/components/dashboard/btp/pointage/useContextePointage'
import type { PaysObra } from '@/lib/btp/jours-feries'
import { classes } from '../commun/classes'
import { phrase } from './lignes'

interface ReglageAutoProps {
  actif: boolean
  /** Faux tant que la base n'a pas ce réglage : l'interrupteur attend. */
  disponible: boolean
  /** Pays de la société : obligations de l'employeur. */
  pays: PaysObra
  lien: string
  envoyer: EnvoyerPointage
  onModifie: () => Promise<void>
  isPt: boolean
}

/** Pointage automatique de la société : l'interrupteur, ce que l'employeur doit faire avant, et le lien des salariés. */
export default function ReglageAuto({ actif, disponible, pays, lien, envoyer, onModifie, isPt }: Readonly<ReglageAutoProps>) {
  const id = useId()
  const { confirme, setConfirme, occupe, basculer, enPoche, rappel } = useReglageAuto({ isPt, pays, envoyer, onModifie })
  const pasEncore = isPt ? 'Por agora, os colaboradores só registam o ponto manualmente.' : "Pour l'instant, les collaborateurs ne pointent qu'à la main."
  const etat = actif ? phrase(messageAutoActive(isPt, enPoche)) : pasEncore
  // Une fois activé, les formalités ne sont plus écrites au-dessus de la case.
  const accomplies = isPt ? 'Informei os meus trabalhadores e cumpri as formalidades.' : "J'ai informé mes salariés et accompli les formalités."
  return (
    <article className="card at-leg">
      <div className="at-sw">
        <button
          type="button" className={classes('sw', actif && 'on')} role="switch" aria-checked={actif} aria-labelledby={`${id}-nom`} aria-describedby={`${id}-etat`}
          disabled={!disponible || occupe || (!actif && !confirme)} onClick={() => { void basculer(!actif) }}
        >
          <i />
        </button>
        <div>
          <b id={`${id}-nom`}>{isPt ? 'Ativar para a minha empresa' : 'Activer pour mon entreprise'}</b>
          <span className="cap" id={`${id}-etat`}>{disponible ? etat : messageErreurPointage('migration_requise', isPt)}</span>
        </div>
      </div>
      {disponible && !actif && (
        <div>
          <b>{phrase(rappel.titre)}</b>
          {rappel.points.map((point) => <p className="cap" key={point}>{phrase(point)}</p>)}
        </div>
      )}
      {disponible && (
        <label className="ob-chk at-conf">
          <input type="checkbox" checked={actif || confirme} disabled={actif} onChange={(e) => setConfirme(e.target.checked)} />
          <span>{actif ? accomplies : phrase(rappel.confirmation)}</span>
        </label>
      )}
      <LienDesSalaries lien={lien} isPt={isPt} />
    </article>
  )
}

function LienDesSalaries({ lien, isPt }: Readonly<{ lien: string; isPt: boolean }>) {
  const id = useId()
  const copier = async () => {
    try {
      await navigator.clipboard.writeText(lien)
      toast.success(isPt ? 'Ligação copiada' : 'Lien copié')
    } catch (erreur) {
      console.warn('[pointage] copie impossible :', erreur)
      toast.error(isPt ? 'Não foi possível copiar: selecione a ligação e copie-a.' : "La copie n'a pas marché : sélectionnez le lien et copiez-le.")
    }
  }
  return (
    <div className="fld">
      <label htmlFor={id}>{isPt ? 'Ligação a enviar aos colaboradores para registarem o ponto' : 'Lien à envoyer aux collaborateurs pour pointer'}</label>
      <div className="at-link">
        <input id={id} type="text" readOnly value={lien} aria-describedby={`${id}-aide`} onFocus={(e) => e.target.select()} />
        <button type="button" className="btn" aria-label={isPt ? 'Copiar a ligação' : 'Copier le lien'} onClick={() => { void copier() }}><Copy className="i" aria-hidden="true" />{isPt ? 'Copiar' : 'Copier'}</button>
      </div>
      <small className="cap" id={`${id}-aide`}>
        {isPt
          ? 'Cada colaborador entra com a sua própria conta (Contas de utilizadores), com o mesmo e-mail da sua ficha em Equipas.'
          : 'Chacun se connecte avec son propre compte (Comptes utilisateurs), avec la même adresse e-mail que sur sa fiche Équipes.'}
      </small>
    </div>
  )
}

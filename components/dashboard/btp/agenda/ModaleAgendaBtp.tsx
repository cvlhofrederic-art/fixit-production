'use client'

/**
 * Fenêtre de création, de modification ou de retrait d'un agenda de la société BTP (29/11/2026) : nom et couleur.
 * Un agenda retiré n'est plus montré ; ses événements restent en base (export de la société).
 */

import { useState } from 'react'
import { COULEURS_AGENDA } from '@/lib/btp/agenda-regles'

interface ModaleAgendaBtpProps {
  isPt: boolean
  initial: { id: string | null; nom: string; couleur: string }
  enCours: boolean
  onEnregistrer: (a: { nom: string; couleur: string }) => void
  onRetirer: (() => void) | null
  onFermer: () => void
}

export default function ModaleAgendaBtp({ isPt, initial, enCours, onEnregistrer, onRetirer, onFermer }: ModaleAgendaBtpProps) {
  const [nom, setNom] = useState(initial.nom)
  const [couleur, setCouleur] = useState(initial.couleur)
  const modification = initial.id !== null
  return (
    <div className="v5-modal-ov show" onClick={ev => { if (ev.target === ev.currentTarget) onFermer() }}
      onKeyDown={ev => { if (ev.key === 'Escape') onFermer() }}>
      <div className="v5-modal" role="dialog" aria-modal="true" aria-label="Agenda" style={{ width: 420 }}>
        <div className="v5-modal-h">
          <span className="v5-modal-t">{modification ? (isPt ? 'Modificar a agenda' : 'Modifier l’agenda') : (isPt ? 'Nova agenda' : 'Nouvel agenda')}</span>
          <button type="button" onClick={onFermer} className="v5-modal-x" aria-label={isPt ? 'Fechar' : 'Fermer'}>&times;</button>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12, padding: '16px 20px' }}>
          <div className="v5-fg">
            <label className="v5-fl" htmlFor="agenda-nom">{isPt ? 'Nome *' : 'Nom *'}</label>
            <input id="agenda-nom" className="v5-fi" value={nom} maxLength={60} onChange={e => setNom(e.target.value)}
              placeholder={isPt ? 'Ex.: Agenda do gerente, Comercial, Obras' : 'Ex. : Agenda du gérant, Commercial, Chantiers'} />
          </div>
          <div className="v5-fg">
            <span className="v5-fl">{isPt ? 'Cor' : 'Couleur'}</span>
            <div role="radiogroup" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {COULEURS_AGENDA.map(c => (
                <button key={c} type="button" role="radio" aria-checked={couleur === c} aria-label={c} onClick={() => setCouleur(c)}
                  style={{ width: 28, height: 28, borderRadius: '50%', background: c, cursor: 'pointer',
                    border: couleur === c ? '3px solid #1a1a1a' : '2px solid #fff', boxShadow: '0 0 0 1px var(--tv-border, #E0E0E0)' }} />
              ))}
            </div>
          </div>
        </div>
        <div className="v5-btn-g" style={{ padding: '16px 20px', borderTop: '1px solid #E5E7EB', display: 'flex', gap: 8 }}>
          <button type="button" className="v5-btn v5-btn-p" style={{ flex: 1, opacity: nom.trim() === '' || enCours ? 0.5 : 1 }}
            disabled={nom.trim() === '' || enCours} onClick={() => onEnregistrer({ nom: nom.trim(), couleur })}>
            {modification ? (isPt ? 'Guardar' : 'Enregistrer') : (isPt ? 'Criar' : 'Créer')}
          </button>
          {onRetirer && (
            <button type="button" className="v5-btn" style={{ color: 'var(--tv-red, #DC2626)' }} disabled={enCours} onClick={onRetirer}>
              {isPt ? 'Retirar' : 'Retirer'}
            </button>
          )}
          <button type="button" className="v5-btn" onClick={onFermer}>{isPt ? 'Cancelar' : 'Annuler'}</button>
        </div>
      </div>
    </div>
  )
}

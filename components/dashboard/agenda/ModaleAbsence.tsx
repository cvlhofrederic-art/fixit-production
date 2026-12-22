'use client'

/**
 * Fenêtre « Ajouter une absence » de l'agenda, sortie telle quelle de CalendarSection (29/11/2026) pour servir aussi
 * à l'agenda de la société BTP (components/dashboard/btp/agenda/AgendaBtpSection.tsx). Aucun changement d'affichage.
 */

import type { ThemeVars } from '../useThemeVars'

export interface AbsenceForm {
  start_date: string
  end_date: string
  reason: string
  label: string
}

interface ModaleAbsenceProps {
  isV5: boolean
  isPt: boolean
  tv: ThemeVars
  newAbsence: AbsenceForm
  setNewAbsence: (v: AbsenceForm) => void
  onClose: () => void
  createAbsence: () => void
}

export default function ModaleAbsence({ isV5, isPt, tv, newAbsence, setNewAbsence, onClose, createAbsence }: ModaleAbsenceProps) {
  return (
    <div className={isV5 ? 'v5-modal-ov show' : 'v22-modal-overlay'} onClick={(e) => { if (e.target === e.currentTarget) onClose() }}
      onKeyDown={(e) => { if (e.key === 'Escape') onClose() }}>
      <div className={isV5 ? 'v5-modal' : 'v22-modal'} style={{ width: 440 }}>
        <div className={isV5 ? 'v5-modal-h' : 'v22-modal-head'}>
          <span className={isV5 ? 'v5-modal-t' : ''} style={!isV5 ? { fontWeight: 600, fontSize: 14 } : undefined}>{isPt ? 'Adicionar ausência' : 'Ajouter une absence'}</span>
          <button onClick={onClose} className={isV5 ? 'v5-modal-x' : 'v22-btn v22-btn-sm'}>&times;</button>
        </div>
        <div className={isV5 ? '' : 'v22-modal-body'} style={{ display: 'flex', flexDirection: 'column', gap: 12, ...(isV5 ? { padding: '16px 20px' } : {}) }}>
          <div className={isV5 ? 'v5-fg' : 'v22-form-group'}>
            <label className={isV5 ? 'v5-fl' : 'v22-form-label'}>{isPt ? 'Motivo' : 'Motif'}</label>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6 }}>
              {['Conge', 'Maladie', 'Formation', 'Personnel', 'Ferie', 'Autre'].map(reason => (
                <button key={reason} onClick={() => setNewAbsence({...newAbsence, reason})}
                  className={isV5 ? 'v5-btn v5-btn-sm' : 'v22-btn v22-btn-sm'}
                  style={newAbsence.reason === reason ? { border: `2px solid ${tv.red}`, background: tv.redBg, color: tv.red, fontWeight: 600 } : {}}>
                  {isPt
                    ? (reason === 'Conge' ? 'Férias' : reason === 'Maladie' ? 'Doença' : reason === 'Formation' ? 'Formação' : reason === 'Personnel' ? 'Pessoal' : reason === 'Ferie' ? 'Feriado' : 'Outro')
                    : (reason === 'Conge' ? 'Congé' : reason === 'Maladie' ? 'Maladie' : reason === 'Formation' ? 'Formation' : reason === 'Personnel' ? 'Personnel' : reason === 'Ferie' ? 'Férié' : 'Autre')}
                </button>
              ))}
            </div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <div className={isV5 ? 'v5-fg' : 'v22-form-group'}>
              <label className={isV5 ? 'v5-fl' : 'v22-form-label'}>{isPt ? 'De *' : 'Du *'}</label>
              <input type="date" value={newAbsence.start_date} onChange={(e) => setNewAbsence({...newAbsence, start_date: e.target.value, end_date: newAbsence.end_date || e.target.value})} className={isV5 ? 'v5-fi' : 'v22-form-input'} />
            </div>
            <div className={isV5 ? 'v5-fg' : 'v22-form-group'}>
              <label className={isV5 ? 'v5-fl' : 'v22-form-label'}>{isPt ? 'Até *' : 'Au *'}</label>
              <input type="date" value={newAbsence.end_date} onChange={(e) => setNewAbsence({...newAbsence, end_date: e.target.value})} min={newAbsence.start_date} className={isV5 ? 'v5-fi' : 'v22-form-input'} />
            </div>
          </div>
          {newAbsence.start_date && newAbsence.end_date && (
            <div className="encadre-doux" style={{ fontSize: 12, color: tv.textMuted, background: tv.bg, padding: 10, borderRadius: 4, textAlign: 'center' }}>
              {(() => {
                const start = new Date(newAbsence.start_date)
                const end = new Date(newAbsence.end_date)
                const daysCount = Math.round((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24)) + 1
                return isPt
                  ? `${daysCount} dia${daysCount > 1 ? 's' : ''} de ausência`
                  : `${daysCount} jour${daysCount > 1 ? 's' : ''} d'absence`
              })()}
            </div>
          )}
          <div className={isV5 ? 'v5-fg' : 'v22-form-group'}>
            <label className={isV5 ? 'v5-fl' : 'v22-form-label'}>{isPt ? 'Descrição' : 'Libellé'} <span style={{ color: tv.textMuted }}>({isPt ? 'opcional' : 'optionnel'})</span></label>
            <input type="text" value={newAbsence.label} onChange={(e) => setNewAbsence({...newAbsence, label: e.target.value})} placeholder={isPt ? 'Ex: Férias de verão, consulta médica...' : 'Ex: Vacances d\'été, RDV médical...'} className={isV5 ? 'v5-fi' : 'v22-form-input'} />
          </div>
        </div>
        <div className={isV5 ? 'v5-btn-g' : 'v22-modal-foot'} style={isV5 ? { padding: '16px 20px', borderTop: '1px solid #E5E7EB', display: 'flex', gap: 8 } : undefined}>
          <button onClick={createAbsence} disabled={!newAbsence.start_date || !newAbsence.end_date}
            className={isV5 ? 'v5-btn v5-btn-p' : 'v22-btn'} style={{ flex: 1, ...(isV5 ? {} : { background: tv.red, color: '#fff' }), opacity: (!newAbsence.start_date || !newAbsence.end_date) ? 0.4 : 1, cursor: (!newAbsence.start_date || !newAbsence.end_date) ? 'not-allowed' : 'pointer' }}>
            {isPt ? 'Bloquear estas datas' : 'Bloquer ces dates'}
          </button>
          <button onClick={onClose} className={isV5 ? 'v5-btn' : 'v22-btn'}>
            {isPt ? 'Cancelar' : 'Annuler'}
          </button>
        </div>
      </div>
    </div>
  )
}

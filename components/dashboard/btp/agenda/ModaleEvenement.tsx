'use client'

/**
 * Fenêtre de création et de modification d'un événement de l'agenda BTP (29/11/2026) : réunion, rendez-vous sur
 * place, rendez-vous téléphonique ou autre, dans l'agenda choisi, avec son rappel. Le type choisi adapte les champs :
 * le numéro à appeler pour un rendez-vous téléphonique, le lieu pour les autres.
 */

import { useState } from 'react'
import {
  OPTIONS_RAPPEL,
  RAPPEL_PAR_DEFAUT,
  TYPES_EVENEMENT,
  iconeType,
  libelleRappel,
  libelleType,
  type AgendaEcran,
  type JalonChantier,
  type TypeEvenement,
} from '@/lib/btp/agenda-regles'
import type { EvenementAEnvoyer } from '@/lib/btp/agenda-client'

interface ModaleEvenementProps {
  isPt: boolean
  initial: EvenementAEnvoyer
  modification: boolean
  agendas: readonly AgendaEcran[]
  chantiers: readonly JalonChantier[]
  enCours: boolean
  onEnregistrer: (e: EvenementAEnvoyer) => void
  onFermer: () => void
}

export function evenementVide(date: string, heure: string | null, agendaId: string | null): EvenementAEnvoyer {
  return {
    agendaId, type: 'rdv_physique', titre: '', date, journeeEntiere: false,
    heureDebut: heure ?? '09:00', heureFin: null, interlocuteur: null, telephone: null, adresse: null,
    chantierId: null, notes: null, rappelMinutes: RAPPEL_PAR_DEFAUT.rdv_physique, statut: 'prevu',
  }
}

const vide = (v: string) => (v.trim() === '' ? null : v)

export default function ModaleEvenement({ isPt, initial, modification, agendas, chantiers, enCours, onEnregistrer, onFermer }: ModaleEvenementProps) {
  const [e, setE] = useState<EvenementAEnvoyer>(initial)
  // Rappel laissé tel que proposé : il suit le type choisi ; changé à la main : il ne bouge plus.
  const [rappelTouche, setRappelTouche] = useState(modification)
  const maj = (champs: Partial<EvenementAEnvoyer>) => setE(prev => ({ ...prev, ...champs }))

  const choisirType = (type: TypeEvenement) => {
    maj({ type, ...(rappelTouche ? {} : { rappelMinutes: RAPPEL_PAR_DEFAUT[type] }) })
  }

  const heuresIncoherentes = !e.journeeEntiere && !!e.heureDebut && !!e.heureFin && e.heureFin <= e.heureDebut
  const incomplet = e.titre.trim() === '' || !e.date || (!e.journeeEntiere && !e.heureDebut) || heuresIncoherentes
  const chantiersOuverts = chantiers.filter(c => c.statut !== 'Annulé' && (c.statut !== 'Terminé' || c.chantierId === e.chantierId))

  return (
    <div className="v5-modal-ov show" onClick={ev => { if (ev.target === ev.currentTarget) onFermer() }}
      onKeyDown={ev => { if (ev.key === 'Escape') onFermer() }}>
      <div className="v5-modal" role="dialog" aria-modal="true" aria-label={modification ? (isPt ? 'Modificar' : 'Modifier') : (isPt ? 'Novo evento' : 'Nouvel événement')}
        style={{ width: 560, maxHeight: '92vh', overflowY: 'auto' }}>
        <div className="v5-modal-h">
          <span className="v5-modal-t">{modification ? (isPt ? 'Modificar o evento' : 'Modifier l’événement') : (isPt ? 'Novo evento' : 'Nouvel événement')}</span>
          <button type="button" onClick={onFermer} className="v5-modal-x" aria-label={isPt ? 'Fechar' : 'Fermer'}>&times;</button>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12, padding: '16px 20px' }}>
          <div className="v5-fg">
            <span className="v5-fl">{isPt ? 'Tipo' : 'Type'}</span>
            <div role="radiogroup" style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6 }}>
              {TYPES_EVENEMENT.map(type => (
                <button key={type} type="button" role="radio" aria-checked={e.type === type} onClick={() => choisirType(type)}
                  className="v5-btn v5-btn-sm"
                  style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2, padding: '8px 4px', height: 'auto', whiteSpace: 'normal', lineHeight: 1.2,
                    ...(e.type === type ? { border: '2px solid var(--tv-primary, #F57C00)', background: 'var(--tv-primary-bg, #FFF3E0)', fontWeight: 700 } : {}) }}>
                  <span aria-hidden="true" style={{ fontSize: 18 }}>{iconeType(type)}</span>
                  <span style={{ fontSize: 11 }}>{libelleType(type, isPt)}</span>
                </button>
              ))}
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: agendas.length > 1 ? '1fr 1fr' : '1fr', gap: 10 }}>
            <div className="v5-fg">
              <label className="v5-fl" htmlFor="evt-titre">{isPt ? 'Título *' : 'Titre *'}</label>
              <input id="evt-titre" className="v5-fi" value={e.titre} maxLength={120} onChange={ev => maj({ titre: ev.target.value })}
                placeholder={e.type === 'rdv_telephone' ? (isPt ? 'Ex.: Ligar ao cliente pelo orçamento' : 'Ex. : Appeler le client pour le devis') : e.type === 'reunion' ? (isPt ? 'Ex.: Reunião de obra' : 'Ex. : Réunion de chantier') : (isPt ? 'Ex.: Visita técnica' : 'Ex. : Visite technique')} />
            </div>
            {agendas.length > 1 && (
              <div className="v5-fg">
                <label className="v5-fl" htmlFor="evt-agenda">Agenda</label>
                <select id="evt-agenda" className="v5-fi" value={e.agendaId ?? ''} onChange={ev => maj({ agendaId: ev.target.value || null })}>
                  {agendas.map(a => <option key={a.id} value={a.id}>{a.nom}</option>)}
                </select>
              </div>
            )}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1.3fr 1fr 1fr', gap: 10, alignItems: 'end' }}>
            <div className="v5-fg">
              <label className="v5-fl" htmlFor="evt-date">{isPt ? 'Data *' : 'Date *'}</label>
              <input id="evt-date" type="date" className="v5-fi" value={e.date} onChange={ev => maj({ date: ev.target.value })} />
            </div>
            {!e.journeeEntiere && (
              <>
                <div className="v5-fg">
                  <label className="v5-fl" htmlFor="evt-debut">{isPt ? 'Início *' : 'Début *'}</label>
                  <input id="evt-debut" type="time" className="v5-fi" value={e.heureDebut ?? ''} onChange={ev => maj({ heureDebut: ev.target.value || null })} />
                </div>
                <div className="v5-fg">
                  <label className="v5-fl" htmlFor="evt-fin">{isPt ? 'Fim' : 'Fin'}</label>
                  <input id="evt-fin" type="time" className="v5-fi" value={e.heureFin ?? ''} onChange={ev => maj({ heureFin: ev.target.value || null })} />
                </div>
              </>
            )}
          </div>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12 }}>
            <input type="checkbox" checked={e.journeeEntiere} onChange={ev => maj({ journeeEntiere: ev.target.checked })} />
            {isPt ? 'Dia todo' : 'Toute la journée'}
          </label>
          {heuresIncoherentes && <div role="alert" style={{ fontSize: 12, color: '#DC2626' }}>{isPt ? 'A hora de fim deve ser depois do início.' : 'L’heure de fin doit être après le début.'}</div>}

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <div className="v5-fg">
              <label className="v5-fl" htmlFor="evt-avec">{isPt ? 'Com quem' : 'Avec qui'}</label>
              <input id="evt-avec" className="v5-fi" value={e.interlocuteur ?? ''} maxLength={120} onChange={ev => maj({ interlocuteur: vide(ev.target.value) })}
                placeholder={isPt ? 'Cliente, fornecedor, arquiteto…' : 'Client, fournisseur, architecte…'} />
            </div>
            <div className="v5-fg">
              <label className="v5-fl" htmlFor="evt-tel">{e.type === 'rdv_telephone' ? (isPt ? 'Número a ligar' : 'Numéro à appeler') : (isPt ? 'Telefone' : 'Téléphone')}</label>
              <input id="evt-tel" type="tel" className="v5-fi" value={e.telephone ?? ''} maxLength={40} onChange={ev => maj({ telephone: vide(ev.target.value) })}
                placeholder={isPt ? '912 345 678' : '06 12 34 56 78'} />
            </div>
          </div>

          {e.type !== 'rdv_telephone' && (
            <div className="v5-fg">
              <label className="v5-fl" htmlFor="evt-lieu">{isPt ? 'Local' : 'Lieu'}</label>
              <input id="evt-lieu" className="v5-fi" value={e.adresse ?? ''} maxLength={300} onChange={ev => maj({ adresse: vide(ev.target.value) })}
                placeholder={isPt ? 'Morada, escritório, obra…' : 'Adresse, bureau, chantier…'} />
            </div>
          )}

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <div className="v5-fg">
              <label className="v5-fl" htmlFor="evt-chantier">{isPt ? 'Obra relacionada' : 'Chantier concerné'}</label>
              <select id="evt-chantier" className="v5-fi" value={e.chantierId ?? ''} onChange={ev => {
                const id = ev.target.value || null
                const c = id ? chantiers.find(x => x.chantierId === id) : null
                // Lieu du chantier proposé s'il n'y en a pas encore (rendez-vous sur place, réunion de chantier).
                maj({ chantierId: id, ...(c?.adresse && !e.adresse && e.type !== 'rdv_telephone' ? { adresse: c.adresse } : {}) })
              }}>
                <option value="">{isPt ? 'Nenhuma' : 'Aucun'}</option>
                {chantiersOuverts.map(c => <option key={c.chantierId} value={c.chantierId}>{c.titre}{c.client ? ` · ${c.client}` : ''}</option>)}
              </select>
            </div>
            <div className="v5-fg">
              <label className="v5-fl" htmlFor="evt-rappel">{isPt ? 'Lembrete' : 'Rappel'}</label>
              <select id="evt-rappel" className="v5-fi" value={e.rappelMinutes === null ? '' : String(e.rappelMinutes)}
                onChange={ev => { setRappelTouche(true); maj({ rappelMinutes: ev.target.value === '' ? null : Number(ev.target.value) }) }}>
                {OPTIONS_RAPPEL.map(m => <option key={String(m)} value={m === null ? '' : String(m)}>{libelleRappel(m, isPt)}</option>)}
                {e.rappelMinutes !== null && !OPTIONS_RAPPEL.includes(e.rappelMinutes) && <option value={String(e.rappelMinutes)}>{libelleRappel(e.rappelMinutes, isPt)}</option>}
              </select>
            </div>
          </div>

          <div className="v5-fg">
            <label className="v5-fl" htmlFor="evt-notes">{isPt ? 'Notas' : 'Notes'}</label>
            <textarea id="evt-notes" className="v5-fi" rows={3} maxLength={1000} value={e.notes ?? ''} onChange={ev => maj({ notes: vide(ev.target.value) })}
              placeholder={isPt ? 'Assunto, documentos a levar, código de acesso…' : 'Objet, documents à apporter, code d’accès…'} style={{ resize: 'vertical' }} />
          </div>
        </div>
        <div className="v5-btn-g" style={{ padding: '16px 20px', borderTop: '1px solid #E5E7EB', display: 'flex', gap: 8 }}>
          <button type="button" className="v5-btn v5-btn-p" style={{ flex: 1, opacity: incomplet || enCours ? 0.5 : 1 }} disabled={incomplet || enCours}
            onClick={() => onEnregistrer({ ...e, titre: e.titre.trim() })}>
            {enCours ? (isPt ? 'A guardar…' : 'Enregistrement…') : modification ? (isPt ? 'Guardar' : 'Enregistrer') : (isPt ? 'Criar' : 'Créer')}
          </button>
          <button type="button" className="v5-btn" onClick={onFermer}>{isPt ? 'Cancelar' : 'Annuler'}</button>
        </div>
      </div>
    </div>
  )
}

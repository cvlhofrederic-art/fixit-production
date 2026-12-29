'use client'

import { toast } from 'sonner'
import {
  LIBELLES_CATEGORIE_CONTA,
  aRembourser,
  contasParJour,
  nomDuJour,
  type ContaEcran,
} from '@/lib/btp/contas'
import type { Country } from '@/lib/config/companyTypes'
import { ouvrirFichier } from './api-contas'
import { textesContas, messageContas } from './textes'

// Contas d'un mois, regroupées par jour (le plus récent d'abord), avec le total de chaque jour. Chaque conta : catégorie,
// valeur, fournisseur, obra, employé (gestion), qui a payé, remboursement, justificatifs à ouvrir, actions permises.

export const euros = (n: number, isPt: boolean) => n.toLocaleString(isPt ? 'pt-PT' : 'fr-FR', { style: 'currency', currency: 'EUR' })

const dateCourte = (date: string, isPt: boolean) => {
  const [a, m, j] = date.split('-').map(Number)
  return new Date(Date.UTC(a, m - 1, j, 12)).toLocaleDateString(isPt ? 'pt-PT' : 'fr-FR', { day: 'numeric', month: 'short', timeZone: 'UTC' })
}

interface Props {
  contas: readonly ContaEcran[]
  isPt: boolean
  /** Pays de la fiche de la société (NIF ou facture à son nom) ; absent : celui de la langue. */
  pays?: Country
  gestion: boolean
  onModifier: (conta: ContaEcran) => void
  onSupprimer: (conta: ContaEcran) => void
  onRembourser: (conta: ContaEcran, rembourse: boolean) => void
}

function CarteConta({ conta, isPt, pays, gestion, onModifier, onSupprimer, onRembourser }: Readonly<Omit<Props, 'contas'> & { conta: ContaEcran }>) {
  const T = textesContas(isPt, pays)
  const libelle = LIBELLES_CATEGORIE_CONTA[conta.categorie]
  const details = [conta.fournisseur, conta.chantierTitre ? `🏗️ ${conta.chantierTitre}` : null].filter(Boolean).join(' · ')
  return (
    <li style={{ display: 'flex', gap: 12, alignItems: 'flex-start', padding: '10px 0', borderTop: '1px solid #F0F0F0' }}>
      <span aria-hidden="true" style={{ fontSize: 22, lineHeight: '28px', width: 28, textAlign: 'center', flexShrink: 0 }}>{libelle.icone}</span>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
          <span style={{ fontWeight: 600, fontSize: 13 }}>{libelle[isPt ? 'pt' : 'fr']}</span>
          <span style={{ fontWeight: 700, fontSize: 14, whiteSpace: 'nowrap' }}>{euros(conta.valeur, isPt)}</span>
        </div>
        {details && <div style={{ fontSize: 12, color: '#555', overflowWrap: 'anywhere' }}>{details}</div>}
        {conta.description && <div style={{ fontSize: 12, color: 'var(--tv-text-secondary, #777)', fontStyle: 'italic', overflowWrap: 'anywhere' }}>{conta.description}</div>}
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', marginTop: 4, fontSize: 11 }}>
          {gestion && <span className="v5-badge v5-badge-gray">👤 {conta.nomEmploye}</span>}
          {!gestion && !conta.propre && <span className="v5-badge v5-badge-gray">{isPt ? 'Registada pelo escritório' : 'Enregistrée par le bureau'}</span>}
          {conta.payePar === 'employe' && (conta.rembourseLe
            ? <span className="v5-badge v5-badge-green">{T.rembourseLe(dateCourte(conta.rembourseLe, isPt))}</span>
            : <span className="v5-badge v5-badge-orange">{T.aRembourser}</span>)}
          {!conta.nifEmpresa && <span className="v5-badge v5-badge-orange">{T.sansNif}</span>}
          {conta.fichiers.length === 0
            ? <span className="v5-badge v5-badge-red">{T.sansJustificatif}</span>
            : conta.fichiers.map((f, i) => (
              <button key={f.id} type="button" className="v5-btn v5-btn-sm" aria-label={`${T.voir} ${f.nom}`}
                onClick={() => { void ouvrirFichier(conta.id, f.id).then(r => { if (!r.ok) toast.error(messageContas(r.code, isPt)) }) }}>
                {f.type === 'application/pdf' ? '📄' : '📷'} {conta.fichiers.length > 1 ? i + 1 : T.voir}
              </button>
            ))}
        </div>
        {(conta.modifiable || (gestion && conta.payePar === 'employe')) && (
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 6 }}>
            {gestion && aRembourser(conta) && (
              <button type="button" className="v5-btn v5-btn-sm v5-btn-p" onClick={() => onRembourser(conta, true)}>✓ {T.marquerRembourse}</button>
            )}
            {gestion && conta.rembourseLe && (
              <button type="button" className="v5-btn v5-btn-sm" onClick={() => onRembourser(conta, false)}>{T.annulerRemboursement}</button>
            )}
            {conta.modifiable && <button type="button" className="v5-btn v5-btn-sm" onClick={() => onModifier(conta)}>✏️ {T.modifier}</button>}
            {/* Jamais une conta remboursée (pas même la gestion : annuler d'abord le remboursement). */}
            {conta.retirable && <button type="button" className="v5-btn v5-btn-sm" style={{ color: 'var(--tv-red, #DC2626)' }} onClick={() => onSupprimer(conta)}>{T.supprimer}</button>}
          </div>
        )}
      </div>
    </li>
  )
}

export function ListeContas({ contas, isPt, ...actions }: Readonly<Props>) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {contasParJour(contas).map(jour => (
        <section key={jour.date} className="v5-card" aria-label={nomDuJour(jour.date, isPt)} style={{ padding: '10px 14px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 12, fontWeight: 600, color: '#444', textTransform: 'capitalize', paddingBottom: 4 }}>
            <span>{nomDuJour(jour.date, isPt)}</span>
            <span>{euros(jour.total, isPt)}</span>
          </div>
          <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
            {jour.contas.map(conta => <CarteConta key={conta.id} conta={conta} isPt={isPt} {...actions} />)}
          </ul>
        </section>
      ))}
    </div>
  )
}

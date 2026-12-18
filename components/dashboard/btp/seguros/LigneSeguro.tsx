'use client'

import { useState } from 'react'
import { toast } from 'sonner'
import { LIMITES_SEGURO, dateValide, echeanceSuivante, etatSeguro, type SeguroEcran } from '@/lib/btp/seguros-regles'
import type { EnvoyerSeguros } from './useSeguros'
import { lireMontant, montantSaisi } from './FormulaireSeguro'
import { LIBELLES_ETAT, dateCourte, delai, libelleType, messageErreurSeguros, prixParPeriode } from './textes'

// Une assurance dans la liste (04/12/2026) : son état coloré (vencido, a renovar, em dia), sa date de renouvellement
// et le délai, l'assureur, la police, la prime ; pour la gestion, « Renovar » (nouvelle échéance proposée : la date
// anniversaire suivante, après aujourd'hui ; la prime peut changer), « Editar » et « Apagar ».

const GRIS = '#555'

interface Props {
  seguro: SeguroEcran
  /** Ce qui est assuré, quand la carte ne le dit pas déjà (autre viatura, viatura retirée, objet de l'entreprise). */
  sousTitre?: string | null
  aujourdhui: string
  gestion: boolean
  isPt: boolean
  envoyer: EnvoyerSeguros
  recharger: () => Promise<void>
  onModifier: () => void
  editionOuverte: boolean
}

type Mode = 'lecture' | 'renouveler' | 'supprimer'

export function LigneSeguro({ seguro: s, sousTitre = null, aujourdhui, gestion, isPt, envoyer, recharger, onModifier, editionOuverte }: Readonly<Props>) {
  const [mode, setMode] = useState<Mode>('lecture')
  const [nouvelleEcheance, setNouvelleEcheance] = useState('')
  const [nouvellePrime, setNouvellePrime] = useState('')
  const [envoi, setEnvoi] = useState(false)
  const etat = etatSeguro(aujourdhui, s.echeance)
  const libelleEtat = LIBELLES_ETAT[etat]

  function ouvrirRenouvellement() {
    setNouvelleEcheance(echeanceSuivante(s.echeance, aujourdhui))
    setNouvellePrime(montantSaisi(s.prime))
    setMode('renouveler')
  }

  async function renouveler() {
    if (envoi) return
    if (!dateValide(nouvelleEcheance) || nouvelleEcheance <= s.echeance) {
      toast.error(messageErreurSeguros('echeance_non_repoussee', isPt))
      return
    }
    const prime = lireMontant(nouvellePrime)
    if (prime !== null && (Number.isNaN(prime) || prime > LIMITES_SEGURO.primeMax)) {
      toast.error(isPt ? 'Valor do prémio inválido (ex.: 350,00).' : 'Montant de la prime illisible (ex. : 350,00).')
      return
    }
    setEnvoi(true)
    const resultat = await envoyer({ action: 'renouveler', id: s.id, echeance: nouvelleEcheance, prime })
    setEnvoi(false)
    if (!resultat.ok) {
      toast.error(messageErreurSeguros(resultat.code, isPt))
      if (resultat.code === 'seguro_introuvable') await recharger()
      return
    }
    toast.success(isPt ? `Seguro renovado até ${dateCourte(nouvelleEcheance)}.` : `Assurance renouvelée jusqu’au ${dateCourte(nouvelleEcheance)}.`)
    setMode('lecture')
    await recharger()
  }

  async function supprimer() {
    if (envoi) return
    setEnvoi(true)
    const resultat = await envoyer({ action: 'supprimer', id: s.id })
    setEnvoi(false)
    setMode('lecture')
    if (!resultat.ok && resultat.code !== 'seguro_introuvable') {
      toast.error(messageErreurSeguros(resultat.code, isPt))
      return
    }
    toast.success(isPt ? 'Seguro apagado.' : 'Assurance supprimée.')
    await recharger()
  }

  const details = [
    s.numeroPolice ? (isPt ? `Apólice n.º ${s.numeroPolice}` : `Police n° ${s.numeroPolice}`) : null,
    s.prime === null ? null : prixParPeriode(s.prime, s.periodicite, isPt),
    s.intermediaire ? (isPt ? `Mediador: ${s.intermediaire}` : `Intermédiaire : ${s.intermediaire}`) : null,
  ].filter((d): d is string => d !== null)

  return (
    <li style={{ borderTop: '1px solid #eee', padding: '8px 0', listStyle: 'none' }} data-seguro={s.id}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', alignItems: 'flex-start' }}>
        <div style={{ minWidth: 0 }}>
          {sousTitre && <div style={{ fontWeight: 700 }}>{sousTitre}</div>}
          <div style={{ fontWeight: sousTitre ? 600 : 700 }}>
            {libelleType(s.typeAssurance, isPt)}
            <span style={{ color: GRIS, fontWeight: 400 }}>{` · ${s.assureur}`}</span>
          </div>
          <div style={{ fontSize: 13 }}>
            <span className={libelleEtat.classe} style={{ marginRight: 6 }}>{isPt ? libelleEtat.pt : libelleEtat.fr}</span>
            {isPt ? 'Renovação: ' : 'Renouvellement : '}<strong>{dateCourte(s.echeance)}</strong>
            <span style={{ color: GRIS }}>{` (${delai(aujourdhui, s.echeance, isPt)})`}</span>
          </div>
          {details.length > 0 && <div style={{ fontSize: 13, color: GRIS }}>{details.join(' · ')}</div>}
          {s.notes && <div style={{ fontSize: 12, color: GRIS }}>{s.notes}</div>}
        </div>
        {gestion && mode === 'lecture' && (
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <button type="button" className="v5-btn v5-btn-sm v5-btn-p" disabled={editionOuverte} onClick={ouvrirRenouvellement}>{isPt ? 'Renovar' : 'Renouveler'}</button>
            <button type="button" className="v5-btn v5-btn-sm" disabled={editionOuverte} onClick={onModifier}>{isPt ? 'Editar' : 'Modifier'}</button>
            <button type="button" className="v5-btn v5-btn-sm" onClick={() => setMode('supprimer')}>{isPt ? 'Apagar' : 'Supprimer'}</button>
          </div>
        )}
      </div>

      {gestion && mode === 'renouveler' && (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'flex-end', marginTop: 6 }}>
          <label className="v5-fl">{isPt ? 'Nova data de renovação' : 'Nouvelle échéance'}
            <input className="v5-fi" type="date" value={nouvelleEcheance} min={s.echeance} onChange={e => setNouvelleEcheance(e.target.value)} />
          </label>
          <label className="v5-fl">{isPt ? 'Prémio (€)' : 'Prime (€)'}
            <input className="v5-fi" inputMode="decimal" value={nouvellePrime} onChange={e => setNouvellePrime(e.target.value)} placeholder="350,00" />
          </label>
          <button type="button" className="v5-btn v5-btn-sm v5-btn-p" disabled={envoi} onClick={() => { void renouveler() }}>{isPt ? 'Confirmar' : 'Confirmer'}</button>
          <button type="button" className="v5-btn v5-btn-sm" disabled={envoi} onClick={() => setMode('lecture')}>{isPt ? 'Cancelar' : 'Annuler'}</button>
        </div>
      )}

      {gestion && mode === 'supprimer' && (
        <div style={{ fontSize: 13, marginTop: 6 }}>
          <span>{isPt ? 'Apagar este seguro da lista?' : 'Supprimer cette assurance de la liste ?'}</span>{' '}
          <button type="button" className="v5-btn v5-btn-sm v5-btn-d" disabled={envoi} onClick={() => { void supprimer() }}>{isPt ? 'Sim' : 'Oui'}</button>{' '}
          <button type="button" className="v5-btn v5-btn-sm" disabled={envoi} onClick={() => setMode('lecture')}>{isPt ? 'Não' : 'Non'}</button>
        </div>
      )}
    </li>
  )
}

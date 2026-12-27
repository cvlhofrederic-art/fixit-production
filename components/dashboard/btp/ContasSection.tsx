'use client'

import { useEffect, useId, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Download, Loader2, Plus } from 'lucide-react'
import { useContas } from '@/hooks/dashboard/useContas'
import { useLocale } from '@/lib/i18n/context'
import { dateDuJour, dateParDefautConta, moisDe, moisVoisin, nomDuMois, type ContaEcran } from '@/lib/btp/contas'
import type { Country } from '@/lib/config/companyTypes'
import { telechargerCsv, telechargementsDisponibles } from './contas/api-contas'
import { FormulaireConta } from './contas/FormulaireConta'
import { ListeContas } from './contas/ListeContas'
import { BandeauAnnee, ResumeMois } from './contas/ResumeMois'
import { textesContas, messageContas } from './contas/textes'

// ═══════════════════════════════════════════════════════════════════════════════
// CONTAS (société BTP), 04/12/2026 — demande de Frédéric : « tous les tickets de péage, factures : quand mes employés
// vont acheter, il faut qu'ils puissent mettre les photos (facture, reçu, péage…), par catégorie, et qu'on sache quel
// jour, quel mois ça a été fait ».
//   - L'employé (module en Lecture) : « Nova conta », photo du talão, catégorie, valeur, qui a payé ; il voit ses contas
//     du mois, jour par jour, et ce qui lui reste à rembourser.
//   - La gestion (Complet : gérant, secrétaire, comptable) : toutes les contas de la société, mois par mois ; totaux par
//     catégorie et par employé ; « Marcar como reembolsado » ; archive ZIP du mois (tableau CSV + justificatifs) pour le
//     contabilista.
// Données : /api/btp/contas (lib/btp/contas-serveur.ts décide de ce que chacun voit).
// ═══════════════════════════════════════════════════════════════════════════════

interface Props {
  /** Fiche société (clés du navigateur) et compte connecté : liste des obras, comme les autres écrans BTP. */
  userId: string
  authUserId?: string
  /** Pays de la fiche de la société (NIF ou facture à son nom) ; absent : celui de la langue. */
  pays?: Country
}

export function ContasSection({ userId, authUserId, pays }: Readonly<Props>) {
  const isPt = useLocale() === 'pt'
  const T = textesContas(isPt, pays)
  const {
    mois, changerMois, donnees, erreur, relire, annee, filtres, setFiltres, contas, resume, visibles, gestion, chantiers, enregistree, relireSiChangee,
    fichiersChanges, rembourser, supprimer, archiver, progression,
  } = useContas({ userId, authUserId, pays, isPt })
  const [formulaire, setFormulaire] = useState<ContaEcran | 'nouvelle' | null>(null)
  const [aSupprimer, setASupprimer] = useState<ContaEcran | null>(null)
  // Remboursement d'une conta sans justificatif : confirmé d'abord (décision du 06/12/2026, photo restée facultative).
  const [sansJustificatif, setSansJustificatif] = useState<ContaEcran | null>(null)

  // Échap ferme les confirmations (suppression, remboursement sans justificatif).
  useEffect(() => {
    if (!aSupprimer && !sansJustificatif) return
    const touche = (e: KeyboardEvent) => { if (e.key === 'Escape') { setASupprimer(null); setSansJustificatif(null) } }
    window.addEventListener('keydown', touche)
    return () => window.removeEventListener('keydown', touche)
  }, [aSupprimer, sansJustificatif])

  // Une seule confirmation à la fois (la liste reste atteignable au clavier derrière).
  const demanderRemboursement = (conta: ContaEcran, rembourse: boolean) => {
    setASupprimer(null)
    if (rembourse && conta.fichiers.length === 0) setSansJustificatif(conta)
    else void rembourser(conta, rembourse)
  }
  const demanderSuppression = (conta: ContaEcran) => {
    setSansJustificatif(null)
    setASupprimer(conta)
  }

  const moisCourant = moisDe(dateDuJour())
  let contenu
  if (erreur) {
    contenu = (
      <div className="v5-al warn" style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <span>{erreur === 'migration_requise' ? T.indisponible : messageContas(erreur, isPt)}</span>
        {erreur !== 'migration_requise' && (
          <button type="button" className="v5-btn v5-btn-sm" onClick={() => { void relire() }}>{T.reessayer}</button>
        )}
      </div>
    )
  } else if (!donnees) {
    contenu = (
      <div style={{ padding: 32, textAlign: 'center', color: '#999', fontSize: 13 }}>
        <Loader2 size={20} className="animate-spin" style={{ display: 'inline-block', marginRight: 8, verticalAlign: 'middle' }} />{T.chargement}
      </div>
    )
  } else {
    let vide: string | null = null
    if (contas.length === 0) vide = gestion ? T.vide : T.videEmploye
    else if (visibles.length === 0) vide = T.videFiltre
    contenu = (
      <>
        {contas.length > 0 && <ResumeMois resume={resume} isPt={isPt} pays={pays} gestion={gestion} filtres={filtres} onFiltres={setFiltres} />}
        {donnees.plafondAtteint && <div className="v5-al info" style={{ marginBottom: 12 }}>{T.plafond}</div>}
        {vide
          ? <div className="v5-card etat-vide etat-vide-t" style={{ padding: 24, textAlign: 'center', color: '#888', fontSize: 13 }}>{vide}</div>
          : <ListeContas contas={visibles} isPt={isPt} pays={pays} gestion={gestion} onModifier={setFormulaire} onSupprimer={demanderSuppression}
              onRembourser={demanderRemboursement} />}
      </>
    )
  }

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap', marginBottom: 14 }}>
        <div className="contas-titre">
          <h1 style={{ fontSize: 20, fontWeight: 700, margin: 0 }}><span className="emoji-retro emoji-titre">🧾</span> {T.titre}</h1>
          <p style={{ fontSize: 12, color: '#777', margin: '4px 0 0' }}>{gestion ? T.sousTitreGestion : T.sousTitreEmploye}</p>
        </div>
        <button type="button" className="v5-btn v5-btn-p" disabled={!donnees || erreur === 'migration_requise'} onClick={() => setFormulaire('nouvelle')}>
          <Plus size={14} /> {T.nouvelle}
        </button>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <button type="button" className="v5-btn v5-btn-sm" aria-label={T.moisPrecedent} onClick={() => changerMois(moisVoisin(mois, -1))}><ChevronLeft size={14} /></button>
          <span aria-live="polite" style={{ fontWeight: 600, fontSize: 14, minWidth: 150, textAlign: 'center', textTransform: 'capitalize' }}>{nomDuMois(mois, isPt)}</span>
          <button type="button" className="v5-btn v5-btn-sm" aria-label={T.moisSuivant} disabled={mois >= moisCourant} onClick={() => changerMois(moisVoisin(mois, 1))}><ChevronRight size={14} /></button>
        </div>
        {gestion && contas.length > 0 && telechargementsDisponibles() && (
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <button type="button" className="v5-btn v5-btn-sm" onClick={() => telechargerCsv(contas, mois, isPt, pays)}>{T.exportCsv}</button>
            <button type="button" className="v5-btn v5-btn-sm" disabled={progression !== null} aria-busy={progression !== null} onClick={() => { void archiver() }}>
              <Download size={13} /> {progression ? T.telechargementEnCours(progression.faits, progression.total) : T.telechargerMois}
            </button>
          </div>
        )}
      </div>

      {annee.totaux?.some(t => t > 0) && (
        <BandeauAnnee annee={Number(mois.slice(0, 4))} totaux={annee.totaux} moisActif={mois} isPt={isPt} onMois={m => { if (m <= moisCourant && m !== mois) changerMois(m) }} />
      )}

      {contenu}

      {formulaire !== null && (
        <FormulaireConta isPt={isPt} pays={pays} conta={formulaire === 'nouvelle' ? null : formulaire} gestion={gestion}
          membres={donnees?.membres ?? []} chantiers={chantiers}
          onFermer={() => setFormulaire(null)}
          dateParDefaut={dateParDefautConta(mois, dateDuJour())}
          nifSociete={donnees?.nifSociete ?? null}
          onEnregistree={conta => { setFormulaire(null); enregistree(conta) }}
          onRefus={(code, date) => { if (relireSiChangee(code, date)) setFormulaire(null) }}
          onFichiersChanges={fichiersChanges} />
      )}

      {/* Confirmations : « Cancelar » ou Échap. */}
      {aSupprimer && (
        <Confirmation titre={T.supprimer} message={T.confirmerSuppression} action={T.supprimer} danger annuler={T.annuler}
          onAnnuler={() => setASupprimer(null)} onConfirmer={() => { setASupprimer(null); void supprimer(aSupprimer) }} />
      )}
      {sansJustificatif && (
        <Confirmation titre={T.marquerRembourse} message={T.confirmerRemboursementSansJustificatif} action={T.rembourserQuandMeme}
          annuler={T.annuler} onAnnuler={() => setSansJustificatif(null)}
          onConfirmer={() => { setSansJustificatif(null); void rembourser(sansJustificatif, true) }} />
      )}
    </div>
  )
}

interface ConfirmationProps {
  titre: string
  message: string
  action: string
  annuler: string
  /** Bouton d'action rouge (suppression). */
  danger?: boolean
  onAnnuler: () => void
  onConfirmer: () => void
}

/**
 * Petite fenêtre de confirmation, fermée par « Cancelar » ou Échap (géré par l'écran). Le focus va sur « Cancelar »
 * (choix sans effet) et le message est lu par les lecteurs d'écran.
 */
function Confirmation({ titre, message, action, annuler, danger = false, onAnnuler, onConfirmer }: Readonly<ConfirmationProps>) {
  const messageId = useId()
  const boutonAnnuler = useRef<HTMLButtonElement>(null)
  useEffect(() => { boutonAnnuler.current?.focus() }, [])
  return (
    <div className="v5-modal-ov show">
      <div className="v5-modal" role="alertdialog" aria-modal="true" aria-label={titre} aria-describedby={messageId} style={{ width: 420, maxWidth: '100%' }}>
        <div id={messageId} style={{ padding: '18px 20px', fontSize: 13 }}>{message}</div>
        <div className="v5-btn-g" style={{ padding: '12px 20px', borderTop: '1px solid #E5E7EB', display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
          <button ref={boutonAnnuler} type="button" className="v5-btn" onClick={onAnnuler}>{annuler}</button>
          <button type="button" className={danger ? 'v5-btn v5-btn-d' : 'v5-btn v5-btn-p'} onClick={onConfirmer}>{action}</button>
        </div>
      </div>
    </div>
  )
}

export default ContasSection

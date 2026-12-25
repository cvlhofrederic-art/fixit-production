'use client'

import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import { ChevronLeft, ChevronRight, Download, Loader2, Plus } from 'lucide-react'
import { useLocale } from '@/lib/i18n/context'
import { oublierDepensesBTP, useBTPData } from '@/lib/hooks/use-btp-data'
import {
  FILTRES_VIDES,
  dateDuJour,
  dateParDefautConta,
  estChantierOuvert,
  filtrerContas,
  moisDe,
  moisVoisin,
  nomDuMois,
  resumeDesContas,
  type ContaEcran,
  type FichierContaEcran,
  type FiltresContas,
} from '@/lib/btp/contas'
import type { Country } from '@/lib/config/companyTypes'
import {
  chargerAnnee,
  chargerMois,
  marquerRembourse,
  supprimerConta,
  telechargerArchiveMois,
  telechargerCsv,
  telechargementsDisponibles,
  type MoisContas,
} from './contas/api-contas'
import { FormulaireConta, type OptionNommee } from './contas/FormulaireConta'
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

interface ChantierListe { id: string; titre?: string | null; statut?: string | null }

/**
 * Refus dus à un changement fait ailleurs (autre poste, autre personne) entre l'affichage et l'action : la conta a été
 * remboursée, son remboursement annulé, ou elle a été retirée. L'écran relit alors le mois pour montrer l'état réel
 * (sinon « Annulez d'abord le remboursement » s'affiche sur une carte sans bouton « Anular reembolso »).
 */
const CODES_CONTA_CHANGEE = new Set([
  'deja_rembourse', 'rembourse_montant_fige', 'rembourse_paye_societe', 'rembourse_annuler_avant', 'rien_a_rembourser', 'introuvable',
])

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
  const [mois, setMois] = useState(() => moisDe(dateDuJour()))
  const [donnees, setDonnees] = useState<MoisContas | null>(null)
  const [erreur, setErreur] = useState<string | null>(null)
  const [totauxAnnee, setTotauxAnnee] = useState<{ annee: number; totaux: number[] } | null>(null)
  const [filtres, setFiltres] = useState<FiltresContas>(FILTRES_VIDES)
  const [formulaire, setFormulaire] = useState<ContaEcran | 'nouvelle' | null>(null)
  const [aSupprimer, setASupprimer] = useState<ContaEcran | null>(null)
  // Remboursement d'une conta sans justificatif : confirmé d'abord (décision du 06/12/2026, photo restée facultative).
  const [sansJustificatif, setSansJustificatif] = useState<ContaEcran | null>(null)
  const [progression, setProgression] = useState<{ faits: number; total: number } | null>(null)
  const annee = Number(mois.slice(0, 4))

  // Obras proposées, sans les obras terminées : celles que le compte voit (un employé : les siennes) ; la gestion reçoit
  // celles de la société avec le mois (le comptable n'a pas le module Obras).
  const { items: chantiersBruts } = useBTPData<ChantierListe>({
    table: 'chantiers', artisanId: userId, userId: authUserId || userId, autoImport: false, annoncerEchecs: false, orgRole: 'pro_societe',
  })
  const chantiersDuCompte: OptionNommee[] = useMemo(() => chantiersBruts
    .filter(c => c.id && c.titre && estChantierOuvert(c.statut))
    .map(c => ({ id: c.id, nom: String(c.titre) }))
    .sort((a, b) => a.nom.localeCompare(b.nom)), [chantiersBruts])

  const appliquer = useCallback((reponse: Awaited<ReturnType<typeof chargerMois>>) => {
    if (!reponse.ok) { setErreur(reponse.code); return }
    if (!reponse.disponible) { setErreur('migration_requise'); return }
    setErreur(null)
    setDonnees(reponse)
  }, [])

  // Autre mois : l'écran repart de « chargement », sans les filtres du mois quitté.
  const changerMois = useCallback((nouveau: string) => {
    setMois(nouveau)
    setDonnees(null)
    setFiltres(FILTRES_VIDES)
  }, [])

  // Mois chargé à l'ouverture et à chaque changement de mois ; une réponse arrivée après un autre choix est ignorée.
  useEffect(() => {
    let actif = true
    void chargerMois(mois).then(r => { if (actif) appliquer(r) })
    return () => { actif = false }
  }, [mois, appliquer])

  const rechargerAnnee = useCallback(() => {
    void chargerAnnee(annee).then(r => { if (r.ok && r.disponible) setTotauxAnnee({ annee, totaux: r.totaux }) })
  }, [annee])
  useEffect(() => { rechargerAnnee() }, [rechargerAnnee])

  const contas = useMemo(() => donnees?.contas ?? [], [donnees])
  const resume = useMemo(() => resumeDesContas(contas), [contas])
  const visibles = useMemo(() => filtrerContas(contas, filtres), [contas, filtres])
  const gestion = donnees?.gestion ?? false

  /**
   * Remplace (ou ajoute, ou retire) une conta dans le mois affiché ; une conta datée d'un autre mois en sort. Les
   * dépenses des obras, qui comptent les contas d'obra, sont relues à la prochaine ouverture d'Obras ou de Contabilidade.
   */
  const remplacer = useCallback((conta: ContaEcran | null, idRetire?: string) => {
    setDonnees(d => {
      if (!d) return d
      const autres = d.contas.filter(c => c.id !== (conta?.id ?? idRetire))
      return { ...d, contas: conta && moisDe(conta.date) === mois ? [conta, ...autres] : autres }
    })
    oublierDepensesBTP()
    rechargerAnnee()
  }, [mois, rechargerAnnee])

  /**
   * Conta enregistrée (nouvelle ou modifiée). Datée d'un autre mois que celui affiché : l'écran passe à son mois, pour
   * qu'elle ne disparaisse pas de la vue sans explication (décision du 06/12/2026).
   */
  const enregistree = (conta: ContaEcran) => {
    setFormulaire(null)
    remplacer(conta)
    const moisConta = moisDe(conta.date)
    if (moisConta !== mois && moisConta <= moisDe(dateDuJour())) changerMois(moisConta)
  }

  const relireSiChangee = (code: string) => {
    if (!CODES_CONTA_CHANGEE.has(code)) return
    setFormulaire(null)
    void chargerMois(mois).then(appliquer)
  }

  const fichiersChanges = useCallback((contaId: string, fichiers: FichierContaEcran[]) => {
    setDonnees(d => (d ? { ...d, contas: d.contas.map(c => (c.id === contaId ? { ...c, fichiers } : c)) } : d))
  }, [])

  const rembourser = async (conta: ContaEcran, rembourse: boolean) => {
    const reponse = await marquerRembourse(conta.id, rembourse)
    if (!reponse.ok) { toast.error(messageContas(reponse.code, isPt)); relireSiChangee(reponse.code); return }
    if (rembourse) toast.success(T.remboursee)
    remplacer(reponse.conta)
  }

  const supprimer = async (conta: ContaEcran) => {
    setASupprimer(null)
    const reponse = await supprimerConta(conta.id)
    if (!reponse.ok) { toast.error(messageContas(reponse.code, isPt)); relireSiChangee(reponse.code); return }
    toast.success(T.supprimee)
    remplacer(null, conta.id)
  }

  const archiver = async () => {
    setProgression({ faits: 0, total: 0 })
    const reponse = await telechargerArchiveMois(mois, isPt, pays, (faits, total) => setProgression({ faits, total }))
    setProgression(null)
    if (!reponse.ok) { toast.error(messageContas(reponse.code, isPt)); return }
    if (reponse.echecs > 0) toast.warning(messageContas('telechargement_impossible', isPt))
  }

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
          <button type="button" className="v5-btn v5-btn-sm" onClick={() => { void chargerMois(mois).then(appliquer) }}>{T.reessayer}</button>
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

      {totauxAnnee && totauxAnnee.annee === annee && totauxAnnee.totaux.some(t => t > 0) && (
        <BandeauAnnee annee={annee} totaux={totauxAnnee.totaux} moisActif={mois} isPt={isPt} onMois={m => { if (m <= moisCourant && m !== mois) changerMois(m) }} />
      )}

      {contenu}

      {formulaire !== null && (
        <FormulaireConta isPt={isPt} pays={pays} conta={formulaire === 'nouvelle' ? null : formulaire} gestion={gestion}
          membres={donnees?.membres ?? []} chantiers={donnees?.chantiers ?? chantiersDuCompte}
          onFermer={() => setFormulaire(null)}
          dateParDefaut={dateParDefautConta(mois, dateDuJour())}
          nifSociete={donnees?.nifSociete ?? null}
          onEnregistree={enregistree}
          onRefus={relireSiChangee}
          onFichiersChanges={fichiersChanges} />
      )}

      {/* Confirmations : « Cancelar » ou Échap. */}
      {aSupprimer && (
        <Confirmation titre={T.supprimer} message={T.confirmerSuppression} action={T.supprimer} danger annuler={T.annuler}
          onAnnuler={() => setASupprimer(null)} onConfirmer={() => { void supprimer(aSupprimer) }} />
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

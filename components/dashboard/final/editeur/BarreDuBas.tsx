import { useLayoutEffect, type ReactNode } from 'react'
import { Check, Download, FileText, ReceiptText, Save, type LucideIcon } from 'lucide-react'
import type { EditeurDevisBtp } from '@/hooks/dashboard/devis-btp/useEditeurDevisBtp'
import { uneFois } from '../commun/BoutonsDeLigne'
import { classes } from '../commun/classes'
import { Statut, Tuile } from '../commun/Etiquettes'
import { euros } from '../commun/formats'
import { LARGEUR_TELEPHONE } from '../commun/largeurs'
import { libelleDuTotal, mot, pointsManquants, tailleDuTotalDuBas } from './chiffres'
import type { DocumentOuvert } from './documentOuvert'

interface BoutonProps {
  icone: LucideIcon
  libelle: string
  /** Le geste principal, en jaune. */
  principal?: boolean
  /** En cours, ou impossible : le bouton garde le clavier, et ne fait rien. */
  arrete?: boolean
  /** Deux longueurs de libellé : la feuille montre la courte au téléphone. */
  court?: string
  agir: () => void
}

/** Bouton de la barre du bas. */
export function BoutonDeBarre({ icone: Icone, libelle, principal = false, arrete = false, court, agir }: Readonly<BoutonProps>) {
  return (
    <button type="button" className={classes('btn', principal && 'btn-y')} title={libelle} aria-disabled={arrete || undefined} {...uneFois(() => { if (!arrete) agir() })}>
      <Icone className="i" aria-hidden="true" />
      {court ? <><span className="br-lg">{libelle}</span><span className="br-ct">{court}</span></> : <span>{libelle}</span>}
    </button>
  )
}

interface BoutonsDeSaisieProps {
  ed: EditeurDevisBtp
  /** Un devis déjà envoyé : ses changements s'enregistrent sans changer son numéro. */
  modification: boolean
  valider: () => void
  isPt: boolean
}

/** Enregistrer, télécharger, valider : la barre d'un document qui se remplit. */
export function BoutonsDeSaisie({ ed, modification, valider, isPt }: Readonly<BoutonsDeSaisieProps>) {
  const enregistrer = modification ? mot(isPt, 'Guardar as alterações', 'Enregistrer les modifications') : mot(isPt, 'Guardar rascunho', 'Enregistrer le brouillon')
  return (
    <>
      <BoutonDeBarre icone={Save} libelle={enregistrer} arrete={ed.saving} agir={() => ed.saveDraft()} />
      <BoutonDeBarre icone={Download} libelle={mot(isPt, 'Descarregar PDF', 'Télécharger PDF')} arrete={ed.pdfLoading} agir={() => { void ed.generatePdf('download') }} />
      <BoutonDeBarre
        principal icone={Check} libelle={mot(isPt, 'Validar e guardar', 'Valider et enregistrer')} court={mot(isPt, 'Validar', 'Valider')} arrete={ed.saving} agir={valider}
      />
    </>
  )
}

/** Au téléphone, la barre occupe le bas de l'écran : la bulle de l'assistant monte au-dessus, sinon elle couvre « Valider ». */
function useBulleAuDessus(): void {
  useLayoutEffect(() => {
    const page = document.documentElement.style
    const ranger = () => {
      if (window.innerWidth <= LARGEUR_TELEPHONE) page.setProperty('--fixy-remontee', '0 -64px')
      else page.removeProperty('--fixy-remontee')
    }
    ranger()
    window.addEventListener('resize', ranger)
    return () => {
      window.removeEventListener('resize', ranger)
      page.removeProperty('--fixy-remontee')
    }
  }, [])
}

interface BarreDuBasProps {
  ed: EditeurDevisBtp
  ouvert: DocumentOuvert
  lecture: boolean
  /** Nombre de points de conformité qui manquent. */
  manquants: number
  isPt: boolean
  /** Boutons. */
  children: ReactNode
}

/** Barre toujours visible sous l'éditeur : le total, où en est le document, et ce qu'on peut en faire. */
export function BarreDuBas({ ed, ouvert: { etat }, lecture, manquants, isPt, children }: Readonly<BarreDuBasProps>) {
  useBulleAuDessus()
  const total = euros(ed.totaux.totalTTC)
  return (
    <div className="card oc-barra">
      <div className="br-i">
        <span className="br-t">
          <Tuile icone={ed.docType === 'devis' ? FileText : ReceiptText} teinte="y" />
          <span><small>{libelleDuTotal(ed, isPt)}</small><b style={{ fontSize: tailleDuTotalDuBas(total) }}>{total}</b></span>
        </span>
        {lecture && <Statut ton={etat.ton}>{mot(isPt, etat.pt, etat.fr)}</Statut>}
        {!lecture && <Statut ton={manquants === 0 ? 'ok' : 'warn'}>{manquants === 0 ? mot(isPt, 'Pronta a emitir', 'Prêt à émettre') : pointsManquants(manquants, isPt)}</Statut>}
      </div>
      <div className="oc-btns">{children}</div>
    </div>
  )
}

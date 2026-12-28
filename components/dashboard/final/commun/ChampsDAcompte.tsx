'use client'

import { useState } from 'react'
import { Pencil, ReceiptText, Timer } from 'lucide-react'
import type { AcompteParams } from '@/lib/acompte-prefill'
import type { EtapeDePaiement } from '@/lib/btp/factures'
import type { LangueDocumentBtp } from '@/lib/btp/langue-documents'
import { traducteurDevisBtp } from '@/lib/devis-btp-traduction'
import { useLocale } from '@/lib/i18n/context'
import { Champ } from './Champ'

/** Quand l'acompte se paie : écrit sur la facture d'acompte, donc dans la langue des documents de la société. */
const ECHEANCES: Readonly<Record<LangueDocumentBtp, readonly string[]>> = {
  fr: ['À la commande', 'À 15 jours', 'À 30 jours', "À l'achèvement"],
  pt: ['Na adjudicação', 'A 15 dias', 'A 30 dias', 'Na conclusão'],
}
/** Choix qui ouvre un champ à remplir librement. Aucune échéance ne porte ce nom. */
const AUTRE = '#autre'

export const POURCENTAGE_REFUSE = { fr: 'Le pourcentage doit être compris entre 1 et 100.', pt: 'A percentagem deve estar entre 1 e 100.' } as const

/** Nombre entier d'au moins 1, ou null. */
function rangSaisi(saisie: string): number | null {
  const rang = Number(saisie)
  return saisie.trim() !== '' && Number.isInteger(rang) && rang >= 1 ? rang : null
}

interface DepartDeSaisie {
  langue: LangueDocumentBtp
  /** Échéancier du devis : ses textes s'ajoutent à la liste des échéances. */
  etapes: readonly EtapeDePaiement[]
  ordre: number
  total: number
}

/** Rang, total et échéance d'un acompte ; `acompte` est null tant qu'un des trois ne va pas, et `refus` dit lequel. */
export function useSaisieAcompte({ langue, etapes, ordre: premier, total: combien }: DepartDeSaisie) {
  const isPt = useLocale() === 'pt'
  const [ordre, setOrdre] = useState(String(premier))
  const [total, setTotal] = useState(String(combien))
  const [echeance, setEcheance] = useState(ECHEANCES[langue][0])
  const [autre, setAutre] = useState('')

  const rang = rangSaisi(ordre)
  const sur = rangSaisi(total)
  const declencheur = (echeance === AUTRE ? autre : echeance).trim()
  const mauvaisRang = rang === null || sur === null || sur < rang
  const sansEcheance = declencheur === ''
  const acompte: Omit<AcompteParams, 'percentage'> | null = mauvaisRang || sansEcheance ? null : { ordre: rang, total: sur, declencheur }

  // Le devis enregistre ses échéances en français : la facture d'acompte les écrit dans la langue de la société.
  const ecrite = (etape: EtapeDePaiement) => traducteurDevisBtp(langue)(etape.declencheur)
  const choisirEtape = (etape: EtapeDePaiement) => {
    setOrdre(String(etape.ordre))
    setTotal(String(etapes.length))
    setEcheance(ecrite(etape))
  }
  let refus: string | undefined
  if (mauvaisRang) refus = isPt ? 'Verifique o n.º do adiantamento e o total.' : "Vérifiez le n° de l'acompte et le total."
  else if (sansEcheance) refus = isPt ? 'Indique o vencimento do adiantamento.' : "Indiquez l'échéance de l'acompte."
  // Les échéances du devis s'ajoutent à la liste : l'étape choisie y garde son propre texte.
  const echeances = [...new Set([...ECHEANCES[langue], ...etapes.map(ecrite)])]
  return {
    ordre, setOrdre, total, setTotal, echeance, setEcheance, autre, setAutre, echeances,
    mauvaisRang, sansEcheance, acompte, refus, choisirEtape,
  }
}

interface ChampsDAcompteProps {
  saisie: ReturnType<typeof useSaisieAcompte>
  /** La fenêtre a été validée une fois : ce qui manque passe en rouge. */
  essaye: boolean
}

/** Rang, total et échéance d'un acompte, à poser dans une grille `oc-g2`. */
export function ChampsDAcompte({ saisie, essaye }: Readonly<ChampsDAcompteProps>) {
  const isPt = useLocale() === 'pt'
  const { ordre, setOrdre, total, setTotal, echeance, setEcheance, autre, setAutre, echeances, mauvaisRang, sansEcheance } = saisie
  return (
    <>
      <Champ
        libelle={isPt ? 'N.º do adiantamento' : "N° de l'acompte"} icone={ReceiptText} couleur="g" type="number" min="1" step="1" inputMode="numeric" required
        value={ordre} enErreur={essaye && mauvaisRang} onChange={(e) => setOrdre(e.target.value)}
      />
      <Champ
        libelle={isPt ? 'De (total)' : 'Sur (total)'} icone={ReceiptText} couleur="g" type="number" min="1" step="1" inputMode="numeric" required
        value={total} enErreur={essaye && mauvaisRang} onChange={(e) => setTotal(e.target.value)}
      />
      <Champ
        genre="liste" libelle={isPt ? 'Vencimento' : 'Échéance'} icone={Timer} couleur="b" required value={echeance}
        onChange={(e) => setEcheance(e.target.value)}
      >
        {echeances.map((texte) => <option key={texte}>{texte}</option>)}
        <option value={AUTRE}>{isPt ? 'Outro…' : 'Autre…'}</option>
      </Champ>
      {echeance === AUTRE && (
        <Champ
          libelle={isPt ? 'Vencimento a indicar' : 'Échéance à préciser'} icone={Pencil} couleur="a" maxLength={120} required value={autre}
          enErreur={essaye && sansEcheance} onChange={(e) => setAutre(e.target.value)}
        />
      )}
    </>
  )
}

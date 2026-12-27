'use client'

import { useState } from 'react'
import type { Devis } from '@/hooks/dashboard/useDevis'
import { dateDuJourLocale } from '@/lib/acompte-par-taux'
import type { AcompteParams } from '@/lib/acompte-prefill'
import { echeancierDe, type EtapeDePaiement } from '@/lib/btp/factures'
import { acomptesDuDevis, montantDeLAcompte } from '@/lib/btp/facturer-devis'
import { traducteurDevisBtp } from '@/lib/devis-btp-traduction'
import type { DevisDocument } from '@/lib/documents/liste-devis'
import { borneBasseFinTravaux } from '@/lib/facture-depuis-devis'
import { useLocale } from '@/lib/i18n/context'
import { REGIME_ERROR_MESSAGES, type TvaRegimeError } from '@/lib/tva-calculator'
import { POURCENTAGE_REFUSE, useSaisieAcompte } from '../commun/ChampsDAcompte'

export type ActionsDeFacturation = Pick<Devis, 'factures' | 'langueDocuments' | 'preparerFactureTotale' | 'controlerAcompte' | 'emettreFactureTotale' | 'emettreAcompte'>

export type GenreAEmettre = 'totale' | 'acompte'
/** Une échéance du devis, par sa place, ou un pourcentage saisi. */
export type PartChoisie = number | 'autre'

/** Ce qui empêche d'émettre, et le champ à corriger s'il y en a un. */
interface Refus {
  message: string
  champ?: 'date' | 'part'
}

/** Proposé sur un devis sans échéancier. */
const POURCENTAGE_PROPOSE = '30'
const DATE_REFUSEE = { fr: "Indiquez la date d'achèvement du chantier.", pt: 'Indique a data em que a obra foi concluída.' } as const
const ERREURS_DE_DATE: ReadonlySet<string> = new Set(['fin_avant_debut', 'fin_avant_devis'])
/** Le chantier n'est pas fini à cette date : le bon document est la facture d'acompte. */
const TROP_TOT: ReadonlySet<string> = new Set(['prestation_future', 'fin_travaux_future'])

/** Saisie de la fenêtre « Facturer », et son émission : rien ne part tant que le logiciel aurait une raison de refuser. */
export function useFacturerUnDevis(doc: DevisDocument, actions: ActionsDeFacturation, fermer: () => void) {
  const langue: 'fr' | 'pt' = useLocale() === 'pt' ? 'pt' : 'fr'
  const aujourdhui = dateDuJourLocale()
  const borne = borneBasseFinTravaux(doc)
  const debut = borne?.motif === 'fin_avant_debut' ? borne.date : ''
  const pasCommence = debut > aujourdhui
  // L'éditeur garde les étapes d'un échéancier décoché : le devis envoyé au client n'en montre aucune.
  const etapes = echeancierDe({ acomptes: doc.acomptesEnabled === false ? [] : doc.acomptes })
  const acomptes = acomptesDuDevis(doc, actions.factures)
  const rangSuivant = acomptes.numeros.length + 1
  const attendue = etapes.findIndex(({ ordre }) => !acomptes.ordres.includes(ordre))

  const [dateFin, setDateFin] = useState(pasCommence ? debut : aujourdhui)
  const [genre, setGenre] = useState<GenreAEmettre>(pasCommence ? 'acompte' : 'totale')
  const [part, setPart] = useState<PartChoisie>(attendue === -1 ? 'autre' : attendue)
  const [pourcentage, setPourcentage] = useState(etapes.length === 0 ? POURCENTAGE_PROPOSE : '')
  const [refus, setRefus] = useState<Refus | null>(null)
  const saisie = useSaisieAcompte({ langue: actions.langueDocuments, etapes, ordre: rangSuivant, total: Math.max(rangSuivant, etapes.length) })

  const saisi = Number(pourcentage)
  const pourcentageValide = saisi >= 1 && saisi <= 100
  // Le montant ne dépend d'aucune date : il s'annonce même avant la fin du chantier.
  const totale = actions.preparerFactureTotale({ ...doc, prestationDate: '' })

  const choisirDate = (date: string) => {
    setRefus(null)
    setDateFin(date)
    if (date > aujourdhui) setGenre('acompte')
  }
  const choisirGenre = (choisi: GenreAEmettre) => {
    setRefus(null)
    setGenre(choisi)
  }
  const choisirPart = (choisie: PartChoisie) => {
    choisirGenre('acompte')
    setPart(choisie)
  }
  const saisirPourcentage = (valeur: string) => {
    choisirPart('autre')
    setPourcentage(valeur)
  }

  const emettreLaTotalite = async () => {
    if (dateFin === '') {
      setRefus({ message: DATE_REFUSEE[langue], champ: 'date' })
      return
    }
    const preparee = actions.preparerFactureTotale(doc, dateFin)
    if (preparee.ok) {
      if (await actions.emettreFactureTotale(doc, dateFin)) fermer()
      return
    }
    if (TROP_TOT.has(preparee.erreur)) setGenre('acompte')
    setRefus({ message: dansLaLangue(preparee.message, langue), champ: ERREURS_DE_DATE.has(preparee.erreur) ? 'date' : undefined })
  }

  const acompteChoisi = (): AcompteParams | Refus => {
    const etape = part === 'autre' ? undefined : etapes[part]
    if (etape) {
      // Le devis enregistre ses échéances en français : la facture d'acompte les écrit dans la langue de la société.
      return { percentage: etape.pourcentage, ordre: etape.ordre, total: etapes.length, declencheur: traducteurDevisBtp(actions.langueDocuments)(etape.declencheur) }
    }
    if (!pourcentageValide) return { message: POURCENTAGE_REFUSE[langue], champ: 'part' }
    return saisie.acompte ? { percentage: saisi, ...saisie.acompte } : { message: saisie.refus ?? '' }
  }
  const emettreLAcompte = async () => {
    const acompte = acompteChoisi()
    if ('message' in acompte) {
      setRefus(acompte)
      return
    }
    const controle = actions.controlerAcompte(doc, acompte.percentage)
    if (!controle.ok) setRefus({ message: dansLaLangue(controle.message, langue) })
    else if (await actions.emettreAcompte(doc, acompte)) fermer()
  }

  return {
    langue, aujourdhui, borne, pasCommence, etapes, acomptes, totale, saisie, refus, dateFin, genre, part, pourcentage,
    nomDeLEtape: ({ declencheur }: EtapeDePaiement) => traducteurDevisBtp(langue)(declencheur),
    montantDe: (pour: number) => montantDeLAcompte(doc, actions.factures, pour),
    montantSaisi: pourcentageValide ? montantDeLAcompte(doc, actions.factures, saisi) : null,
    choisirDate, choisirGenre, choisirPart, saisirPourcentage,
    emettre: () => {
      setRefus(null)
      return genre === 'totale' ? emettreLaTotalite() : emettreLAcompte()
    },
  }
}

export type Facturer = ReturnType<typeof useFacturerUnDevis>

/** Refus du régime de taxe : la bibliothèque les dit en français, l'un à la suite de l'autre. Les autres suivent déjà l'écran. */
const REGIME_EN_PORTUGAIS = {
  client_particulier_cannot_autoliquidate: 'A autoliquidação do IVA na construção só se aplica entre profissionais sujeitos a IVA.',
  autoliquidation_requires_client_siren: 'O NIF (ou SIREN) do cliente é obrigatório para a autoliquidação do IVA na construção.',
  autoliquidation_requires_emitter_tva_intra: 'O número de IVA intracomunitário da empresa é obrigatório para a autoliquidação do IVA na construção.',
} as const satisfies Partial<Record<TvaRegimeError, string>>

export function dansLaLangue(message: string, langue: 'fr' | 'pt'): string {
  if (langue === 'fr') return message
  const erreurs = Object.keys(REGIME_EN_PORTUGAIS) as Array<keyof typeof REGIME_EN_PORTUGAIS>
  return erreurs.reduce((texte, erreur) => texte.replace(REGIME_ERROR_MESSAGES[erreur], REGIME_EN_PORTUGAIS[erreur]), message)
}

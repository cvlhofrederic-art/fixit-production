'use client'

import { useState } from 'react'
import { Percent, Pencil, ReceiptText, Timer, Wallet } from 'lucide-react'
import type { AcompteParams } from '@/lib/acompte-prefill'
import { echeancierDe, estBrouillon, recapitulerAcompte, type EtapeDePaiement, type Facture } from '@/lib/btp/factures'
import type { LangueDocumentBtp } from '@/lib/btp/langue-documents'
import { traducteurDevisBtp } from '@/lib/devis-btp-traduction'
import { useLocale } from '@/lib/i18n/context'
import { Champ } from '../commun/Champ'
import { COUPER } from '../commun/classes'
import { Tuile } from '../commun/Etiquettes'
import { Fenetre } from '../commun/Fenetre'
import { euros, INSECABLE, pourcent } from '../commun/formats'

const PROPOSITIONS = [20, 30, 50] as const
const POURCENTAGE_PROPOSE = 30

/** Quand l'acompte se paie : écrit sur la facture d'acompte, donc dans la langue des documents de la société. */
const ECHEANCES: Readonly<Record<LangueDocumentBtp, readonly string[]>> = {
  fr: ['À la commande', 'À 15 jours', 'À 30 jours', "À l'achèvement"],
  pt: ['Na adjudicação', 'A 15 dias', 'A 30 dias', 'Na conclusão'],
}
/** Choix qui ouvre un champ à remplir librement. Aucune échéance ne porte ce nom. */
const AUTRE = '#autre'

interface FenetreAcompteProps {
  facture: Facture
  factures: readonly Facture[]
  /** Acomptes déjà émis sur cette facture, brouillons compris : leur nombre donne le rang du suivant. */
  acomptes: readonly Facture[]
  langue: LangueDocumentBtp
  /** Rend vrai une fois l'acompte émis ; sinon la raison est déjà affichée. */
  emettre: (acompte: AcompteParams) => Promise<boolean>
  fermer: () => void
}

/** Nombre entier d'au moins 1, ou null. */
function rangSaisi(saisie: string): number | null {
  const rang = Number(saisie)
  return saisie.trim() !== '' && Number.isInteger(rang) && rang >= 1 ? rang : null
}

/** « Acompte » : une part de la facture, facturée tout de suite avec son propre numéro. */
export function FenetreAcompte({ facture, factures, acomptes, langue, emettre, fermer }: Readonly<FenetreAcompteProps>) {
  const isPt = useLocale() === 'pt'
  const etapes = echeancierDe(facture)
  const [pourcentage, setPourcentage] = useState(String(POURCENTAGE_PROPOSE))
  const [ordre, setOrdre] = useState(String(acomptes.length + 1))
  const [total, setTotal] = useState(String(Math.max(acomptes.length + 1, etapes.length, 1)))
  const [echeance, setEcheance] = useState(ECHEANCES[langue][0])
  const [autre, setAutre] = useState('')
  const [essaye, setEssaye] = useState(false)

  const part = Number(pourcentage)
  const rang = rangSaisi(ordre)
  const sur = rangSaisi(total)
  const declencheur = (echeance === AUTRE ? autre : echeance).trim()
  const mauvaisePart = !(part >= 1 && part <= 100)
  const mauvaisRang = rang === null || sur === null || sur < rang
  const sansEcheance = declencheur === ''
  const emis = acomptes.filter((acompte) => !estBrouillon(acompte))
  const recapitulatif = recapitulerAcompte(facture, emis, factures, mauvaisePart ? 0 : part)

  // Le devis enregistre ses échéances en français : la facture d'acompte les écrit dans la langue de la société.
  const ecrite = (etape: EtapeDePaiement) => traducteurDevisBtp(langue)(etape.declencheur)
  const choisirEtape = (etape: EtapeDePaiement) => {
    setPourcentage(String(etape.pourcentage))
    setOrdre(String(etape.ordre))
    setTotal(String(etapes.length))
    setEcheance(ecrite(etape))
  }
  const valider = async () => {
    setEssaye(true)
    if (mauvaisePart || mauvaisRang || sansEcheance) return
    if (await emettre({ percentage: part, ordre: rang, total: sur, declencheur })) fermer()
  }
  const refus = refusDe({ mauvaisePart, mauvaisRang, sansEcheance }, isPt)
  // Les échéances du devis s'ajoutent à la liste : l'étape choisie y garde son propre texte.
  const echeances = [...new Set([...ECHEANCES[langue], ...etapes.map(ecrite)])]
  return (
    <Fenetre
      icone={ReceiptText} couleur="g" ecran={isPt ? 'Faturas' : 'Factures'} titre={<>{isPt ? 'Adiantamento' : 'Acompte'} · <span className="nb">{facture.docNumber}</span></>}
      action={isPt ? 'Emitir o adiantamento' : "Émettre l'acompte"} erreur={essaye ? refus : undefined} fermer={fermer} valider={valider}
    >
      <div>
        <Recapitulatif {...recapitulatif} emis={emis.length} isPt={isPt} />
        <Echeancier etapes={etapes} devis={facture.sourceDevisNumber ?? ''} dejaEmis={emis.map(({ acompteOrdre }) => Number(acompteOrdre))} choisir={choisirEtape} isPt={isPt} />
        <div className="oc-g2">
          <Champ
            libelle={isPt ? 'Percentagem' : 'Pourcentage'} icone={Percent} couleur="y" type="number" min="1" max="100" step="any" inputMode="decimal" required
            value={pourcentage} enErreur={essaye && mauvaisePart} onChange={(e) => setPourcentage(e.target.value)}
          />
          <div className="fld">
            <span className="lbl-sp">&nbsp;</span>
            <div className="ft-plano">
              {PROPOSITIONS.map((proposition) => (
                <button key={proposition} type="button" className="chip" onClick={() => setPourcentage(String(proposition))}>{proposition} %</button>
              ))}
            </div>
          </div>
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
        </div>
      </div>
    </Fenetre>
  )
}

function refusDe({ mauvaisePart, mauvaisRang, sansEcheance }: { mauvaisePart: boolean; mauvaisRang: boolean; sansEcheance: boolean }, isPt: boolean): string | undefined {
  if (mauvaisePart) return isPt ? 'A percentagem deve estar entre 1 e 100.' : 'Le pourcentage doit être compris entre 1 et 100.'
  if (mauvaisRang) return isPt ? 'Verifique o n.º do adiantamento e o total.' : "Vérifiez le n° de l'acompte et le total."
  if (sansEcheance) return isPt ? 'Indique o vencimento do adiantamento.' : "Indiquez l'échéance de l'acompte."
  return undefined
}

interface RecapitulatifProps {
  base: number
  dejaEmis: number
  /** Nombre d'acomptes déjà émis. */
  emis: number
  cetAcompte: number
  reste: number
  isPt: boolean
}

/** Montants hors taxes. Dépasser la facture n'est pas interdit (acompte annulé par un avoir, correction) : l'écran le dit. */
function Recapitulatif({ base, dejaEmis, emis, cetAcompte, reste, isPt }: Readonly<RecapitulatifProps>) {
  const horsTaxes = isPt ? ['s/', 'IVA'].join(INSECABLE) : 'HT'
  const montant = (valeur: number) => `${euros(valeur)} ${horsTaxes}`
  const combien = emis > 0 ? ` (${emis})` : ''
  const cases = [
    { teinte: 'y', nom: isPt ? 'Base faturada' : 'Base facturée', valeur: base },
    { teinte: 'g', nom: (isPt ? 'Adiantamentos já emitidos' : 'Acomptes déjà émis') + combien, valeur: dejaEmis },
    { teinte: 'b', nom: isPt ? 'Este adiantamento' : 'Cet acompte', valeur: cetAcompte },
    { teinte: 'a', nom: isPt ? 'Saldo restante' : 'Solde restant', valeur: reste },
  ]
  return (
    <>
      <div className="ft-rec">
        {cases.map(({ teinte, nom, valeur }) => <div className={`jn-t tom tom-${teinte}`} key={teinte}><small>{nom}</small><b>{montant(valeur)}</b></div>)}
      </div>
      {reste < 0 && <p className="cap oc-cmsg bad" role="status">{isPt ? 'Este adiantamento ultrapassa o saldo restante.' : 'Cet acompte dépasse le solde restant.'}</p>}
    </>
  )
}

interface EcheancierProps {
  etapes: readonly EtapeDePaiement[]
  /** Numéro du devis, vide s'il n'est pas connu. */
  devis: string
  dejaEmis: readonly number[]
  choisir: (etape: EtapeDePaiement) => void
  isPt: boolean
}

/** Phrase libre du devis : plus longue que la fenêtre, elle passe à la ligne, alors que la feuille garde un bouton sur une ligne. */
const PHRASE = { ...COUPER, whiteSpace: 'normal', textAlign: 'left' } as const

/** Étapes prévues par le devis : un clic remplit la fenêtre. Une étape déjà émise se reprend, après un avoir par exemple. */
function Echeancier({ etapes, devis, dejaEmis, choisir, isPt }: Readonly<EcheancierProps>) {
  const tx = traducteurDevisBtp(isPt ? 'pt' : 'fr')
  return (
    <>
      <h3 className="oc-h3 jn-h"><Tuile icone={Wallet} teinte="a" />{isPt ? 'Plano de pagamentos do orçamento' : 'Échéancier de paiement du devis'}{devis && ` ${devis}`}</h3>
      {etapes.length === 0 && <p className="cap">{isPt ? 'Sem plano de pagamentos no orçamento.' : "Pas d'échéancier de paiement dans le devis."}</p>}
      {etapes.length > 0 && (
        <div className="ft-plano">
          {etapes.map((etape, i) => {
            const emise = dejaEmis.includes(etape.ordre)
            return (
              // Deux étapes d'un vieux devis peuvent porter le même rang.
              <button key={`${etape.ordre}-${i}`} type="button" className={emise ? 'oc-tb2 ok' : 'oc-tb2'} onClick={() => choisir(etape)}>
                <em className="jn-pc">{pourcent(etape.pourcentage).replace('%', ' %')}</em>
                <span style={PHRASE}>{tx(etape.declencheur)}{emise && ` · ✓ ${isPt ? 'já emitido' : 'déjà émis'}`}</span>
              </button>
            )
          })}
        </div>
      )}
    </>
  )
}

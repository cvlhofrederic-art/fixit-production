'use client'

import { useState } from 'react'
import { Percent, ReceiptText, Wallet } from 'lucide-react'
import type { AcompteParams } from '@/lib/acompte-prefill'
import { echeancierDe, estBrouillon, recapitulerAcompte, type EtapeDePaiement, type Facture } from '@/lib/btp/factures'
import type { LangueDocumentBtp } from '@/lib/btp/langue-documents'
import { traducteurDevisBtp } from '@/lib/devis-btp-traduction'
import { useLocale } from '@/lib/i18n/context'
import { Champ } from '../commun/Champ'
import { ChampsDAcompte, POURCENTAGE_REFUSE, useSaisieAcompte } from '../commun/ChampsDAcompte'
import { COUPER } from '../commun/classes'
import { Tuile } from '../commun/Etiquettes'
import { Fenetre } from '../commun/Fenetre'
import { euros, INSECABLE, pourcent } from '../commun/formats'

const PROPOSITIONS = [20, 30, 50] as const
const POURCENTAGE_PROPOSE = 30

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

/** « Acompte » : une part de la facture, facturée tout de suite avec son propre numéro. */
export function FenetreAcompte({ facture, factures, acomptes, langue, emettre, fermer }: Readonly<FenetreAcompteProps>) {
  const isPt = useLocale() === 'pt'
  const etapes = echeancierDe(facture)
  const [pourcentage, setPourcentage] = useState(String(POURCENTAGE_PROPOSE))
  const saisie = useSaisieAcompte({
    langue, etapes, ordre: acomptes.length + 1, total: Math.max(acomptes.length + 1, etapes.length, 1),
  })
  const [essaye, setEssaye] = useState(false)

  const part = Number(pourcentage)
  const mauvaisePart = !(part >= 1 && part <= 100)
  const emis = acomptes.filter((acompte) => !estBrouillon(acompte))
  const recapitulatif = recapitulerAcompte(facture, emis, factures, mauvaisePart ? 0 : part)

  const choisirEtape = (etape: EtapeDePaiement) => {
    setPourcentage(String(etape.pourcentage))
    saisie.choisirEtape(etape)
  }
  const valider = async () => {
    setEssaye(true)
    if (mauvaisePart || saisie.acompte === null) return
    if (await emettre({ percentage: part, ...saisie.acompte })) fermer()
  }
  const refus = mauvaisePart ? POURCENTAGE_REFUSE[isPt ? 'pt' : 'fr'] : saisie.refus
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
          <ChampsDAcompte saisie={saisie} essaye={essaye} />
        </div>
      </div>
    </Fenetre>
  )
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

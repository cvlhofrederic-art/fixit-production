import { useState } from 'react'
import { Banknote, Download, Mail, ReceiptText, Undo2 } from 'lucide-react'
import type { DevisDocument } from '@/lib/documents/liste-devis'
import { aNumeroDefinitif } from '@/lib/documents/liste-effective'
import type { Facture } from '@/lib/btp/factures'
import type { DroitsDuCompte } from '../commun/droits'
import { useUnParUn } from '../commun/Telechargements'
import { FenetreFacturer } from '../devis/FenetreFacturer'
import type { GestesSurUnDevis } from '../devis/useGestesDeDevis'
import { FenetreAvoir } from '../factures/FenetreAvoir'
import { FenetrePaiement } from '../factures/FenetrePaiement'
import { dejaUnAvoir } from '../factures/libelles'
import type { GestesSurUneFacture } from '../factures/useGestesDeFacture'
import { BoutonDeBarre } from './BarreDuBas'
import { mot } from './chiffres'
import type { DocumentOuvert } from './documentOuvert'

interface SuitesProps<Gestes> {
  ouvert: DocumentOuvert
  gestes: Gestes
  droits: DroitsDuCompte
  isPt: boolean
}

/** Ce qu'on fait d'un devis ouvert en lecture : les gestes de sa ligne dans la liste, et la même fenêtre pour le facturer. */
export function SuitesDuDevis({ ouvert: { doc, devis, annule }, gestes, droits, isPt }: Readonly<SuitesProps<GestesSurUnDevis>>) {
  const [facture, setFacture] = useState(false)
  const unParUn = useUnParUn()
  const vivant = devis !== null && !annule
  // La facture retrouve son devis par son numéro ; refusé, il ne se facture pas.
  const facturable = vivant && devis.etat !== 'refuse' && aNumeroDefinitif(devis.doc) && droits.modifie('factures')
  return (
    <>
      <BoutonDeBarre
        icone={Download} libelle={mot(isPt, 'Descarregar PDF', 'Télécharger PDF')} principal={!facturable}
        agir={() => { if (doc) unParUn(doc as unknown as DevisDocument, gestes.telechargerDevis) }}
      />
      {vivant && droits.modifie('devis') && <BoutonDeBarre icone={Mail} libelle={mot(isPt, 'Enviar por e-mail', 'Envoyer par e-mail')} agir={() => gestes.ecrireAuClient(devis)} />}
      {facturable && <BoutonDeBarre principal icone={ReceiptText} libelle={mot(isPt, 'Faturar', 'Facturer')} agir={() => setFacture(true)} />}
      {facture && devis && <FenetreFacturer devis={devis} actions={gestes} fermer={() => setFacture(false)} />}
    </>
  )
}

/** Ce qu'on fait d'une facture émise : la télécharger, l'envoyer, noter son paiement. */
export function SuitesDeLaFacture({ ouvert: { doc, facture, annule }, gestes, droits, isPt }: Readonly<SuitesProps<GestesSurUneFacture>>) {
  const [paiement, setPaiement] = useState(false)
  const unParUn = useUnParUn()
  const vivante = facture !== null && !annule && droits.modifie('factures')
  const numerotee = facture !== null && aNumeroDefinitif(facture.doc)
  const aPayer = vivante && facture.genre !== 'avoir' && facture.etat !== 'payee' && facture.etat !== 'remboursee'
  return (
    <>
      <BoutonDeBarre
        icone={Download} libelle={mot(isPt, 'Descarregar PDF', 'Télécharger PDF')} principal={!aPayer}
        agir={() => { if (doc) unParUn(doc, gestes.telechargerFacture) }}
      />
      {vivante && numerotee && <BoutonDeBarre icone={Mail} libelle={mot(isPt, 'Enviar por e-mail', 'Envoyer par e-mail')} agir={() => gestes.ecrireAuClient(facture.doc)} />}
      {aPayer && <BoutonDeBarre principal icone={Banknote} libelle={mot(isPt, 'Marcar paga', 'Marquer payée')} agir={() => setPaiement(true)} />}
      {paiement && facture && (
        <FenetrePaiement facture={facture} factures={gestes.factureDocs as Facture[]} enregistrer={gestes.enregistrerPaiements} fermer={() => setPaiement(false)} />
      )}
    </>
  )
}

const numeroOuVide = (doc: Facture): string => (aNumeroDefinitif(doc) ? doc.docNumber : '')

/** « Avoir », dans l'en-tête : au téléphone, un bouton de plus dans la barre du bas couvrirait le montant. */
export function BoutonAvoir({ ouvert: { facture, annule }, gestes, droits, isPt }: Readonly<SuitesProps<GestesSurUneFacture>>) {
  const [ouverte, setOuverte] = useState(false)
  if (!facture || annule || facture.genre === 'avoir' || !aNumeroDefinitif(facture.doc) || !droits.modifie('factures')) return null
  const existant = gestes.avoirDe(facture.doc.docNumber)
  return (
    <>
      <button
        type="button" className="btn" aria-disabled={existant !== undefined || undefined} title={existant && dejaUnAvoir(numeroOuVide(existant as Facture), isPt)}
        onClick={() => { if (!existant) setOuverte(true) }}
      >
        <Undo2 className="i" aria-hidden="true" />{mot(isPt, 'Nota de crédito', 'Avoir')}
      </button>
      {ouverte && <FenetreAvoir numero={facture.doc.docNumber} preparer={(saisi) => gestes.preparerAvoir(facture.doc, saisi)} fermer={() => setOuverte(false)} />}
    </>
  )
}

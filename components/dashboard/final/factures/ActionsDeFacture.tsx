'use client'

import type { KeyboardEvent, MouseEvent } from 'react'
import { Ban, Calendar, CircleCheck, Download, FilePlus, Mail, Send, Trash2, Undo2, type LucideIcon } from 'lucide-react'
import type { FactureSuivie } from '@/lib/btp/factures'
import { aNumeroDefinitif } from '@/lib/documents/liste-effective'
import { BoutonAction } from '../commun/Etiquettes'
import { objetDe, seSupprime } from './libelles'

/** Ce que les boutons d'une ligne déclenchent. */
export interface GestesDeFacture {
  envoyee: (facture: FactureSuivie) => void
  email: (facture: FactureSuivie) => void
  telecharger: (facture: FactureSuivie) => void
  payer: (facture: FactureSuivie) => void
  /** Supprime un brouillon, ou annule une facture émise. */
  retirer: (facture: FactureSuivie) => void
  acompte: (facture: FactureSuivie) => void
  avoir: (facture: FactureSuivie) => void
}

interface ActionsProps {
  facture: FactureSuivie
  gestes: GestesDeFacture
  /** Le compte ne peut que lire : il télécharge, rien d'autre. */
  lectureSeule: boolean
  /** Numéro de l'avoir déjà préparé ou émis sur cette facture, vide s'il n'est qu'en brouillon ; null s'il n'y en a pas. */
  avoirExistant: string | null
  /** Un acompte se prend sur un montant à payer. */
  acomptePossible: boolean
  isPt: boolean
}

/**
 * Un geste par clic : le second clic d'un double clic ouvrirait un deuxième message, ou presserait le bouton venu prendre
 * la place de celui que le premier a fait partir. Entrée restée enfoncée ne presse qu'une fois.
 */
const uneFois = (agir: () => void) => ({
  onClick: (e: MouseEvent) => { if (e.detail <= 1) agir() },
  onKeyDown: (e: KeyboardEvent) => { if (e.key === 'Enter' && e.repeat) e.preventDefault() },
})

/** Boutons d'une ligne, dans l'ordre de la maquette. */
export function ActionsDeFacture({ facture, gestes, lectureSeule, avoirExistant, acomptePossible, isPt }: Readonly<ActionsProps>) {
  const objet = objetDe(facture)
  const telecharger = <BoutonAction icone={Download} libelle={isPt ? 'Descarregar' : 'Télécharger'} objet={objet} {...uneFois(() => gestes.telecharger(facture))} />
  if (lectureSeule) return <div className="oc-acts">{telecharger}</div>

  const brouillon = facture.etat === 'brouillon'
  const numerotee = aNumeroDefinitif(facture.doc)
  const avoir = facture.genre === 'avoir'
  return (
    <div className="oc-acts">
      {brouillon && numerotee && (
        <BoutonAction icone={Send} libelle={isPt ? 'Marcar como enviada' : 'Marquer comme envoyée'} objet={objet} {...uneFois(() => gestes.envoyee(facture))} />
      )}
      <BoutonAction icone={Mail} libelle={isPt ? 'Enviar por e-mail' : 'Envoyer par e-mail'} objet={objet} disabled={!numerotee} {...uneFois(() => gestes.email(facture))} />
      {telecharger}
      {!brouillon && !avoir && facture.etat !== 'remboursee' && <BoutonPaiement facture={facture} payer={gestes.payer} isPt={isPt} />}
      <BoutonAction {...retraitDe(seSupprime(facture.doc), isPt)} objet={objet} danger {...uneFois(() => gestes.retirer(facture))} />
      {acomptePossible && (
        <BoutonEcrit icone={FilePlus} libelle={isPt ? 'Adiantamento' : 'Acompte'} objet={objet} {...uneFois(() => gestes.acompte(facture))} />
      )}
      {!brouillon && !avoir && numerotee && (
        <BoutonEcrit
          icone={Undo2} libelle={isPt ? 'Nota de crédito' : 'Avoir'} objet={objet} disabled={avoirExistant !== null}
          titre={avoirExistant === null ? undefined : dejaUnAvoir(avoirExistant, isPt)} {...uneFois(() => gestes.avoir(facture))}
        />
      )}
    </div>
  )
}

function retraitDe(suppression: boolean, isPt: boolean): { icone: LucideIcon; libelle: string } {
  return suppression ? { icone: Trash2, libelle: isPt ? 'Apagar' : 'Supprimer' } : { icone: Ban, libelle: isPt ? 'Anular' : 'Annuler' }
}

function dejaUnAvoir(numero: string, isPt: boolean): string {
  if (numero === '') return isPt ? 'Já existe uma nota de crédito em rascunho' : 'Un avoir existe déjà en brouillon'
  return isPt ? `Já existe a nota ${numero}` : `L'avoir ${numero} existe déjà`
}

function BoutonPaiement({ facture, payer, isPt }: Readonly<{ facture: FactureSuivie; payer: (facture: FactureSuivie) => void; isPt: boolean }>) {
  const commun = { objet: objetDe(facture), ...uneFois(() => payer(facture)) }
  if (facture.etat === 'payee') return <BoutonEcrit {...commun} icone={Calendar} libelle={isPt ? 'Data do pagamento' : 'Date du paiement'} />
  return <BoutonEcrit {...commun} bon icone={CircleCheck} libelle={isPt ? 'Paga' : 'Payée'} titre={isPt ? 'Marcar como paga' : 'Marquer comme payée'} />
}

interface BoutonEcritProps {
  icone: LucideIcon
  libelle: string
  objet: string
  /** Explication montrée au survol, si elle dit plus que le libellé. */
  titre?: string
  /** En vert. */
  bon?: boolean
  disabled?: boolean
  onClick: (e: MouseEvent) => void
  onKeyDown: (e: KeyboardEvent) => void
}

/** Bouton d'une ligne avec son nom ; la feuille n'en garde que l'icône quand la place manque. */
function BoutonEcrit({ icone: Icone, libelle, objet, titre = libelle, bon = false, disabled, ...geste }: Readonly<BoutonEcritProps>) {
  return (
    <button
      type="button" className={bon ? 'oc-tb2 ok so-ic' : 'oc-tb2 so-ic'} title={titre} disabled={disabled} {...geste}
      aria-label={titre.startsWith(libelle) ? `${titre} ${objet}` : `${libelle} ${objet} : ${titre}`}
    >
      <Icone className="i" aria-hidden="true" />{libelle}
    </button>
  )
}

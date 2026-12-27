import type { ReactNode } from 'react'
import { ArrowLeft, Copy, Pencil } from 'lucide-react'
import { Statut } from '../commun/Etiquettes'
import { EnTeteEcran, type Aller } from '../commun/EcranFinal'
import { jourMois } from '../commun/formats'
import type { DocumentOuvert } from './documentOuvert'

const deuxChiffres = (n: number): string => String(n).padStart(2, '0')

/** « Brouillon enregistré à 14:05 », avec le jour s'il n'est pas d'aujourd'hui ; nul si la date ne se lit pas. */
function phraseDeLEnregistrement(enregistreLe: string, aujourdhui: Date, isPt: boolean): string | null {
  const moment = new Date(enregistreLe)
  if (Number.isNaN(moment.getTime())) return null
  const heure = `${deuxChiffres(moment.getHours())}:${deuxChiffres(moment.getMinutes())}`
  const memeJour = moment.toDateString() === aujourdhui.toDateString()
  if (isPt) return memeJour ? `Rascunho guardado às ${heure}.` : `Rascunho guardado a ${jourMois(moment)} às ${heure}.`
  return memeJour ? `Brouillon enregistré à ${heure}.` : `Brouillon enregistré le ${jourMois(moment)} à ${heure}.`
}

function phraseDeLaFacture({ facture, annule }: DocumentOuvert, avoirPossible: boolean, isPt: boolean): string {
  if (annule) return isPt ? 'Fatura anulada: não pode ser alterada.' : 'Facture annulée : elle ne peut pas être modifiée.'
  if (facture?.genre === 'avoir') return isPt ? 'Nota de crédito emitida: não pode ser alterada.' : 'Avoir émis : il ne peut pas être modifié.'
  const emise = isPt ? 'Fatura emitida: não pode ser alterada.' : 'Facture émise : elle ne peut pas être modifiée.'
  if (!avoirPossible) return emise
  return `${emise} ${isPt ? 'Para a corrigir, emita uma nota de crédito.' : 'Pour la corriger, émettez un avoir.'}`
}

function phraseDuDevis({ devis, annule }: DocumentOuvert, isPt: boolean): string {
  if (!annule && devis?.etat === 'envoye') {
    return isPt ? 'Orçamento enviado, à espera da resposta do cliente. Use «Modificar» para o alterar.' : 'Devis envoyé, en attente de la réponse du client. Utilisez « Modifier » pour le changer.'
  }
  return isPt
    ? 'Documento emitido: não pode ser alterado. Use «Duplicar» para criar uma nova versão.'
    : 'Document émis : il ne peut pas être modifié. Utilisez « Dupliquer » pour créer une nouvelle version.'
}

interface EntreeDeLaPhrase {
  ouvert: DocumentOuvert
  genre: 'devis' | 'facture'
  /** Ce compte peut écrire dans l'écran. */
  peutModifier: boolean
  /** Un devis envoyé est rouvert à la saisie. */
  modification: boolean
  avoirPossible: boolean
  /** Dernier brouillon vraiment enregistré, ou nul. */
  enregistreLe: string | null
  isPt: boolean
}

/** Sous le titre : si le document s'enregistre tout seul, quand il l'a été, ou pourquoi il ne se modifie pas. */
export function phraseDeLEtat({ ouvert, genre, peutModifier, modification, avoirPossible, enregistreLe, isPt }: EntreeDeLaPhrase): string {
  if (!peutModifier) return isPt ? 'Consulta em modo de leitura.' : 'Consultation en lecture seule.'
  if (modification) {
    return isPt
      ? 'Orçamento já enviado: mantém o número, e as alterações só ficam guardadas com «Guardar as alterações».'
      : "Devis déjà envoyé : il garde son numéro, et les changements ne sont gardés qu'avec « Enregistrer les modifications »."
  }
  if (ouvert.emis) return genre === 'devis' ? phraseDuDevis(ouvert, isPt) : phraseDeLaFacture(ouvert, avoirPossible, isPt)
  const enregistre = enregistreLe && phraseDeLEnregistrement(enregistreLe, ouvert.aujourdhui, isPt)
  const numero = isPt ? 'O número definitivo é atribuído ao validar.' : 'Le numéro définitif est attribué à la validation.'
  if (enregistre) return `${enregistre} ${numero}`
  return isPt
    ? `O rascunho guarda-se assim que indicar um cliente ou uma linha. ${numero}`
    : `Le brouillon s'enregistre dès qu'un client ou une ligne est renseigné. ${numero}`
}

function titreDe({ doc, emis }: DocumentOuvert, genre: 'devis' | 'facture', isPt: boolean): string {
  if (emis && doc?.docNumber) return doc.docNumber
  if (genre === 'facture') return isPt ? 'Fatura' : 'Facture'
  if (doc) return isPt ? 'Rascunho de orçamento' : 'Brouillon de devis'
  return isPt ? 'Novo orçamento' : 'Nouveau devis'
}

interface EnTeteEditeurProps {
  ouvert: DocumentOuvert
  genre: 'devis' | 'facture'
  phrase: ReactNode
  rubrique?: string
  aller: Aller
  quitter: () => void
  lectureSeule: boolean
  /** Ouvre une copie du devis ; absent si ce n'est pas possible. */
  dupliquer?: () => void
  /** Rouvre à la saisie un devis envoyé ; absent si ce n'est pas possible. */
  modifier?: () => void
  /** « Avoir » d'une facture émise. */
  avoir?: ReactNode
  isPt: boolean
}

/** En-tête de l'éditeur : numéro ou nature du document, son état, et ce qu'on peut en faire. */
export function EnTeteEditeur({ ouvert, genre, phrase, rubrique, aller, quitter, lectureSeule, dupliquer, modifier, avoir, isPt }: Readonly<EnTeteEditeurProps>) {
  const { etat } = ouvert
  const liste = genre === 'devis' ? { nom: isPt ? 'Orçamentos' : 'Devis', vers: 'devis' } : { nom: isPt ? 'Faturas' : 'Factures', vers: 'factures' }
  return (
    <EnTeteEcran
      titre={titreDe(ouvert, genre, isPt)} sousTitre={phrase} rubrique={rubrique} aller={aller} parent={{ ...liste, aller: quitter }}
      suite={(
        <>
          <Statut ton={etat.ton}>{isPt ? etat.pt : etat.fr}</Statut>
          {lectureSeule && <span className="tag">{isPt ? 'Só leitura' : 'Lecture seule'}</span>}
        </>
      )}
      actions={(
        <>
          <button type="button" className="btn" onClick={quitter}><ArrowLeft className="i" aria-hidden="true" />{isPt ? 'Voltar à lista' : 'Retour à la liste'}</button>
          {modifier && <button type="button" className="btn" onClick={modifier}><Pencil className="i" aria-hidden="true" />{isPt ? 'Modificar' : 'Modifier'}</button>}
          {dupliquer && <button type="button" className="btn" onClick={dupliquer}><Copy className="i" aria-hidden="true" />{isPt ? 'Duplicar' : 'Dupliquer'}</button>}
          {avoir}
        </>
      )}
    />
  )
}

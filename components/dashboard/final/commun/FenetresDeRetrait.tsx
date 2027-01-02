'use client'

import { useState } from 'react'
import { Pencil, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { clientDe, travauxDe, type FacturePainel } from '@/lib/btp/painel'
import { annulerDocument } from '@/lib/documents/annulation-client'
import { useLocale } from '@/lib/i18n/context'
import { avisoRascunhoPendente } from '@/lib/invoicexpress/societes'
import { Champ } from './Champ'
import { COUPER } from './classes'
import { Fenetre } from './Fenetre'
import { NON_ENREGISTRE } from './stockage'

/** Longueur d'un motif, sur une annulation comme sur un avoir. */
export const MOTIF = { minimum: 5, maximum: 500 } as const

type Genre = 'devis' | 'facture'

/** Tout ce qui change entre un devis et une facture. */
const TEXTES = {
  devis: {
    fr: {
      ecran: 'Devis', supprimer: 'Supprimer', faite: (numero: string) => `Devis ${numero} annulé`,
      suite: (numero: string) => `Le devis ${numero} est annulé. Le numéro n'est pas réutilisé.`,
    },
    pt: {
      ecran: 'Orçamentos', supprimer: 'Eliminar', faite: (numero: string) => `Orçamento ${numero} anulado`,
      suite: (numero: string) => `O orçamento ${numero} fica anulado. O número não é reutilizado.`,
    },
  },
  facture: {
    fr: {
      ecran: 'Factures', supprimer: 'Supprimer', faite: (numero: string) => `Facture ${numero} annulée`,
      suite: (numero: string) => `La facture ${numero} est annulée et n'apparaît plus dans la liste. Le numéro n'est pas réutilisé.`,
    },
    pt: {
      ecran: 'Faturas', supprimer: 'Apagar', faite: (numero: string) => `Fatura ${numero} anulada`,
      suite: (numero: string) => `A fatura ${numero} fica anulada e deixa de aparecer na lista. O número não é reutilizado.`,
    },
  },
} as const

interface AnnulationProps {
  genre: Genre
  document: { id?: string; docNumber: string }
  /** Le client l'a déjà accepté : la fenêtre le rappelle. */
  dejaAccepte?: boolean
  /** La base l'a annulé : la liste la retire. */
  annule: () => void
  fermer: () => void
}

/** Annulation d'un document émis, avec son motif. Un refus laisse la fenêtre ouverte et le motif écrit. */
export function FenetreAnnulation({ genre, document: { id, docNumber }, dejaAccepte = false, annule, fermer }: Readonly<AnnulationProps>) {
  const isPt = useLocale() === 'pt'
  const textes = TEXTES[genre][isPt ? 'pt' : 'fr']
  const [motif, setMotif] = useState('')
  const [essaye, setEssaye] = useState(false)
  const [refus, setRefus] = useState<string | undefined>()
  const tropCourt = motif.trim().length < MOTIF.minimum
  const longueur = isPt ? `O motivo deve ter entre ${MOTIF.minimum} e ${MOTIF.maximum} caracteres.` : `Le motif doit comporter entre ${MOTIF.minimum} et ${MOTIF.maximum} caractères.`

  const valider = async () => {
    setEssaye(true)
    setRefus(undefined)
    if (tropCourt) return
    const raison = await annulerDocument({ docType: genre, docNumber, docId: id, reason: motif.trim() }, isPt).catch((error_: unknown) => {
      console.error('[documents] annulation en échec :', error_)
      return isPt ? 'Erro de rede' : 'Erreur réseau'
    })
    if (raison !== null) {
      setRefus(raison)
      return
    }
    toast.success(textes.faite(docNumber))
    annule()
    fermer()
  }
  const annuler = isPt ? 'Anular' : 'Annuler'
  return (
    <Fenetre
      suppression icone={Trash2} couleur="r" ecran={textes.ecran} titre={<>{annuler} <span className="nb">{docNumber}</span></>} action={annuler}
      erreur={essaye && tropCourt ? longueur : refus} fermer={fermer} valider={valider}
    >
      <p>
        {textes.suite(docNumber)}
        {dejaAccepte && (isPt ? ' Atenção: este orçamento já foi aceite pelo cliente.' : ' Attention : ce devis a déjà été accepté par le client.')}
      </p>
      <Champ
        genre="texte" libelle={isPt ? 'Motivo' : 'Motif'} aide={`${motif.length} / ${MOTIF.maximum}`} icone={Pencil} couleur="a" rows={3} maxLength={MOTIF.maximum}
        required value={motif} enErreur={essaye && tropCourt} onChange={(e) => setMotif(e.target.value)}
      />
    </Fenetre>
  )
}

interface BrouillonProps {
  genre: Genre
  brouillon: FacturePainel
  /** Rend faux si ce navigateur n'a pas pu l'enregistrer : le brouillon est toujours là. */
  supprimer: () => boolean
  fermer: () => void
}

/** Suppression d'un brouillon. Un refus de la base le remet dans la liste, avec un message. */
export function FenetreBrouillon({ genre, brouillon, supprimer, fermer }: Readonly<BrouillonProps>) {
  const isPt = useLocale() === 'pt'
  const { ecran, supprimer: verbe } = TEXTES[genre][isPt ? 'pt' : 'fr']
  const [erreur, setErreur] = useState<string>()
  const nom = travauxDe(brouillon) || clientDe(brouillon)
  const [avant, apres] = isPt ? ['«', '»'] : ['« ', ' »']
  const lequel = nom && ` ${avant}${nom}${apres}`
  return (
    <Fenetre
      suppression icone={Trash2} couleur="r" ecran={ecran} titre={`${verbe} ${isPt ? 'o rascunho' : 'le brouillon'}`}
      action={verbe} erreur={erreur} fermer={fermer}
      valider={() => { if (!supprimer()) setErreur(NON_ENREGISTRE[isPt ? 'pt' : 'fr']) }}
    >
      <p style={COUPER}>
        {isPt ? `${verbe} o rascunho${lequel}? Esta ação não pode ser anulada.` : `${verbe} le brouillon${lequel} ? Cette action est irréversible.`}
      </p>
      {avisoRascunhoPendente(brouillon, isPt) && <p role="alert" style={COUPER}>{avisoRascunhoPendente(brouillon, isPt)}</p>}
    </Fenetre>
  )
}

'use client'

import { useState } from 'react'
import { Pencil, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import type { Facture } from '@/lib/btp/factures'
import { clientDe, travauxDe } from '@/lib/btp/painel'
import { annulerDocument } from '@/lib/documents/annulation-client'
import { useLocale } from '@/lib/i18n/context'
import { Champ } from '../commun/Champ'
import { COUPER } from '../commun/classes'
import { Fenetre } from '../commun/Fenetre'
import { NON_ENREGISTRE } from '../commun/stockage'
import { MOTIF } from './FenetreAvoir'

interface AnnulationProps {
  facture: Facture
  /** La base l'a annulée : la liste la retire. */
  annulee: () => void
  fermer: () => void
}

/** Annulation d'une facture émise, avec son motif. Un refus laisse la fenêtre ouverte et le motif écrit. */
export function FenetreAnnulation({ facture: { id, docNumber }, annulee, fermer }: Readonly<AnnulationProps>) {
  const isPt = useLocale() === 'pt'
  const [motif, setMotif] = useState('')
  const [essaye, setEssaye] = useState(false)
  const [refus, setRefus] = useState<string | undefined>()
  const tropCourt = motif.trim().length < MOTIF.minimum
  const longueur = isPt ? `O motivo deve ter entre ${MOTIF.minimum} e ${MOTIF.maximum} caracteres.` : `Le motif doit comporter entre ${MOTIF.minimum} et ${MOTIF.maximum} caractères.`

  const valider = async () => {
    setEssaye(true)
    setRefus(undefined)
    if (tropCourt) return
    const raison = await annulerDocument({ docType: 'facture', docNumber, docId: id, reason: motif.trim() }, isPt).catch((erreur: unknown) => {
      console.error('[factures] annulation en échec :', erreur)
      return isPt ? 'Erro de rede' : 'Erreur réseau'
    })
    if (raison !== null) {
      setRefus(raison)
      return
    }
    toast.success(isPt ? `Fatura ${docNumber} anulada` : `Facture ${docNumber} annulée`)
    annulee()
    fermer()
  }
  const annuler = isPt ? 'Anular' : 'Annuler'
  return (
    <Fenetre
      suppression icone={Trash2} couleur="r" ecran={isPt ? 'Faturas' : 'Factures'} titre={<>{annuler} <span className="nb">{docNumber}</span></>} action={annuler}
      erreur={essaye && tropCourt ? longueur : refus} fermer={fermer} valider={valider}
    >
      <p>
        {isPt ? `A fatura ${docNumber} fica anulada e deixa de aparecer na lista. O número não é reutilizado.`
          : `La facture ${docNumber} est annulée et n'apparaît plus dans la liste. Le numéro n'est pas réutilisé.`}
      </p>
      <Champ
        genre="texte" libelle={isPt ? 'Motivo' : 'Motif'} aide={`${motif.length} / ${MOTIF.maximum}`} icone={Pencil} couleur="a" rows={3} maxLength={MOTIF.maximum}
        required value={motif} enErreur={essaye && tropCourt} onChange={(e) => setMotif(e.target.value)}
      />
    </Fenetre>
  )
}

interface BrouillonProps {
  brouillon: Facture
  /** Rend faux si ce navigateur n'a pas pu l'enregistrer : le brouillon est toujours là. */
  supprimer: () => boolean
  fermer: () => void
}

/** Suppression d'un brouillon. Un refus de la base le remet dans la liste, avec un message. */
export function FenetreBrouillon({ brouillon, supprimer, fermer }: Readonly<BrouillonProps>) {
  const isPt = useLocale() === 'pt'
  const [erreur, setErreur] = useState<string>()
  const nom = travauxDe(brouillon) || clientDe(brouillon)
  const [avant, apres] = isPt ? ['«', '»'] : ['« ', ' »']
  const lequel = nom && ` ${avant}${nom}${apres}`
  return (
    <Fenetre
      suppression icone={Trash2} couleur="r" ecran={isPt ? 'Faturas' : 'Factures'} titre={isPt ? 'Apagar o rascunho' : 'Supprimer le brouillon'}
      action={isPt ? 'Apagar' : 'Supprimer'} erreur={erreur} fermer={fermer}
      valider={() => { if (!supprimer()) setErreur(NON_ENREGISTRE[isPt ? 'pt' : 'fr']) }}
    >
      <p style={COUPER}>
        {isPt ? `Apagar o rascunho${lequel}? Esta ação não pode ser anulada.` : `Supprimer le brouillon${lequel} ? Cette action est irréversible.`}
      </p>
    </Fenetre>
  )
}

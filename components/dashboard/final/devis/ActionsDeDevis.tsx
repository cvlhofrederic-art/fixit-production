'use client'

import { Ban, Check, Copy, Download, Eye, Mail, ReceiptText, Trash2, X } from 'lucide-react'
import type { DevisSuivi } from '@/lib/btp/devis'
import { aNumeroDefinitif } from '@/lib/documents/liste-effective'
import { BoutonEcrit, uneFois } from '../commun/BoutonsDeLigne'
import { BoutonAction } from '../commun/Etiquettes'
import { nomDuDevis, retraitPossible } from './libelles'

/** Ce que les boutons d'une ligne déclenchent. */
export interface GestesDeDevis {
  ouvrir: (devis: DevisSuivi) => void
  email: (devis: DevisSuivi) => void
  dupliquer: (devis: DevisSuivi) => void
  telecharger: (devis: DevisSuivi) => void
  /** Supprime un brouillon, ou annule un devis émis. */
  retirer: (devis: DevisSuivi) => void
  facturer: (devis: DevisSuivi) => void
  accepter: (devis: DevisSuivi) => void
  refuser: (devis: DevisSuivi) => void
}

/** Ce que ce compte peut faire : un comptable lit les devis et peut les facturer. */
export interface DroitsSurLesDevis {
  modifier: boolean
  facturer: boolean
}

interface ActionsProps {
  devis: DevisSuivi
  gestes: GestesDeDevis
  droits: DroitsSurLesDevis
  isPt: boolean
}

/** Boutons d'une ligne, dans l'ordre de la maquette. */
export function ActionsDeDevis({ devis, gestes, droits: { modifier, facturer }, isPt }: Readonly<ActionsProps>) {
  const objet = nomDuDevis(devis)
  const { etat } = devis
  // Le serveur et la facture retrouvent un devis émis par son numéro : sans lui, ces boutons ne feraient rien.
  const numerote = aNumeroDefinitif(devis.doc)
  const facturable = etat !== 'brouillon' && etat !== 'refuse' && numerote
  return (
    <div className="oc-acts">
      <BoutonAction icone={Eye} libelle={isPt ? 'Abrir' : 'Ouvrir'} objet={objet} {...uneFois(() => gestes.ouvrir(devis))} />
      {modifier && (
        <>
          <BoutonAction icone={Mail} libelle="E-mail" objet={objet} {...uneFois(() => gestes.email(devis))} />
          <BoutonAction icone={Copy} libelle={isPt ? 'Duplicar' : 'Dupliquer'} objet={objet} {...uneFois(() => gestes.dupliquer(devis))} />
        </>
      )}
      <BoutonAction icone={Download} libelle={isPt ? 'Descarregar' : 'Télécharger'} objet={objet} {...uneFois(() => gestes.telecharger(devis))} />
      {modifier && <BoutonDeRetrait devis={devis} retirer={gestes.retirer} isPt={isPt} />}
      {facturer && facturable && (
        <BoutonEcrit icone={ReceiptText} libelle={isPt ? 'Faturar' : 'Facturer'} objet={objet} {...uneFois(() => gestes.facturer(devis))} />
      )}
      {modifier && etat === 'envoye' && numerote && (
        <>
          <BoutonEcrit icone={Check} ton="ok" libelle={isPt ? 'Aceite' : 'Accepté'} objet={objet} {...uneFois(() => gestes.accepter(devis))} />
          <BoutonEcrit icone={X} ton="bad" libelle={isPt ? 'Recusado' : 'Refusé'} objet={objet} {...uneFois(() => gestes.refuser(devis))} />
        </>
      )}
    </div>
  )
}

const RETRAITS = {
  suppression: { icone: Trash2, fr: 'Supprimer le brouillon', pt: 'Eliminar o rascunho' },
  annulation: { icone: Ban, fr: 'Annuler', pt: 'Anular' },
} as const

function BoutonDeRetrait({ devis, retirer, isPt }: Readonly<{ devis: DevisSuivi; retirer: (devis: DevisSuivi) => void; isPt: boolean }>) {
  const possible = retraitPossible(devis)
  if (possible === null) return null
  const { icone, fr, pt } = RETRAITS[possible]
  return <BoutonAction icone={icone} libelle={isPt ? pt : fr} objet={nomDuDevis(devis)} danger {...uneFois(() => retirer(devis))} />
}

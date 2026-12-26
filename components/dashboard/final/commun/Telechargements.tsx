'use client'

import { useRef } from 'react'
import { Download, X } from 'lucide-react'
import { useTelechargementGroupe } from '@/components/dashboard/documents/OutilsListeDocuments'
import { useTranslation } from '@/lib/i18n/context'
import type { Artisan } from '@/lib/types'
import { cleDuDocument } from './cleDuDocument'
import { rendreLeFocus } from './focus'

/** Devis ou facture enregistrés, tels que les outils de liste les reconnaissent. */
type DocumentDeListe = Parameters<typeof cleDuDocument>[0]

/** Un même geste à la fois par document : un double clic n'ouvre pas deux onglets et ne télécharge pas deux fichiers. */
export function useUnParUn() {
  const enCours = useRef(new Set<string>())
  return <T extends DocumentDeListe>(doc: T, produire: (doc: T) => Promise<unknown>) => {
    const cle = cleDuDocument(doc)
    if (enCours.current.has(cle)) return
    enCours.current.add(cle)
    void produire(doc).finally(() => enCours.current.delete(cle))
  }
}

interface TelechargementsProps {
  artisan: Artisan
  affichees: readonly DocumentDeListe[]
  cochees: readonly DocumentDeListe[]
  /** Clé du nom donné au fichier : « Factures », « Devis ». */
  archive: 'archiveFactures' | 'archiveDevis'
  decocher: () => void
}

/** « Tout télécharger » : les documents affichés, ou ceux qui sont cochés, en un seul fichier. */
export function Telechargements({ artisan, affichees, cochees, archive, decocher }: Readonly<TelechargementsProps>) {
  const { t, locale } = useTranslation()
  const texte = (cle: string) => t(`proDash.documentsListe.${cle}`)
  const { progression, telecharger, annuler } = useTelechargementGroupe({ artisan, locale, t, useBtpDesign: true, nomListe: texte(archive) })
  const bouton = useRef<HTMLButtonElement>(null)
  const aTelecharger = cochees.length > 0 ? cochees : affichees

  const lancer = async () => {
    const complet = await telecharger(aTelecharger)
    if (complet && cochees.length > 0) decocher()
    // Grisé pendant la préparation, le bouton a perdu le focus, ou « Annuler » a disparu avec lui.
    if (document.activeElement === document.body) rendreLeFocus(bouton.current)
  }
  let libelle = texte('toutTelecharger')
  if (progression) libelle = `${texte('preparation')} ${progression.faits}/${progression.total}`
  else if (cochees.length > 0) libelle = `${texte('telechargerSelection')} (${cochees.length})`
  return (
    <>
      <button
        type="button" className="btn" ref={bouton} title={texte(cochees.length > 0 ? 'titreSelection' : 'titreToutTelecharger')} aria-busy={progression !== null}
        disabled={progression !== null || aTelecharger.length === 0} onClick={() => { void lancer() }}
      >
        <Download className="i" aria-hidden="true" />{libelle}
      </button>
      {progression && progression.total > 1 && (
        <button type="button" className="btn" disabled={progression.annulationDemandee === true} onClick={annuler}>
          <X className="i" aria-hidden="true" />{texte(progression.annulationDemandee ? 'annulationEnCours' : 'annuler')}
        </button>
      )}
      {!progression && cochees.length > 0 && (
        <button type="button" className="btn" onClick={() => { bouton.current?.focus(); decocher() }}><X className="i" aria-hidden="true" />{texte('deselectionner')}</button>
      )}
    </>
  )
}

'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { Plus } from 'lucide-react'
import { toast } from 'sonner'
import type { ServiceBasic } from '@/lib/devis-types'
import { useLocale } from '@/lib/i18n/context'
import { Suppression } from '../../commun/Suppression'
import { useCadre } from '../cadre'
import { FenetreAjoutTableau } from './lignes/FenetreAjoutTableau'
import { FenetreCatalogue } from './lignes/FenetreCatalogue'
import { ligneVierge, prochainNumero, unitesAffichees } from './lignes/ligne'
import { TableauDeLignes } from './lignes/TableauDeLignes'
import { tableauxDuDocument } from './lignes/tables'

type FenetreOuverte = { genre: 'catalogue' | 'suppression'; cle: string } | null

/** Tableaux de lignes : main-d'œuvre, matériaux, frais, et ceux que la société ajoute. */
export function Lignes() {
  const isPt = useLocale() === 'pt'
  const { ed, lecture } = useCadre()
  const { tx } = ed
  const unites = useMemo(() => unitesAffichees(tx), [tx])
  const tableaux = tableauxDuDocument(ed)
  const [fenetre, setFenetre] = useState<FenetreOuverte>(null)
  const ouvert = tableaux.find(({ cle }) => cle === fenetre?.cle)
  const fermer = () => setFenetre(null)
  const ajout = useRef<HTMLButtonElement>(null)

  // Élément du catalogue attendu par une ligne que le logiciel vient d'ajouter : il la remplit dès qu'elle existe. Dans
  // le même geste, la ligne et son contenu s'effaceraient l'un l'autre.
  const aPoser = useRef<{ cle: string; id: number; element: ServiceBasic } | null>(null)
  useEffect(() => {
    const attendu = aPoser.current
    const cible = tableaux.find(({ cle }) => cle === attendu?.cle)
    if (!attendu || !cible?.lignes.some(({ id }) => id === attendu.id)) return
    aPoser.current = null
    cible.reprendre(attendu.id, attendu.element)
  })

  const choisir = (element: ServiceBasic, ligne: number | null) => {
    if (!ouvert) return
    const remplacee = ligne !== null && !ouvert.lignes.filter(({ id }) => id === ligne).every(ligneVierge)
    if (ligne === null) {
      aPoser.current = { cle: ouvert.cle, id: prochainNumero(ouvert.lignes), element }
      ouvert.ajouter()
    } else {
      ouvert.reprendre(ligne, element)
    }
    fermer()
    if (remplacee) toast.success(isPt ? `Linha substituída: ${element.name}` : `Ligne remplacée : ${element.name}`)
    else toast.success(isPt ? `Linha acrescentada: ${element.name}` : `Ligne ajoutée : ${element.name}`)
  }

  const eliminer = (cle: string) => {
    const tableau = tableaux.find((autre) => autre.cle === cle)
    // Un tableau encore vierge s'en va sans question ; des lignes écrites ne se perdent pas sur un clic.
    if (tableau?.lignes.every(ligneVierge)) {
      // Le bouton cliqué part avec le tableau : le clavier va au bouton qui en ajoute un.
      ajout.current?.focus({ preventScroll: true })
      tableau.eliminer?.()
    } else {
      setFenetre({ genre: 'suppression', cle })
    }
  }

  const ecranPt = ed.docType === 'devis' ? 'Orçamentos' : 'Faturas'
  const ecranFr = ed.docType === 'devis' ? 'Devis' : 'Factures'
  const ecran = isPt ? ecranPt : ecranFr
  return (
    <>
      {tableaux.map((tableau, i) => (
        <TableauDeLignes
          key={tableau.cle} tableau={tableau} unites={unites} premier={i === 0}
          ouvrirCatalogue={() => setFenetre({ genre: 'catalogue', cle: tableau.cle })} eliminer={() => eliminer(tableau.cle)}
        />
      ))}
      {!lecture && (
        <button type="button" className="btn oc-addt" ref={ajout} onClick={() => ed.setNewTableModal({ open: true, cat: 'labor', catLabel: "Main d'œuvre", name: '' })}>
          <Plus className="i" aria-hidden="true" />{isPt ? 'Adicionar uma tabela' : 'Ajouter un tableau'}
        </button>
      )}
      {ed.newTableModal.open && !lecture && <FenetreAjoutTableau ecran={ecran} />}
      {fenetre?.genre === 'catalogue' && ouvert && <FenetreCatalogue ecran={ecran} tableau={ouvert} unites={unites} choisir={choisir} fermer={fermer} />}
      {fenetre?.genre === 'suppression' && ouvert && (
        <Suppression
          ecran={ecran} titre={isPt ? 'Eliminar a tabela' : 'Supprimer le tableau'} action={isPt ? 'Eliminar' : 'Supprimer'} avecAnnuler fermer={fermer}
          supprimer={async () => { ouvert.eliminer?.(); return true }}
        >
          {isPt
            ? `Eliminar a tabela «${ouvert.nom}» e as suas linhas? Esta ação não pode ser anulada.`
            : `Supprimer le tableau « ${ouvert.nom} » et ses lignes ? Cette action est définitive.`}
        </Suppression>
      )}
    </>
  )
}

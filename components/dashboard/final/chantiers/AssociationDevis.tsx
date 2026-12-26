'use client'

import { useEffect, useEffectEvent, useState } from 'react'
import { FileText } from 'lucide-react'
import type { DevisALier } from '@/lib/btp/documents-chantier'
import { normalizeForSearch } from '@/lib/fuzzy-match'
import { useLocale } from '@/lib/i18n/context'
import { Champ } from '../commun/Champ'
import { Fenetre } from '../commun/Fenetre'
import { phraseDuManque } from '../commun/manque'
import type { FenetreProps } from './FenetresDesChantiers'
import { libelleDuDevis, limiteDesDevis, type LigneChantier } from './lignes'

type AssociationProps = Pick<FenetreProps, 'ecran' | 'documentsDeLaPage' | 'fermer'> & { chantier: LigneChantier }

/** « Associer un devis » : les devis sans chantier, ceux du même client en tête, puis les derniers numéros. */
export default function AssociationDevis({ chantier, ecran: { documents: { lireDevisALier, lierDevis } }, documentsDeLaPage, fermer }: Readonly<AssociationProps>) {
  const isPt = useLocale() === 'pt'
  const [libres, setLibres] = useState<DevisALier[] | 'non lue'>()
  const [choisi, setChoisi] = useState<string>()
  // Lue à chaque ouverture : un devis rattaché ailleurs entre-temps n'est plus proposé.
  const lire = useEffectEvent(async () => {
    const lecture = await lireDevisALier()
    return lecture?.lus ? [...lecture.devis].sort(duClientDAbord(chantier.client)) : 'non lue'
  })
  useEffect(() => {
    let montee = true
    void lire().then((lus) => { if (montee) setLibres(lus) })
    return () => { montee = false }
  }, [])

  const devis = Array.isArray(libres) ? libres : []
  const limite = limiteDesDevis(devis.length, isPt)
  const devisId = choisi ?? devis[0]?.id
  const valider = async () => {
    if (devisId && await lierDevis(devisId, chantier.id)) fermer()
  }
  return (
    <Fenetre
      ecran={isPt ? 'Obras' : 'Chantiers'} titre={isPt ? 'Associar orçamento' : 'Associer un devis'} icone={FileText} couleur="b"
      action={isPt ? 'Associar' : 'Associer'} pret={devisId !== undefined} fermer={fermer} valider={valider}
    >
      <Champ genre="liste" libelle={isPt ? 'Orçamento' : 'Devis'} icone={FileText} couleur="b" value={devisId ?? ''} onChange={(e) => setChoisi(e.target.value)}>
        {devis.length === 0 && <option value="">{absence(libres, isPt)}</option>}
        {devis.map((d) => <option key={d.id} value={d.id}>{libelleDuDevis(d, documentsDeLaPage, isPt)}</option>)}
        {limite && <option disabled>{limite}</option>}
      </Champ>
    </Fenetre>
  )
}

function absence(libres: DevisALier[] | 'non lue' | undefined, isPt: boolean): string {
  if (!libres) return isPt ? 'A carregar…' : 'Chargement…'
  if (libres === 'non lue') return phraseDuManque('non lue', isPt)
  return isPt ? 'Não há orçamentos por associar' : 'Aucun devis à associer'
}

function duClientDAbord(client: string): (a: DevisALier, b: DevisALier) => number {
  const cherche = normalizeForSearch(client)
  const autreClient = (devis: DevisALier) => Number(!cherche || normalizeForSearch(devis.client_name) !== cherche)
  return (a, b) => autreClient(a) - autreClient(b) || b.numero.localeCompare(a.numero, undefined, { numeric: true })
}

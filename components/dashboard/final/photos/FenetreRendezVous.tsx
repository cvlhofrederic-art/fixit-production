'use client'

import { useState } from 'react'
import { CalendarDays } from 'lucide-react'
import { toast } from 'sonner'
import type { PhotosDuCompte } from '@/hooks/dashboard/usePhotosChantier'
import { useLocale } from '@/lib/i18n/context'
import type { Booking } from '@/lib/types'
import { Fenetre } from '../commun/Fenetre'
import { metierDe } from '../commun/metiers'
import { ChoixUnique, type Option } from './ChoixUnique'
import { detailDuRendezVous, nomDuRendezVous, rendezVousAuChoix, serviceDuRendezVous, type LignePhoto } from './lignes'
import { messageDuRefus, nomDeLEcran } from './messages'

interface FenetreRendezVousProps extends Pick<PhotosDuCompte, 'rattacher'> {
  ligne: LignePhoto
  rendezVous: readonly Booking[]
  /** Pourquoi la liste des rendez-vous manque ; vide si elle est lue. */
  manque?: string
  relire: () => Promise<void>
  fermer: () => void
}

/** Choix du rendez-vous d'une photo. */
export default function FenetreRendezVous({ ligne, rendezVous, manque, rattacher, relire, fermer }: Readonly<FenetreRendezVousProps>) {
  const isPt = useLocale() === 'pt'
  const actuel = ligne.rendezVous?.id ?? ''
  const [choisi, setChoisi] = useState(actuel)
  const [erreur, setErreur] = useState<string>()

  const options = rendezVousAuChoix(rendezVous, actuel).map((un): Option => ({
    id: un.id, nom: serviceDuRendezVous(un, isPt), detail: detailDuRendezVous(un, isPt), ...metierDe(un.services?.name ?? ''),
  }))
  // Le rendez-vous enregistré reste visible, même si ce compte ne le lit pas.
  if (actuel && !options.some(({ id }) => id === actuel)) options.unshift({ id: actuel, nom: nomDuRendezVous(undefined, isPt), icone: CalendarDays, teinte: 'y' })

  const valider = async () => {
    if (choisi === actuel) { fermer(); return }
    setErreur(undefined)
    const issue = await rattacher(ligne.id, choisi || null)
    if (issue === 'introuvable') void relire()
    if (issue !== 'fait') { setErreur(messageDuRefus(issue, isPt)); return }
    toast.success(confirmation(rendezVous.find(({ id }) => id === choisi), isPt))
    // La carte peut quitter la grille : relire d'abord, pour que la fenêtre rende le focus à un bouton qui existe encore.
    await relire()
    fermer()
  }
  return (
    <Fenetre
      ecran={nomDeLEcran(isPt)} titre={isPt ? 'Associar a uma marcação' : 'Associer à un rendez-vous'} icone={CalendarDays} couleur="y" large
      action={isPt ? 'Associar' : 'Associer'} erreur={erreur} fermer={fermer} valider={valider}
    >
      <ChoixUnique
        nom={isPt ? 'Marcação da foto' : 'Rendez-vous de la photo'} aucun={isPt ? 'Nenhuma (dissociar)' : 'Aucun (dissocier)'}
        recherche={RECHERCHE[isPt ? 'pt' : 'fr']} options={options} choisi={choisi} onChoisir={setChoisi}
      />
      {(manque || options.length === 0) && <p className="cap">{manque ?? (isPt ? 'Nenhuma marcação criada.' : 'Aucun rendez-vous créé.')}</p>}
    </Fenetre>
  )
}

const RECHERCHE = {
  pt: { libelle: 'Pesquisar uma marcação', invite: 'Serviço, cliente, data, morada…' },
  fr: { libelle: 'Rechercher un rendez-vous', invite: 'Prestation, client, date, adresse…' },
}

function confirmation(rendezVous: Booking | undefined, isPt: boolean): string {
  if (!rendezVous) return isPt ? 'Foto dissociada' : 'Photo dissociée'
  const nom = nomDuRendezVous(rendezVous, isPt)
  return isPt ? `Foto associada à marcação «${nom}»` : `Photo associée au rendez-vous «\u00a0${nom}\u00a0»`
}

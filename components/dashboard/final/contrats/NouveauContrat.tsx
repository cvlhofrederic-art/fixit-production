'use client'

import { useState, type ReactNode } from 'react'
import { CalendarClock, CalendarDays, Euro, FilePenLine, FileText, Layers, Pencil, RefreshCw, User } from 'lucide-react'
import { toast } from 'sonner'
import type { Contrats, SaisieContrat } from '@/hooks/dashboard/useContrats'
import { referenceContrat } from '@/lib/contrats'
import { useLocale } from '@/lib/i18n/context'
import { Champ } from '../commun/Champ'
import { Fenetre } from '../commun/Fenetre'

interface NouveauContratProps extends Pick<Contrats, 'types' | 'periodicites' | 'saisie' | 'setSaisie' | 'creer'> {
  /** `<option>` proposées pour l'autre partie, qui se tape aussi librement. */
  clients?: ReactNode
  /** Le contrat est enregistré ; la fenêtre se ferme ensuite. */
  cree: () => void
  fermer: () => void
}

/** Fenêtre « Nouveau contrat ». Fermée sans créer, elle garde la saisie pour la fois suivante. */
export default function NouveauContrat({ types, periodicites, saisie, setSaisie, creer, clients, cree, fermer }: Readonly<NouveauContratProps>) {
  const isPt = useLocale() === 'pt'
  const [datesInversees, setDatesInversees] = useState(false)
  const { titre, client, type, montant, periodicite, dateDebut, dateFin, description } = saisie
  const saisir = (champs: Partial<SaisieContrat>) => {
    setDatesInversees(false)
    setSaisie({ ...saisie, ...champs })
  }
  const choix = (valeurs: readonly string[]) => valeurs.map((valeur) => <option key={valeur}>{valeur}</option>)

  const enregistrer = () => {
    const inversees = Boolean(dateDebut && dateFin && dateFin < dateDebut)
    setDatesInversees(inversees)
    const contrat = inversees ? null : creer()
    if (!contrat) return
    const reference = referenceContrat(contrat)
    toast.success(isPt ? `Contrato ${reference} criado` : `Contrat ${reference} créé`)
    cree()
    fermer()
  }

  const erreurDeDates = isPt ? 'A data de fim é anterior à data de início.' : 'La date de fin est antérieure à la date de début.'
  return (
    <Fenetre
      ecran={isPt ? 'Contratos' : 'Contrats'} titre={isPt ? 'Novo contrato' : 'Nouveau contrat'} icone={FilePenLine} couleur="a" large avecAnnuler
      action={isPt ? 'Criar o contrato' : 'Créer le contrat'} pret={client.trim() !== ''} erreur={datesInversees ? erreurDeDates : undefined}
      fermer={fermer} valider={enregistrer}
    >
      <Champ libelle={isPt ? 'Título do contrato' : 'Titre du contrat'} icone={Pencil} couleur="a" value={titre} onChange={(e) => saisir({ titre: e.target.value })} />
      <Champ
        libelle={isPt ? 'Cliente / Prestador' : 'Client / Prestataire'} icone={User} couleur="v" required autoComplete="off"
        value={client} onChange={(e) => saisir({ client: e.target.value })}
      >
        {clients}
      </Champ>
      <div className="oc-g2">
        <Champ genre="liste" libelle={isPt ? 'Tipo' : 'Type'} icone={Layers} couleur="v" value={type} onChange={(e) => saisir({ type: e.target.value })}>{choix(types)}</Champ>
        <Champ
          libelle={isPt ? 'Montante (€)' : 'Montant (€)'} icone={Euro} couleur="g" type="number" min="0" step="any"
          value={montant} onChange={(e) => saisir({ montant: e.target.value })}
        />
        <Champ
          genre="liste" libelle={isPt ? 'Periodicidade' : 'Périodicité'} icone={RefreshCw} couleur="b"
          value={periodicite} onChange={(e) => saisir({ periodicite: e.target.value })}
        >
          {choix(periodicites)}
        </Champ>
        <span />
        <Champ
          libelle={isPt ? 'Data início' : 'Date de début'} icone={CalendarDays} couleur="b" type="date"
          value={dateDebut} onChange={(e) => saisir({ dateDebut: e.target.value })}
        />
        <Champ
          libelle={isPt ? 'Data fim' : 'Date de fin'} icone={CalendarClock} couleur="a" type="date" enErreur={datesInversees}
          value={dateFin} onChange={(e) => saisir({ dateFin: e.target.value })}
        />
      </div>
      <Champ
        genre="texte" libelle={isPt ? 'Descrição' : 'Description'} icone={FileText} couleur="a" rows={3}
        value={description} onChange={(e) => saisir({ description: e.target.value })}
      />
    </Fenetre>
  )
}

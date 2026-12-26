'use client'

import { useState } from 'react'
import { CalendarClock, CalendarDays, Clock, HardHat, ListChecks, User } from 'lucide-react'
import { toast } from 'sonner'
import { MESSAGES_PERIODE, type ErreurPeriode } from '@/lib/btp/gantt-taches-devis'
import type { SaisieTache } from '@/lib/btp/taches-gantt'
import { useLocale } from '@/lib/i18n/context'
import { Champ } from '../commun/Champ'
import { Fenetre } from '../commun/Fenetre'
import { apostropheDroite } from '../commun/formats'
import ChoixDeLaCouleur from './ChoixDeLaCouleur'
import LigneDuDevis from './LigneDuDevis'
import { nomDeLEcran, nomEntier, type ChantierDate } from './lignes'
import type { FormulaireTache } from './useFormulaireTache'

interface FenetreTacheProps {
  formulaire: FormulaireTache
  chantiers: readonly ChantierDate[]
  /** Montre un chantier dans l'écran Chantiers, où se lie un devis ; absent si ce compte ne l'ouvre pas. */
  ouvrirChantier?: (id: string) => void
  /** Une tâche vient d'être ajoutée à ce chantier. */
  surCreation: (chantierId: string) => void
  fermer: () => void
}

/** Champ que chaque message demande de corriger. */
const EN_CAUSE: Readonly<Record<ErreurPeriode, (saisie: SaisieTache) => keyof SaisieTache>> = {
  jours_manquants: ({ debut }) => (debut ? 'fin' : 'debut'),
  fin_avant_debut: () => 'fin',
  heures_manquantes: ({ heureDebut }) => (heureDebut ? 'heureFin' : 'heureDebut'),
  heure_fin_avant_debut: () => 'heureFin',
}

/** Ce qui empêche de créer la tâche, et le champ où le corriger. */
function aCorriger({ ligneChoisie, erreur, saisie }: FormulaireTache, isPt: boolean): { champ: keyof SaisieTache; message: string } | undefined {
  if (!ligneChoisie) return { champ: 'ligne', message: isPt ? 'Escolha uma linha do orçamento.' : 'Choisissez une ligne du devis.' }
  return erreur ? { champ: EN_CAUSE[erreur](saisie), message: apostropheDroite(MESSAGES_PERIODE[erreur][isPt ? 'pt' : 'fr']) } : undefined
}

/** Fenêtre « Nouvelle tâche » : une ligne d'un devis du chantier, ses jours, son horaire, et qui s'en charge. */
export default function FenetreTache({ formulaire, chantiers, ouvrirChantier, surCreation, fermer }: Readonly<FenetreTacheProps>) {
  const isPt = useLocale() === 'pt'
  const [refuse, setRefuse] = useState(false)
  const { saisie, modifier, manque, enChargement, ligneChoisie } = formulaire
  // Les fautes ne se disent qu'après un premier essai, puis s'effacent dès qu'elles sont corrigées.
  const faute = refuse ? aCorriger(formulaire, isPt) : undefined
  const saisir = (champ: keyof SaisieTache) => ({
    value: saisie[champ], enErreur: faute?.champ === champ, onChange: (e: { target: { value: string } }) => modifier({ [champ]: e.target.value }),
  })
  const creer = () => {
    if (!formulaire.valider()) {
      setRefuse(true)
      return
    }
    toast.success(`${isPt ? 'Tarefa planeada:' : 'Tâche planifiée :'} ${ligneChoisie?.description ?? ''}`)
    surCreation(saisie.chantierId)
    fermer()
  }
  return (
    <Fenetre
      icone={ListChecks} couleur="y" ecran={nomDeLEcran(isPt)} titre={isPt ? 'Nova tarefa' : 'Nouvelle tâche'} erreur={faute?.message}
      action={manque ? undefined : libelleCreer(isPt)} pret={!enChargement} fermer={fermer} valider={creer}
    >
      <div className="dlg-fields tf-f">
        <Champ genre="liste" libelle={isPt ? 'Obra' : 'Chantier'} icone={HardHat} couleur="y" value={saisie.chantierId} onChange={(e) => formulaire.choisirChantier(e.target.value)}>
          {chantiers.map((chantier) => <option key={chantier.id} value={chantier.id}>{nomEntier(chantier)}</option>)}
        </Champ>
        <div><LigneDuDevis formulaire={formulaire} enErreur={faute?.champ === 'ligne'} ouvrirChantier={ouvrirChantier} fermer={fermer} /></div>
        <div className="duo2">
          <Champ type="date" libelle={isPt ? 'Dia de início' : 'Jour de début'} icone={CalendarDays} couleur="b" {...saisir('debut')} />
          <Champ type="date" libelle={isPt ? 'Dia de fim' : 'Jour de fin'} icone={CalendarClock} couleur="a" min={saisie.debut || undefined} {...saisir('fin')} />
        </div>
        <Champ
          libelle={isPt ? 'Responsável' : 'Responsable'} icone={User} couleur="v" autoComplete="off" placeholder={isPt ? 'Nome do responsável' : 'Nom du responsable'}
          {...saisir('responsable')}
        />
        <div className="duo2">
          <Champ type="time" libelle={isPt ? 'Hora de início' : 'Heure de début'} icone={Clock} couleur="b" {...saisir('heureDebut')} />
          <Champ type="time" libelle={isPt ? 'Hora de fim' : 'Heure de fin'} icone={Clock} couleur="b" {...saisir('heureFin')} />
        </div>
        <p className="cap tf-nota">{isPt ? 'Horário válido para cada dia da tarefa.' : 'Horaire valable pour chaque jour de la tâche.'}</p>
        <ChoixDeLaCouleur valeur={saisie.couleur} onChoisir={(couleur) => modifier({ couleur })} />
      </div>
    </Fenetre>
  )
}

const libelleCreer = (isPt: boolean): string => (isPt ? 'Criar tarefa' : 'Créer la tâche')

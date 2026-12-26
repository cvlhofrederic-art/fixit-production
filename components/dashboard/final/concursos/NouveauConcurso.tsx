'use client'

import { useRef, useState } from 'react'
import { CalendarClock, Euro, FileSpreadsheet, Pencil, User } from 'lucide-react'
import { toast } from 'sonner'
import type { Concursos } from '@/hooks/dashboard/useConcursos'
import { jourDeRemise, referenceDuConcurso } from '@/lib/btp/concursos'
import { useLocale } from '@/lib/i18n/context'
import { Champ } from '../commun/Champ'
import { Fenetre } from '../commun/Fenetre'
import { nomDeLEcran } from './statuts'

/** Ce qui se tape dans la fenêtre, tel quel. */
export interface SaisieDuConcurso { titre: string; client: string; date: string; montant: string }
type NomDeChamp = keyof SaisieDuConcurso

interface NouveauConcursoProps {
  saisie: SaisieDuConcurso
  setSaisie: (saisie: SaisieDuConcurso) => void
  creer: Concursos['creer']
  /** Une fois l'appel d'offres enregistré. */
  cree: () => void
  fermer: () => void
}

/** Le premier champ à corriger, et pourquoi. Seul le titre est obligatoire. `illisible` : montant mal tapé (« 12e »), que le navigateur rend vide. */
function fauteDe({ titre, date, montant }: SaisieDuConcurso, illisible: boolean, isPt: boolean): { champ: NomDeChamp; message: string } | undefined {
  if (!titre.trim()) return { champ: 'titre', message: isPt ? 'Indique o título.' : 'Indiquez le titre.' }
  if (date && !jourDeRemise(date)) return { champ: 'date', message: isPt ? 'Verifique a data de entrega.' : 'Vérifiez la date de remise.' }
  if (illisible) return { champ: 'montant', message: isPt ? 'Verifique o montante estimado.' : 'Vérifiez le montant estimé.' }
  if (Number(montant) < 0) return { champ: 'montant', message: isPt ? 'O montante não pode ser negativo.' : 'Le montant ne peut pas être négatif.' }
  return undefined
}

/** Fenêtre « Nouvel appel d'offres ». Fermée sans enregistrer, ou refusée par le serveur, elle garde la saisie. */
export default function NouveauConcurso({ saisie, setSaisie, creer, cree, fermer }: Readonly<NouveauConcursoProps>) {
  const isPt = useLocale() === 'pt'
  const [faute, setFaute] = useState<{ champ?: NomDeChamp; message: string }>()
  const montant = useRef<HTMLInputElement>(null)
  const saisir = (champs: Partial<SaisieDuConcurso>) => {
    setSaisie({ ...saisie, ...champs })
    setFaute(undefined)
  }
  const enregistrer = async () => {
    const aCorriger = fauteDe(saisie, montant.current?.validity.badInput ?? false, isPt)
    setFaute(aCorriger)
    if (aCorriger) return
    const concurso = await creer({ titre: saisie.titre.trim(), client: saisie.client.trim(), dateRemise: saisie.date, montantEstime: Number(saisie.montant) })
    if (!concurso) {
      // La raison vient dans un message à part.
      setFaute({ message: isPt ? 'O concurso não foi criado. Os dados introduzidos mantêm-se.' : "L'appel d'offres n'a pas été créé. Votre saisie est gardée." })
      return
    }
    const reference = referenceDuConcurso(concurso.id)
    toast.success(isPt ? `Concurso ${reference} criado` : `Appel d'offres ${reference} créé`)
    cree()
  }
  return (
    <Fenetre
      ecran={nomDeLEcran(isPt)} titre={isPt ? 'Novo concurso' : "Nouvel appel d'offres"} icone={FileSpreadsheet} couleur="v"
      action={isPt ? 'Criar' : 'Créer'} erreur={faute?.message} fermer={fermer} valider={enregistrer}
    >
      <Champ
        libelle={isPt ? 'Título' : 'Titre'} icone={Pencil} couleur="a" type="text" required enErreur={faute?.champ === 'titre'}
        value={saisie.titre} onChange={(e) => saisir({ titre: e.target.value })}
      />
      <Champ
        libelle={isPt ? 'Cliente (dono de obra)' : "Client (maître d'ouvrage)"} icone={User} couleur="v" type="text"
        value={saisie.client} onChange={(e) => saisir({ client: e.target.value })}
      />
      <Champ
        libelle={isPt ? 'Data de entrega' : 'Date de remise'} icone={CalendarClock} couleur="a" type="date" enErreur={faute?.champ === 'date'}
        value={saisie.date} onChange={(e) => saisir({ date: e.target.value })}
      />
      <Champ
        libelle={isPt ? 'Montante estimado (€)' : 'Montant estimé (€)'} icone={Euro} couleur="g" type="number" min="0" step="any" enErreur={faute?.champ === 'montant'}
        ref={montant} value={saisie.montant} onChange={(e) => saisir({ montant: e.target.value })}
      />
    </Fenetre>
  )
}

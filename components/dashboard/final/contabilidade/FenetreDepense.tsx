import { useState } from 'react'
import { CalendarDays, Euro, FileText, Layers, Receipt } from 'lucide-react'
import { toast } from 'sonner'
import type { Expense } from '@/hooks/dashboard/useComptabilite'
import { cleDate, dateValide } from '@/lib/agenda/dates'
import type { Country } from '@/lib/config/companyTypes'
import { useLocale } from '@/lib/i18n/context'
import { Champ } from '../commun/Champ'
import { Fenetre } from '../commun/Fenetre'
import { NON_ENREGISTRE } from '../commun/stockage'
import { choixDesCategories } from './categories'
import type { Mots } from './mots'
import { dansUneAnneeProposee } from './periode'

/** Saisie en cours, gardée par l'écran : fermée sans enregistrer, la fenêtre la retrouve. */
export interface SaisieDepense {
  description: string
  montant: string
  categorie: string
  jour: string
  notes: string
}

export const saisieVide = (aujourdhui: Date): SaisieDepense => ({ description: '', montant: '', categorie: 'materiel', jour: cleDate(aujourdhui), notes: '' })

interface FenetreDepenseProps {
  saisie: SaisieDepense
  setSaisie: (saisie: SaisieDepense) => void
  pays: Country
  aujourdhui: Date
  /** Faux si le navigateur n'a pas pu enregistrer. */
  ajouter: (depense: Required<Expense>) => boolean
  /** La dépense est enregistrée, à ce jour ; la fenêtre se ferme ensuite. */
  ajoutee: (jour: string) => void
  fermer: () => void
}

type Faute = 'description' | 'montant' | 'jour' | 'annee'
const PHRASES: Readonly<Record<Faute, Mots>> = {
  description: { pt: 'Indique a descrição.', fr: 'Indiquez la description.' },
  montant: { pt: 'Indique o montante c/IVA.', fr: 'Indiquez le montant TTC.' },
  jour: { pt: 'Indique a data.', fr: 'Indiquez la date.' },
  annee: { pt: 'Verifique o ano da data.', fr: "Vérifiez l'année de la date." },
}

function aCorriger({ description, montant, jour }: SaisieDepense, aujourdhui: Date): Faute | undefined {
  const somme = Number.parseFloat(montant)
  if (!description.trim()) return 'description'
  if (Number.isNaN(somme) || somme <= 0) return 'montant'
  if (jour && !dansUneAnneeProposee(jour, aujourdhui)) return 'annee'
  return dateValide(jour) ? undefined : 'jour'
}

/** Fenêtre « Ajouter une dépense » : elle s'enregistre dans ce navigateur, TVA comprise. */
export function FenetreDepense({ saisie, setSaisie, pays, aujourdhui, ajouter, ajoutee, fermer }: Readonly<FenetreDepenseProps>) {
  const isPt = useLocale() === 'pt'
  const langue = isPt ? 'pt' : 'fr'
  const [erreur, setErreur] = useState<{ faute?: Faute; phrase: string }>()
  const saisir = (champs: Partial<SaisieDepense>) => {
    setErreur(undefined)
    setSaisie({ ...saisie, ...champs })
  }
  const enregistrer = () => {
    const faute = aCorriger(saisie, aujourdhui)
    if (faute) {
      setErreur({ faute, phrase: PHRASES[faute][langue] })
      return
    }
    const { description, montant, categorie, jour, notes } = saisie
    const enregistree = ajouter({ label: description.trim(), amount: Number.parseFloat(montant), category: categorie, date: jour, notes: notes.trim(), id: Date.now().toString() })
    if (!enregistree) {
      setErreur({ phrase: NON_ENREGISTRE[langue] })
      return
    }
    toast.success(isPt ? 'Despesa adicionada' : 'Dépense ajoutée')
    ajoutee(jour)
    fermer()
  }
  const faute = erreur?.faute
  return (
    <Fenetre
      ecran={isPt ? 'Contabilidade' : 'Comptabilité'} titre={isPt ? 'Adicionar despesa' : 'Ajouter une dépense'} icone={Receipt} couleur="y"
      avecAnnuler action={isPt ? 'Adicionar' : 'Ajouter'} erreur={erreur?.phrase} fermer={fermer} valider={enregistrer}
    >
      <Champ
        libelle={isPt ? 'Descrição' : 'Description'} icone={FileText} couleur="a" type="text" required autoComplete="off" enErreur={faute === 'description'}
        value={saisie.description} onChange={(e) => saisir({ description: e.target.value })}
      />
      <div className="oc-g2">
        <Champ
          libelle={isPt ? 'Montante c/IVA (€)' : 'Montant TTC (€)'} icone={Euro} couleur="g" type="number" min="0" step="any" required enErreur={faute === 'montant'}
          value={saisie.montant} onChange={(e) => saisir({ montant: e.target.value })}
        />
        <Champ genre="liste" libelle={isPt ? 'Categoria' : 'Catégorie'} icone={Layers} couleur="v" value={saisie.categorie} onChange={(e) => saisir({ categorie: e.target.value })}>
          {choixDesCategories(pays, isPt).map(({ cle, nom }) => <option key={cle} value={cle}>{nom}</option>)}
        </Champ>
        <Champ
          libelle={isPt ? 'Data' : 'Date'} icone={CalendarDays} couleur="b" type="date" enErreur={faute === 'jour' || faute === 'annee'}
          value={saisie.jour} onChange={(e) => saisir({ jour: e.target.value })}
        />
      </div>
      <Champ genre="texte" libelle={isPt ? 'Notas (opcional)' : 'Notes (optionnel)'} icone={FileText} couleur="a" rows={2} value={saisie.notes} onChange={(e) => saisir({ notes: e.target.value })} />
    </Fenetre>
  )
}

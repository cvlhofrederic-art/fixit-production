'use client'

import { useId, type RefObject } from 'react'
import { Building2, Contact, Euro, Layers, Mail, MapPin, Percent, Phone, Save, User } from 'lucide-react'
import { toast } from 'sonner'
import type { SousTraitances } from '@/hooks/dashboard/useSousTraitance'
import { tauxDuPays } from '@/lib/btp/sous-traitance'
import type { Country } from '@/lib/config/companyTypes'
import { useLocale } from '@/lib/i18n/context'
import { Champ } from '../commun/Champ'
import { ChampChantier } from '../commun/ChampChantier'
import { INSECABLE, nombre } from '../commun/formats'
import type { ObrasLues } from '../commun/useObras'
import { useSaisie, type ChangerSaisie, type Faute } from '../commun/useSaisie'

/** Ce qui se tape, tel quel. */
export interface SaisieDuFormulaire {
  entreprise: string
  siret: string
  responsable: string
  email: string
  telephone: string
  adresse: string
  lot: string
  chantier_id: string
  montant: string
  taux: string
}

export const saisieVide = (taux: number): SaisieDuFormulaire => (
  { entreprise: '', siret: '', responsable: '', email: '', telephone: '', adresse: '', lot: '', chantier_id: '', montant: '', taux: String(taux) })

export interface FormulaireSousTraitantProps {
  saisie: SaisieDuFormulaire
  setSaisie: ChangerSaisie<SaisieDuFormulaire>
  /** Un envoi attend sa réponse. Tenu par l'écran : fermer puis rouvrir le formulaire n'en permet pas un second. */
  envoi: RefObject<boolean>
  ajouter: SousTraitances['ajouter']
  /** Le sous-traitant de cette saisie est enregistré. */
  ajoute: (envoyee: SaisieDuFormulaire) => void
  pays: Country
  chantiers: ObrasLues
}

/** « Nouveau sous-traitant », dans la page. Fermé sans enregistrer, ou refusé par le serveur, il garde la saisie. */
export function FormulaireSousTraitant({ saisie, setSaisie, envoi, ajouter, ajoute, pays, chantiers }: Readonly<FormulaireSousTraitantProps>) {
  const isPt = useLocale() === 'pt'
  const titre = useId()
  const { formulaire, champ, illisible, refuser } = useSaisie(saisie, setSaisie)
  const taux = tauxDuPays(pays)

  const faute = (): Faute<SaisieDuFormulaire> | undefined => {
    if (!saisie.entreprise.trim()) return { champ: 'entreprise', message: isPt ? 'Indique a empresa' : "Indiquez l'entreprise" }
    // Rien ne permet de corriger un contrat ensuite : un montant mal tapé partirait à 0 €.
    if (illisible('montant')) return { champ: 'montant', message: isPt ? 'Verifique o montante' : 'Vérifiez le montant' }
    if (Number(saisie.montant) < 0) return { champ: 'montant', message: isPt ? 'O montante não pode ser negativo' : 'Le montant ne peut pas être négatif' }
    return undefined
  }
  const enregistrer = async () => {
    // Un double clic n'ajoute qu'un sous-traitant.
    if (envoi.current) return
    const aCorriger = faute()
    if (aCorriger) {
      refuser(aCorriger)
      return
    }
    envoi.current = true
    const { montant, taux: tauxTVA, chantier_id, ...textes } = saisie
    const net = Object.fromEntries(Object.entries(textes).map(([nom, texte]) => [nom, texte.trim()])) as typeof textes
    const fait = await ajouter({
      ...net, chantier_id, chantier: chantiers.obras.find(({ id }) => id === chantier_id)?.titre ?? '', montantMarche: Number(montant), tauxTVA: Number(tauxTVA),
    })
    envoi.current = false
    // La raison d'un refus est déjà affichée.
    if (!fait) return
    toast.success(isPt ? `Subempreiteiro ${net.entreprise} adicionado` : `Sous-traitant ${net.entreprise} ajouté`)
    ajoute(saisie)
  }

  return (
    <form
      ref={formulaire} className="card se-form" aria-labelledby={titre} noValidate autoComplete="off"
      onSubmit={(e) => {
        e.preventDefault()
        void enregistrer()
      }}
    >
      <h2 className="oc-h" id={titre}>{isPt ? 'Novo subempreiteiro' : 'Nouveau sous-traitant'}</h2>
      <div className="oc-g3">
        <Champ {...champ('entreprise')} libelle={isPt ? 'Empresa' : 'Entreprise'} icone={Building2} couleur="m" type="text" required />
        <Champ {...champ('siret')} libelle={pays === 'FR' ? 'SIRET' : 'NIF / NIPC'} icone={Contact} couleur="m" type="text" inputMode="numeric" />
        <Champ {...champ('responsable')} libelle={isPt ? 'Responsável' : 'Responsable'} icone={User} couleur="v" type="text" />
        <Champ {...champ('email')} libelle="E-mail" icone={Mail} couleur="t" type="email" />
        <Champ {...champ('telephone')} libelle={isPt ? 'Telefone' : 'Téléphone'} icone={Phone} couleur="t" type="tel" />
        <Champ {...champ('adresse')} libelle={isPt ? 'Morada' : 'Adresse'} icone={MapPin} couleur="p" type="text" />
        <Champ {...champ('lot')} libelle={isPt ? 'Lote' : 'Lot'} icone={Layers} couleur="v" type="text" placeholder={isPt ? 'Ex.: Canalização' : 'Ex. : Plomberie'} />
        <ChampChantier
          {...chantiers} sansChoix={isPt ? 'Nenhuma' : 'Aucun'} valeur={saisie.chantier_id}
          onChoisir={(obra) => setSaisie((avant) => ({ ...avant, chantier_id: obra?.id ?? '' }))}
        />
        <div className="oc-g2">
          <Champ {...champ('montant')} libelle={isPt ? 'Montante s/ IVA (€)' : 'Montant HT (€)'} icone={Euro} couleur="g" type="number" min="0" step="any" />
          <Champ {...champ('taux')} genre="liste" libelle={isPt ? 'IVA' : 'TVA'} icone={Percent} couleur="y">
            {taux.map((valeur) => <option key={valeur} value={valeur}>{nombre(valeur, Number.isInteger(valeur) ? 0 : 1)}{INSECABLE}%</option>)}
          </Champ>
        </div>
      </div>
      <div className="actions">
        <button type="submit" className="btn btn-y"><Save className="i" aria-hidden="true" />{isPt ? 'Guardar' : 'Enregistrer'}</button>
      </div>
    </form>
  )
}

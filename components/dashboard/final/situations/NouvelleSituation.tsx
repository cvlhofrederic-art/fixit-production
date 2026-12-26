'use client'

import { useState } from 'react'
import { Euro, ReceiptText, User } from 'lucide-react'
import { toast } from 'sonner'
import type { Situations } from '@/hooks/dashboard/useSituations'
import { useLocale } from '@/lib/i18n/context'
import { Champ } from '../commun/Champ'
import { ChampChantier } from '../commun/ChampChantier'
import { Fenetre } from '../commun/Fenetre'
import type { Obra, ObrasLues } from '../commun/useObras'
import { numeroDe } from './etapes'

/** Ce qui se tape dans la fenêtre ; `obra` est l'identifiant du chantier choisi. */
export const SAISIE_VIDE = { obra: '', client: '', montant: '' }
type Saisie = typeof SAISIE_VIDE

/** Ce qui retient la création : un champ à corriger, ou un refus du serveur. */
type Faute = 'chantier' | 'client' | 'montant' | 'refus'
const PHRASES: Readonly<Record<Faute, { pt: string; fr: string }>> = {
  chantier: { pt: 'Selecione uma obra.', fr: 'Sélectionnez un chantier.' },
  client: { pt: 'Indique o cliente.', fr: 'Indiquez le client.' },
  montant: { pt: 'O montante do contrato não pode ser negativo.', fr: 'Le montant du contrat ne peut pas être négatif.' },
  // La raison vient dans un message à part ; celui d'une lecture ratée ne dit pas que rien n'a été créé.
  refus: { pt: 'O auto de medição não foi criado. Os dados introduzidos mantêm-se.', fr: "La situation n'a pas été créée. Votre saisie est gardée." },
}

interface NouvelleSituationProps {
  chantiers: ObrasLues
  saisie: Saisie
  setSaisie: (saisie: Saisie) => void
  creer: Situations['creer']
  fermer: () => void
}

/**
 * Fenêtre « Nouvelle situation de travaux ». Le chantier choisi apporte son client et son montant. Fermée sans enregistrer,
 * elle garde la saisie pour la fois suivante.
 */
export default function NouvelleSituation({ chantiers, saisie, setSaisie, creer, fermer }: Readonly<NouvelleSituationProps>) {
  const isPt = useLocale() === 'pt'
  const obra = chantiers.obras.find(({ id }) => id === saisie.obra)
  const { client, montant } = saisie
  const [faute, setFaute] = useState<Faute>()
  const saisir = (champs: Partial<Saisie>) => {
    setFaute(undefined)
    setSaisie({ ...saisie, ...champs })
  }
  const montantMarche = Number(montant)

  const choisir = (choisie: Obra | undefined) => {
    const repris = choisie && { client: choisie.client, montant: choisie.budget ? String(choisie.budget) : '' }
    saisir({ obra: choisie?.id ?? '', ...repris })
  }
  const aCorriger = (): Faute | undefined => {
    if (!obra) return 'chantier'
    if (!client.trim()) return 'client'
    return montantMarche < 0 ? 'montant' : undefined
  }
  const enregistrer = async () => {
    const manquante = aCorriger()
    setFaute(manquante)
    if (manquante || !obra) return
    const creee = await creer({ chantier_id: obra.id, chantier: obra.titre, client: client.trim(), montantMarche })
    if (!creee) {
      setFaute('refus')
      return
    }
    const numero = numeroDe(creee.numero, isPt)
    toast.success(isPt ? `Auto de medição ${numero} criado` : `Situation de travaux ${numero} créée`)
    setSaisie(SAISIE_VIDE)
    fermer()
  }

  return (
    <Fenetre
      ecran={isPt ? 'Autos de medição' : 'Situations de travaux'} titre={isPt ? 'Novo auto de medição' : 'Nouvelle situation de travaux'}
      icone={ReceiptText} couleur="g" action={isPt ? 'Criar' : 'Créer'} avecAnnuler
      erreur={faute && PHRASES[faute][isPt ? 'pt' : 'fr']} fermer={fermer} valider={enregistrer}
    >
      <ChampChantier {...chantiers} valeur={obra?.id ?? ''} onChoisir={choisir} required enErreur={faute === 'chantier'} />
      <Champ
        libelle={isPt ? 'Cliente' : 'Client'} icone={User} couleur="v" required enErreur={faute === 'client'}
        value={client} onChange={(e) => saisir({ client: e.target.value })}
      />
      <Champ
        libelle={isPt ? 'Montante do contrato (€)' : 'Montant du contrat (€)'} icone={Euro} couleur="g" enErreur={faute === 'montant'}
        type="number" min="0" step="any" value={montant} onChange={(e) => saisir({ montant: e.target.value })}
      />
    </Fenetre>
  )
}

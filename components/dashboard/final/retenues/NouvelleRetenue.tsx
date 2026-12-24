'use client'

import { useState } from 'react'
import { CalendarClock, Euro, Percent, ReceiptText, User } from 'lucide-react'
import { toast } from 'sonner'
import type { Retenues } from '@/hooks/dashboard/useRetenues'
import { montantDeLaRetenue, tauxAdmis } from '@/lib/btp/retenues'
import { useLocale } from '@/lib/i18n/context'
import { Champ } from '../commun/Champ'
import { ChampChantier } from '../commun/ChampChantier'
import { Fenetre } from '../commun/Fenetre'
import { euros, INSECABLE } from '../commun/formats'
import type { Obra, ObrasLues } from '../commun/useObras'

const SAISIE_VIDE = { client: '', montant: '', taux: '5', fin: '', caution: false }

interface NouvelleRetenueProps {
  chantiers: ObrasLues
  creer: Retenues['creer']
  fermer: () => void
}

/** Fenêtre « Nouvelle retenue de garantie ». Le chantier choisi apporte son client, son montant et sa date de fin. */
export default function NouvelleRetenue({ chantiers, creer, fermer }: Readonly<NouvelleRetenueProps>) {
  const isPt = useLocale() === 'pt'
  const [obra, setObra] = useState<Obra>()
  const [saisie, setSaisie] = useState(SAISIE_VIDE)
  const { client, montant, taux, fin, caution } = saisie
  const saisir = (champs: Partial<typeof SAISIE_VIDE>) => setSaisie({ ...saisie, ...champs })
  const montantMarche = Number(montant)
  const tauxRetenue = tauxAdmis(Number(taux))

  const choisir = (choisie: Obra | undefined) => {
    setObra(choisie)
    if (choisie) saisir({ client: choisie.client, montant: choisie.budget ? String(choisie.budget) : '', fin: choisie.dateFin })
  }
  const enregistrer = async () => {
    if (!obra) return
    const creee = await creer({ chantier_id: obra.id, chantier: obra.titre, client: client.trim(), montantMarche, tauxRetenue, dateFinTravaux: fin, caution })
    // Un refus est déjà expliqué par un message : la saisie reste pour un nouvel essai.
    if (!creee) return
    toast.success(isPt ? 'Retenção para garantia registada' : 'Retenue de garantie enregistrée')
    fermer()
  }

  return (
    <Fenetre
      ecran={isPt ? 'Retenções para garantia' : 'Retenues de garantie'} titre={isPt ? 'Nova retenção para garantia' : 'Nouvelle retenue de garantie'}
      icone={ReceiptText} couleur="g" action={isPt ? 'Guardar' : 'Enregistrer'} avecAnnuler
      pret={Boolean(obra && client.trim() && montantMarche > 0 && fin)} fermer={fermer} valider={enregistrer}
    >
      <ChampChantier {...chantiers} valeur={obra?.id ?? ''} onChoisir={choisir} required />
      <Champ libelle={isPt ? 'Cliente' : 'Client'} icone={User} couleur="v" required value={client} onChange={(e) => saisir({ client: e.target.value })} />
      <div className="oc-g2">
        <Champ
          libelle={isPt ? 'Montante do contrato s/ IVA (€)' : 'Montant du contrat HT (€)'} icone={Euro} couleur="g"
          type="number" min="0" step="any" aria-required value={montant} onChange={(e) => saisir({ montant: e.target.value })}
        />
        <Champ
          libelle={isPt ? 'Taxa de retenção (%)' : 'Taux de retenue (%)'} icone={Percent} couleur="y"
          type="number" min="1" max="10" step="0.5" value={taux} onChange={(e) => saisir({ taux: e.target.value })} onBlur={() => saisir({ taux: String(tauxRetenue) })}
        />
      </div>
      <Champ
        libelle={isPt ? 'Fim dos trabalhos' : 'Fin des travaux'} icone={CalendarClock} couleur="a"
        type="date" aria-required value={fin} onChange={(e) => saisir({ fin: e.target.value })}
      />
      <label className="oc-chk">
        <input type="checkbox" checked={caution} onChange={(e) => saisir({ caution: e.target.checked })} />{' '}
        {isPt ? 'Caução bancária em substituição' : 'Caution bancaire en substitution'}
      </label>
      <p className="rt-prev">
        {isPt ? 'Montante retido:' : `Montant retenu${INSECABLE}:`} {euros(montantMarche > 0 ? montantDeLaRetenue(montantMarche, tauxRetenue) : 0)}
      </p>
    </Fenetre>
  )
}

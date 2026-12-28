'use client'

import { Euro, Images, Layers, User, Wrench, type LucideIcon } from 'lucide-react'
import { useLocale } from '@/lib/i18n/context'
import { Tuile, type TeinteTuile } from '../commun/Etiquettes'
import { Fenetre } from '../commun/Fenetre'
import { ABSENT, jourMoisAnnee } from '../commun/formats'
import { useImageDePhoto } from '../commun/useImageDePhoto'
import { horsTaxe, type LigneReference } from './lignes'
import { nomDeLEcran } from './messages'

/** Une référence en grand, avec tout ce qu'on sait d'elle. */
export default function FenetreReference({ ligne, fermer }: Readonly<{ ligne: LigneReference; fermer: () => void }>) {
  const isPt = useLocale() === 'pt'
  const { url, titre, nomCategorie, maitreOuvrage, montant, specialite, ajout } = ligne
  const image = useImageDePhoto(url, titre)
  const details: ReadonlyArray<{ icone: LucideIcon; teinte: TeinteTuile; nom: string; valeur?: string }> = [
    { icone: Layers, teinte: 'v', nom: isPt ? 'Categoria' : 'Catégorie', valeur: nomCategorie },
    { icone: User, teinte: 'v', nom: isPt ? 'Dono de obra' : "Maître d'ouvrage", valeur: maitreOuvrage },
    { icone: Euro, teinte: 'g', nom: isPt ? 'Valor' : 'Montant', valeur: montant ? horsTaxe(montant, isPt) : undefined },
    { icone: Wrench, teinte: 'a', nom: isPt ? 'Especialidade' : 'Spécialité', valeur: specialite },
  ]
  // Le jour de l'ajout prend la place du nom de l'écran : les deux ensemble passeraient à la ligne sur un téléphone.
  const jour = ajout && jourMoisAnnee(ajout)
  const ajoutee = isPt ? `Adicionado a ${jour}` : `Ajouté le ${jour}`
  return (
    <Fenetre
      large icone={Images} couleur="y" titre={titre} action={isPt ? 'Fechar' : 'Fermer'} fermer={fermer}
      ecran={jour ? ajoutee : nomDeLEcran(isPt)}
    >
      <div className={`rf-big ph-img ${image.cadre}`}>{image.contenu}</div>
      <dl className="dl rf-dl jn-dl">
        {details.map(({ icone, teinte, nom, valeur }) => <div key={nom}><Tuile icone={icone} teinte={teinte} grande /><dt>{nom}</dt><dd>{valeur ?? ABSENT}</dd></div>)}
      </dl>
    </Fenetre>
  )
}

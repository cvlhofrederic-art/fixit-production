'use client'

import { useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react'
import { Euro, HardHat, Layers, Pencil } from 'lucide-react'
import { toast } from 'sonner'
import type { ReferencesDuCompte } from '@/hooks/dashboard/useReferencesChantier'
import { useLocale } from '@/lib/i18n/context'
import { CATEGORIE_PAR_DEFAUT, CATEGORIES_REFERENCES, titreDuFichier } from '@/lib/references-chantier'
import { Champ } from '../commun/Champ'
import { Fenetre } from '../commun/Fenetre'
import { nomDeLaCategorie } from './lignes'
import { nomDeLEcran, raisonDuRefus, refusDeLaPhoto } from './messages'

/** Photo choisie et ce qui est saisi avec elle : gardés par l'écran quand la fenêtre se ferme. */
export interface BrouillonReference {
  photo: File
  titre: string
  categorie: string
  maitreOuvrage: string
  montant: string
  specialite: string
}

type ChampDuBrouillon = Exclude<keyof BrouillonReference, 'photo'>
interface Faute { champ: ChampDuBrouillon; message: string }

const memeFichier = (a: File, b: File): boolean => a.name === b.name && a.size === b.size

/** La même photo choisie de nouveau retrouve sa saisie ; une autre repart du nom de son fichier. */
export function brouillonPour(photo: File, precedent?: BrouillonReference): BrouillonReference {
  if (precedent && memeFichier(precedent.photo, photo)) return precedent
  return { photo, titre: titreDuFichier(photo.name).replaceAll(/\s+/g, ' ').trim(), categorie: CATEGORIE_PAR_DEFAUT, maitreOuvrage: '', montant: '', specialite: '' }
}

function fauteDe({ titre, montant }: BrouillonReference, isPt: boolean): Faute | undefined {
  if (!titre.trim()) return { champ: 'titre', message: isPt ? 'Indique a designação da obra.' : 'Indiquez la désignation du chantier.' }
  if (montant !== '' && Number(montant) <= 0) return { champ: 'montant', message: isPt ? 'Indique um valor superior a zero, ou deixe o campo vazio.' : 'Indiquez un montant supérieur à zéro, ou laissez le champ vide.' }
  return undefined
}

/** Ce qui se range : un champ facultatif laissé vide n'y figure pas. */
const saisieDe = ({ titre, categorie, maitreOuvrage, montant, specialite }: BrouillonReference) => ({
  title: titre.trim(), category: categorie,
  ...(maitreOuvrage.trim() && { maitreOuvrage: maitreOuvrage.trim() }),
  ...(montant && { montantHT: montant }),
  ...(specialite.trim() && { corps: specialite.trim() }),
})

interface NouvelleReferenceProps extends Pick<ReferencesDuCompte, 'ajouter'> {
  brouillon: BrouillonReference
  onChanger: (brouillon: BrouillonReference) => void
  /** La photo part : ce qui serait tapé maintenant ne partirait pas avec elle. */
  enEnvoi: boolean
  /** La référence est rangée. */
  apres: () => void
  fermer: () => void
}

/** Fenêtre d'ajout : la photo vient d'être choisie, il reste à dire de quel chantier il s'agit. */
export default function NouvelleReference({ brouillon, onChanger, enEnvoi, ajouter, apres, fermer }: Readonly<NouvelleReferenceProps>) {
  const isPt = useLocale() === 'pt'
  const [faute, setFaute] = useState<Faute>()
  const [refus, setRefus] = useState<string>()
  // Écran quitté pendant l'envoi (Précédent du navigateur) : un refus se dit quand même, en notification.
  const affichee = useRef(false)
  useEffect(() => {
    affichee.current = true
    return () => { affichee.current = false }
  }, [])

  const champ = (nom: ChampDuBrouillon) => ({
    value: brouillon[nom], enErreur: faute?.champ === nom,
    onChange: (e: ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
      setFaute(undefined)
      setRefus(undefined)
      onChanger({ ...brouillon, [nom]: e.target.value })
    },
  })
  const texte = (nom: ChampDuBrouillon) => ({ ...champ(nom), readOnly: enEnvoi })
  const valider = async () => {
    setRefus(undefined)
    const aCorriger = fauteDe(brouillon, isPt)
    setFaute(aCorriger)
    if (aCorriger) return
    const issue = await ajouter(brouillon.photo, saisieDe(brouillon))
    if (issue !== 'ajoutée') {
      if (affichee.current) setRefus(raisonDuRefus(issue, isPt))
      else toast.error(refusDeLaPhoto(brouillon.photo.name, issue, isPt))
      return
    }
    toast.success(isPt ? 'Referência adicionada' : 'Référence ajoutée')
    apres()
  }
  const facultatif = (libelle: string) => `${libelle} ${isPt ? '(opcional)' : '(optionnel)'}`
  return (
    <Fenetre
      ecran={nomDeLEcran(isPt)} titre={isPt ? 'Nova obra de referência' : 'Nouveau chantier de référence'} icone={HardHat} couleur="y"
      avecAnnuler action={isPt ? 'Adicionar esta obra' : 'Ajouter ce chantier'} erreur={faute?.message ?? refus} fermer={fermer} valider={valider}
    >
      <Apercu photo={brouillon.photo} isPt={isPt} />
      <Champ required icone={HardHat} couleur="y" libelle={isPt ? 'Designação da obra' : 'Désignation du chantier'} {...texte('titre')} />
      <Champ genre="liste" icone={Layers} couleur="v" libelle={isPt ? 'Categoria' : 'Catégorie'} disabled={enEnvoi} {...champ('categorie')}>
        {CATEGORIES_REFERENCES.map((categorie) => <option key={categorie} value={categorie}>{nomDeLaCategorie(categorie, isPt)}</option>)}
      </Champ>
      <div className="oc-g2">
        <Champ icone={Pencil} couleur="a" libelle={facultatif(isPt ? 'Dono de obra' : "Maître d'ouvrage")} {...texte('maitreOuvrage')} />
        <Champ type="number" min={0} step="any" inputMode="decimal" icone={Euro} couleur="g" libelle={facultatif(isPt ? 'Valor s/ IVA (€)' : 'Montant HT (€)')} {...texte('montant')} />
      </div>
      <Champ icone={Layers} couleur="v" libelle={facultatif(isPt ? 'Especialidade' : 'Spécialité')} {...texte('specialite')} />
    </Fenetre>
  )
}

/** La photo choisie, lue sur l'appareil : elle n'est pas encore partie. */
function Apercu({ photo, isPt }: Readonly<{ photo: File; isPt: boolean }>) {
  // L'adresse créée pour l'image garde le fichier en mémoire : elle est rendue dès que l'image s'en va.
  const montrer = useCallback((image: HTMLImageElement) => {
    const adresse = URL.createObjectURL(photo)
    // encodeURI ne change rien à une adresse « blob: » ; sans lui, CodeQL voit ici un texte de la page lu comme du HTML.
    image.src = encodeURI(adresse)
    return () => URL.revokeObjectURL(adresse)
  }, [photo])
  return (
    <div className="rf-prev">
      {/* eslint-disable-next-line @next/next/no-img-element -- fichier de l'appareil, next/image ne le lit pas */}
      <img ref={montrer} alt={isPt ? 'Pré-visualização' : 'Aperçu'} />
    </div>
  )
}

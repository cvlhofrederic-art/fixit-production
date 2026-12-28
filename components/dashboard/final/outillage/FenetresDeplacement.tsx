'use client'

import { useState } from 'react'
import { Hammer, MapPin, Package, PackagePlus, Truck } from 'lucide-react'
import { toast } from 'sonner'
import { useSelectionOutils } from '@/hooks/dashboard/useInventaireOutillage'
import type { ActionsOutillage } from '@/hooks/dashboard/useOutillage'
import { chargeablesDans, nombreDeplaces } from '@/lib/btp/outillage-ecran'
import { DEPOT, emplacementDuChoix, valeurChoix } from '@/lib/btp/outillage-emplacements'
import { parGroupe, type OutilEcran } from '@/lib/btp/outillage-regles'
import { Champ } from '../commun/Champ'
import { Tuile } from '../commun/Etiquettes'
import { Fenetre } from '../commun/Fenetre'
import { accorder, INSECABLE } from '../commun/formats'
import { contenuTrie, enOutils, lieuDeLOutil, messageDuRefus, nomDeLEcran, nomDuGroupe, nomDuLieu, precisions, type Lieux } from './lignes'
import { OptionsDuLieu } from './OptionsDuLieu'

interface Deplacement {
  lieux: Lieux
  deplacer: ActionsOutillage['deplacer']
  fermer: () => void
}

// ── Déplacer une sélection, vider un véhicule ────────────────────────────────

/** Le lieu choisi et l'envoi, les mêmes pour une sélection et pour le contenu d'un véhicule. */
function useDestination({ lieux, deplacer, fermer }: Deplacement, ids: readonly string[], fait?: () => void) {
  const { isPt } = lieux
  const [valeur, setValeur] = useState(valeurChoix(DEPOT))
  const [erreur, setErreur] = useState('')
  const valider = async () => {
    const destination = emplacementDuChoix(valeur)
    const resultat = destination && await deplacer(ids, destination)
    if (!resultat) return
    if (!resultat.ok) {
      setErreur(messageDuRefus(resultat.code, isPt))
      return
    }
    toast.success(annonceDuDeplacement(nombreDeplaces(resultat.reponse, ids.length), nomDuLieu(destination, lieux), isPt))
    fait?.()
    fermer()
  }
  return { valeur, setValeur, erreur, valider }
}

function annonceDuDeplacement(n: number, ou: string, isPt: boolean): string {
  if (n === 0) return isPt ? `Nada a deslocar: já está tudo neste local (${ou})` : `Rien à déplacer${INSECABLE}: tout est déjà à cet endroit (${ou})`
  if (isPt) return `${enOutils(n, true)} ${accorder(n, 'deslocada', 'deslocadas', true)} para ${ou}`
  return `${enOutils(n, false)} ${accorder(n, 'déplacé', 'déplacés', false)} vers ${ou}`
}

interface DestinationProps {
  lieux: Lieux
  valeur: string
  choisir: (valeur: string) => void
  exclure?: string
}

function Destination({ lieux, valeur, choisir, exclure }: Readonly<DestinationProps>) {
  const { isPt } = lieux
  return (
    <Champ libelle={isPt ? 'Nova localização' : 'Nouvelle localisation'} genre="liste" icone={MapPin} couleur="p" value={valeur} onChange={(e) => choisir(e.target.value)}>
      <OptionsDuLieu lieux={lieux} valeur={valeur} exclure={exclure} />
    </Champ>
  )
}

/** Fenêtre « Déplacer la sélection ». */
export function FenetreDeplacement({ ids, deplaces, ...deplacement }: Readonly<Deplacement & { ids: readonly string[]; deplaces: () => void }>) {
  const { lieux, fermer } = deplacement
  const { isPt } = lieux
  const { valeur, setValeur, erreur, valider } = useDestination(deplacement, ids, deplaces)
  const n = ids.length
  return (
    <Fenetre
      ecran={nomDeLEcran(isPt)} titre={isPt ? 'Deslocar a seleção' : 'Déplacer la sélection'} icone={Truck} couleur="a"
      action={isPt ? 'Deslocar' : 'Déplacer'} pret={n > 0} erreur={erreur} fermer={fermer} valider={valider}
    >
      <div className="dlg-fields">
        <div className="jn-cx">
          <Tuile icone={Hammer} teinte="y" grande />
          <span className="c2"><b>{enOutils(n, isPt)} {accorder(n, isPt ? 'selecionada' : 'sélectionné', isPt ? 'selecionadas' : 'sélectionnés', isPt)}</b></span>
        </div>
        <Destination lieux={lieux} valeur={valeur} choisir={setValeur} />
      </div>
    </Fenetre>
  )
}

/** Fenêtre « Décharger » : ce qu'on sort d'un véhicule, et où on le met. */
export function FenetreDechargement({ viatura, ...deplacement }: Readonly<Deplacement & { viatura: OutilEcran }>) {
  const { lieux, fermer } = deplacement
  const { contexte, isPt } = lieux
  const contenu = contenuTrie(contexte.outils, viatura.id)
  const selection = useSelectionOutils(contenu)
  const { valeur, setValeur, erreur, valider } = useDestination(deplacement, selection.ids)
  return (
    <Fenetre
      ecran={nomDeLEcran(isPt)} titre={isPt ? `Descarregar de ${viatura.nom}` : `Décharger de ${viatura.nom}`} icone={Truck} couleur="a"
      action={isPt ? 'Descarregar' : 'Décharger'} pret={selection.ids.length > 0} erreur={erreur} fermer={fermer} valider={valider}
    >
      <div className="dlg-fields">
        <div role="group" aria-label={isPt ? 'Ferramentas a descarregar' : 'Outils à décharger'}>
          <label className="oc-chk"><input type="checkbox" checked={selection.tousCoches} onChange={selection.toutBasculer} />{isPt ? 'Selecionar tudo' : 'Tout sélectionner'}</label>
          {contenu.map(({ id, nom, quantite }) => (
            <label key={id} className="oc-chk"><input type="checkbox" checked={selection.coche(id)} onChange={() => selection.basculer(id)} />{`${nom} (${quantite})`}</label>
          ))}
        </div>
        <Destination lieux={lieux} valeur={valeur} choisir={setValeur} exclure={viatura.id} />
      </div>
    </Fenetre>
  )
}

// ── Charger dans un véhicule ─────────────────────────────────────────────────

/** Fenêtre « Charger dans … » : un outil, où qu'il soit, va dans le véhicule. */
export function FenetreChargement({ viatura, lieux, deplacer, fermer }: Readonly<Deplacement & { viatura: OutilEcran }>) {
  const { contexte, isPt } = lieux
  const groupes = parGroupe(chargeablesDans(viatura.id, contexte.outils))
  const [choisi, setChoisi] = useState('')
  const [erreur, setErreur] = useState('')
  const outil = groupes.flatMap(({ outils }) => outils).find(({ id }) => id === choisi) ?? groupes[0]?.outils[0]
  const valider = async () => {
    const resultat = outil && await deplacer([outil.id], { type: 'viatura', id: viatura.id })
    if (!resultat) return
    if (!resultat.ok) {
      setErreur(messageDuRefus(resultat.code, isPt))
      return
    }
    toast.success(isPt ? `${outil.nom} carregado em ${viatura.nom}` : `${outil.nom} chargé dans ${viatura.nom}`)
    fermer()
  }
  return (
    <Fenetre
      ecran={nomDeLEcran(isPt)} titre={isPt ? `Carregar em ${viatura.nom}` : `Charger dans ${viatura.nom}`} icone={PackagePlus} couleur="a"
      action={isPt ? 'Carregar' : 'Charger'} pret={outil !== undefined} erreur={erreur} fermer={fermer} valider={valider}
    >
      <div className="dlg-fields">
        <Champ libelle={isPt ? 'Ferramenta' : 'Outil'} genre="liste" icone={Package} couleur="a" value={outil?.id ?? ''} onChange={(e) => setChoisi(e.target.value)}>
          {groupes.map(({ groupe, outils }) => (
            <optgroup key={groupe} label={nomDuGroupe(groupe, isPt)}>
              {outils.map((propose) => <option key={propose.id} value={propose.id}>{precisions([`${propose.nom} (${propose.quantite})`, lieuDeLOutil(propose, lieux).nom])}</option>)}
            </optgroup>
          ))}
        </Champ>
      </div>
    </Fenetre>
  )
}

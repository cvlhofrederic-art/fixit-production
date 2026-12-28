'use client'

import { useState } from 'react'
import { useLocale } from '@/lib/i18n/context'
import { Filtres, type Filtre } from '../commun/BarreOutils'
import CartePhoto, { type GestesPhoto } from './CartePhoto'
import CommentCaMarche from './CommentCaMarche'
import { rendezVousPhotographies, type LignePhoto, type RendezVousPhoto } from './lignes'

const TOUTES = 'toutes'
const LIBRES = 'libres'
const AUTRES = 'autres'
/** Rendez-vous montrés d'abord ; les autres s'ajoutent à la demande. */
const RENDEZ_VOUS_RECENTS = 5

interface GaleriePhotosProps {
  lignes: readonly LignePhoto[]
  gestes: GestesPhoto
  rapportsLus: boolean
  /** Le serveur a peut-être gardé des photos plus anciennes. */
  coupee: boolean
  filtre: string
  onFiltrer: (filtre: string) => void
}

const filtreDe = ({ id, nom, couleur, photos }: RendezVousPhoto): Filtre<string> => {
  const teinte: React.CSSProperties & { '--c': string } = { '--c': couleur }
  return { id, libelle: <><i className="pg-dot" style={teinte} />{nom}</>, nombre: photos }
}

/** Filtres, mode d'emploi et grille des photos. */
export default function GaleriePhotos({ lignes, gestes, rapportsLus, coupee, filtre, onFiltrer }: Readonly<GaleriePhotosProps>) {
  const isPt = useLocale() === 'pt'
  const [tous, setTous] = useState(false)
  const rendezVous = rendezVousPhotographies(lignes)
  // Le dernier rendez-vous filtré a pu perdre ses photos : on revient à toutes.
  const actif = filtre === LIBRES || rendezVous.some(({ id }) => id === filtre) ? filtre : TOUTES
  const rang = rendezVous.findIndex(({ id }) => id === actif)
  // Un seul caché : son filtre prend la place du bouton qui le montrerait. Le filtre choisi, lui, reste toujours visible.
  const toutMontrer = tous || rendezVous.length === RENDEZ_VOUS_RECENTS + 1 || rang >= RENDEZ_VOUS_RECENTS
  const montres = toutMontrer ? rendezVous : rendezVous.slice(0, RENDEZ_VOUS_RECENTS)
  const caches = rendezVous.length - montres.length

  const choix: Filtre<string>[] = [
    { id: TOUTES, libelle: isPt ? 'Todas' : 'Toutes', nombre: lignes.length },
    { id: LIBRES, libelle: isPt ? 'Não associadas' : 'Non associées', nombre: lignes.filter(({ rendezVous: lie }) => !lie).length },
    ...montres.map(filtreDe),
  ]
  if (caches > 0) choix.push({ id: AUTRES, libelle: isPt ? 'Outras marcações' : 'Autres rendez-vous', nombre: caches })
  const choisir = (id: string) => { if (id === AUTRES) setTous(true); else onFiltrer(id) }

  const montrees = lignes.filter(({ rendezVous: lie }) => actif === TOUTES || (actif === LIBRES ? !lie : lie?.id === actif))
  return (
    <>
      <Filtres classe="fo-chips" libelle={isPt ? 'Filtrar fotos' : 'Filtrer les photos'} choix={choix} actif={actif} onChoisir={choisir} />
      <CommentCaMarche />
      {montrees.length > 0
        ? <div className="fo-g">{montrees.map((ligne) => <CartePhoto key={ligne.id} ligne={ligne} gestes={gestes} rapportsLus={rapportsLus} />)}</div>
        : <p className="vazio">{isPt ? 'Nenhuma foto neste filtro.' : 'Aucune photo pour ce filtre.'}</p>}
      {coupee && <p className="vazio">{isPt ? 'Lista incompleta: as fotos mais antigas podem não aparecer' : 'Liste incomplète : les photos les plus anciennes peuvent manquer'}</p>}
    </>
  )
}

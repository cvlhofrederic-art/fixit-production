'use client'

import { useLayoutEffect, useRef } from 'react'
import type { DemandeLue } from '@/lib/btp/bilan-demandes-de-prix'
import { useLocale } from '@/lib/i18n/context'
import { classes, couperUnMotLong } from '../commun/classes'
import { LienEcran } from '../commun/EcranFinal'
import { Statut, Tuile } from '../commun/Etiquettes'
import { rendreLeFocus } from '../commun/focus'
import { ABSENT, jourMoisAnnee } from '../commun/formats'
import { metierDe } from '../commun/metiers'
import { TableauAdaptatif, type Colonne } from '../commun/TableauAdaptatif'
import { dire, ETATS, nomDeLEcran } from './textes'

/** Demande dont on vient de refermer le détail, et le défilement de la liste quand on l'a ouverte. */
export interface Retour { id: string; hauteur: number }

interface ListeDesDemandesProps {
  demandes: readonly DemandeLue[]
  retour: Retour | null
  onOuvrir: (id: string, hauteur: number) => void
}

const LONGUEUR_DU_MESSAGE = 70
const zoneDe = (element: HTMLElement | null) => element?.closest('.v5-ct')

/** Tuile du métier que dit un intitulé, sans sa famille. */
export function TuileDuMetier({ intitule }: Readonly<{ intitule: string }>) {
  const { icone, teinte } = metierDe(intitule)
  return <Tuile icone={icone} teinte={teinte} />
}

/** Tableau des demandes de prix ; une ligne ouvre son détail. */
export function ListeDesDemandes({ demandes, retour, onOuvrir }: Readonly<ListeDesDemandesProps>) {
  const isPt = useLocale() === 'pt'
  const carte = useRef<HTMLElement>(null)
  // En revenant d'un détail, la liste reprend où on l'avait laissée, sur la même ligne.
  useLayoutEffect(() => {
    const zone = zoneDe(carte.current)
    if (!retour || !zone) return
    zone.scrollTop = retour.hauteur
    const lignes = Array.from(zone.querySelectorAll<HTMLElement>('[data-cf]'))
    rendreLeFocus(lignes.find((ligne) => ligne.dataset.cf === retour.id) ?? null, { preventScroll: true })
  }, [retour])
  const ouvrir = (id: string) => onOuvrir(id, zoneDe(carte.current)?.scrollTop ?? 0)

  const colonnes: readonly Colonne<DemandeLue>[] = [
    { id: 'titre', titre: isPt ? 'Pedido de cotação' : 'Demande de prix', telephone: ['titre'], cellule: (demande) => <Intitule {...demande} isPt={isPt} /> },
    { id: 'articles', titre: isPt ? 'Artigos' : 'Articles', classe: 'num', telephone: ['moitie', 4], cellule: ({ produits }) => produits.length },
    {
      id: 'offres', titre: isPt ? 'Propostas' : 'Offres', classe: 'num', telephone: ['moitie', 5],
      cellule: ({ recues }) => <span className={classes('cf-n', recues.length > 0 && 'on')}>{recues.length}</span>,
    },
    { id: 'statut', titre: isPt ? 'Estado' : 'Statut', telephone: ['statut'], cellule: ({ etat }) => <Statut ton={ETATS[etat].ton}>{dire(ETATS[etat], isPt)}</Statut> },
    {
      id: 'date', titre: isPt ? 'Data' : 'Date', etroit: { etape: 0, sous: 'statut' }, telephone: ['reference'],
      cellule: ({ creeeLe }) => (creeeLe ? jourMoisAnnee(creeeLe) : ABSENT),
    },
    {
      id: 'ouvrir', titre: <span className="ax-sr">{isPt ? 'Detalhe' : 'Détail'}</span>, classeCellule: 'r', telephone: ['actions'],
      cellule: ({ id, titre }) => <LienEcran className="cf-ver" vers="rfq_btp" aller={() => ouvrir(id)}>{isPt ? 'Ver' : 'Voir'} →<span className="ax-sr"> {titre}</span></LienEcran>,
    },
  ]
  return (
    <article className="card tcard" ref={carte}>
      <TableauAdaptatif
        libelle={nomDeLEcran(isPt)} className="tbl cf-tbl" colonnes={colonnes} lignes={demandes} cleDe={({ id }) => id} jusqua={retour?.id}
        attributsLigne={({ id }) => ({ className: 'co-row', 'data-cf': id })} onOuvrir={({ id }) => ouvrir(id)}
        vide={isPt ? 'Sem pedidos de cotação' : 'Aucune demande de prix'}
      />
    </article>
  )
}

function Intitule({ titre, message, isPt }: Readonly<{ titre: string; message: string; isPt: boolean }>) {
  const debut = message.length > LONGUEUR_DU_MESSAGE ? `${message.slice(0, LONGUEUR_DU_MESSAGE)}…` : message
  return (
    <span className="c-ic">
      <TuileDuMetier intitule={titre} />
      <span className="c2">
        <b style={couperUnMotLong(titre)}>{titre || ABSENT}</b>
        <small style={couperUnMotLong(debut)}>{debut || (isPt ? 'Sem mensagem' : 'Aucun message')}</small>
      </span>
    </span>
  )
}

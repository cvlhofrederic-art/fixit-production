'use client'

import { useRef } from 'react'
import type { BilanDesDemandes } from '@/lib/btp/bilan-demandes-de-prix'
import { useLocale } from '@/lib/i18n/context'
import { Carte } from '../commun/Carte'
import { entrerBarres } from '../commun/CarteBarres'
import { classes, couperUnMotLong } from '../commun/classes'
import { Categorie } from '../commun/Etiquettes'
import { ABSENT, euros, eurosSignes, jourMoisAnnee } from '../commun/formats'
import { COULEURS } from '../commun/traces'
import { useEntree } from '../commun/useEntree'
import { useMiseEnAvant } from '../commun/useMiseEnAvant'
import { TuileDuMetier } from './ListeDesDemandes'

/** Barre d'une offre qui n'est pas la moins chère. */
const AUTRE_OFFRE = '#D5D5CE'

/** Les prix reçus pour chaque demande, côte à côte ; rien tant qu'aucune n'en a deux. */
export function Comparatif({ comparees }: Readonly<Pick<BilanDesDemandes, 'comparees'>>) {
  const isPt = useLocale() === 'pt'
  const liste = useRef<HTMLUListElement>(null)
  useEntree(liste, entrerBarres)
  const { cible, gestes } = useMiseEnAvant()
  if (comparees.length === 0) return null
  const maximum = Math.max(...comparees.flatMap(({ demande }) => demande.recues.map(({ prix }) => prix)), 1)
  return (
    <section className="mt2">
      <Carte
        titre={isPt ? 'Comparação das propostas' : 'Comparatif des offres'} fort className={classes('es-bh pares', cible !== null && 'hov')}
        sousTitre={isPt ? 'Preço sem IVA por pedido, a melhor proposta a verde' : 'Prix HT par demande, la meilleure offre en vert'}
      >
        <ul className="bh" ref={liste}>
          {comparees.map(({ demande: { id, titre, creeeLe, recues }, economie }) => (
            <li key={id} className={classes(cible === id && 'ax-h')} {...gestes(id)}>
              <div className="bh-t">
                <TuileDuMetier intitule={titre} />
                <span><b style={couperUnMotLong(titre)}><span>{titre || ABSENT}</span></b><small><span>{isPt ? 'pedido de' : 'demande du'} {creeeLe ? jourMoisAnnee(creeeLe) : ABSENT}</span></small></span>
                {economie > 0 && <Categorie teinte="green">{eurosSignes(-economie)}</Categorie>}
              </div>
              {recues.map(({ id: offre, fournisseur, prix }) => (
                <div className="par" key={offre}>
                  <span><span>{fournisseur || ABSENT}</span></span>
                  <div className="bh-b"><i style={{ width: `${((prix / maximum) * 100).toFixed(1)}%`, background: prix === recues[0].prix ? COULEURS.g : AUTRE_OFFRE }} /></div>
                  <b>{euros(prix)}</b>
                </div>
              ))}
            </li>
          ))}
        </ul>
      </Carte>
    </section>
  )
}

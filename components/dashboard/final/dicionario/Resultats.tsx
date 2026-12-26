'use client'

import type { ReactNode } from 'react'
import type { ResultatsDictionnaire } from '@/lib/dictionnaire-materiaux'
import { extrait } from '@/lib/dictionnaire-materiaux/affichage'
import { Compteur } from '../commun/Etiquettes'
import { apostropheDroite, nombre } from '../commun/formats'
import { useDicionario } from './contexte'
import { LigneDeMateriau, LigneDeSituation } from './Lignes'
import { ListeACompleter } from './ListeACompleter'

const PREMIERES_SITUATIONS = 12
const PREMIERS_MATERIAUX = 24

interface ResultatsProps {
  requete: string
  resultats: ResultatsDictionnaire
  rienTrouve: boolean
}

/** Ce que la recherche a trouvé, les plus proches d'abord ; le compteur dit le vrai nombre, même si la liste s'arrête avant. */
export function Resultats({ requete, resultats: { situations, materiaux }, rienTrouve }: Readonly<ResultatsProps>) {
  const { isPt, libelles } = useDicionario()
  const aide = rienTrouve ? ` ${apostropheDroite(libelles.aucunResultatAide)}` : ''
  return (
    <div className="es-g">
      <CarteDeResultats titre={libelles.situations} total={situations.length} vide={(isPt ? 'Nenhuma situação encontrada.' : 'Aucune situation trouvée.') + aide}>
        <ListeACompleter
          liste={`situations:${requete}`} de="situation" elements={situations.map(({ element }) => element)} premieres={PREMIERES_SITUATIONS}
        >
          {(situation) => <LigneDeSituation situation={situation} avecDomaine decrite />}
        </ListeACompleter>
      </CarteDeResultats>
      <CarteDeResultats titre={libelles.materiaux} total={materiaux.length} vide={isPt ? 'Nenhum material encontrado.' : 'Aucun matériau trouvé.'}>
        <ListeACompleter
          liste={`materiaux:${requete}`} de="materiau" elements={materiaux.map(({ element }) => element)} premieres={PREMIERS_MATERIAUX}
        >
          {(materiau) => <LigneDeMateriau materiau={materiau} note={extrait(materiau.usage)} />}
        </ListeACompleter>
      </CarteDeResultats>
    </div>
  )
}

function CarteDeResultats({ titre, total, vide, children }: Readonly<{ titre: string; total: number; vide: string; children: ReactNode }>) {
  return (
    <article className="card">
      <div className="card-h"><h2 className="card-t">{titre}</h2><Compteur>{nombre(total)}</Compteur></div>
      {total > 0 ? children : <p className="vazio">{vide}</p>}
    </article>
  )
}

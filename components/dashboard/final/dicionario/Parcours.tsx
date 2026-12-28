'use client'

import type { SousFamille } from '@/lib/dictionnaire-materiaux'
import { Tuile } from '../commun/Etiquettes'
import { apparenceDeLaFamille, apparenceDuDomaine, type Apparence } from './apparences'
import type { BilanDuDictionnaire } from './bilan'
import { useDicionario } from './contexte'
import { LigneDeSituation } from './Lignes'
import { ListeACompleter, VoirTout } from './ListeACompleter'

const PREMIERES_SITUATIONS = 3
const PREMIERS_MATERIAUX = 5
/** Un nom long passe sur deux lignes : sa pastille grandit avec lui. Sur une ligne, elle garde sa hauteur. */
const PASTILLE = { height: 'auto', minHeight: 34, paddingBlock: 6, textAlign: 'left' } as const

/** Tout le dictionnaire, rangé : les situations par type d'ouvrage, les matériaux par famille. */
export function Parcours({ bilan }: Readonly<{ bilan: BilanDuDictionnaire }>) {
  const { isPt, dico, libelles } = useDicionario()
  return (
    <div className="es-g">
      <article className="card">
        <div className="card-h"><h2 className="card-t">{isPt ? libelles.parDomaine : "Situations par type d'ouvrage"}</h2></div>
        {bilan.domaines.map(({ id, nom, situations }) => (
          <section key={id} className="dm-grp">
            <TitreDuGroupe apparence={apparenceDuDomaine(id)} nom={nom} nombre={situations.length} />
            <ListeACompleter liste={`domaine:${id}`} de="situation" elements={situations} premieres={PREMIERES_SITUATIONS}>
              {(situation) => <LigneDeSituation situation={situation} />}
            </ListeACompleter>
          </section>
        ))}
      </article>
      <article className="card">
        <div className="card-h"><h2 className="card-t">{libelles.parFamille}</h2></div>
        {bilan.familles.map((famille) => (
          <section key={famille.id} className="dm-grp">
            <TitreDuGroupe apparence={apparenceDeLaFamille(famille.id)} nom={famille.nom} nombre={famille.materiaux.length} />
            <MateriauxDeLaFamille famille={famille} sousFamilles={dico.familles.find(({ id }) => id === famille.id)?.sousFamilles ?? []} />
          </section>
        ))}
      </article>
    </div>
  )
}

function TitreDuGroupe({ apparence, nom, nombre }: Readonly<{ apparence: Apparence; nom: string; nombre: number }>) {
  return <h3 className="dm-gt"><Tuile {...apparence} /><span>{nom}</span><em>{nombre}</em></h3>
}

interface MateriauxDeLaFamilleProps {
  famille: BilanDuDictionnaire['familles'][number]
  sousFamilles: readonly SousFamille[]
}

/** Les premiers matériaux d'une famille ; dépliée, tous, rangés par sous-famille. */
function MateriauxDeLaFamille({ famille: { id, materiaux }, sousFamilles }: Readonly<MateriauxDeLaFamilleProps>) {
  const { estDepliee, ouvrir } = useDicionario()
  const liste = `famille:${id}`
  const depliee = estDepliee(liste)
  const { teinte } = apparenceDeLaFamille(id)
  const pastilles = (montres: typeof materiaux) => montres.map((materiau) => (
    <button
      key={materiau.id} type="button" className={`chip tom tom-${teinte}`} style={PASTILLE}
      data-fiche={`materiau:${materiau.id}`} onClick={(e) => ouvrir({ type: 'materiau', id: materiau.id }, e.currentTarget)}
    >
      {materiau.nom}
    </button>
  ))
  // « Ver os 43 materiais » reste le même bouton, dépliée ou non : le clavier ne perd pas sa place.
  return (
    <>
      {depliee && sousFamilles.map((sousFamille) => ({ ...sousFamille, siens: materiaux.filter((materiau) => materiau.sousFamille === sousFamille.id) }))
        .filter(({ siens }) => siens.length > 0)
        .map(({ id: cle, nom, description, siens }) => (
          <div key={cle} className="es-esp"><h4 className="cap" title={description || undefined}>{nom}</h4><div className="dm-chips">{pastilles(siens)}</div></div>
        ))}
      <div className="dm-chips">
        {!depliee && pastilles(materiaux.slice(0, PREMIERS_MATERIAUX))}
        {materiaux.length > PREMIERS_MATERIAUX && <VoirTout liste={liste} de="materiau" nombre={materiaux.length} classe="chip" />}
      </div>
    </>
  )
}

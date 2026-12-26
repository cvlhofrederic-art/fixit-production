'use client'

import { ExternalLink, Hammer, Info, Lightbulb, Package, Store } from 'lucide-react'
import { lienVersEnseigne, situationsUtilisant, type Materiau, type Situation } from '@/lib/dictionnaire-materiaux'
import { SITUATIONS_VISIBLES } from '@/lib/dictionnaire-materiaux/affichage'
import { COUPER } from '../commun/classes'
import { Tuile } from '../commun/Etiquettes'
import { POINT } from '../commun/formats'
import { apparenceDeLaFamille } from './apparences'
import { CadreDeFiche } from './CadreDeFiche'
import { useDicionario } from './contexte'
import { LigneDeSituation } from './Lignes'
import { ListeACompleter } from './ListeACompleter'
import { combien } from './textes'

/** À quoi ce matériau sert dans cette situation. */
const noteDe = ({ etapes }: Situation, idMateriau: string): string | undefined =>
  etapes.flatMap(({ materiaux }) => materiaux).find(({ id, note }) => id === idMateriau && note)?.note

const majuscule = (texte: string): string => texte.charAt(0).toUpperCase() + texte.slice(1)

/** Un matériau : son usage, les situations où il sert et les magasins où il a été trouvé. */
export function FicheDeMateriau({ materiau, retour }: Readonly<{ materiau: Materiau; retour: () => void }>) {
  const { isPt, dico, libelles } = useDicionario()
  const { id, nom, usage, aSavoir, conditionnement, aussiAppele } = materiau
  const famille = dico.familles.find((f) => f.id === materiau.famille)
  const sousFamille = famille?.sousFamilles.find((s) => s.id === materiau.sousFamille)
  const situations = situationsUtilisant(dico, id)
  const apparence = apparenceDeLaFamille(materiau.famille)
  const faits = [
    { icone: Hammer, nom: libelles.usage, texte: usage },
    { icone: Lightbulb, nom: libelles.aSavoir, texte: aSavoir },
    { icone: Package, nom: isPt ? libelles.conditionnement : 'Conditionnement habituel', texte: conditionnement },
    { icone: Info, nom: libelles.aussiAppele, texte: majuscule(aussiAppele.join(', ')) },
  ]
  const enseignes = dico.enseignes.filter((e) => materiau.enseignes.includes(e.id))
  return (
    <CadreDeFiche
      apparence={apparence} rangement={famille?.nom} titre={nom} retour={retour}
      resume={<span>{sousFamille?.nom}{situations.length > 0 && <>{sousFamille && POINT}{combien(situations.length, 'situation', isPt)}</>}</span>}
    >
      <div className="dm-fa">
        {faits.filter(({ texte }) => texte).map(({ icone, nom: fait, texte }) => (
          <div key={fait}><Tuile icone={icone} teinte={apparence.teinte} /><dl><dt>{fait}</dt><dd style={COUPER}>{texte}</dd></dl></div>
        ))}
      </div>
      <div className="es-g">
        {situations.length > 0 && (
          <section className="dm-sc">
            <div className="dm-h"><h3>{libelles.utiliseDans}</h3></div>
            <ListeACompleter
              liste={`materiau:${id}`} de="situation" elements={situations} premieres={SITUATIONS_VISIBLES}
            >
              {(situation) => <LigneDeSituation situation={situation} avecDomaine note={noteDe(situation, id)} />}
            </ListeACompleter>
          </section>
        )}
        {enseignes.length > 0 && (
          <section className="dm-sc">
            <div className="dm-h"><h3>{isPt ? libelles.ouTrouver : 'Où trouver'}</h3></div>
            <div className="dm-lj">
              {enseignes.map((enseigne) => (
                <a key={enseigne.id} className="btn" href={lienVersEnseigne(enseigne, materiau)} target="_blank" rel="noopener noreferrer">
                  <Tuile icone={Store} teinte={enseigne === dico.enseignes[0] ? 'g' : 'b'} /><span>{libelles.voirChez(enseigne.nom)}</span><ExternalLink className="i ext" aria-hidden="true" />
                </a>
              ))}
              <p className="cap">{libelles.stockAConfirmer}</p>
            </div>
          </section>
        )}
      </div>
    </CadreDeFiche>
  )
}

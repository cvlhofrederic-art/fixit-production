'use client'

import { ChevronRight } from 'lucide-react'
import { lienVersEnseigne, type EtapeResolue, type LigneMateriau, type Materiau, type Situation } from '@/lib/dictionnaire-materiaux'
import { extrait } from '@/lib/dictionnaire-materiaux/affichage'
import { couperUnMotLong } from '../commun/classes'
import { Categorie, Tuile } from '../commun/Etiquettes'
import { POINT } from '../commun/formats'
import { apparenceDeLaFamille, apparenceDuDomaine, type Teinte } from './apparences'
import { materiauxDe, teintesDe } from './bilan'
import { useDicionario } from './contexte'
import { combien } from './textes'

/** Couleurs des matériaux d'une situation. */
export function Points({ teintes }: Readonly<{ teintes: readonly Teinte[] }>) {
  return <span className="dm-fx" aria-hidden="true">{teintes.map((teinte) => <i key={teinte} className={`tom-${teinte}`} />)}</span>
}

const Suite = () => <ChevronRight className="i chv" aria-hidden="true" />

interface LigneDeSituationProps {
  situation: Situation
  /** Hors de son groupe : sa tuile et son type d'ouvrage. */
  avecDomaine?: boolean
  /** À quoi le matériau y sert, sur sa fiche. */
  note?: string
  /** Début de sa description, dans les résultats d'une recherche. */
  decrite?: boolean
}

/** Une situation du dictionnaire ; un clic ouvre sa fiche. */
export function LigneDeSituation({ situation, avecDomaine = false, note, decrite = false }: Readonly<LigneDeSituationProps>) {
  const { isPt, dico, materiauxParId, ouvrir } = useDicionario()
  const { id, domaine, titre, etapes, description } = situation
  const contenu = `${combien(materiauxDe(situation).length, 'materiau', isPt)}${POINT}${combien(etapes.length, 'etape', isPt)}`
  return (
    <button type="button" className="dm-r" data-fiche={`situation:${id}`} onClick={(e) => ouvrir({ type: 'situation', id }, e.currentTarget)}>
      {avecDomaine && <Tuile {...apparenceDuDomaine(domaine)} />}
      <span className="dm-rt">
        <b style={couperUnMotLong(titre)}>{titre}</b>
        <small>{note ?? <>{avecDomaine && <><span>{dico.domaines.find((d) => d.id === domaine)?.nom}</span>{POINT}</>}<span>{contenu}</span></>}</small>
        {decrite && <small>{extrait(description)}</small>}
      </span>
      <Points teintes={teintesDe(situation, materiauxParId)} />
      <Suite />
    </button>
  )
}

/** Un matériau ; un clic ouvre sa fiche. */
export function LigneDeMateriau({ materiau: { id, famille, nom }, note, optionnel }: Readonly<{ materiau: Materiau } & Pick<LigneMateriau, 'note' | 'optionnel'>>) {
  const { libelles, ouvrir } = useDicionario()
  return (
    <button type="button" className="dm-r dm-mt" data-fiche={`materiau:${id}`} onClick={(e) => ouvrir({ type: 'materiau', id }, e.currentTarget)}>
      <Tuile {...apparenceDeLaFamille(famille)} />
      <span className="dm-rt">
        <b style={couperUnMotLong(nom)}>{nom}</b>
        {note && <small style={couperUnMotLong(note)}>{note}</small>}
      </span>
      {optionnel && <Categorie teinte="grey">{libelles.optionnel}</Categorie>}
      <Suite />
    </button>
  )
}

/** Marge de la ligne, tuile et espace qui la suit : les liens commencent sous le nom du matériau. */
const SOUS_LE_NOM = 6 + 36 + 12
/** Les liens restent plus près de leur matériau que du suivant. */
const AVANT_LE_SUIVANT = 8

/** Matériaux d'une étape, avec les magasins où chacun a été trouvé. */
export function MateriauxDeLEtape({ lignes }: Readonly<Pick<EtapeResolue, 'lignes'>>) {
  const { dico, libelles } = useDicionario()
  return lignes.map(({ materiau, note, optionnel }) => (
    <div key={materiau.id}>
      <LigneDeMateriau materiau={materiau} note={note} optionnel={optionnel} />
      <div className="dm-lojas cap" style={{ paddingLeft: SOUS_LE_NOM, marginBottom: AVANT_LE_SUIVANT }}>
        {dico.enseignes.filter(({ id }) => materiau.enseignes.includes(id)).map((enseigne) => (
          <a key={enseigne.id} className="dm-lk" href={lienVersEnseigne(enseigne, materiau)} target="_blank" rel="noopener noreferrer" aria-label={`${libelles.voirChez(enseigne.nom)}, ${materiau.nom}`}>
            {enseigne.nom}
          </a>
        ))}
      </div>
    </div>
  ))
}

/** Les étapes numérotées d'une situation ou d'une réponse de l'IA. */
export function Etapes({ etapes, classe }: Readonly<{ etapes: readonly EtapeResolue[]; classe?: 'dm-sm' }>) {
  return (
    <ol className="dm-ol">
      {etapes.map(({ titre, lignes }, i) => (
        <li key={`${i}-${titre}`}>
          <b className="dm-no">{i + 1}</b>
          <div><strong style={couperUnMotLong(titre)}>{titre}</strong>{classe ? <div className={classe}><MateriauxDeLEtape lignes={lignes} /></div> : <MateriauxDeLEtape lignes={lignes} />}</div>
        </li>
      ))}
    </ol>
  )
}

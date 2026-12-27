import { Fragment, type ReactNode } from 'react'
import { decouperBlocs, enLigne } from '@/components/common/MarkdownIA'
import { classes, couperUnMotLong } from '../commun/classes'
import { ZoneQuiDefile } from '../commun/ZoneQuiDefile'
import { sansMarques } from './reponse'

type Bloc = ReturnType<typeof decouperBlocs>[number]
type Tableau = Extract<Bloc, { type: 'table' }>

/** Entre deux paragraphes ; la feuille n'espace que les listes et les tableaux. */
const PARAGRAPHE_SUIVANT = { marginTop: 8 }

/**
 * Texte écrit par une IA, lu par la même lecture que MarkdownIA (éléments React, jamais de HTML venu de l'IA, aucun lien
 * cliquable) et présenté avec les classes de la maquette.
 */
export function TexteDeLAgent({ texte, isPt }: Readonly<{ texte: string; isPt: boolean }>) {
  const blocs = decouperBlocs(texte)
  const numeros = premiersNumeros(texte, blocs)
  return blocs.map((bloc, i) => <BlocDeTexte key={`${i}-${bloc.type}`} bloc={bloc} numero={numeros[i]} premier={i === 0} isPt={isPt} />)
}

/** Ni liste, ni tableau, ni second paragraphe. */
export const tientEnUnParagraphe = (texte: string): boolean => {
  const blocs = decouperBlocs(texte)
  return blocs.length === 1 && blocs[0].type === 'p'
}

const LIGNE_NUMEROTEE = /^\s*(\d+)[.)]\s+(\S.*)$/

/** Une étape suivie de ses détails coupe la liste en deux : la suite reprend au numéro écrit par l'IA, pas à 1. */
function premiersNumeros(texte: string, blocs: readonly Bloc[]): (number | undefined)[] {
  const numerotees = texte.split('\n').flatMap((ligne) => {
    const [, numero, suite] = LIGNE_NUMEROTEE.exec(ligne) ?? []
    return numero ? [{ numero: Number(numero), suite }] : []
  })
  let lues = 0
  return blocs.map((bloc) => {
    if (bloc.type !== 'ol') return undefined
    const rang = numerotees.findIndex(({ suite }, i) => i >= lues && bloc.items[0].startsWith(suite))
    if (rang < 0) return undefined
    lues = rang + bloc.items.length
    return numerotees[rang].numero
  })
}

interface BlocDeTexteProps {
  bloc: Bloc
  /** Premier numéro d'une liste numérotée. */
  numero?: number
  premier: boolean
  isPt: boolean
}

function BlocDeTexte({ bloc, numero, premier, isPt }: Readonly<BlocDeTexteProps>): ReactNode {
  switch (bloc.type) {
    case 'titre': return <h2 className="agt-h">{enLigne(bloc.texte)}</h2>
    case 'hr': return null
    case 'table': return <TableauDeLAgent tableau={bloc} isPt={isPt} />
    case 'p': return <p style={premier ? undefined : PARAGRAPHE_SUIVANT}><Lignes lignes={bloc.lignes} /></p>
    default: {
      const items = bloc.items.map((item, i) => <li key={`${i}-${item}`}>{enLigne(item)}</li>)
      return bloc.type === 'ol' ? <ol className="agt-ul" start={numero}>{items}</ol> : <ul className="agt-ul">{items}</ul>
    }
  }
}

/** Des lignes à la suite, coupées là où l'IA les a coupées. */
export function Lignes({ lignes }: Readonly<{ lignes: readonly string[] }>) {
  return lignes.map((ligne, i) => <Fragment key={`${i}-${ligne}`}>{i > 0 && <br />}{enLigne(ligne)}</Fragment>)
}

const MONTANT_OU_NOMBRE = /^[-−+]?\d[\d\s.,]*[€%hj]?$/

/** Une colonne de montants ou de nombres s'aligne à droite, comme dans les autres tableaux. */
function colonnesDeNombres({ entete, lignes }: Tableau): boolean[] {
  return entete.map((_, colonne) => {
    const cases = lignes.map((ligne) => sansMarques(ligne[colonne] ?? '')).filter(Boolean)
    return cases.length > 0 && cases.every((valeur) => MONTANT_OU_NOMBRE.test(valeur))
  })
}

function TableauDeLAgent({ tableau, isPt }: Readonly<{ tableau: Tableau; isPt: boolean }>) {
  const nombres = colonnesDeNombres(tableau)
  const alignement = (colonne: number) => classes(nombres[colonne] && 'num')
  return (
    <ZoneQuiDefile classe="agt-tw" libelle={isPt ? 'Quadro da resposta' : 'Tableau de la réponse'}>
      <table className="agt-tb">
        <thead><tr>{tableau.entete.map((titre, i) => <th key={`${i}-${titre}`} scope="col" className={alignement(i)}>{enLigne(titre)}</th>)}</tr></thead>
        <tbody>
          {tableau.lignes.map((ligne, i) => (
            <tr key={`${i}-${ligne[0]}`}>
              {ligne.map((valeur, j) => <td key={`${j}-${valeur}`} className={alignement(j)} style={couperUnMotLong(valeur)}>{enLigne(valeur)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </ZoneQuiDefile>
  )
}

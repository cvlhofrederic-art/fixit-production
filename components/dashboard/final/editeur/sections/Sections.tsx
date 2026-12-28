'use client'

import { useCadre } from '../cadre'
import { Assurance } from './Assurance'
import { Client } from './Client'
import { Dates } from './Dates'
import { Dechets } from './Dechets'
import { Entreprise } from './Entreprise'
import { Garanties } from './Garanties'
import { Joints } from './Joints'
import { Lignes } from './Lignes'
import { Notes } from './Notes'
import { Objet } from './Objet'
import { Paiement } from './Paiement'
import { Phases } from './Phases'
import { Type } from './Type'

/** Colonne de gauche de l'éditeur : toutes les sections du document, dans l'ordre de la maquette. */
export function Sections() {
  const { ed } = useCadre()
  return (
    <>
      <Type />
      <Objet />
      <Entreprise />
      <Assurance />
      <Client />
      <Dates />
      <Lignes />
      {ed.docType === 'devis' && <Phases />}
      <Paiement />
      <Garanties />
      <Notes />
      <Joints />
      <Dechets />
    </>
  )
}

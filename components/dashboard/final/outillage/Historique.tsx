'use client'

import { useState } from 'react'
import { aSignaler, lignesSignaleesDAbord } from '@/lib/btp/outillage-ecran'
import type { ContexteOutillage, LigneVerifiee, VerificationEcran } from '@/lib/btp/outillage-regles'
import { constatDeLaLigne } from '@/lib/btp/outillage-textes'
import { Avatar } from '../commun/Avatar'
import { Carte } from '../commun/Carte'
import { gestesDeDepliage } from '../commun/depliage'
import { Statut, Tuile } from '../commun/Etiquettes'
import { ABSENT, compte, nomCourt } from '../commun/formats'
import { metierDe } from '../commun/metiers'
import { TableauAdaptatif, type Colonne } from '../commun/TableauAdaptatif'
import { VERIFICATIONS_LUES_AU_PLUS, bilanDe, jourEcrit, ouAbsent, precisions, quandVerifiee, tonDuBilan } from './lignes'

interface HistoriqueProps {
  verifications: ContexteOutillage['verifications']
  numeros: ReadonlyMap<string, string>
  isPt: boolean
}

/** Onglet « Historique » : les vérifications des douze dernières semaines ; un clic déplie ce que chacune a constaté. */
export default function Historique({ verifications, numeros, isPt }: Readonly<HistoriqueProps>) {
  const [ouverte, setOuverte] = useState<string>()
  const depliage = gestesDeDepliage(ouverte, (id) => setOuverte(id === ouverte ? undefined : id))
  const colonnes: readonly Colonne<VerificationEcran>[] = [
    { id: 'vendredi', titre: isPt ? 'Sexta-feira' : 'Vendredi', classeCellule: 'nw', telephone: ['reference'], cellule: ({ vendredi }) => jourEcrit(vendredi) },
    {
      id: 'chantier', titre: isPt ? 'Obra' : 'Chantier', telephone: ['titre'],
      cellule: ({ id, chantierId, chantierTitre }) => (
        <span className="c-ic">
          <Tuile {...metierDe(chantierTitre)} />
          <span className="c2"><b {...depliage.titre(id)}><span>{nomCourt(ouAbsent(chantierTitre))}</span></b>{numeros.has(chantierId) && <small>{numeros.get(chantierId)}</small>}</span>
        </span>
      ),
    },
    {
      id: 'par', titre: isPt ? 'Verificada por' : 'Vérifiée par', telephone: ['moitie', 4],
      cellule: ({ par }) => (par ? <span className="who"><Avatar nom={par} />{par}</span> : ABSENT),
    },
    {
      id: 'resultat', titre: isPt ? 'Resultado' : 'Résultat', telephone: ['statut'],
      cellule: (verification) => <Statut ton={tonDuBilan(verification)}>{bilanDe(verification, isPt)}</Statut>,
    },
    { id: 'observations', titre: isPt ? 'Observações' : 'Observations', classeCellule: 'cap', telephone: ['ligne'], cellule: ({ observations }) => observations },
  ]
  return (
    <Carte
      className="list" titre={isPt ? 'Verificações das últimas 12 semanas' : 'Vérifications des 12 dernières semaines'}
      droite={<span className="cap">{combien(verifications.length, isPt)}</span>}
    >
      <TableauAdaptatif
        libelle={isPt ? 'Verificações' : 'Vérifications'} colonnes={colonnes} lignes={verifications} cleDe={({ id }) => id}
        attributsLigne={({ id }) => ({ className: id === ouverte ? 'cl-row sel' : 'cl-row', onClick: depliage.auClic(id) })}
        ligneDepliee={(verification) => (verification.id === ouverte ? { className: 'cl-ficha', children: <Detail verification={verification} isPt={isPt} /> } : null)}
        vide={isPt ? 'Sem verificações.' : 'Aucune vérification.'}
      />
    </Carte>
  )
}

/** « 12 vérifications » ; une liste coupée par le serveur ne donne pas de total. */
function combien(n: number, isPt: boolean): string {
  if (n >= VERIFICATIONS_LUES_AU_PLUS) return isPt ? `As ${n} mais recentes` : `Les ${n} plus récentes`
  return compte(n, isPt ? 'verificação' : 'vérification', isPt ? 'verificações' : 'vérifications', isPt)
}

function Detail({ verification: { par, le, observations, lignes }, isPt }: Readonly<{ verification: VerificationEcran; isPt: boolean }>) {
  const quand = quandVerifiee(le, isPt)
  return (
    <div className="cl-f">
      <div>
        <h3>{isPt ? 'Validação' : 'Validation'}</h3>
        <p className="cap">{isPt ? `Validada por ${ouAbsent(par)}, ${quand}` : `Validée par ${ouAbsent(par)}, le ${quand}`}</p>
        {observations && <p>{observations}</p>}
      </div>
      <div>
        <h3>{isPt ? 'Elementos verificados' : 'Éléments vérifiés'}</h3>
        {lignes.length === 0 && <p className="cap">{isPt ? 'Nenhum elemento nesta obra.' : 'Aucun élément sur ce chantier.'}</p>}
        <ul className="fv-l">{lignesSignaleesDAbord(lignes).map((ligne) => <Constat key={ligne.outilId} ligne={ligne} isPt={isPt} />)}</ul>
      </div>
    </div>
  )
}

function Constat({ ligne, isPt }: Readonly<{ ligne: LigneVerifiee; isPt: boolean }>) {
  const nom = ligne.reference ? `${ligne.nom} (${ligne.reference})` : ligne.nom
  const constat = constatDeLaLigne(ligne, isPt)
  return (
    <li>
      <span>{precisions([nom, ligne.remarque && `« ${ligne.remarque} »`])}</span>
      {aSignaler(ligne) ? <Statut ton="bad">{constat}</Statut> : <span className="cap">{constat}</span>}
    </li>
  )
}

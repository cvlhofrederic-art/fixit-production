'use client'

import { useRef } from 'react'
import { Download } from 'lucide-react'
import { toast } from 'sonner'
import type { SousTraitances } from '@/hooks/dashboard/useSousTraitance'
import { dateDeCle } from '@/lib/agenda/dates'
import { partDuBudget, type SousTraitanceLue } from '@/lib/btp/sous-traitance'
import type { Country } from '@/lib/config/companyTypes'
import { useLocale } from '@/lib/i18n/context'
import { couperUnMotLong } from '../commun/classes'
import { Statut, Tuile } from '../commun/Etiquettes'
import { ABSENT, euros, INSECABLE, jourMoisAnnee, nombre, nomCourt } from '../commun/formats'
import { phraseDuManque } from '../commun/manque'
import { metierDe } from '../commun/metiers'
import { TableauAdaptatif, type Colonne } from '../commun/TableauAdaptatif'
import type { ObrasLues } from '../commun/useObras'
import { deNom } from '../comptes/lignes'
import { STATUTS } from './statuts'

interface ListeDesSousTraitantsProps extends Pick<SousTraitances, 'agreer' | 'genererFiche'> {
  contrats: readonly SousTraitanceLue[]
  /** Il manque les plus anciens. */
  coupee: boolean
  pays: Country
  chantiers: ObrasLues
}

/** Tableau des sous-traitants : approuver, et télécharger la fiche à signer. */
export function ListeDesSousTraitants({ contrats, coupee, pays, chantiers: { obras, numeros }, agreer, genererFiche }: Readonly<ListeDesSousTraitantsProps>) {
  const isPt = useLocale() === 'pt'
  const enCours = useRef(new Set<string>())
  /** Un double clic n'envoie qu'une fois ; le bouton garde le focus. */
  const uneFois = async (cle: string, envoyer: () => Promise<boolean>): Promise<boolean> => {
    if (enCours.current.has(cle)) return false
    enCours.current.add(cle)
    const fait = await envoyer()
    enCours.current.delete(cle)
    return fait
  }
  // Un refus du serveur est déjà expliqué par un message.
  const approuver = async ({ id, entreprise }: SousTraitanceLue, bouton: HTMLElement) => {
    if (!await uneFois(`agréer ${id}`, () => agreer(id))) return
    toast.success(`${entreprise} ${isPt ? 'aprovado' : 'approuvé'}`)
    // Le bouton disparaît : le focus passe à son voisin, au lieu de repartir du haut de la page.
    const voisin = bouton.nextElementSibling
    if (document.activeElement === bouton && voisin instanceof HTMLElement) voisin.focus()
  }
  const telecharger = async (contrat: SousTraitanceLue) => {
    if (await uneFois(`fiche ${contrat.id}`, () => genererFiche(contrat, isPt))) toast.success(isPt ? `Ficha de ${contrat.entreprise} gerada` : `Fiche ${deNom(contrat.entreprise)} générée`)
  }

  const obraDe = ({ chantier_id }: SousTraitanceLue) => (chantier_id ? obras.find(({ id }) => id === chantier_id) : undefined)
  const nomDuChantier = (contrat: SousTraitanceLue) => {
    const obra = obraDe(contrat)
    return [numeros.get(obra?.id ?? ''), nomCourt(obra?.titre || contrat.chantier)].filter(Boolean).join(' · ') || ABSENT
  }
  const sansNumero = `${pays === 'FR' ? 'SIRET' : 'NIF'} ${isPt ? 'por indicar' : 'à indiquer'}`

  const colonnes: readonly Colonne<SousTraitanceLue>[] = [
    {
      id: 'entreprise', titre: isPt ? 'Subempreiteiro' : 'Sous-traitant', telephone: ['titreEtStatut'],
      cellule: ({ entreprise, siret, responsable, lot }) => (
        <span className="c-ic">
          <Tuile {...tuileDe(lot)} />
          <span className="c2"><b style={couperUnMotLong(entreprise)}>{entreprise || ABSENT}</b><small style={couperUnMotLong(responsable)}>{[siret || sansNumero, responsable].filter(Boolean).join(' · ')}</small></span>
        </span>
      ),
    },
    {
      id: 'chantier', titre: isPt ? 'Obra' : 'Chantier', telephone: ['moitie', 4],
      cellule: (contrat) => {
        const nom = nomDuChantier(contrat)
        return <span className="c2"><b style={couperUnMotLong(nom)}>{nom}</b><small style={couperUnMotLong(contrat.lot)}>{contrat.lot || ABSENT}</small></span>
      },
    },
    {
      id: 'montant', titre: isPt ? 'Montante' : 'Montant', classe: 'num', telephone: ['moitie', 5],
      cellule: ({ montantMarche, ttc, tauxTVA }, rangees) => (
        <span className="c2"><b>{euros(montantMarche)}</b><small>{euros(ttc)} {isPt ? 'c/ IVA' : 'TTC'} ({nombre(tauxTVA, Number.isInteger(tauxTVA) ? 0 : 1)}{INSECABLE}%)</small>{rangees}</span>
      ),
    },
    {
      id: 'part', titre: isPt ? '% Contrato' : '% Contrat', classe: 'num', telephone: ['moitie', 6],
      etroit: { etape: 0, sous: 'montant', apres: isPt ? 'do contrato' : 'du contrat' },
      cellule: (contrat) => {
        const part = partDuBudget(contrat.montantMarche, obraDe(contrat)?.budget)
        return part === null ? ABSENT : `${nombre(part, 1)}${INSECABLE}%`
      },
    },
    {
      id: 'statut', titre: isPt ? 'Estado' : 'Statut', telephone: ['statut'],
      cellule: ({ statut, dateAgrement }, rangees) => (
        <span className="c2">
          {statut ? <Statut ton={STATUTS[statut].ton}>{STATUTS[statut][isPt ? 'pt' : 'fr']}</Statut> : ABSENT}
          {dateAgrement && <small>{isPt ? 'em' : 'le'} {jourMoisAnnee(dateDeCle(dateAgrement))}</small>}
          {rangees}
        </span>
      ),
    },
    {
      id: 'fiche', titre: isPt ? 'Ficha' : 'Fiche', classeCellule: 'se-fi', etroit: { etape: 1, sous: 'statut' }, telephone: ['moitie', 7],
      cellule: ({ dc4Genere }) => (dc4Genere ? <b className="ok" role="img" aria-label={isPt ? 'Ficha gerada' : 'Fiche générée'}>✓</b> : ABSENT),
    },
    {
      id: 'actions', titre: isPt ? 'Ações' : 'Actions', classe: 'r', telephone: ['actions'],
      cellule: (contrat) => {
        const { entreprise, statut } = contrat
        const [aprovar, ficha] = isPt ? ['Aprovar', 'Ficha'] : ['Approuver', 'Fiche']
        return (
          <div className="oc-acts">
            {statut === 'en_attente' && (
              <button type="button" className="btn btn-sm btn-y" aria-label={`${aprovar} ${entreprise}`} onClick={(e) => void approuver(contrat, e.currentTarget)}>{aprovar}</button>
            )}
            <button type="button" className="btn btn-sm" aria-label={`${ficha} ${entreprise}`} onClick={() => void telecharger(contrat)}><Download className="i" aria-hidden="true" />{ficha}</button>
          </div>
        )
      },
    },
  ]
  return (
    <article className="card tcard">
      <TableauAdaptatif
        libelle={isPt ? 'Subempreiteiros' : 'Sous-traitants'} className="tbl se-tbl" colonnes={colonnes} lignes={contrats} cleDe={({ id }) => id}
        vide={isPt ? 'Sem subempreiteiros' : 'Aucun sous-traitant'}
      />
      {coupee && <p className="vazio">{phraseDuManque('incomplète', isPt)}</p>}
    </article>
  )
}

const tuileDe = (lot: string) => {
  const { icone, teinte } = metierDe(lot)
  return { icone, teinte }
}

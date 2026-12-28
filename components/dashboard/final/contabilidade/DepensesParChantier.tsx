import { HardHat } from 'lucide-react'
import { lignesParObra, type LigneObra } from '@/lib/btp/depenses-par-obra'
import { POSTES_DEPENSE, type PosteDepense } from '@/lib/btp/rentabilite-obra'
import { useLocale } from '@/lib/i18n/context'
import { couperUnMotLong } from '../commun/classes'
import { Tuile } from '../commun/Etiquettes'
import { ABSENT, nomCourt } from '../commun/formats'
import { estManque } from '../commun/manque'
import { metierDe } from '../commun/metiers'
import { ouverture, TableauAdaptatif, type Colonne } from '../commun/TableauAdaptatif'
import { ListeAbsente } from './Manques'
import { dire, montant, type Mots } from './mots'
import { periodeCompta, periodeEnMots, type PeriodeChoisie } from './periode'
import type { Contabilidade } from './useContabilidade'

interface DepensesParChantierProps {
  donnees: Contabilidade
  periode: PeriodeChoisie
  /** Absents si ce compte n'ouvre pas les chantiers. */
  ouvrirChantier?: (id: string) => void
  ouvrirChantiers?: () => void
}

const TITRES: Readonly<Record<PosteDepense, Mots>> = {
  materiaux: { pt: 'Materiais', fr: 'Matériaux' },
  carburant: { pt: 'Gasolina', fr: 'Carburant' },
  peages: { pt: 'Portagens', fr: 'Péages' },
  autres: { pt: 'Outras despesas', fr: 'Autres dépenses' },
}

/** Dépenses de chantier de la période, un chantier par ligne et par poste, le plus dépensier d'abord. */
export function DepensesParChantier({ donnees, periode, ouvrirChantier, ouvrirChantiers }: Readonly<DepensesParChantierProps>) {
  const isPt = useLocale() === 'pt'
  const { chantiersDe, titreDe, relire } = donnees
  const depenses = chantiersDe(periodeCompta(periode))
  const titre = isPt ? 'Despesas por obra' : 'Dépenses par chantier'
  const precision = isPt ? `Só leitura · ${periodeEnMots(periode, isPt)} · já incluídas nos totais` : `Lecture seule · ${periodeEnMots(periode, isPt)} · déjà comprises dans les totaux`
  const colonnes: Colonne<LigneObra>[] = [
    {
      id: 'chantier', titre: isPt ? 'Obra' : 'Chantier', telephone: ['titre'],
      cellule: ({ cle }) => {
        const { nom, client, numero } = titreDe(cle)
        const intitule = [client, nomCourt(nom)].filter(Boolean).join(' · ') || ABSENT
        return <span className="c-ic"><Tuile {...metierDe(nom)} /><span className="c2" style={couperUnMotLong(intitule)}><b>{intitule}</b>{numero && <small>{numero}</small>}</span></span>
      },
    },
    ...POSTES_DEPENSE.map((poste, rang): Colonne<LigneObra> => ({
      id: poste, titre: dire(TITRES[poste], isPt), classe: 'num', cellule: ({ postes }) => montant(postes[poste]), telephone: ['moitie', 4 + rang],
      etroit: poste === 'peages' ? { etape: 0, sous: 'carburant', avant: dire(TITRES.peages, isPt).toLowerCase() } : undefined,
    })),
    { id: 'total', titre: isPt ? 'Total s/IVA' : 'Total HT', classe: 'num', cellule: ({ postes }) => <b>{montant(postes.total)}</b>, telephone: ['moitie', 8] },
  ]
  return (
    <article className="card tcard mt cb-dpo">
      <div className="card-h">
        <h2 className="card-t strong">{titre}</h2>
        <span className="cap">{precision}</span>
      </div>
      {estManque(depenses) ? <ListeAbsente manque={depenses} relire={relire} /> : (
        <ParChantier
          lignes={lignesParObra(depenses, new Map(), periodeCompta(periode))} colonnes={colonnes} titre={titre} filtre={periodeEnMots(periode, isPt)}
          ouvrirChantier={ouvrirChantier} isPt={isPt}
        />
      )}
      {ouvrirChantiers && <button type="button" className="btn btn-sm mt" onClick={ouvrirChantiers}><HardHat className="i" aria-hidden="true" />{isPt ? 'Abrir Obras' : 'Ouvrir Chantiers'}</button>}
    </article>
  )
}

interface ParChantierProps extends Pick<DepensesParChantierProps, 'ouvrirChantier'> {
  lignes: readonly LigneObra[]
  colonnes: readonly Colonne<LigneObra>[]
  titre: string
  filtre: string
  isPt: boolean
}

function ParChantier({ lignes, colonnes, titre, filtre, ouvrirChantier, isPt }: Readonly<ParChantierProps>) {
  if (lignes.length === 0) return <p className="vazio">{isPt ? 'Sem despesas de obra neste período.' : 'Aucune dépense de chantier sur cette période.'}</p>
  return (
    <TableauAdaptatif
      className="tbl" libelle={titre} colonnes={colonnes} lignes={lignes} cleDe={({ cle }) => cle} filtre={filtre}
      attributsLigne={({ cle }) => (ouvrirChantier ? ouverture(() => ouvrirChantier(cle)) : {})}
    />
  )
}

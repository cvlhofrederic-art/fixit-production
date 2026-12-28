import { useState } from 'react'
import { Calculator, Landmark, Plus, Wallet, Wrench } from 'lucide-react'
import { deLaPeriode, parMois, repartir, totalDes, type Intervention } from '@/lib/btp/contabilidade'
import { useLocale } from '@/lib/i18n/context'
import { auCentime } from '@/lib/money'
import { BarreOutils, Recherche } from '../commun/BarreOutils'
import { couperUnMotLong } from '../commun/classes'
import { Statut, Tuile } from '../commun/Etiquettes'
import { compte, INSECABLE } from '../commun/formats'
import { Indicateur, RangeeIndicateurs } from '../commun/Indicateurs'
import { estManque } from '../commun/manque'
import { enMots, metierDe } from '../commun/metiers'
import { TableauAdaptatif, type Colonne } from '../commun/TableauAdaptatif'
import { ListeAbsente } from './Manques'
import { barresDeLAnnee, bulleDe } from './morceaux'
import { montant, taux } from './mots'
import { jourEnMots, periodeCompta, periodeEnMots, type PeriodeChoisie } from './periode'
import type { Contabilidade } from './useContabilidade'

interface RecettesProps {
  donnees: Contabilidade
  periode: PeriodeChoisie
  /** Absent en lecture seule. */
  nouvelleFacture?: () => void
}

/** Barres du panier moyen, parts des prestations : au-delà, elles ne se distinguent plus. */
const BARRES = 12
const PARTS = ['bx', 'vx', 'tx', 'px', 'gx', 'yx', 'ax', 'mx']

const prestationDe = ({ prestation }: Intervention, isPt: boolean): string => prestation || (isPt ? 'Intervenção' : 'Intervention')

/** Onglet « Recettes » : les prestations terminées de l'Agenda. */
export function Recettes({ donnees: { interventions, tauxDesPrestations, relire }, periode, nouvelleFacture }: Readonly<RecettesProps>) {
  const isPt = useLocale() === 'pt'
  const [recherche, setRecherche] = useState('')
  const [filtre, setFiltre] = useState('')
  if (estManque(interventions)) return <div className="card"><ListeAbsente manque={interventions} relire={relire} /></div>

  const duMoment = deLaPeriode(interventions, periodeCompta(periode))
  const cherche = enMots(recherche).trim()
  const prestations = [...new Set(interventions.map((ligne) => prestationDe(ligne, isPt)))].sort((a, b) => a.localeCompare(b))
  // Un nom qui n'existe plus (prestation renommée, langue changée) viderait la liste sans que le sélecteur le montre.
  const prestation = prestations.includes(filtre) ? filtre : ''
  const lignes = duMoment.filter((ligne) => {
    const nom = prestationDe(ligne, isPt)
    return (!prestation || nom === prestation) && enMots(`${nom} ${ligne.client}`).includes(cherche)
  })
  return (
    <>
      {duMoment.length > 0 && <Indicateurs toutes={interventions} duMoment={duMoment} taxe={tauxDesPrestations} periode={periode} isPt={isPt} />}
      <BarreOutils>
        <Recherche
          libelle={isPt ? 'Pesquisar serviço ou cliente' : 'Rechercher une prestation ou un client'} classe="oc-q" valeur={recherche} onChanger={setRecherche}
          invite={isPt ? 'Pesquisar serviço ou cliente…' : 'Rechercher une prestation ou un client…'}
        />
        {/* Un nom de prestation, écrit par la société, peut dépasser la page. */}
        <select
          className="cb-sel" style={{ maxWidth: '100%' }} aria-label={isPt ? 'Filtrar por serviço' : 'Filtrer par prestation'}
          value={prestation} onChange={(e) => setFiltre(e.target.value)}
        >
          <option value="">{isPt ? 'Todos os serviços' : 'Toutes les prestations'}</option>
          {prestations.map((nom) => <option key={nom}>{nom}</option>)}
        </select>
        {nouvelleFacture && (
          <button type="button" className="btn btn-y" onClick={nouvelleFacture}><Plus className="i" aria-hidden="true" />{isPt ? 'Nova fatura' : 'Nouvelle facture'}</button>
        )}
      </BarreOutils>
      <article className="card tcard">
        <Liste lignes={lignes} filtre={[periodeEnMots(periode, isPt), cherche, prestation].join('|')} isPt={isPt} />
      </article>
      <p className="cap">
        {isPt
          ? 'Serviços terminados da Agenda. As faturas de obra estão em «Faturas» e no Jornal de vendas.'
          : 'Prestations terminées de l\'Agenda. Les factures de chantier sont dans « Factures » et dans le Journal des ventes.'}
      </p>
    </>
  )
}

interface IndicateursProps {
  toutes: readonly Intervention[]
  duMoment: readonly Intervention[]
  /** Taux de TVA, en %. */
  taxe: number
  periode: PeriodeChoisie
  isPt: boolean
}

function Indicateurs({ toutes, duMoment, taxe, periode, isPt }: Readonly<IndicateursProps>) {
  const { ht, tva } = totalDes(duMoment)
  const grosses = [...duMoment].sort((a, b) => b.ht - a.ht).slice(0, BARRES)
  const parPrestation = repartir(duMoment, (ligne) => prestationDe(ligne, isPt), (ligne) => ligne.ht)
  const legendeDuTaux = `${isPt ? 'taxa de' : 'taux de'} ${taux(taxe)}${INSECABLE}%`
  return (
    <RangeeIndicateurs classe="rg" libelle={isPt ? 'Indicadores' : 'Indicateurs'}>
      <Indicateur
        icone={Wallet} ton="ok" libelle={isPt ? 'Receitas sem IVA' : 'Recettes HT'} valeur={montant(ht)}
        legende={compte(duMoment.length, isPt ? 'intervenção' : 'intervention', isPt ? 'intervenções' : 'interventions', isPt)}
        graphique={barresDeLAnnee(parMois(toutes, periode.annee, (ligne) => ligne.ht), periode, isPt)}
      />
      <Indicateur
        icone={Landmark} ton="warn" libelle={isPt ? 'IVA cobrado' : 'TVA collectée'} valeur={montant(tva)} legende={legendeDuTaux}
        graphique={{ type: 'parts', elements: [
          { couleur: 'g', valeur: ht, bulle: bulleDe(isPt ? 'Sem IVA' : 'HT', ht) }, { couleur: 'a', valeur: tva, bulle: bulleDe(isPt ? 'IVA' : 'TVA', tva) },
        ] }}
      />
      <Indicateur
        icone={Calculator} libelle={isPt ? 'Valor médio' : 'Panier moyen'} valeur={montant(auCentime(ht / duMoment.length))}
        legende={isPt ? 'por intervenção' : 'par intervention'}
        graphique={{ type: 'barres', valeurs: grosses.map((ligne) => ligne.ht), bulle: (rang) => bulleDe(prestationDe(grosses[rang], isPt), grosses[rang].ht) }}
      />
      <Indicateur
        icone={Wrench} ton="info" libelle={isPt ? 'Serviço mais vendido' : 'Première prestation'} valeur={montant(parPrestation[0].montant)}
        legende={<span style={couperUnMotLong(parPrestation[0].nom)}>{parPrestation[0].nom}</span>}
        graphique={{ type: 'parts', elements: parPrestation.slice(0, PARTS.length).map(({ nom, montant: valeur }, rang) => ({ couleur: PARTS[rang], valeur, bulle: bulleDe(nom, valeur) })) }}
      />
    </RangeeIndicateurs>
  )
}

function Liste({ lignes, filtre, isPt }: Readonly<{ lignes: readonly Intervention[]; filtre: string; isPt: boolean }>) {
  const total = totalDes(lignes)
  const sansNom = isPt ? 'Cliente' : 'Client'
  const colonnes: Colonne<Intervention>[] = [
    { id: 'date', titre: isPt ? 'Data' : 'Date', cellule: ({ jour }) => jourEnMots(jour), telephone: ['reference'] },
    {
      id: 'prestation', titre: isPt ? 'Serviço' : 'Prestation', telephone: ['titre'],
      cellule: (ligne) => {
        const nom = prestationDe(ligne, isPt)
        return <span className="c-ic"><Tuile {...metierDe(nom)} /><b style={couperUnMotLong(nom)}>{nom}</b></span>
      },
    },
    { id: 'client', titre: sansNom, cellule: ({ client }) => <span style={couperUnMotLong(client)}>{client || sansNom}</span>, telephone: ['ligne', 4] },
    { id: 'ht', titre: isPt ? 's/IVA' : 'HT', classe: 'num', cellule: ({ ht }) => montant(ht), total: montant(total.ht), telephone: ['moitie', 5] },
    { id: 'ttc', titre: isPt ? 'c/IVA' : 'TTC', classe: 'num', cellule: ({ ttc }) => montant(ttc), total: montant(total.ttc), telephone: ['moitie', 6] },
    { id: 'etat', titre: isPt ? 'Estado' : 'Statut', cellule: () => <Statut ton="ok">{isPt ? 'Terminada' : 'Terminée'}</Statut>, telephone: ['statut'] },
  ]
  return (
    <TableauAdaptatif
      className="tbl" libelle={isPt ? 'Receitas' : 'Recettes'} colonnes={colonnes} lignes={lignes} cleDe={({ id }) => id} filtre={filtre}
      libelleTotal={lignes.length > 0 && 'Total'} vide={isPt ? 'Sem receitas neste período' : 'Aucune recette sur cette période'}
    />
  )
}

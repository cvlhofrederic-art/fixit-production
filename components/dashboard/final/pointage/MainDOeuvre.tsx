import { coutParChantier, periodeLue, type CoutDUnChantier } from '@/lib/btp/pointages-indicateurs'
import { Carte } from '../commun/Carte'
import { CarteBarres } from '../commun/CarteBarres'
import { ABSENT, euros, POINT } from '../commun/formats'
import { estManque, phraseDuManque } from '../commun/manque'
import { metierDe } from '../commun/metiers'
import { pointagesDuMois } from './Indicateurs'
import { heuresEcrites } from './lignes'
import type { SuiviDesHeures } from './useSuiviDesHeures'

const CHANTIERS_MONTRES = 6

/** Coût des heures pointées ce mois-ci sur chaque chantier : heures de chacun × coût réel d'une heure, celui d'Équipes. */
export default function MainDOeuvre({ suivi, isPt }: Readonly<{ suivi: SuiviDesHeures; isPt: boolean }>) {
  const { personnes, depuis, chantierDe } = suivi
  const { debut, duMois } = pointagesDuMois(suivi)
  const titre = isPt ? 'Mão de obra por obra' : "Main-d'œuvre par chantier"
  if (estManque(personnes)) return <SansBarres titre={titre} texte={phraseDuManque(personnes, isPt)} />
  if (!periodeLue(debut, depuis)) return <SansBarres titre={titre} texte={phraseDuManque('incomplète', isPt)} />
  const chantiers = coutParChantier(duMois, personnes)
  if (chantiers.length === 0) return <SansBarres titre={titre} texte={isPt ? 'Sem horas este mês.' : 'Aucune heure ce mois-ci.'} />
  return (
    <CarteBarres
      titre={titre} sousTitre={ceQuiEstCompte(chantiers, isPt)}
      barres={chantiers.slice(0, CHANTIERS_MONTRES).map(({ cle, exemple, heures, cout }) => {
        const { libelle, titre: nom, couleur } = chantierDe(exemple)
        const { icone, teinte } = metierDe(nom)
        return {
          cle, icone, teinte, couleur, libelle, valeur: cout ?? 0,
          // Sans numéro, le libellé est déjà le nom.
          precision: <>{libelle !== nom && <><span>{nom}</span>{POINT}</>}{heuresEcrites(heures)}</>,
          texte: cout === null ? ABSENT : euros(Math.round(cout)),
        }
      })}
    />
  )
}

const SansBarres = ({ titre, texte }: Readonly<{ titre: string; texte: string }>) => (
  <Carte titre={titre} fort className="es-bh"><p className="vazio">{texte}</p></Carte>
)

/**
 * Le montant ne compte que les heures pointées ; celles d'une personne sans salaire sur sa fiche n'ont pas de coût. Une
 * liste raccourcie dit combien de chantiers elle montre.
 */
function ceQuiEstCompte(chantiers: readonly CoutDUnChantier[], isPt: boolean): string {
  const sansCout = chantiers.reduce((somme, { heuresSansCout }) => somme + heuresSansCout, 0)
  const nombre = chantiers.length
  const raccourcie = nombre > CHANTIERS_MONTRES
  // « Mês em curso… · 6 de 7 » passerait sur deux lignes à 1080 px.
  const mois = raccourcie ? 'Este mês' : 'Mês em curso'
  return [
    isPt ? `${mois}, custo com encargos` : 'Mois en cours, coût chargé',
    raccourcie && `${CHANTIERS_MONTRES} ${isPt ? 'de' : 'sur'} ${nombre}`,
    sansCout > 0 && `${heuresEcrites(sansCout)} ${isPt ? 'sem custo conhecido' : 'sans coût connu'}`,
  ].filter(Boolean).join(POINT)
}

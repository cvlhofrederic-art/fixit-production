import { useId, type ReactNode, type Ref } from 'react'
import { TrendingUp } from 'lucide-react'
import type { AnalyseResult, LigneAnalysee, ReglagesDeLAnalyse } from '@/hooks/dashboard/useAnalyseRentabilite'
import type { EditeurDevisBtp } from '@/hooks/dashboard/devis-btp/useEditeurDevisBtp'
import type { ProductLine } from '@/lib/devis-types'
import { COUPER, couperUnMotLong } from '../../commun/classes'
import { Statut, Tuile, type TeinteTuile } from '../../commun/Etiquettes'
import { ABSENT, compte, ecartSigne, euros, INSECABLE } from '../../commun/formats'
import { TableauAdaptatif, type Colonne } from '../../commun/TableauAdaptatif'
import { Note } from '../../equipes/Note'
import { libelleDuTotal } from '../chiffres'
import { uniteDeLaLigne, unitesAffichees } from '../sections/lignes/ligne'
import { bilan, court, dire, niveauDe, taux, verdictDe } from './textes'

interface ResultatProps {
  ed: EditeurDevisBtp
  resultat: AnalyseResult
  /** Durée de l'analyse affichée : le serveur ne rend que les heures. */
  jours: ReglagesDeLAnalyse['joursChantier']
  cible: Ref<HTMLElement>
}

/** Résultat d'une analyse : la marge en phrases, quatre chiffres, puis chaque ligne face aux prix de référence du logiciel. */
export function Resultat({ ed, resultat, jours, cible }: Readonly<ResultatProps>) {
  const isPt = ed.locale === 'pt'
  const id = useId()
  const portugaise = ed.paysTva === 'pt'
  const { ton, nom } = niveauDe(resultat)
  return (
    <section className="dlg-fields" tabIndex={-1} aria-labelledby={id} ref={cible}>
      <div className="cb-fin-h">
        <h3 className="jn-h" id={id}><Tuile icone={TrendingUp} teinte="y" />{isPt ? 'Resultado' : 'Résultat'}</h3>
        <Statut ton={ton}>{dire(nom, isPt)}</Statut>
      </div>
      <p>{bilan(resultat, portugaise, isPt).join(' ')}</p>
      <Chiffres ed={ed} resultat={resultat} jours={jours} isPt={isPt} />
      <Note>
        {isPt
          ? 'A análise só considera a mão de obra, nas linhas com preço: os materiais não são descontados.'
          : "L'analyse ne prend que la main-d'œuvre, dans les lignes chiffrées : les matériaux ne sont pas déduits."}
      </Note>
      <Lignes ed={ed} lignes={resultat.lignesAnalysees} portugaise={portugaise} isPt={isPt} />
      {portugaise && (
        <p className="cap">
          {isPt
            ? 'Os preços de referência do software são franceses: para uma empresa portuguesa, o desvio é apenas indicativo.'
            : "Les prix de référence du logiciel sont français : pour une société portugaise, l'écart n'est qu'indicatif."}
        </p>
      )}
    </section>
  )
}

function Chiffres({ ed, resultat: { totaux }, jours, isPt }: Readonly<Omit<ResultatProps, 'cible'> & { isPt: boolean }>) {
  const heures = `${court(totaux.heuresTotal)}${INSECABLE}h × ${euros(totaux.coutHoraireMoyen)}/h`
  const duree = compte(jours, isPt ? 'dia' : 'jour', isPt ? 'dias' : 'jours', isPt).replace(/^\S+/, court(jours))
  return (
    <div className="cb-real">
      <Chiffre teinte="b" nom={isPt ? 'Volume de negócios sem IVA' : "Chiffre d'affaires HT"} valeur={totaux.caHT}>
        {libelleDuTotal(ed, isPt)}{isPt ? ':' : ' :'} {euros(ed.totaux.totalTTC)}
      </Chiffre>
      <Chiffre teinte="a" nom={isPt ? 'Mão de obra' : "Main-d'œuvre"} valeur={totaux.coutMOTotal}>
        {heures} + {taux(totaux.chargesPatronalesPct)} {isPt ? 'de encargos' : 'de charges'}
      </Chiffre>
      <Chiffre teinte="v" nom={isPt ? 'Custos fixos' : 'Charges fixes'} valeur={totaux.chargesFixesProrata}>
        {duree} {isPt ? 'em' : 'sur'} 30 × {euros(totaux.chargesFixesMensuelles)}/{isPt ? 'mês' : 'mois'}
      </Chiffre>
      <Chiffre teinte={totaux.beneficeNet < 0 ? 'r' : 'g'} nom={isPt ? 'Lucro sem materiais' : 'Bénéfice hors matériaux'} valeur={totaux.beneficeNet}>
        {isPt ? 'Margem de' : 'Marge de'} {taux(totaux.margePct)}
      </Chiffre>
    </div>
  )
}

const Chiffre = ({ teinte, nom, valeur, children }: Readonly<{ teinte: TeinteTuile; nom: string; valeur: number; children: ReactNode }>) => (
  <div className={`jn-t tom tom-${teinte}`}><span className="l">{nom}</span><b>{euros(valeur)}</b><br /><small>{children}</small></div>
)

type Ligne = LigneAnalysee & { rang: number }
/** Au-delà, un prix et son unité ne tiennent plus sur une demi-fiche du téléphone. */
const PRIX_LONG = 17

function Lignes({ ed, lignes, portugaise, isPt }: Readonly<{ ed: EditeurDevisBtp; lignes: LigneAnalysee[]; portugaise: boolean; isPt: boolean }>) {
  const unites = unitesAffichees(ed.tx)
  const parUnite = (prix: number, ligne: LigneAnalysee) => {
    const montant = euros(prix)
    const unite = `/${uniteDeLaLigne(ligne as unknown as ProductLine, unites).court}`
    // Une unité importée peut être un long mot : au téléphone, elle passe sous le montant au lieu de sortir de sa case.
    return montant.length + unite.length > PRIX_LONG ? <span style={{ ...COUPER, whiteSpace: 'normal' }}>{montant}<wbr />{unite}</span> : montant + unite
  }
  const duDevis = isPt ? 'Preço do orçamento' : 'Prix du devis'
  const deLaFacture = isPt ? 'Preço da fatura' : 'Prix de la facture'
  const duMarche = isPt ? 'Preço médio do mercado' : 'Prix moyen du marché'
  const enFrance = isPt ? 'Preço médio em França' : 'Prix moyen en France'
  const colonnes: Colonne<Ligne>[] = [
    {
      id: 'prestation', titre: isPt ? 'Serviço' : 'Prestation', telephone: ['titre', 1],
      cellule: ({ description, refPrestation }, rangees) => (
        <div className="c2" style={couperUnMotLong(`${description} ${refPrestation ?? ''}`)}>
          <b>{description || (isPt ? 'Linha sem descrição' : 'Ligne sans description')}</b>
          {refPrestation && <small>{isPt ? 'Referência:' : 'Référence :'} <span lang="fr">{refPrestation}</span></small>}
          {rangees}
        </div>
      ),
    },
    { id: 'prix', titre: ed.docType === 'devis' ? duDevis : deLaFacture, classe: 'num', telephone: ['moitie', 3], cellule: (ligne) => parUnite(ligne.priceHT, ligne) },
    { id: 'moyen', titre: portugaise ? enFrance : duMarche, classe: 'num', telephone: ['moitie', 4], cellule: (ligne) => (ligne.refPrixMoyen === undefined ? ABSENT : parUnite(ligne.refPrixMoyen, ligne)) },
    {
      id: 'ecart', titre: isPt ? 'Desvio' : 'Écart', classe: 'num', telephone: ['moitie', 5], etroit: { etape: 1, sous: 'prestation', avant: isPt ? 'desvio' : 'écart' },
      cellule: ({ ecartPct }) => (ecartPct === undefined ? ABSENT : `${ecartSigne(ecartPct)}${INSECABLE}%`),
    },
    {
      id: 'verdict', titre: isPt ? 'Avaliação' : 'Verdict', telephone: ['moitie', 6],
      cellule: (ligne) => {
        const { ton, nom } = verdictDe(ligne)
        return <Statut ton={ton}>{dire(nom, isPt)}</Statut>
      },
    },
  ]
  return (
    <TableauAdaptatif
      libelle={isPt ? 'Análise linha a linha' : 'Analyse ligne par ligne'} className="tbl oc-tbl" colonnes={colonnes}
      lignes={lignes.map((ligne, rang) => ({ ...ligne, rang }))} cleDe={({ rang }) => rang}
    />
  )
}

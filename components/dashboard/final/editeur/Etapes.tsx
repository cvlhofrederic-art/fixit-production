import { Banknote, CalendarDays, CircleCheck, ListChecks, Pencil, Receipt, User, Wallet, type LucideIcon } from 'lucide-react'
import { classes } from '../commun/classes'
import { Tuile, type TeinteTuile } from '../commun/Etiquettes'
import type { Cadre, CleDeSection } from './cadre'

interface Etape {
  cle: CleDeSection
  fr: string
  pt: string
  icone: LucideIcon
  teinte: TeinteTuile
  /** Un seul des deux genres de document a cette étape. */
  seulement?: 'devis' | 'facture'
}

const ETAPES: readonly Etape[] = [
  { cle: 'type', fr: 'Type', pt: 'Tipo', icone: Receipt, teinte: 'y', seulement: 'facture' },
  { cle: 'objet', fr: 'Objet', pt: 'Objeto', icone: Pencil, teinte: 'a' },
  { cle: 'client', fr: 'Client', pt: 'Cliente', icone: User, teinte: 'v' },
  { cle: 'document', fr: 'Dates', pt: 'Datas', icone: CalendarDays, teinte: 'b' },
  { cle: 'lignes', fr: 'Lignes', pt: 'Linhas', icone: ListChecks, teinte: 'y' },
  { cle: 'phases', fr: 'Phases', pt: 'Fases', icone: Wallet, teinte: 'g', seulement: 'devis' },
  { cle: 'paiement', fr: 'Paiement', pt: 'Pagamento', icone: Banknote, teinte: 'g' },
]

/** « Fait », « À faire », ou « Facultatif » pour des phases coupées. */
function avancement(etat: boolean | null, isPt: boolean): string {
  if (etat === null) return isPt ? 'Facultativo' : 'Facultatif'
  if (etat) return isPt ? 'Feito' : 'Fait'
  return isPt ? 'Por fazer' : 'À faire'
}

/** Barre des étapes : ce qui est fait, ce qui reste, et le chemin vers chaque section. */
export function Etapes({ cadre: { ed, etats, allerA }, isPt }: Readonly<{ cadre: Cadre; isPt: boolean }>) {
  const genre = ed.docType === 'devis' ? 'devis' : 'facture'
  return (
    <nav className="card oc-passos" aria-label={isPt ? 'Etapas' : 'Étapes'}>
      {ETAPES.filter(({ seulement }) => !seulement || seulement === genre).map(({ cle, fr, pt, icone, teinte }, rang) => {
        const etat = etats[cle]
        return (
          <button key={cle} type="button" className={classes('oc-ps', `tom-${teinte}`, etat === true && 'ok')} onClick={() => allerA(cle)}>
            <Tuile icone={icone} teinte={teinte} />
            <span><b>{isPt ? pt : fr}</b><small>{avancement(etat, isPt)}</small></span>
            {etat ? <CircleCheck className="i ps-ok" aria-hidden="true" /> : <em>{rang + 1}</em>}
          </button>
        )
      })}
    </nav>
  )
}

'use client'

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { BookOpen, Plus, Sparkles, Trash2 } from 'lucide-react'
import { useLocale } from '@/lib/i18n/context'
import { COUPER, classes } from '../../../commun/classes'
import { Tuile } from '../../../commun/Etiquettes'
import { compteInsecable, euros } from '../../../commun/formats'
import { useCadre } from '../../cadre'
import { clesDesLignes, ligneVierge, montantHT, type Unite } from './ligne'
import { libellesDesCases, LigneDeTable, type GestesDeTable, type ReglesDeTable } from './LigneDeTable'
import type { Tableau } from './tables'

interface TableauDeLignesProps {
  tableau: Tableau
  unites: readonly Unite[]
  /** Premier tableau : c'est à lui que mène l'étape « Lignes ». */
  premier: boolean
  ouvrirCatalogue: () => void
  eliminer: () => void
}

function compteDeLignes(nombre: number, isPt: boolean): string {
  if (nombre === 0) return isPt ? 'vazia' : 'vide'
  return isPt ? compteInsecable(nombre, 'linha', 'linhas', isPt) : compteInsecable(nombre, 'ligne', 'lignes', isPt)
}

/** Ce que le tableau permet dans ses lignes. Le même objet tant que rien n'y change : une frappe ne redessine que sa ligne. */
function useReglesDuTableau({ deduction, etapes }: Tableau, unites: readonly Unite[]): ReglesDeTable {
  const { ed, lecture } = useCadre()
  const { paysTva, autoliquidationBTP: autoliquidation, tvaEnabled: taxee, remiseDisponible, factureSubType, priceHtParser, priceHtParserDeduction } = ed
  return useMemo<ReglesDeTable>(() => ({
    lecture, paysTva, autoliquidation, taxee, unites, etapes, remises: remiseDisponible && !deduction, negatifs: deduction || factureSubType === 'avoir',
    lirePrix: deduction ? priceHtParserDeduction : priceHtParser,
  }), [lecture, paysTva, autoliquidation, taxee, unites, etapes, remiseDisponible, deduction, factureSubType, priceHtParser, priceHtParserDeduction])
}

/** Un tableau de lignes : nom, total, lignes, et ce qu'on peut y ajouter. */
export function TableauDeLignes({ tableau, unites, premier, ouvrirCatalogue, eliminer }: Readonly<TableauDeLignesProps>) {
  const isPt = useLocale() === 'pt'
  const { lecture } = useCadre()
  const { nom, icone, teinte, facultatif } = tableau
  const corps = useRef<HTMLTableSectionElement>(null)
  const [demandee, setDemandee] = useState(false)

  const seuleVierge = tableau.lignes.length === 1 && ligneVierge(tableau.lignes[0])
  const cachee = facultatif && seuleVierge && !demandee
  // Un document émis ne montre pas la ligne que personne n'a remplie : son PDF ne l'imprime pas non plus.
  const lignes = useMemo(() => {
    if (cachee) return []
    return lecture ? tableau.lignes.filter((ligne) => !ligneVierge(ligne)) : tableau.lignes
  }, [cachee, lecture, tableau.lignes])

  const regles = useReglesDuTableau(tableau, unites)

  // Les gestes du logiciel changent à chaque frappe ; les lignes en reçoivent un seul jeu, qui appelle toujours le dernier.
  const derniers = useRef<GestesDeTable>(tableau)
  useLayoutEffect(() => { derniers.current = tableau })
  const gestes = useMemo<GestesDeTable>(() => ({
    modifier: (id, modification) => derniers.current.modifier(id, modification),
    retirer: (id) => derniers.current.retirer(id),
  }), [])
  // Éliminer une ligne encore vierge rend le tableau vide ; le logiciel, lui, cacherait le tableau entier.
  const gestesDuVide = useMemo<GestesDeTable>(() => ({ ...gestes, retirer: () => setDemandee(false) }), [gestes])

  // La ligne ajoutée au bouton prend le clavier : on écrit sans chercher le champ.
  const [ajouts, setAjouts] = useState(0)
  useEffect(() => {
    if (ajouts === 0) return
    const designations = corps.current?.querySelectorAll<HTMLTextAreaElement>('.oc-dz')
    designations?.[designations.length - 1]?.focus()
  }, [ajouts])

  const ajouter = () => {
    if (cachee) setDemandee(true)
    else tableau.ajouter()
    setAjouts((n) => n + 1)
  }

  if (lecture && lignes.length === 0) return null
  const total = lignes.reduce((somme, ligne) => somme + montantHT(ligne), 0)
  const cles = clesDesLignes(lignes)
  return (
    <section className={classes('card oc-sec oc-tab', `tom-${teinte}`, lignes.length === 0 && 'vazia')} data-sec={premier ? 'lignes' : undefined} aria-label={nom}>
      <div className="oc-th">
        <Tuile icone={icone} teinte={teinte} />
        <span className="oc-tw">
          {lecture ? <b className="oc-tnl" style={COUPER}>{nom}</b> : (
            <input
              className="oc-tn" value={nom} onChange={(e) => tableau.renommer(e.target.value)} aria-label={isPt ? 'Nome da tabela' : 'Nom du tableau'}
              title={isPt ? 'Clique para mudar o nome desta secção' : 'Cliquez pour renommer cette section'}
            />
          )}
          <small>{compteDeLignes(lignes.length, isPt)}</small>
        </span>
        <span className="oc-tt">{euros(total)} {isPt ? 's/ IVA' : 'HT'}</span>
      </div>
      <div className="oc-lw">
        <table className="oc-lt">
          <EnTete remises={regles.remises} />
          <tbody ref={corps}>
            {lignes.length === 0 && <LigneVide icone={icone} teinte={teinte} />}
            {lignes.map((ligne, i) => (
              <LigneDeTable key={cles[i]} ligne={ligne} rang={i + 1} regles={regles} gestes={facultatif && seuleVierge ? gestesDuVide : gestes} />
            ))}
          </tbody>
        </table>
      </div>
      {!lecture && <Boutons tableau={tableau} ajouter={ajouter} ouvrirCatalogue={ouvrirCatalogue} eliminer={eliminer} />}
    </section>
  )
}

/** Ce qu'on ajoute au tableau, et le retrait d'un tableau de la société. */
function Boutons({ tableau, ajouter, ouvrirCatalogue, eliminer }: Readonly<Pick<TableauDeLignesProps, 'tableau' | 'ouvrirCatalogue' | 'eliminer'> & { ajouter: () => void }>) {
  const isPt = useLocale() === 'pt'
  return (
    <div className="oc-tb">
      <button type="button" className="btn" data-oc-lin="" onClick={ajouter}><Plus className="i" aria-hidden="true" />{isPt ? 'Linha' : 'Ligne'}</button>
      <button type="button" className="btn" data-oc-cat="" onClick={ouvrirCatalogue}><BookOpen className="i" aria-hidden="true" />{isPt ? 'Catálogo Serviços' : 'Catalogue Services'}</button>
      {tableau.importer && <ImportFournisseur />}
      {tableau.eliminer && (
        <button type="button" className="btn" data-oc-deltab="" onClick={eliminer}><Trash2 className="i" aria-hidden="true" />{isPt ? 'Eliminar tabela' : 'Supprimer le tableau'}</button>
      )}
    </div>
  )
}

/** Titres courts des colonnes ; ceux d'une société sans remise laissent la place vide, pour que les colonnes ne bougent pas. */
function EnTete({ remises }: Readonly<{ remises: boolean }>) {
  const isPt = useLocale() === 'pt'
  const cases = libellesDesCases(isPt)
  return (
    <thead>
      <tr>
        <th>{cases.designation}</th>
        <th className="n">{cases.quantite}</th>
        <th>{isPt ? 'Un.' : 'U.'}</th>
        <th className="n">{cases.prix}</th>
        <th>{cases.taux}</th>
        {remises ? <th className="n" title={isPt ? 'Desconto na linha, em % ou em €' : 'Remise sur la ligne, en % ou en €'}>{isPt ? 'Desc. %' : 'Rem. %'}</th> : <th />}
        <th className="n">Total</th>
        <th />
      </tr>
    </thead>
  )
}

function LigneVide({ icone, teinte }: Readonly<Pick<Tableau, 'icone' | 'teinte'>>) {
  const isPt = useLocale() === 'pt'
  return (
    <tr>
      <td className="oc-vz" colSpan={8}>
        <span>
          <Tuile icone={icone} teinte={teinte} grande />
          <span>
            <b>{isPt ? 'Ainda sem linhas' : 'Aucune ligne pour le moment'}</b>
            <small>{isPt ? 'Junte uma linha ou escolha no catálogo.' : 'Ajoutez une ligne ou choisissez dans le catalogue.'}</small>
          </span>
        </span>
      </td>
    </tr>
  )
}

/** Lignes d'un devis de fournisseur, lues par l'IA et ajoutées aux matériaux à leur prix d'achat. */
function ImportFournisseur() {
  const isPt = useLocale() === 'pt'
  const { ed } = useCadre()
  const { supplierScanning: enCours, handleSupplierImport } = ed
  const fichiers = useRef<HTMLInputElement>(null)
  const importer = isPt ? 'Importar orçamento de fornecedor' : 'Importer un devis fournisseur'
  const analyse = isPt ? 'Análise em curso…' : 'Analyse en cours…'
  return (
    <>
      <button type="button" className="btn oc-forn" disabled={enCours} aria-busy={enCours} onClick={() => fichiers.current?.click()}>
        <Sparkles className="i" aria-hidden="true" />{enCours ? analyse : importer}
      </button>
      <input
        type="file" hidden ref={fichiers} accept=".pdf,image/jpeg,image/png,image/webp" aria-label={importer} disabled={enCours}
        onChange={(e) => {
          const fichier = e.target.files?.[0]
          if (fichier) void handleSupplierImport(fichier)
          // Le même fichier peut être choisi de nouveau.
          e.target.value = ''
        }}
      />
    </>
  )
}

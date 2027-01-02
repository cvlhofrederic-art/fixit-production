'use client'

import { useId, useRef, useState, type ComponentProps } from 'react'
import { flushSync } from 'react-dom'
import { Contact, Euro, FileText, Info, Layers, ListChecks, Pencil, Plus, Ruler, Trash2, TrendingDown, TrendingUp, Truck, Wrench } from 'lucide-react'
import type { PrestationsBtp, SaisiePrestation } from '@/hooks/dashboard/usePrestationsBtp'
import { lotDeCle, UNITES_PRESTATIONS, uniteAffichee, type FourchettePrix, type TypePrestation } from '@/lib/btp/prestations'
import { useLocale } from '@/lib/i18n/context'
import { Champ, Saisie, type SaisieProps } from '../commun/Champ'
import { classes } from '../commun/classes'
import { BoutonAction, Tuile } from '../commun/Etiquettes'
import { Fenetre } from '../commun/Fenetre'
import { NON_ENREGISTRE } from '../commun/stockage'
import { empreinte, fauteDeLaSaisie, nomDuLot, TYPES, VUES, type Faute } from './lignes'

interface FenetrePrestationProps extends Pick<PrestationsBtp, 'saisie' | 'lots' | 'enregistrer'> {
  /** L'élément est enregistré et la fenêtre se ferme. */
  enregistree: () => void
  /** Ferme sans enregistrer, en gardant la saisie pour la fois suivante. */
  fermer: () => void
}

/** Fenêtre d'ajout ou de modification d'une prestation, d'un matériau ou d'une dépense. */
export default function FenetrePrestation({ saisie, lots, enregistrer, enregistree, fermer }: Readonly<FenetrePrestationProps>) {
  const isPt = useLocale() === 'pt'
  const langue = isPt ? 'pt' : 'fr'
  const id = useId()
  const [faute, setFaute] = useState<Faute | null>(null)
  const { element, champs, fourchetteVente, modifierChamps } = saisie
  const { name, description, type, lot, unit, ref: reference, supplier } = champs
  // Une modification laissée en cours revient telle quelle : il faut le dire, elle passerait pour la version enregistrée.
  const [reprise, setReprise] = useState(() => element !== null && empreinte(saisie) !== empreinte(saisie.origine))

  const valider = () => {
    const aCorriger = fauteDeLaSaisie(saisie)
    setFaute(aCorriger)
    if (aCorriger) return
    const resultat = enregistrer()
    if (resultat.ok) enregistree()
    // Un refus est déjà expliqué par un message.
    else if (resultat.raison === 'stockage') setFaute({ message: NON_ENREGISTRE })
  }
  const recommencer = () => {
    saisie.remplir(saisie.origine)
    setReprise(false)
    setFaute(null)
    document.getElementById(id)?.focus()
  }

  // Un ancien catalogue peut avoir un lot ou une unité que la liste ne propose pas : les garder évite de les changer sans le dire.
  const lotsProposes = lots.some(({ key }) => key === lot) ? lots : [...lots, lotDeCle(lot)]
  const unites = [...new Set<string>([...UNITES_PRESTATIONS, unit])]
  const pourLeClient = isPt
    ? 'Preço ao cliente. As etapas são adicionadas automaticamente aos orçamentos.'
    : "Prix vendu au client. Les étapes s'ajoutent automatiquement aux devis."
  return (
    <Fenetre
      ecran={VUES.prest[langue]} titre={VERBES[element ? 'modifier' : 'ajouter'][langue]} icone={Wrench} couleur="y"
      action={VERBES[element ? 'enregistrer' : 'creer'][langue]} erreur={faute?.message[langue]} fermer={fermer} valider={valider}
    >
      <div className={classes('dlg-fields cat-f', fourchetteVente && 'int')} data-tipo={VUES[type].tipo} onChange={() => setFaute(null)}>
        {reprise && (
          <div className="jn-nt" id={`${id}-reprise`}>
            <Info className="i" aria-hidden="true" />
            <span>
              {isPt ? 'Estas alterações ainda não foram guardadas.' : 'Ces modifications ne sont pas encore enregistrées.'}{' '}
              <button type="button" className="link" onClick={recommencer}>{isPt ? 'Voltar à versão guardada' : 'Revenir à la version enregistrée'}</button>
            </span>
          </div>
        )}
        <Champ
          id={id} libelle={isPt ? 'Designação' : 'Désignation'} icone={Pencil} couleur="a" required autoComplete="off" enErreur={faute?.champ === 'nom'}
          aria-describedby={reprise ? `${id}-reprise` : undefined} value={name} onChange={(e) => modifierChamps({ name: e.target.value })}
        />
        {type === 'prest' && (
          <Champ
            genre="texte" libelle={isPt ? 'Descrição do serviço' : 'Description de la prestation'} icone={FileText} couleur="a" rows={3}
            value={description ?? ''} onChange={(e) => modifierChamps({ description: e.target.value })}
          />
        )}
        <Champ
          genre="liste" libelle={isPt ? 'Categoria' : 'Catégorie'} icone={Layers} couleur="v"
          value={type} onChange={(e) => saisie.changerType(e.target.value as TypePrestation)}
        >
          {TYPES.map((choix) => <option key={choix} value={choix}>{VUES[choix].categorie[langue]}</option>)}
        </Champ>
        <Champ
          genre="liste" libelle={isPt ? 'Especialidade / Lote' : 'Spécialité / Lot'} icone={Layers} couleur="v"
          value={lot} onChange={(e) => modifierChamps({ lot: e.target.value })}
        >
          {lotsProposes.map((propose) => <option key={propose.key} value={propose.key}>{nomDuLot(propose, isPt)}</option>)}
        </Champ>
        <Champ
          genre="liste" libelle={isPt ? 'Unidade' : 'Unité'} icone={Ruler} couleur="a"
          value={unit} onChange={(e) => modifierChamps({ unit: e.target.value })}
        >
          {unites.map((unite) => <option key={unite} value={unite}>{uniteAffichee(unite, isPt)}</option>)}
        </Champ>
        {type === 'mat' && (
          <div className="so-mat">
            <Champ
              libelle={isPt ? 'Referência / Marca' : 'Référence / Marque'} icone={Contact} couleur="m" autoComplete="off"
              value={reference ?? ''} onChange={(e) => modifierChamps({ ref: e.target.value })}
            />
            <Champ
              libelle={isPt ? 'Fornecedor' : 'Fournisseur'} icone={Truck} couleur="a" autoComplete="off"
              value={supplier ?? ''} onChange={(e) => modifierChamps({ supplier: e.target.value })}
            />
            <ChampDePrix
              nom="achat" libelle={isPt ? 'Preço de compra s/ IVA' : "Prix d'achat HT"} prix={champs.priceAchat} fourchette={saisie.fourchetteAchat}
              faute={faute} choisirFourchette={saisie.choisirFourchetteAchat} changer={saisie.changerPrixAchat} isPt={isPt}
            />
          </div>
        )}
        {type === 'prest' && <Etapes saisie={saisie} isPt={isPt} />}
        <ChampDePrix
          nom="vente" libelle={isPt ? 'Preço de venda s/ IVA' : 'Prix de vente HT'} prix={champs.price} fourchette={fourchetteVente}
          faute={faute} choisirFourchette={saisie.choisirFourchetteVente} changer={saisie.changerPrixVente} isPt={isPt}
          aide={type === 'prest' ? pourLeClient : undefined}
        />
      </div>
    </Fenetre>
  )
}

const VERBES = {
  ajouter: { pt: 'Adicionar', fr: 'Ajouter' },
  modifier: { pt: 'Editar', fr: 'Modifier' },
  creer: { pt: 'Criar', fr: 'Créer' },
  enregistrer: { pt: 'Guardar', fr: 'Enregistrer' },
}

// ── Étapes ───────────────────────────────────────────────────────────────────

/** Étapes reprises dans les devis. Chacune garde un prix et une unité que la fenêtre ne montre pas : elles ne se recréent jamais. */
function Etapes({ saisie: { etapes, ajouterEtape, renommerEtape, retirerEtape }, isPt }: Readonly<{ saisie: SaisiePrestation; isPt: boolean }>) {
  const liste = useRef<HTMLOListElement>(null)
  // Sans étape, une ligne vide attend : elle n'en devient une qu'une fois remplie.
  const aucune = etapes.length === 0
  const lignes = aucune ? [{ label: '' }] : etapes
  const viser = (rang: number) => liste.current?.querySelectorAll('input')[rang]?.focus()

  const ecrire = (rang: number, texte: string) => {
    if (aucune) ajouterEtape()
    renommerEtape(rang, texte)
  }
  const ajouter = () => {
    flushSync(() => {
      if (aucune) ajouterEtape()
      ajouterEtape()
    })
    viser(lignes.length)
  }
  const retirer = (rang: number) => {
    flushSync(() => retirerEtape(rang))
    viser(Math.max(0, Math.min(rang, lignes.length - 2)))
  }

  return (
    <div className="so-svc">
      <div className="fld">
        <span className="lbl jn-h"><Tuile icone={ListChecks} teinte="y" />{isPt ? 'Etapas' : 'Étapes'}</span>
        <ol className="etapas" ref={liste}>
          {lignes.map(({ label }, rang) => (
            // Une étape n'a pas d'identifiant, et son texte change à chaque lettre : seul son rang la désigne.
            <li key={rang}>
              <input
                type="text" className="etapa" aria-label={`${isPt ? 'Etapa' : 'Étape'} ${rang + 1}`} autoComplete="off"
                value={label} onChange={(e) => ecrire(rang, e.target.value)}
              />
              {!aucune && <BoutonAction icone={Trash2} libelle={isPt ? 'Remover a etapa' : "Supprimer l'étape"} objet={String(rang + 1)} danger onClick={() => retirer(rang)} />}
            </li>
          ))}
        </ol>
        <button type="button" className="btn btn-sm" onClick={ajouter}><Plus className="i" aria-hidden="true" />{VERBES.ajouter[isPt ? 'pt' : 'fr']}</button>
      </div>
    </div>
  )
}

// ── Prix ─────────────────────────────────────────────────────────────────────

type Borne = keyof FourchettePrix

const BORNES = {
  min: { icone: TrendingDown, pt: 'mín.', fr: 'min.', vente: { pt: 'Preço mínimo', fr: 'Prix minimum' }, achat: { pt: 'Preço de compra mínimo', fr: "Prix d'achat minimum" } },
  max: { icone: TrendingUp, pt: 'máx.', fr: 'max.', vente: { pt: 'Preço máximo', fr: 'Prix maximum' }, achat: { pt: 'Preço de compra máximo', fr: "Prix d'achat maximum" } },
}

/** La feuille montre et cache `p-fixo` et `p-int` d'après le prix de vente : le prix d'achat, qui a son propre choix, s'en passe. */
const CADRES = { vente: { fixe: 'p-fixo', fourchette: 'p-int duo' }, achat: { fixe: undefined, fourchette: 'duo' } }

/** Aides au survol : la fenêtre de la maquette n'a pas de place pour elles. */
const AIDE_FOURCHETTE = {
  pt: '«Intervalo» mostra uma amplitude, quando o preço varia com a obra (ex.: 350 € a 450 € / m²).',
  fr: '« Fourchette » affiche une plage, quand le prix varie selon le chantier (ex. : 350 € à 450 € / m²).',
}

interface ChampDePrixProps {
  nom: 'vente' | 'achat'
  libelle: string
  prix: FourchettePrix | null | undefined
  fourchette: boolean
  faute: Faute | null
  choisirFourchette: (active: boolean) => void
  changer: (borne: Borne, texte: string) => void
  /** Au survol du prix. */
  aide?: string
  isPt: boolean
}

/** Prix hors taxe, fixe ou en fourchette. */
function ChampDePrix({ nom, libelle, prix, fourchette, faute, choisirFourchette, changer, aide, isPt }: Readonly<ChampDePrixProps>) {
  const id = useId()
  const langue = isPt ? 'pt' : 'fr'
  const mot = isPt ? 'Intervalo' : 'Fourchette'
  const saisir = (borne: Borne) => ({
    valeur: prix?.[borne] ?? 0, enErreur: faute?.champ === `${nom}.${borne}`, title: aide, changer: (texte: string) => changer(borne, texte),
  })
  return (
    <div className="fld">
      <div className="preco-h">
        <label htmlFor={id}>{libelle}</label>
        <label className="chk" title={AIDE_FOURCHETTE[langue]}>
          <input type="checkbox" aria-label={`${mot} · ${libelle}`} title={AIDE_FOURCHETTE[langue]} checked={fourchette} onChange={(e) => choisirFourchette(e.target.checked)} />
          <span>{mot}</span>
        </label>
      </div>
      {fourchette ? (
        <div className={CADRES[nom].fourchette}>
          {(['min', 'max'] as const).map((borne) => (
            <SaisieDePrix
              key={borne} {...saisir(borne)} id={borne === 'min' ? id : undefined} icone={BORNES[borne].icone} couleur="g"
              placeholder={BORNES[borne][langue]} aria-label={BORNES[borne][nom][langue]}
            />
          ))}
        </div>
      ) : (
        <div className={CADRES[nom].fixe}><SaisieDePrix {...saisir('min')} id={id} icone={Euro} couleur="g" /></div>
      )}
    </div>
  )
}

interface SaisieDePrixProps extends Pick<SaisieProps, 'icone' | 'couleur' | 'enErreur'>, Pick<ComponentProps<'input'>, 'id' | 'title' | 'placeholder' | 'aria-label'> {
  valeur: number
  changer: (texte: string) => void
}

/** Le texte tapé reste tel quel (« 0, » en route vers « 0,5 »). Un prix à 0 est un prix laissé vide : il ne s'écrit pas. */
function SaisieDePrix({ valeur, changer, ...saisie }: Readonly<SaisieDePrixProps>) {
  const [texte, setTexte] = useState('')
  // Un ancien catalogue peut avoir un prix en texte, ou illisible.
  const prix = Number(valeur) || 0
  if ((Number.parseFloat(texte) || 0) !== prix) setTexte(prix === 0 ? '' : String(prix))
  return (
    <Saisie
      {...saisie} type="number" min="0" step="0.01" inputMode="decimal"
      value={texte} onChange={(e) => { setTexte(e.target.value); changer(e.target.value) }}
    />
  )
}

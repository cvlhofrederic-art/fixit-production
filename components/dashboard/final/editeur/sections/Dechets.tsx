'use client'

import { Boxes, Euro, Factory, FileText, MapPin, Recycle, Ruler } from 'lucide-react'
import type { EditeurDevisBtp } from '@/hooks/dashboard/devis-btp/useEditeurDevisBtp'
import { useLocale } from '@/lib/i18n/context'
import { Champ } from '../../commun/Champ'
import { POINT } from '../../commun/formats'
import { inviteDuChamp, useCadre } from '../cadre'
import { Section } from '../Section'
import { enUneLigne } from './Garanties'

/** Valeurs enregistrées et imprimées, et leur nom à l'écran (deux sont plus parlants que la valeur). */
const NATURES = [
  { valeur: 'Inertes (gravats, terres, béton)', nom: 'Inertes (gravats, terres, béton)' },
  { valeur: 'Non dangereux non inertes (bois, plastiques, métaux)', nom: 'Non dangereux non inertes (bois, plastiques, métaux)' },
  { valeur: 'Inertes et non dangereux non inertes', nom: 'Inertes et non dangereux non inertes (mixte)' },
  { valeur: 'Dangereux (peintures, solvants, amiante)', nom: 'Dangereux (peintures, solvants, amiante)' },
  { valeur: 'Inertes, non dangereux non inertes et dangereux', nom: 'Mixte complet (inertes + non dangereux + dangereux)' },
] as const

const UNITES = [
  { valeur: 'm³', nom: 'm³' }, { valeur: 'kg', nom: 'kg' }, { valeur: 't', nom: 't (tonnes)' }, { valeur: 'L', nom: 'L' },
  { valeur: 'benne', nom: 'benne' }, { valeur: 'big bag', nom: 'big bag' },
] as const

/** Choix du logiciel, et la valeur du document si elle n'en fait pas partie : jamais une autre à sa place. */
function Options({ choix, actuelle }: Readonly<{ choix: readonly { valeur: string; nom: string }[]; actuelle: string }>) {
  const { tx } = useCadre().ed
  const connue = !actuelle || choix.some(({ valeur }) => valeur === actuelle)
  return (
    <>
      {!connue && <option value={actuelle}>{actuelle}</option>}
      {choix.map(({ valeur, nom }) => <option key={valeur} value={valeur}>{tx(nom)}</option>)}
    </>
  )
}

/** Obligation du pays de la société, dite dans la langue de l'écran. */
function aideLegale(langueDoc: 'fr' | 'pt', isPt: boolean): string {
  if (langueDoc === 'pt') {
    return isPt
      ? 'Estimativa dos resíduos da obra: natureza, quantidade, instalação de destino, triagem e custo de gestão. Pré-preenchida com valores razoáveis; ajuste conforme a obra.'
      : 'Estimation des déchets du chantier : nature, quantité, installation de destination, tri et coût de gestion. Pré-remplie avec des valeurs raisonnables ; ajustez selon le chantier.'
  }
  return isPt
    ? 'Lei francesa AGEC, decreto n.º 2020-1817, art. D.541-45-1 C. env.: menção obrigatória nos orçamentos de obras (renovação, construção, demolição, jardinagem). Pré-preenchida com valores razoáveis; ajuste conforme a obra.'
    : 'Loi AGEC, décret n°2020-1817, art. D.541-45-1 C. env. : mention obligatoire sur devis BTP (rénovation, construction, démolition, jardinage). Pré-remplie avec valeurs raisonnables, ajustez selon le chantier.'
}

/** La section repliée : la nature des déchets, et leur quantité. */
function resumeDesDechets({ nature, quantiteEstimee, unite }: EditeurDevisBtp['dechetsChantier'], tx: EditeurDevisBtp['tx']): string {
  const connue = NATURES.find(({ valeur }) => valeur === nature)
  const quantite = quantiteEstimee.trim() && `${quantiteEstimee.trim()} ${tx(unite)}`
  return [enUneLigne(connue ? tx(connue.nom) : nature), quantite].filter(Boolean).join(POINT)
}

/** Gestion des déchets du chantier : sept renseignements, imprimés sur le devis. */
export function Dechets() {
  const isPt = useLocale() === 'pt'
  const { ed, etats, lecture } = useCadre()
  const { dechetsChantier: dechets, setDechetsChantier, tx } = ed
  // Sur une facture, la section est facultative : vide, elle ne se lit pas.
  if (lecture && etats.dechets === null) return null
  const changer = (champ: keyof typeof dechets) => (e: { target: { value: string } }) => setDechetsChantier({ ...dechets, [champ]: e.target.value })
  const invite = (exemple?: string) => inviteDuChamp(lecture, isPt, exemple)
  return (
    <Section cle="dechets" titre={isPt ? 'GESTÃO DE RESÍDUOS' : 'GESTION DES DÉCHETS'} resume={<span>{resumeDesDechets(dechets, tx)}</span>}>
      <Champ genre="liste" icone={Recycle} couleur="g" required libelle={isPt ? 'Resíduos de obra' : 'Déchets de chantier'} value={dechets.nature} onChange={changer('nature')}>
        <Options choix={NATURES} actuelle={dechets.nature} />
      </Champ>
      <p className="cap" style={{ margin: '6px 0 12px' }}>{aideLegale(ed.langueDoc, isPt)}</p>
      <div className="oc-g2">
        <Champ
          icone={Boxes} couleur="a" required libelle={isPt ? 'Quantidade estimada' : 'Quantité estimée'} inputMode="decimal"
          value={dechets.quantiteEstimee} placeholder={invite(isPt ? 'Ex.: 2,5' : 'Ex. : 2,5')} onChange={changer('quantiteEstimee')}
        />
        <Champ genre="liste" icone={Ruler} couleur="a" required libelle={isPt ? 'Unidade' : 'Unité'} value={dechets.unite} onChange={changer('unite')}>
          <Options choix={UNITES} actuelle={dechets.unite} />
        </Champ>
        <Champ
          icone={Factory} couleur="p" required libelle={isPt ? 'Instalação de recolha ou tratamento' : 'Installation de collecte ou de traitement'}
          value={dechets.installationNom} placeholder={invite(isPt ? 'Ex.: Ecocentro municipal' : 'Ex. : Déchetterie municipale')} onChange={changer('installationNom')}
        />
        <Champ
          icone={MapPin} couleur="p" libelle={isPt ? 'Morada da instalação' : "Adresse de l'installation"}
          value={dechets.installationAdresse} placeholder={invite(isPt ? 'Rua, código postal, localidade' : 'Rue, code postal, commune')} onChange={changer('installationAdresse')}
        />
        <Champ
          genre="texte" rows={2} icone={FileText} couleur="a" libelle={isPt ? 'Triagem em obra' : 'Tri sur chantier'}
          value={dechets.modalitesTri} placeholder={invite()} onChange={changer('modalitesTri')}
        />
        <Champ
          genre="texte" rows={2} icone={Euro} couleur="g" libelle={isPt ? 'Custo de gestão' : 'Coût de gestion'}
          value={dechets.coutGestion} placeholder={invite(isPt ? 'Incluído na prestação OU 150 € s/ IVA' : 'Inclus dans la prestation OU 150 € HT')} onChange={changer('coutGestion')}
        />
      </div>
    </Section>
  )
}

import { Eye } from 'lucide-react'
import type { EditeurDevisBtp } from '@/hooks/dashboard/devis-btp/useEditeurDevisBtp'
import { aNumeroDefinitif } from '@/lib/documents/liste-effective'
import { montantNetLigne } from '@/lib/remise-commerciale'
import { COUPER } from '../../commun/classes'
import { euros } from '../../commun/formats'
import { useCadre } from '../cadre'
import { mot } from '../chiffres'
import { lignesDecrites } from '../etats'
import { Carte } from './Carte'

const LIGNES_MONTREES = 6
const TITRES_DES_FACTURES = {
  standard: { pt: 'FATURA', fr: 'FACTURE' },
  acompte: { pt: 'FATURA DE ADIANTAMENTO', fr: "FACTURE D'ACOMPTE" },
  situation: { pt: 'FATURA DE SITUAÇÃO', fr: 'FACTURE DE SITUATION' },
  avoir: { pt: 'NOTA DE CRÉDITO', fr: 'AVOIR' },
} as const

function titreDuDocument({ docType, factureSubType }: EditeurDevisBtp, enPortugais: boolean): string {
  if (docType === 'devis') return mot(enPortugais, 'ORÇAMENTO', 'DEVIS')
  const { pt, fr } = TITRES_DES_FACTURES[factureSubType]
  return mot(enPortugais, pt, fr)
}

/** Délai d'exécution et début du chantier d'un devis, comme les écrira son PDF. */
function Delais({ ed, enPortugais }: Readonly<{ ed: EditeurDevisBtp; enPortugais: boolean }>) {
  const { executionDelayDays: jours, executionDelayType, debutChantierAffiche: debut } = ed
  const ouvres = executionDelayType === 'ouvres'
  const unite = ouvres ? mot(enPortugais, 'dias úteis', 'jours ouvrés') : mot(enPortugais, 'dias seguidos', 'jours calendaires')
  const uniteSeule = ouvres ? mot(enPortugais, 'dia útil', 'jour ouvré') : mot(enPortugais, 'dia seguido', 'jour calendaire')
  return (
    <div className="oc-pmen">
      {jours > 0 && <small>{mot(enPortugais, 'Prazo de execução:', "Délai d'exécution :")} {jours} {jours === 1 ? uniteSeule : unite}</small>}
      <small>
        {debut
          ? `${mot(enPortugais, 'Início da obra previsto em', 'Début du chantier prévu le')} ${debut}`
          : mot(enPortugais, 'Início da obra por indicar', 'Début du chantier à indiquer')}
      </small>
    </div>
  )
}

/** Petite page qui suit la saisie, dans la langue de la société, comme le PDF qu'un clic ouvre. */
export function Apercu({ ouvrirLePdf }: Readonly<{ ouvrirLePdf: () => void }>) {
  const { ed, artisan } = useCadre()
  const isPt = ed.locale === 'pt'
  const enPortugais = ed.langueDoc === 'pt'
  const lignes = lignesDecrites(ed)
  const logo = (artisan as { logo_url?: string | null }).logo_url
  const reste = lignes.length - LIGNES_MONTREES
  const total = ed.regimeTva === 'classique' ? mot(enPortugais, 'Total c/ IVA', 'Total TTC') : mot(enPortugais, 'Total sem IVA', 'Total net')
  return (
    <Carte icone={Eye} titre={isPt ? 'PRÉ-VISUALIZAÇÃO' : 'APERÇU'}>
      <div id="oc-prev">
        <div className="oc-pv" style={{ position: 'relative', ...COUPER }}>
          <span className="oc-pw" style={{ textAlign: 'center' }}>
            {/* eslint-disable-next-line @next/next/no-img-element -- logo déposé par la société, de taille inconnue */}
            {logo ? <img src={logo} alt={ed.companyName} style={{ display: 'block', maxWidth: 120, maxHeight: 40, objectFit: 'contain' }} /> : ed.companyName}
          </span>
          <i className="oc-pr" />
          <b className="oc-pt">{titreDuDocument(ed, enPortugais)}</b>
          <small>{mot(enPortugais, 'Projeto:', 'Projet :')} {ed.docTitle.trim() || mot(enPortugais, 'sem título', 'sans titre')}</small>
          <span className="oc-pb">{aNumeroDefinitif(ed) ? ed.docNumber : mot(enPortugais, 'RASCUNHO', 'BROUILLON')}</span>
          <div className="oc-pc"><b>{ed.clientName.trim() || mot(enPortugais, 'Cliente', 'Client')}</b>{ed.clientAddress && <small>{ed.clientAddress}</small>}</div>
          {ed.docType === 'devis' && <Delais ed={ed} enPortugais={enPortugais} />}
          <ul>
            {lignes.slice(0, LIGNES_MONTREES).map((ligne, rang) => (
              <li key={`${rang}-${ligne.id}`}><span>{ligne.description}</span><span>{euros(montantNetLigne(ligne.qty || 0, ligne.priceHT || 0, ligne.remise))}</span></li>
            ))}
            {reste > 0 && <li><span>{enPortugais ? `… mais ${reste}` : `… et ${reste} de plus`}</span><span /></li>}
          </ul>
          <div className="oc-ptot"><span>{total}</span><b>{euros(ed.totaux.totalTTC)}</b></div>
          <button
            type="button" aria-label={isPt ? 'Abrir o PDF' : 'Ouvrir le PDF'} title={isPt ? 'Abrir o PDF' : 'Ouvrir le PDF'} aria-busy={ed.pdfLoading}
            style={{ position: 'absolute', inset: 0, border: 0, borderRadius: 'inherit', background: 'none', cursor: 'pointer' }} onClick={ouvrirLePdf}
          />
        </div>
      </div>
    </Carte>
  )
}

'use client'

import { Check, Copy, TriangleAlert } from 'lucide-react'
import { toast } from 'sonner'
import { copierListe } from '@/hooks/dashboard/useDictionnaireMateriaux'
import { listeEnTexte, resoudreEtapes, type EtapeResolue, type Situation } from '@/lib/dictionnaire-materiaux'
import { POINT } from '../commun/formats'
import { animer, surgir } from '../commun/mouvement'
import { apparenceDuDomaine } from './apparences'
import { materiauxDe, teintesDe } from './bilan'
import { CadreDeFiche } from './CadreDeFiche'
import { useDicionario } from './contexte'
import { Etapes, Points } from './Lignes'
import { combien } from './textes'

/** Copie les étapes et leurs matériaux : une liste de courses. */
export function BoutonCopier({ titre, etapes }: Readonly<{ titre: string; etapes: EtapeResolue[] }>) {
  const { libelles } = useDicionario()
  return (
    <button type="button" className="btn btn-sm" onClick={() => void copierListe(listeEnTexte(titre, etapes, libelles.optionnel), libelles)}>
      <Copy className="i" aria-hidden="true" />{libelles.copier}
    </button>
  )
}

interface FicheDeSituationProps {
  situation: Situation
  retour: () => void
  /** Points déjà vérifiés, par leur rang. */
  verifies: readonly number[]
  onVerifier: (rangs: readonly number[]) => void
}

/** Une situation : ce qu'il faut constater sur place, les matériaux dans l'ordre du travail, et les précautions. */
export function FicheDeSituation({ situation, retour, verifies, onVerifier }: Readonly<FicheDeSituationProps>) {
  const { isPt, dico, libelles, materiauxParId } = useDicionario()
  const { titre, domaine, description, aVerifier, attention } = situation
  const etapes = resoudreEtapes(dico, situation.etapes)
  const optionnels = etapes.flatMap(({ lignes }) => lignes).filter(({ optionnel }) => optionnel).length
  return (
    <CadreDeFiche
      apparence={apparenceDuDomaine(domaine)} rangement={dico.domaines.find(({ id }) => id === domaine)?.nom} titre={titre} retour={retour}
      resume={<>
        <Points teintes={teintesDe(situation, materiauxParId)} />
        <span>
          {combien(materiauxDe(situation).length, 'materiau', isPt)}{POINT}{combien(etapes.length, 'etape', isPt)}
          {optionnels > 0 && <>{POINT}{combien(optionnels, 'optionnel', isPt)}</>}
        </span>
      </>}
      action={<BoutonCopier titre={titre} etapes={etapes} />}
    >
      <p>{description}</p>
      <div className="es-g">
        <AVerifier points={aVerifier} verifies={verifies} onVerifier={onVerifier} />
        <section className="dm-sc">
          <div className="dm-h"><h3>{libelles.materiauxAUtiliser}</h3></div>
          <Etapes etapes={etapes} />
          <p className="cap">{libelles.stockAConfirmer}</p>
        </section>
      </div>
      {attention.length > 0 && (
        <div className="dm-at">
          <TriangleAlert className="i" aria-hidden="true" />
          <div><b>{libelles.attention}</b>{attention.map((phrase) => <p key={phrase}>{phrase}</p>)}</div>
        </div>
      )}
    </CadreDeFiche>
  )
}

/** Liste à cocher sur place : une aide de lecture, que rien n'enregistre. */
function AVerifier({ points, verifies, onVerifier }: Readonly<{ points: readonly string[] } & Pick<FicheDeSituationProps, 'verifies' | 'onVerifier'>>) {
  const { isPt, libelles } = useDicionario()
  const largeur = (nombre: number) => `${(nombre / points.length) * 100}%`
  const basculer = (rang: number, bouton: HTMLElement) => {
    const retire = verifies.includes(rang)
    const suivants = retire ? verifies.filter((r) => r !== rang) : [...verifies, rang]
    onVerifier(suivants)
    const bloc = bouton.closest('.dm-sc')
    animer(bloc?.querySelector('.dm-pr i'), [{ width: largeur(verifies.length) }, { width: largeur(suivants.length) }], { duration: 1050 })
    if (!retire) surgir(bouton.querySelector('i'), 0, 0.4)
    if (suivants.length < points.length) return
    surgir(bloc?.querySelector('.dm-n') ?? null, 120)
    toast.success(isPt ? 'Tudo verificado no local' : 'Tout est vérifié sur place')
  }
  if (points.length === 0) return null
  return (
    <section className="dm-sc">
      <div className="dm-h"><h3>{libelles.aVerifier}</h3><b className="dm-n">{`${verifies.length}/${points.length}`}</b></div>
      <div className="meter dm-pr"><i style={{ width: largeur(verifies.length) }} /></div>
      <ul className="dm-cl">
        {points.map((point, rang) => (
          <li key={point}>
            <button type="button" className="dm-v" aria-pressed={verifies.includes(rang)} onClick={(e) => basculer(rang, e.currentTarget)}><i><Check className="i" aria-hidden="true" /></i><span>{point}</span></button>
          </li>
        ))}
      </ul>
      <p className="cap" style={{ marginTop: 10 }}>{isPt ? 'Estas marcas não ficam guardadas: perdem-se ao sair desta ficha.' : "Ces coches ne sont pas enregistrées : elles s'effacent en quittant cette fiche."}</p>
    </section>
  )
}

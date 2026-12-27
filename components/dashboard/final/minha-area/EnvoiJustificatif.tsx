import { useEffect, useRef } from 'react'
import { Send } from 'lucide-react'
import type { CategorieDocument } from '@/lib/btp/documents-salaries'
import { ChoixDuFichier, FormulaireDepot, type Depot } from '../commun/DocumentsDuSalarie'

/** Un salarié n'envoie rien d'autre : le serveur refuse le reste. */
export const CATEGORIES_ENVOYEES: readonly CategorieDocument[] = ['justificatif']

/** Arrêt de travail, justificatif d'absence : le fichier choisi, puis un titre facultatif, puis l'envoi. */
export default function EnvoiJustificatif({ depot, isPt }: Readonly<{ depot: Depot; isPt: boolean }>) {
  const carte = useRef<HTMLElement>(null)
  const { fichier, enEnvoi } = depot
  const avant = useRef(fichier)
  // Le bouton qui vient de choisir, d'envoyer ou d'écarter le fichier a disparu : le clavier va au geste suivant, envoyer ou choisir.
  useEffect(() => {
    if (avant.current !== fichier && document.activeElement === document.body) carte.current?.querySelector<HTMLElement>('.cb-acoes button')?.focus({ preventScroll: true })
    avant.current = fichier
  }, [fichier])
  const titre = isPt ? 'Enviar um justificativo' : 'Envoyer un justificatif'
  return (
    <article className="card ma-c" ref={carte}>
      <h2 className="oc-h">{titre}</h2>
      <p className="cap">
        {isPt
          ? 'Baixa médica, justificação de uma falta, certificado… A empresa recebe-o na sua ficha. PDF ou fotografia, 10 MB no máximo.'
          : "Arrêt de travail, justificatif d'absence, certificat… Votre employeur le reçoit dans votre fiche. PDF ou photo, 10 Mo au maximum."}
      </p>
      {fichier ? (
        <div className="mt">
          <FormulaireDepot depot={depot} categories={CATEGORIES_ENVOYEES} fichier={fichier} enCarte>
            <div className="cb-acoes">
              <button type="button" className="btn btn-sm btn-y" aria-disabled={enEnvoi} aria-busy={enEnvoi} onClick={() => { if (!enEnvoi) void depot.envoyer() }}>
                <Send className="i" aria-hidden="true" />{isPt ? 'Enviar' : 'Envoyer'}
              </button>
            </div>
          </FormulaireDepot>
        </div>
      ) : <div className="cb-acoes mt"><ChoixDuFichier depot={depot} categories={CATEGORIES_ENVOYEES} nom={titre} /></div>}
    </article>
  )
}

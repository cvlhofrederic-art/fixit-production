// À la place des sections de l'éditeur final, dans ses essais. À part de tests/helpers/editeur-final.tsx, qui importe
// l'éditeur : la fabrique de vi.mock s'attendrait elle-même.
import { useCadre, type Cadre } from '@/components/dashboard/final/editeur/cadre'

const vu: { cadre: Cadre | null } = { cadre: null }
/** Ce que reçoivent les sections, au dernier affichage. */
export function cadre(): Cadre {
  if (!vu.cadre) throw new Error('éditeur non monté')
  return vu.cadre
}

/** À la place des sections : deux d'entre elles, avec un champ rempli et un champ vide. */
export function SectionsDeSonde() {
  vu.cadre = useCadre()
  const { ed, ouverte } = vu.cadre
  return (
    <>
      <section data-sec="objet"><input aria-label="Objet" value={ed.docTitle} onChange={(e) => ed.setDocTitle(e.target.value)} /></section>
      <section data-sec="client" data-ouverte={ouverte('client')}><input aria-label="Client" defaultValue="rempli" /><input aria-label="Adresse" /></section>
    </>
  )
}

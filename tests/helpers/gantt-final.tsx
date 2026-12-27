/**
 * Écran Planning Gantt du design final monté avec sa vraie logique, pour ses essais : ses tâches fictives et son
 * ouverture. Les chantiers, l'horloge (mercredi 2 décembre 2026, 10 h) et le serveur viennent de chantiers-finaux.tsx.
 */
import { StrictMode } from 'react'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import { expect, vi } from 'vitest'
import GanttFinal from '@/components/dashboard/final/gantt/GanttFinal'
import type { SousTache } from '@/lib/btp/taches-gantt'
import { LanguageProvider } from '@/lib/i18n/context'
import { CAVE, compteCourant, GARAGE, MURO, TOIT, VILLA, type Fiche, type Langue } from './chantiers-finaux'
import { propre, toutOuvrir } from './ecran-final'
import { etat } from './serveur-chantiers'

export type Props = Parameters<typeof GanttFinal>[0]

export const tache = (id: string, chantierId: string, plus: Partial<SousTache> = {}): SousTache => ({
  id, nom: `Tarefa ${id}`, chantierId, responsable: '', debut: '2026-12-01', fin: '2026-12-03', avancement: 0, couleur: '#0b8fb0', heureDebut: '08:00', heureFin: '17:00', ...plus,
})

/** Terraço (en cours) : une tâche finie, une en cours, une à venir. */
export const DEMOLICAO = tache('t-1', 'c-villa', { nom: 'Demolição', debut: '2026-11-30', fin: '2026-12-01', avancement: 100, responsable: 'Paulo Duarte', devisNumero: 'ORC-3' })
export const REBOCO = tache('t-2', 'c-villa', { nom: 'Reboco', debut: '2026-11-30', fin: '2026-12-02', avancement: 40 })
export const PINTURA = tache('t-3', 'c-villa', { nom: 'Pintura', debut: '2026-12-03', fin: '2026-12-04', responsable: 'Tintas do Ensaio, Lda' })
/** Garagem : fini le vendredi 27 novembre à 60 %, deux jours de travail perdus au Portugal, où le 1er décembre est férié. */
export const PORTAO = tache('t-4', 'c-garage', { nom: 'Portão', debut: '2026-11-26', fin: '2026-11-27', avancement: 60 })
/** Cave : un chantier sans dates garde ses tâches. */
export const ESCAVACAO = tache('t-5', 'c-cave', { nom: 'Escavação', debut: '2026-12-14', fin: '2026-12-15' })
/** Chantier terminé : ses tâches ne comptent plus nulle part. */
export const TELHAS = tache('t-6', 'c-toit', { nom: 'Telhas', avancement: 20 })

/** Range des tâches dans les chantiers du serveur. */
export function planifier(...taches: SousTache[]): void {
  etat.base.chantiers = [VILLA, GARAGE, CAVE, TOIT, MURO].map((fiche) => ({ ...fiche, sous_taches: taches.filter(({ chantierId }) => chantierId === fiche.id) }))
}
export const planifierTout = () => planifier(DEMOLICAO, REBOCO, PINTURA, PORTAO, ESCAVACAO, TELHAS)

/** Devis du Terraço : deux lignes, dont une a déjà sa tâche si `REBOCO` porte sa référence. */
export const DEVIS: Fiche = {
  id: 'd-3', numero: 'ORC-3', chantier_id: 'c-villa', deleted_at: null, created_at: '2026-11-02T10:00:00Z',
  items: [{ id: 1, description: 'Impermeabilização', qty: 25, unit: 'm2' }, { id: 2, description: 'Ladrilhos', qty: 12, unit: 'm2' }],
}
/** Devis liés à chaque chantier, comme la base les rend. */
export const rattacher = (...devis: Fiche[]) => {
  etat.supabase = (requete) => (requete.startsWith('devis.') ? devis.filter(({ chantier_id: chantier }) => requete.includes(`["chantier_id","${String(chantier)}"]`)) : [])
}

export async function ouvrirGantt(langue: Langue = 'pt', plus: Partial<Props> = {}) {
  const props: Props = {
    artisan: { ...compteCourant(), language: langue } as unknown as Props['artisan'], documents: [], droits: toutOuvrir, rubrique: 'Rubrica', aller: vi.fn(), ouvrirChantier: vi.fn(), ...plus,
  }
  const rendu = render(<StrictMode><LanguageProvider initialLocale={langue}><div className="v5-ct"><GanttFinal {...props} /></div></LanguageProvider></StrictMode>)
  await waitFor(() => expect(rendu.container.querySelector('.pg-card, .am-vazio')).not.toBeNull(), { timeout: 15_000 })
  await act(async () => undefined)
  return { ...rendu, props }
}

/** Lignes de la frise, noms et pourcentages : « CH-004 Garagem 100% ». */
export const lignesDeLaFrise = (container: HTMLElement): string[] => [...container.querySelectorAll('.pg-r:not(.pg-h)')]
  .map((ligne) => [...ligne.querySelectorAll('.pg-l > *, .pg-p')].map((e) => propre(e.textContent)).filter(Boolean).join(' '))

/** Les tâches enregistrées en base pour un chantier, après la dernière écriture. */
export const enBase = (chantierId: string): Partial<SousTache>[] =>
  (etat.base.chantiers?.find(({ id }) => id === chantierId)?.sous_taches ?? []) as Partial<SousTache>[]

/** Écritures de tâches reçues par le serveur : le chantier, et les tâches de chacune. */
export const envois = (): [chantier: unknown, taches: string[]][] => etat.ecritures
  .filter(({ table }) => table === 'chantiers_btp' || table === 'chantiers')
  .map(({ id, data }) => [id, ((data as { sous_taches: SousTache[] }).sous_taches).map(({ nom }) => nom)])

export const fenetre = () => within(screen.getByRole('dialog'))

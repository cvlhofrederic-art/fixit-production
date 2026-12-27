import { messageDocumentsSalaries, type EspaceSalarie } from '@/lib/btp/espace-salarie'
import { apostropheDroite } from '../commun/formats'
import { Note } from '../equipes/Note'

interface NonLuProps {
  /** Absent : réessayer ne changerait rien. */
  relire?: () => Promise<void>
  isPt: boolean
  children: string
}

/** Une partie de l'écran n'a pas pu être lue : la raison, et de quoi la redemander. */
export function NonLu({ relire, isPt, children }: Readonly<NonLuProps>) {
  return (
    <>
      <Note alerte>{children}</Note>
      {relire && <div className="cb-acoes"><button type="button" className="btn btn-sm" onClick={() => { void relire() }}>{isPt ? 'Tentar novamente' : 'Réessayer'}</button></div>}
    </>
  )
}

/** Documents pas encore en service : les réessayer ne changerait rien, et leur absence ne veut pas dire qu'il n'y en a pas. */
export function DocumentsIndisponibles({ isPt }: Readonly<{ isPt: boolean }>) {
  return <NonLu isPt={isPt}>{apostropheDroite(messageDocumentsSalaries('migration_requise', isPt))}</NonLu>
}

/** Compte sans fiche d'employé, ou avec deux : quoi demander à son responsable. */
export function CompteNonRelie({ espace: { rattachement, email }, isPt }: Readonly<{ espace: EspaceSalarie; isPt: boolean }>) {
  return <article className="card ma-c"><Note alerte>{phraseDe(rattachement === 'ambigu', email, isPt)}</Note></article>
}

function phraseDe(ambigu: boolean, email: string, isPt: boolean): string {
  if (ambigu) {
    return isPt
      ? `Duas fichas de trabalhador têm o seu endereço (${email}). Peça ao seu responsável que deixe só uma em Equipas.`
      : `Deux fiches employé portent votre adresse (${email}). Demandez à votre responsable de n'en garder qu'une dans Équipes.`
  }
  return isPt
    ? `A sua conta ainda não está associada à sua ficha de trabalhador. Peça ao seu responsável que indique o seu endereço de e-mail (${email}) na sua ficha, em Equipas.`
    : `Votre compte n'est pas encore relié à votre fiche employé. Demandez à votre responsable d'inscrire votre adresse e-mail (${email}) sur votre fiche, dans Équipes.`
}

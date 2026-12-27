import type { LectureDocument } from '@/lib/conformite'

/**
 * Ce que la lecture automatique d'un PDF permet d'affirmer. « vérifié » : le nom ou le numéro fiscal de la société a été
 * retrouvé, et rien ne cloche ; le serveur ne le dit pas lui-même, son « non suspect » couvre aussi un fichier illisible.
 */
export type Verification =
  | { verdict: 'verifie' }
  | { verdict: 'suspect' | 'non verifie'; raison: string }

type AntiFraude = NonNullable<LectureDocument['antiFraud']>

/** Le serveur donne ses raisons en français, avec des termes internes : elles sont redites ici dans les deux langues. */
function raisonDuDoute({ nameMatch, siretMatch, dateValid }: AntiFraude, isPt: boolean): string {
  if (siretMatch === false) return isPt ? 'número fiscal de outra empresa' : "numéro fiscal d'une autre entreprise"
  if (nameMatch !== true) return isPt ? 'nome da empresa não encontrado' : "nom de l'entreprise introuvable"
  if (dateValid === false) return isPt ? 'data de validade ultrapassada' : 'date de validité dépassée'
  return isPt ? 'não corresponde ao documento pedido' : 'ne correspond pas au document demandé'
}

/** `lecture` absente : le serveur n'a pas répondu, ou n'a rien lu. */
export function verificationDe(lecture: LectureDocument | undefined, isPt: boolean): Verification {
  const controle = lecture?.antiFraud
  if (controle?.suspicious) return { verdict: 'suspect', raison: raisonDuDoute(controle, isPt) }
  const reconnue = controle?.nameMatch === true || controle?.siretMatch === true
  if (reconnue && controle?.dateValid !== false) return { verdict: 'verifie' }
  if (controle && reconnue) return { verdict: 'non verifie', raison: isPt ? 'data de validade ultrapassada' : 'date de validité dépassée' }
  // Sans texte, le serveur rend un nom vide ; avec du texte où il ne trouve pas de nom, « (non détecté) ».
  if (controle?.nameOnDoc) return { verdict: 'non verifie', raison: isPt ? 'nome da empresa não encontrado' : "nom de l'entreprise introuvable" }
  return { verdict: 'non verifie', raison: isPt ? 'não foi possível lê-lo' : "il n'a pas pu être lu" }
}

export function verificationEnMots(verification: Verification, isPt: boolean): string {
  if (verification.verdict === 'verifie') return isPt ? 'Documento verificado' : 'Document vérifié'
  const debut = verification.verdict === 'suspect'
    ? { pt: 'Documento suspeito:', fr: 'Document suspect :' } : { pt: 'Documento não verificado:', fr: 'Document non vérifié :' }
  return `${debut[isPt ? 'pt' : 'fr']} ${verification.raison}`
}

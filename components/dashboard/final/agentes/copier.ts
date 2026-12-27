import { toast } from 'sonner'

/** « Copié » n'est dit que si le navigateur a vraiment copié : il peut refuser (page non sécurisée, autorisation). */
export async function copier(texte: string, isPt: boolean): Promise<void> {
  try {
    await navigator.clipboard.writeText(texte)
    toast.success(isPt ? 'Texto copiado' : 'Texte copié')
  } catch (error_) {
    console.error("[agents-ia] copie d'une réponse :", error_)
    toast.error(isPt ? 'Não foi possível copiar' : 'Impossible de copier')
  }
}

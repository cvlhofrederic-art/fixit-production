// Le bloc de marque du design de la maquette « Vitfix Pro Painel » (06/12/2026) : barre noire, VIT en blanc et FIX
// en jaune, dans l'italique très gras de la maquette. C'est tout ce qu'un téléphone peut porter du menu noir à
// pleine hauteur du tableau de bord pro — même signe, même police (styles.css, .marque-logo).
//
// Un <span>, et non un titre : chaque écran a déjà son <h1> (« Entrar », « Ponto »), et la marque ne doit pas lui
// disputer la place dans le plan de lecture d'un lecteur d'écran.
export function Marque() {
  return (
    <div className="marque">
      <span className="marque-logo">
        VIT<b>FIX</b>
      </span>
    </div>
  )
}

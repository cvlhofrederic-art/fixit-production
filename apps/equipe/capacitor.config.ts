import type { CapacitorConfig } from '@capacitor/cli';

// « Vitfix Equipa » — application des salariés d'une société BTP : pointage géolocalisé et chantiers affectés.
//
// Elle ne ressemble PAS à l'appli Vitfix Pro de la racine, et c'est voulu (demande de Frédéric du 24/11/2026,
// « le module uniquement pour les employés, pas de connexion à partir de Vitfix.io ») :
//   • aucun `server.url` : les écrans sont dans le binaire (webDir 'dist'), vitfix.io n'est plus qu'une API.
//     C'est ce qui la rend soumissible à l'App Store — la règle 4.2 d'Apple refuse une fenêtre sur un site
//     (« not sufficiently different from a web browsing experience »), et les règles 2.5.2 et 4.2.3(ii) visent le
//     chargement du code à distance.
//   • son écran de connexion n'offre ni « Continuer avec Google » (règle 4.8 : il faudrait alors « Se connecter
//     avec Apple »), ni inscription (règle 5.1.1(v) : la création de compte obligerait à offrir la suppression du
//     compte dans l'appli), ni tarif (règle 3.1.3(c)). Un salarié est invité par son gérant, jamais inscrit ici.
//
// CapacitorHttp est la clé de voûte : depuis `capacitor://localhost`, tout appel à https://vitfix.io/api est
// cross-origin, et le dépôt n'expose AUCUN en-tête CORS (ni Access-Control-Allow-Origin, ni route OPTIONS). Sans
// ce plugin, le téléphone bloquerait chaque requête avant même qu'elle parte — la liste anti-CSRF du middleware
// (middleware.ts, qui autorise bien capacitor://localhost) n'intervient qu'après. Activé, il remplace fetch et
// XMLHttpRequest par le code natif, hors du modèle CORS du navigateur. Ne pas « corriger » cela en feignant
// l'origine vitfix.io par server.hostname : sous Android l'intercepteur local capturerait aussi les appels /api.
const config: CapacitorConfig = {
  appId: 'io.vitfix.equipe',
  appName: 'Vitfix Equipa',
  webDir: 'dist',
  plugins: {
    CapacitorHttp: {
      enabled: true,
    },
    SplashScreen: {
      launchShowDuration: 1200,
      // Le fond de l'appli depuis le 06/12/2026. L'ambre d'avant ne correspondait ni au fond des écrans ni à
      // l'image de lancement, qui est claire (logo « VF » sombre et jaune sur fond blanc).
      backgroundColor: '#F7F7F5',
      showSpinner: false,
      splashFullScreen: true,
      splashImmersive: true,
    },
    StatusBar: {
      // « DEFAULT » suit l'apparence du téléphone, comme les écrans (styles.css, prefers-color-scheme) : texte
      // sombre sur le fond clair, texte clair en mode sombre. « DARK » (texte clair) rendait l'heure et la batterie
      // illisibles sur le fond clair de l'appli.
      style: 'DEFAULT',
      // Sans effet sur iOS (la barre d'état y est transparente) ; valeur juste pour le jour où le projet Android
      // sera échafaudé, où elle sert de fond derrière l'heure et la batterie.
      backgroundColor: '#F7F7F5',
    },
  },
  ios: {
    contentInset: 'always',
    // Pas de limitsNavigationsToAppBoundDomains : la WebView ne navigue vers aucun site, elle n'affiche que les
    // écrans embarqués. Les appels à l'API passent par CapacitorHttp, côté natif, hors de la WebView.
  },
  android: {
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: false,
  },
};

export default config;

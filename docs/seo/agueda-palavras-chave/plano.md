# Mots-clés du concelho d'Águeda

Date : 06/12/2026. Même méthode que le district de Porto (`docs/seo/porto-palavras-chave/plano-paginas.md`, 19/10/2026) :
autocomplétion Google en portugais d'Europe (`hl=pt-PT`, `gl=pt`), chaque suggestion rattachée à une page cible, les
suggestions sans intention de service écartées avec un code.

Fichiers liés (même dossier) :

- `palavras-chave-agueda.csv` : les 12 mots-clés retenus, avec leur page cible (toutes existantes).
- `palavras-chave-excluidas.csv` : les 37 suggestions écartées (MARQUE, HORS, LOC).
- `matriz-geografica.csv` : pour chaque requête « service + lieu », l'autocomplétion renvoie-t-elle ce lieu ?
- Base des localités : `docs/seo/agueda-localidades/README.md`.

## 1. Récolte

971 requêtes, sans erreur :

- **700 requêtes géographiques** : 28 services × 25 lieux. Services : les quatre de Porto (limpeza et lavagem de telhados,
  impermeabilização, fachadas, trabalhos verticais et em altura), ceux des pages d'Águeda (limpeza de terrenos, desmatação,
  terraplanagem, desaterro, poda, abate et corte de árvores, limpeza de mato) et les métiers voisins (telhados, reparação de
  telhados, capoto, isolamento térmico, pedreiro, pintor, obras, remodelação, construção civil, empreiteiro, jardineiro,
  limpeza de caleiras). Lieux : « águeda » et « agueda », les 20 freguesias historiques (« trofa águeda » pour Trofa), et
  quatre localités principales (Mourisca do Vouga, Sernada do Vouga, Arrancada do Vouga, Assequins).
- **28 requêtes** « service águeda␣ » et **220 requêtes alphabétiques** « service águeda a… z » (10 services) : longue traîne.
- **23 requêtes de lieu seul** (« fermentelos␣ ») : ce que Google associe au nom.

## 2. Résultats

- **Aucune requête « service + freguesia » ni « service + lugar »** : sur les 700 requêtes géographiques, les 12 qui
  renvoient leur lieu portent toutes « Águeda » ou « Agueda » (`matriz-geografica.csv`).
- **6 services sont attestés avec Águeda** : limpeza de terrenos, pedreiro, obras, construção civil (dont « empresas de
  construção civil »), empreiteiro, jardineiro. Les quatre services de Porto (telhados, fachadas, impermeabilização,
  trabalhos verticais) ne le sont pas, ni la terraplanagem ni la poda d'árvores.
- **Les noms de lieu seuls** renvoient de la navigation (maps, código postal, restaurants, météo), et deux homonymes hors du
  concelho : Barrô (Resende) et Borralha (Montalegre, Vila Real). « trofa agueda » montre que les internautes ajoutent
  « agueda » pour distinguer Trofa de Águeda du município da Trofa.
- Variantes sans accent observées (« belazaima do chao », « ois da ribeira », « agueda ») : elles sont dans les alias de la
  base, aucune page propre.

Une absence de suggestion ne prouve pas l'absence de demande : les requêtes locales rares n'apparaissent pas dans
l'autocomplétion. Les vraies requêtes viendront de la Search Console (pages d'Águeda déjà indexées).

## 3. Pages cibles

| Mot-clé (variantes) | Page cible | Statut |
|---|---|---|
| limpeza de terrenos agueda | `/pt/servicos/limpeza-de-terrenos-agueda/` | existante (21/10/2026), équipe VITFIX |
| pedreiro agueda | `/pt/servicos/pedreiro-agueda/` | existante (grille métier x ville) |
| jardineiro agueda | `/pt/servicos/jardineiro-agueda/` | existante (grille) ; prestation la plus proche de l'équipe : poda d'árvores |
| construção civil agueda, empresas (de) construção civil (em) águeda, empreiteiro agueda, obras agueda | `/pt/servicos/obras-remodelacao-agueda/` | existante (grille) |

Les services de Porto restent couverts à Águeda par les pages de district (limpeza de telhados, renovação de fachadas,
trabalhos verticais : distritos do Porto, Braga e Aveiro), que lient les pages de la grille d'Águeda telhador,
impermeabilização, pintor, pedreiro, isolamento térmico et limpeza de condomínio.

## 4. Conclusions

1. **Aucune page nouvelle.** Ni par freguesia, ni par lugar, ni « service + Águeda » de plus : chaque mot-clé attesté a déjà
   sa page. Créer des pages par freguesia ou par village serait une série de « doorway pages » (pages de lieu interchangeables)
   sans demande mesurée.
2. **Les petits lieux entrent dans les pages par des faits** : sections de freguesias des pages de service (aldeias touchées
   par les incêndios de 2024, Urgueira, Pateira), cartes « Freguesias » de la page ville, et surtout les chantiers réels avec
   leur freguesia ou lieu-dit (`data/seo/local-proof.json`), contrôlés par la base des localités.
3. **Pages de la grille liées aux mots-clés attestés** (pedreiro, jardineiro, obras-remodelacao) : ce sont des pages de mise
   en relation, pas des pages de l'équipe. Les présenter comme le travail de l'équipe VITFIX, comme la poda d'árvores depuis
   le 22/10/2026 (`equipaPropria`), est une décision de Frédéric (voir la fin du compte rendu de la PR).
4. **Fiche Google Business Profile** : la recherche locale passe d'abord par la carte. Même recommandation qu'à Porto
   (`docs/seo/porto-palavras-chave/fiche-google-business-profile.md`).

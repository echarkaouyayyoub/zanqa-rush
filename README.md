# ZANQA RUSH · El Jadida 0.9

**Course urbaine 3D entre deux points.** Un départ A, une balise B et un retour vers A. Trois concurrents IA. Aucun circuit imposé : choisir ses rues et ses raccourcis dans le réseau carrossable. Le vainqueur est le premier à accomplir les deux étapes. La revanche conserve les points ; une nouvelle course les renouvelle. Le jeu n'affiche aucun autre mode.

## Lancer la course
- Navigateur : ouvrir `index.html` avec WebGL 2 (ou `npm start` puis http://localhost:8080). `npm run build` prépare `dist/Zanqa-Rush.html`, un fichier autonome hors ligne.
- Godot 4.8 : `node tools/bake.mjs` puis `godot --path native`. Un paquet PCK se lance avec `godot --main-pack Zanqa-Rush.pck` (moteur compatible nécessaire).

| Action | Clavier | Tactile |
| --- | --- | --- |
| Accélérer et freiner / reculer à l'arrêt | ↑ ↓, Z S ou W S | Gaz et Frein |
| Braquer | ← →, Q D ou A D | Chevrons |
| Drift | Espace | Drift |
| Nitro | Maj ou N | Nitro |
| Carte complète | M | Carte |
| Pause | Échap | Pause |

Le cap et la distance à vol d'oiseau indiquent la prochaine balise, pas une route obligatoire. La mini-carte est orientée dans le sens de la voiture ; la carte complète conserve le nord en haut. Les deux permettent de choisir un itinéraire librement. Le classement intermédiaire estime la progression sur le graphe routier. Le temps final est mesuré au franchissement des deux balises. Les records sont spécifiques à la carte, aux deux points et au modèle choisi.

## Ville et réalisme

- Le réseau provient de données OpenStreetMap réelles : emprise approximative 10,69 × 9,79 km, 52 774 nœuds, 57 140 segments, 7 420 voies et 10 884 emprises bâties (certaines ajustées ou omises pour laisser les chaussées libres). Les rues, limites de côte, bâtiments, surfaces et repères proviennent d'OSM. © OpenStreetMap contributors, [ODbL 1.0](https://www.openstreetmap.org/copyright). Voir `data/LICENCE-CITY.md` pour la méthode reproductible, l'attribution et les limites. Les voies privées et escaliers sont exclus ; des largeurs de jeu minimales de 5,8 / 9,5 / 12,5 m de chaussée selon la catégorie, plus des accotements de 0,4 / 0,65 / 0,75 m de chaque côté, permettent le dépassement. Les axes OSM restent inchangés. La hauteur manquante des bâtiments, les détails des façades et le mobilier sont reconstruits artistiquement ; le terrain vertical reste plat. Ce n'est pas une reconstitution photogrammétrique.
- Trois modèles originaux inspirés des voitures de série : Volkswagen Golf GTI VII, BMW M3 E46, Ford Mustang GT S550. Dimensions, empattements, poids, performances et sonorités distincts. Les maillages et finitions de carrosserie sont originaux, non fournis par les constructeurs. La simulation est orientée vers le réalisme jouable, pas un simulateur automobile homologué.
- Dynamique dans le repère de la ville, direction progressive limitée selon la vitesse et l’adhérence disponible, freinage, marche arrière, inertie, dépassements, impacts entre voitures et limites roulables, transfert de masse visuel, roues et suspension animées. Les nouveaux temps de référence sont séparés des records 0.8.
- Les textures de rue, d’enduit et de sable utilisent des photographies [Poly Haven](https://polyhaven.com/) sous CC0, transformées en un atlas de 512 × 512 réutilisé sur tous les bâtiments et routes ; les sources exactes sont dans `src/light.js`. Les sons dynamiques utilisent notamment [Racing Car Engine Sound Loops](https://opengameart.org/content/racing-car-engine-sound-loops) de domasx2 (CC0) transformé et mixé avec des couches synthétiques, et non des enregistrements spécifiques aux trois modèles.
- Les rivaux choisissent leur itinéraire sur le réseau et conduisent avec la même physique. Ce mode est solo contre trois IA ; le code LAN hérité reste couvert par les tests de régression mais n'est pas accessible dans cette version urbaine.
- Les données sont embarquées, sans appel distant nécessaire pour jouer. Réimportation : `tools/import-city-osm.py` ; génération web et native : `node tools/prepare-city.mjs`.

## Vérifier

```sh
npm test
node tools/bake.mjs
godot --headless --path native --import
godot --headless --path native --script res://tests/test_app.gd
```

Les tests automatisés ne remplacent pas un essai humain ni des mesures sur GPU / téléphone. Voir le [carnet d'innovation](docs/innovation.md).

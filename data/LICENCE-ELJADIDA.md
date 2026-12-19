# Carte réelle d'El Jadida — données OpenStreetMap

**© OpenStreetMap contributors** — [attribution et copyright](https://www.openstreetmap.org/copyright), [Open Database License (ODbL) 1.0](https://opendatacommons.org/licenses/odbl/1-0/).

Le fichier dérivé `eljadida.geo.json` (géométrie, coordonnées, noms et identifiants cartographiques) est mis à disposition sous ODbL 1.0. Il est séparé du code et des autres ressources de ZANQA RUSH. Conserver cette attribution et cette notice lors d'une redistribution du fichier ou de cartes produites avec celui-ci. Le jeu doit afficher l'attribution OpenStreetMap de façon visible. La capture satellite de référence fournie par le joueur n'a pas été recopiée ni incorporée aux assets du jeu.

## Origine des données et reproduction

- Source: [API OpenStreetMap 0.6, extrait d'El Jadida (bbox)](https://api.openstreetmap.org/api/0.6/map?bbox=-8.516,33.245,-8.483,33.266)
- Date de récupération de l'extrait: 19 décembre 2026.
- Emprise de l'extrait source, longitudes/latitudes WGS84: `[-8.516,33.245,-8.483,33.266]` (ouest, sud, est, nord).
- SHA-256 du XML source exact: `1d675cb18a4723085774d1a135da193a2b97b82de7a1fe679751b97cfb71f0de`.
- Le XML original n'est pas nécessaire pour jouer; ses métadonnées d'édition ne sont pas intégrées. L'extrait téléchargé ultérieurement peut évoluer. Pour reproduire exactement ce fichier, employer le snapshot ci-dessus (avec checksum identique).

Depuis la racine du projet, avec Python 3.10+:

```sh
python3 tools/import-eljadida.py /chemin/eljadida.osm
# Optionnel: plan de contrôle, nécessite matplotlib
python3 tools/import-eljadida.py /chemin/eljadida.osm --preview /chemin/plan.png
```

Le script conserve les nœuds originaux du circuit et les ID OSM; il vérifie la continuité du tracé, les sens uniques et les restrictions de virage à nœud intermédiaire présentes dans l'extrait. Les autres géométries sont recadrées et légèrement simplifiées pour économiser le poids des données. 

## Circuit virtuel proposé

Boucle exacte de **2 696,34 m** mesurés sur les axes cartographiés, en empruntant des rues réelles. Départ sur l'avenue Mohammed VI (nœud OSM 6805666584, latitude 33.2496777, longitude -8.4996542), puis vers le port. Les 108 nœuds sont conservés dans leur ordre de parcours; la dernière arête revient implicitement au premier. L'itinéraire de course est une sélection créative, non une course ou une fermeture de route réelle.

| Segment | Identifiants de ways OSM |
|---|---|
| Avenue Mohammed VI (départ et fin) | 546214539 |
| Rue 7 et raccord sans nom | 104176884, 727857370 |
| Avenue Suez | 1059660403, 104176395, 1059661059, 1059661058 |
| Avenue Mohammed V | 1097410568 |
| Avenue Hassan II | 104177209 |
| Rue 11 | 104177454 |
| Avenue Fquih Mohamed Errafi (court raccord) | 104177362 |
| Rue Hafid Ibrahim | 104177051 |
| Avenue des FAR | 597392741, 407494958 |

Repères géoréférencés: [Ville portugaise de Mazagan](https://www.openstreetmap.org/way/128034984), [Port d'El Jadida](https://www.openstreetmap.org/way/574588927), Plage Deauville, Palais du Gouverneur, [alignement historique des remparts](https://www.openstreetmap.org/way/642015116), etc. Le tracé passe près du port et de la Cité portugaise; il ne prétend pas arpenter toutes les rues de la ville.

## Contrat de données

Projection locale équirectangulaire au départ: 1 unité ≈ 1 m; X croît vers l'est, Z vers le sud, Y vers le haut. L'extrait couvre le centre et le littoral, **pas tout El Jadida**. `bounds` = `[minX,minZ,maxX,maxZ]`.

- `origin` longitude/latitude; `route` = points `[x,0,z]` avec fermeture implicite; `routeGeo` = points `[longitude,latitude]` d'origine; `routeNodeIds`; `routeSegments` = métadonnées exactes, longueur, nom, fraction de départ et ID OSM.
- `roads`: 1 120 polylignes (rues, sentiers, voies de service et piétonnes), noms, classe OSM, largeur en mètres issue de la valeur `width` lorsqu'elle est renseignée, sinon estimation à partir de `lanes` ou de la classe. Le circuit ne passe que par des rues carrossables.
- `buildings`: 3 719 empreintes polygonales de bâtiments (niveaux ou hauteur seulement si renseignés).
- `coast` / `land`: trait de côte OSM et polygone de terre résultant du découpage à l'emprise locale.
- `landmarks`: 69 repères nommés et positions réelles (les objets surfaciques sont résumés par un point).
- `walls`: 145 lignes de remparts; `type` conserve `historic=citywalls` ou `barrier=city_wall`.
- `surfaces`: 379 zones cartographiées de type plage, espace vert, jardin, parc, terrain de sport.
- `sectors`: six repères d'interface avec fraction de distance le long de la boucle.

## Limites, fiction et adaptation graphique

Les axes, empreintes, côte et noms proviennent de données cartographiques réelles. Cependant, OSM est contributif et ne fournit pas ici un modèle numérique de terrain ni une reconstitution photoréaliste des façades. Le relief, les matériaux, les hauteurs non renseignées, les détails graphiques, la largeur de certaines voies, leurs aménagements et le lissage du circuit pour les collisions/virages sont des approximations de jeu. Aucun usage en navigation ou en conduite publique n'est prévu. Les rues du jeu ne reproduisent pas nécessairement leur état actuel réel.

Le contrôle du tracé brut a vérifié que la boucle ne se croise pas elle-même, que ses 108 nœuds sont distincts, que ses raccords sont continus et qu'aucune des restrictions de virage à nœud intermédiaire de l'extrait n'interdit un raccord sélectionné.

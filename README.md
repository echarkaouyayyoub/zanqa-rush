# ZANQA RUSH

Jeu de course arcade 3D multijoueur en réseau local. **La Corniche** est un tracé original de 1,91 km inspiré d’El Jadida. On longe l’Atlantique avant de franchir les remparts et une galerie imaginaire. Le dessin des rues est fictif.

## El Jadida · Ville

Une fois l’extrait OpenStreetMap importé, choisir **El Jadida · Ville** dans Godot ou dans le navigateur. Chaque course solo tire deux points distincts sur le réseau relié. Depuis **A**, rejoins **B** par les rues de ton choix, puis reviens à **A**. Utilise **M** ou le bouton carte pour afficher le réseau entier. Garde le frein enfoncé à l’arrêt pour reculer. **Nouveaux points** relance un tirage.

Le mode utilise un extrait OpenStreetMap intégré au projet. La [source et les transformations](docs/recherche.md#réseau-routier-del-jadida) sont documentées pour pouvoir actualiser la carte.

## Carrosserie et vitres · 0.3

Choisir **Voir les dégâts** dans la pause ou au classement. Les boutons autour du nom changent de pilote. Les flèches à l’écran et le glissement sur la voiture permettent de tourner autour du modèle. Au clavier, utiliser gauche et droite pour le faire pivoter, haut et bas pour changer de pilote. En solo, la course reste en pause pendant l’inspection. En réseau, elle continue.

La vitesse de rapprochement et la position du contact déterminent les dégâts. Chaque voiture conserve son propre état pendant toute la course, y compris les voitures contrôlées par le jeu. La revanche restaure les carrosseries et les vitres.

| Impact | Effets possibles |
| --- | --- |
| Frôlement | Bruit de contact et étincelles sans déformation durable pour les touches légères |
| Choc sur une aile ou une portière | Enfoncement local, rayures et fissures sur le vitrage voisin |
| Percussion arrière | Capot et pare-brise de la voiture qui percute, pare-chocs et lunette arrière de celle qui est percutée |
| Choc violent ou répété | Tôle pliée, pare-brise feuilleté étoilé, éclats et ouverture dans les autres vitres |

Le modèle arcade déforme les sommets du coupé sur douze zones à partir de la forme d’origine. Les roues restent rigides. Chaque vitrage dispose de trois niveaux de dégâts et de trois points de départ des fractures. Le volume de collision et les performances du moteur restent constants après la brève perte de contrôle.

## Son et effets

Ouvrir **Réglages** sur l’accueil Godot ou l’icône des curseurs dans le navigateur. Pendant une course, ouvrir **Pause → Son et effets**. Trois curseurs règlent le volume des moteurs, celui de la route et des effets, et les secousses de caméra. Mettre le troisième à zéro supprime les secousses. Les préférences sont enregistrées sur chaque appareil.

- **Moteurs.** Les rapports changent avec la vitesse. Les moteurs des concurrents se déplacent de gauche à droite et s’atténuent avec la distance. Dans la galerie, on entend des réflexions supplémentaires.
- **Chaussée.** Les pneus crissent au freinage ou en dérapage. Longer le bord rouge et blanc fait vibrer les roues. Un frottement prolongé produit un raclement et des étincelles.
- **Accidents.** Un accrochage latéral repousse les voitures. Une percussion arrière transmet une partie de la vitesse. Un choc violent coupe la nitro et réduit la direction pendant une demi-seconde au maximum. La fumée, les éclats et les traces de pneus disparaissent ensuite.

En réseau, l’hôte calcule les chocs. Les deux voitures impliquées reçoivent le même identifiant pour éviter de jouer deux fois le son. Tous les pilotes doivent utiliser la version 0.3 du même client. Après une mise à jour du serveur web, le redémarrer et recharger les pages ouvertes.

## Version native Godot

Le projet cible Windows x86-64, Linux x86-64 et Android ARM64 ou x86-64. Il s’agit d’une préversion de développement. La commande de génération utilise Node.js sur la machine de développement. Le jeu natif lancé ensuite fonctionne sans serveur Node.

Avec [Godot 4.8 standard](https://godotengine.org/download/archive/4.8-stable/) et Node.js 22 ou plus récent, exécuter depuis la racine du dépôt.

```sh
node tools/bake.mjs
godot --path native
```

Pour utiliser l’éditeur, ouvrir `native/project.godot` après la génération. Avec un paquet de ressources déjà construit, lancer `godot --main-pack Zanqa-Rush.pck`. Ce paquet nécessite un moteur compatible.

**Jouer ensemble dans la version native.** Relier les appareils au même Wi-Fi privé. Un joueur crée un salon dans Multijoueur. Les autres entrent son adresse IP locale et choisissent Rejoindre. L’hôte calcule les positions et le classement via ENet sur le port UDP 28742. Le départ de l’hôte ferme le salon. La version web utilise un protocole distinct. Tous les participants doivent choisir la même version.

## Jouer dans un navigateur

| Mode | Démarrage |
| --- | --- |
| Course rapide | Ouvrir `index.html` dans un navigateur avec WebGL 2, choisir une peinture et lancer une course contre trois pilotes virtuels. |
| Fichier solo à partager | Exécuter `node tools/build.mjs` pour créer `dist/Zanqa-Rush.html`. Ce fichier autonome embarque le jeu et les polices. |
| Course entre amis | Installer [Node.js 22 ou plus récent](https://nodejs.org/) sur l’ordinateur hôte et suivre les étapes ci-dessous. Aucune dépendance npm. |

### Deux à quatre pilotes sur le même Wi-Fi

1. Dans le dossier du jeu, lancer `node server.mjs` sur un ordinateur. Laisser le terminal ouvert.
2. Ouvrir `http://localhost:8080` sur cet ordinateur. Sélectionner **Multijoueur** puis **Créer un salon**.
3. Sur chaque téléphone ou ordinateur du même réseau, ouvrir l’adresse **Wi-Fi** affichée dans le terminal, puis **Multijoueur**. Entrer un pseudo et le code à quatre caractères pour rejoindre le salon.
4. L’hôte lance la course. La revanche est disponible une fois les pilotes arrivés ou 45 secondes après la première arrivée. Les pilotes hors délai ne reçoivent aucun chrono. Si un pilote abandonne, il peut quitter le salon.

Utiliser un réseau privé de confiance. Le serveur HTTP gère les commandes et calcule la course. Chaque navigateur reçoit les positions 20 fois par seconde. Le code identifie le salon, sans fournir d’authentification forte. Ne pas ouvrir le port sur Internet. Si le téléphone ne trouve pas le serveur, vérifier le réseau invité, l’isolation entre clients et le pare-feu local. Pour choisir un autre port, utiliser par exemple `node server.mjs 8081`. Arrêter avec Ctrl+C.

## Piloter

| Action | Clavier | Écran tactile |
| --- | --- | --- |
| Accélérer et freiner | ↑ ↓ ou Z S ou W S | Gaz et Frein |
| Tourner | ← → ou Q D ou A D | Chevrons gauche et droite |
| Déraper dans un virage | Espace + direction | Drift + direction |
| Dépenser la nitro | Maj ou N | Nitro |
| Ouvrir le menu | Échap | Bouton pause |

Viser les losanges turquoise sur la chaussée pour gagner six points de nitro par motif. Un dérapage entretenu remplit aussi la réserve. Deux tours décident du classement. La direction est assistée. L’accélération seule suffit à avancer mais les murs font perdre de la vitesse. Une partie réseau continue quand un joueur ouvre son menu.

## Vérifier la version native

Après la génération des ressources, ces tests vérifient la simulation, quatre pilotes ENet sur la boucle locale, le parcours du menu au classement avec des entrées tactiles simulées, le mixage et les effets visuels.

```sh
godot --headless --path native --script res://tests/test_sim.gd
godot --headless --path native --script res://tests/test_lan.gd
godot --headless --path native --script res://tests/test_app.gd
godot --headless --path native --script res://tests/test_sound.gd
godot --headless --path native --script res://tests/test_effects.gd
godot --headless --path native --script res://tests/test_damage.gd
```

Pour un essai manuel, dépasser un concurrent sur chaque côté, frôler une bordure puis déraper contre elle. Vérifier que le son suit le côté du contact et que la revanche commence sans débris ni ancien choc. Comparer la galerie et la corniche au casque, puis sur les haut-parleurs du téléphone.

Les [profils d’export](native/export_presets.cfg) ciblent les trois plateformes. Utiliser les modèles officiels de la même version du moteur et préparer le SDK Android pour l’APK. Le [workflow de compilation](.github/workflows/build.yml) décrit les étapes. Les versions de test sont prévues pour des essais privés. Aucun déploiement sur une boutique n’est automatisé.

## Développement

- `node --test tests/*.test.mjs` vérifie la simulation, les géométries, la programmation Web Audio simulée, le parcours d’interface simulé et les échanges réseau sur la boucle locale.
- `src/sim.js` contient la conduite à pas fixe de 60 Hz, la piste et les adversaires.
- `src/bodywork.js`, `src/car.js` et `src/damage.js` définissent les déformations et les vitrages. La commande `node tools/bake.mjs` produit également `damage.zrb` pour Godot. La version native reprend ces mêmes formes dans `native/damage.gd`.
- `src/renderer.js`, `src/shaders.js`, `src/world.js`, `src/medina.js` et `src/car.js` produisent la scène 3D et le coupé original ZR-27.
- `src/audio.js` et `native/sound.gd` synthétisent les sons sans échantillons externes. Les particules sont générées par `src/effects.js` et `native/effects.gd`. Les polices Barlow Condensed et Space Grotesk sont accompagnées de leurs licences dans `fonts/`.
- [Choix du moteur et des langages](docs/choix-techniques.md) · [Conception et tests de jeu](docs/game-design.md) · [Réseau, Bluetooth et cartographie](docs/recherche.md).

Les [consignes des agents](AGENTS.md) associent les six spécialités du projet aux [guides techniques retenus](docs/skills.md).

Cette préversion doit encore être testée sur des appareils réels. Le Bluetooth et l’import de routes géographiques font partie des travaux à venir.

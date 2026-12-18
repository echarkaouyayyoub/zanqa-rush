# ZANQA RUSH

Jeu de course arcade 3D multijoueur en réseau local. **La Corniche** est un tracé original de 1,91 km inspiré d’El Jadida. On longe l’Atlantique avant de franchir les remparts et une galerie imaginaire. Le dessin des rues est fictif.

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
4. L’hôte lance la course. Une revanche est possible lorsque tous les pilotes ont terminé. Si un pilote abandonne, il peut quitter le salon.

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

## Développement

- `node --test tests/*.test.mjs` vérifie la simulation, les géométries, le parcours d’interface simulé et les échanges réseau sur la boucle locale.
- `src/sim.js` contient la conduite à pas fixe de 60 Hz, la piste et les adversaires.
- `src/renderer.js`, `src/shaders.js`, `src/world.js`, `src/medina.js` et `src/car.js` produisent la scène 3D et le coupé original ZR-27.
- `src/audio.js` synthétise les sons. Les polices Barlow Condensed et Space Grotesk sont accompagnées de leurs licences dans `fonts/`.
- [Choix du moteur et des langages](docs/choix-techniques.md) · [Conception et tests de jeu](docs/game-design.md) · [Réseau, Bluetooth et cartographie](docs/recherche.md).

Cette préversion doit encore être testée sur des appareils réels. Le Bluetooth et l’import de routes géographiques font partie des travaux à venir.

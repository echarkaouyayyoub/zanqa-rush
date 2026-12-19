# Rendu 0.4 — vérifications

- Modèles et textures originaux générés depuis le code, carte fictive inspirée de la corniche.
- Aucun changement du tracé, du pas de simulation ou du format réseau.
- La carte d’ombres fixe (2048², R8) est rasterisée une fois. Les matériaux de voirie utilisent les coordonnées (position latérale, station, hauteur) dans le flux de maillage partagé; Godot les récupère dans UV/UV2 et reconstruit les normales. Les reflets des véhicules sont une approximation analytique du voisinage.
- Budget à caméra identique, 1280 × 720, quatre véhicules dans la course : la scène de la corniche passe de 70 391 à 119 624 triangles soumis; la médina de 67 247 à 115 332 et la galerie de 69 737 à 121 343. Les maillages sont filtrés par groupe en fonction de la position.
- La préversion a été vérifiée par rejeu des listes de dessin GLES3 (Mesa 25.0.7 llvmpipe) dans les principaux secteurs, et par vidéo de 11,4 s à 30 images/s. Ce n’est pas une mesure sur GPU mobile.
- Les tests Node couvrent également les régressions précédentes, la carte solaire, le flux de coordonnées et la rotation des roues. Les six tests Godot 4.8 headless couvrent simulation, réseau local en boucle, parcours des menus, effets, audio et dégâts. Le PCK est chargé en mode headless.
- Reste à contrôler l’affichage interactif sous Chromium, Godot sur GPU réel, les performances et la chauffe Android, ainsi que le Wi-Fi entre téléphones.

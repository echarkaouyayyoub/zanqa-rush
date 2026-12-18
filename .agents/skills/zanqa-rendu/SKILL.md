---
name: zanqa-rendu
description: Développer le rendu Godot et WebGL de ZANQA RUSH. Utiliser pour les décors, la voiture, les shaders, les budgets de performance mobile et les caméras.
---

# Rendu 3D

1. Relever la charge initiale à voiture, caméra et résolution constantes. Vérifier le départ, la sortie de la corniche, le tunnel et une épingle. Séparer temps CPU, rendu GPU et latence réseau.
2. Modifier la géométrie partagée depuis `src/mesh.js`, `src/car.js`, `src/medina.js` ou `src/world.js`. Garder Y vers le haut et le nez du véhicule vers −Z. Après modification, exécuter `node tools/bake.mjs` et contrôler le chargement dans `native/scenery.gd`.
3. Tester les groupes visibles et les voitures ensemble pour éviter les véhicules suspendus. Compter les faces avant filtrage et mesurer séparément les appels de dessin. Vérifier les distances de caméra au format 16:9 et sur écran large. Préciser le modèle et la durée de chauffe lors d'une mesure sur mobile.

Consulter les références techniques Godot 4.8 en fonction du problème. Employer les commandes du dépôt pour les tests.

[godot-3d](https://github.com/EL4CTEO/godot-skills/blob/8da5d1602949421bc4d01958a8382d0a3801976a/skills/godot-3d/SKILL.md) · [godot-performance](https://github.com/EL4CTEO/godot-skills/blob/8da5d1602949421bc4d01958a8382d0a3801976a/skills/godot-performance/SKILL.md)

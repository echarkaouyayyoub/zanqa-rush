---
name: zanqa-export
description: Préparer et contrôler les exports Windows, Linux et Android de ZANQA RUSH. Utiliser pour la recherche de compatibilité, les profils Godot, les paquets, les tests de fabrication et les préversions.
---

# Versions natives

1. Confirmer la version via `godot --version`, vérifier les modèles correspondants, le JDK et le SDK Android. Examiner `native/export_presets.cfg` et les étapes de `.github/workflows/build.yml`. Garder les clés privées hors du dépôt.
2. Lancer `node tools/bake.mjs` et `godot --headless --path native --import`. Générer un pack de contrôle. Vérifier le chargement des données, les polices et leurs notices, et l’exclusion des tests.
3. Créer les exécutables dans des dossiers séparés. Vérifier leur taille, leur démarrage et un tour sur chaque appareil disponible. Distinguer le pack PCK, la version de test et la version signée pour publication. Un workflow configuré ne prouve pas qu’il a abouti. Vérifier les résultats GitHub et signaler les essais manquants.

Consulter les références techniques Godot 4.8 en fonction du problème. Employer les commandes du dépôt pour les tests.

[godot-export-platforms](https://github.com/EL4CTEO/godot-skills/blob/8da5d1602949421bc4d01958a8382d0a3801976a/skills/godot-export-platforms/SKILL.md)

---
name: zanqa-reseau
description: Développer le multijoueur de ZANQA RUSH, les salons ENet, les échanges HTTP locaux et les règles de déconnexion ou de revanche.
---

# Multijoueur

1. Identifier le transport concerné. Le projet natif utilise ENet sur UDP 28742 et le navigateur utilise le serveur HTTP Node. Tester chaque protocole avec ses propres clients.
2. Garder le classement et la simulation chez l’hôte. Valider l’identité de connexion, la manche et le type des commandes. Ne jamais accepter un chrono fourni par un client. Examiner les paquets périmés et la perte du dernier ordre d’accélération.
3. Lancer `godot --headless --path native --script res://tests/test_lan.gd` et `node --test tests/lan.test.mjs`. Vérifier à quatre un départ, un invité immobile, le délai après la première arrivée, la revanche et une déconnexion. Distinguer boucle locale, routeur Wi-Fi et Bluetooth dans le bilan.

Consulter les références techniques Godot 4.8 en fonction du problème. Employer les commandes du dépôt pour les tests.

[godot-networking](https://github.com/EL4CTEO/godot-skills/blob/8da5d1602949421bc4d01958a8382d0a3801976a/skills/godot-networking/SKILL.md)

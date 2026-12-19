# ZANQA RUSH · Du prototype au premier test public

**Priorité proposée** — Faire jouer quatre amis sur le même Wi-Fi, sans Internet et sans compte. Une fois la conduite et les résultats fiables, permettre à un téléphone d’héberger la partie. Tester le Bluetooth séparément à deux joueurs.

## Réseau et Android

| Étape | Choix technique | Vérification décisive |
| --- | --- | --- |
| Prototype WebGL | Un ordinateur exécute le serveur Node.js. Les pilotes ouvrent son adresse locale dans leur navigateur. Le serveur calcule la course et le classement. | Débrancher Internet en gardant le routeur actif. Tester aussi un point d’accès mobile. Si les appareils sont isolés, le code du salon seul ne suffit pas à les relier. |
| Téléphone hôte | Embarquer les ressources du jeu et exécuter la simulation partagée sur un téléphone. Relier cette simulation à un transport Android. | Couper le PC et terminer une course entre téléphones. Tester le refus d’accès au réseau et conserver le mode solo. |
| Duel Bluetooth | Prototyper deux applications Android reliées par un canal Bluetooth classique RFCOMM. Envoyer les commandes vers l’hôte et les positions en retour. | Couper le Wi-Fi et les données mobiles, tester l’appairage, son annulation, une déconnexion puis une revanche. |

[Web Bluetooth](https://developer.chrome.com/docs/capabilities/bluetooth) exige un contexte sécurisé et place la page dans le rôle de client BLE. Deux pages Web ne fournissent donc pas, à elles seules, les deux rôles nécessaires à ce duel. [Android documente les sockets RFCOMM](https://developer.android.com/develop/connectivity/bluetooth/connect-bluetooth-devices) et les [autorisations Bluetooth](https://developer.android.com/develop/connectivity/bluetooth/bt-permissions). Pour une application ciblant Android 12 ou plus, demander les autorisations selon l’action engagée, parmi `BLUETOOTH_SCAN`, `BLUETOOTH_ADVERTISE` et `BLUETOOTH_CONNECT`.

Pour une application ciblant Android 17 ou plus, anticiper [l’autorisation de réseau local](https://developer.android.com/privacy-and-security/local-network-permission?hl=en) pour les connexions directes. Une WebView hérite des droits de l’application hôte. Utiliser un réseau privé de confiance pour les essais du prototype, sans exposer son serveur à Internet.

## Un premier tronçon reconnaissable à El Jadida

Le tracé actuel est fictif. Pour la prochaine version, conserver le front de mer comme repère et réserver les variantes imaginaires aux portions de liaison. Les [remparts et bastions de Mazagan](https://whc.unesco.org/en/list/1058/) offrent une silhouette caractéristique à modéliser.

1. Découper la zone utile dans [l’extrait OpenStreetMap du Maroc fourni par Geofabrik](https://download.geofabrik.de/africa/morocco.html). Conserver la date et les identifiants des voies retenues.
2. Convertir les coordonnées en mètres, vérifier les carrefours sur place et faire reconnaître le parcours par des habitants. Conserver les raccourcis inventés dans une couche séparée.
3. Avant diffusion, documenter les transformations et vérifier le partage des données dérivées sous ODbL. Pour le parcours concerné, prévoir dans les crédits la mention [© les contributeurs d’OpenStreetMap](https://www.openstreetmap.org/copyright) et la licence, conformément au [guide pour les jeux](https://osmfoundation.org/wiki/Licence/Attribution_Guidelines#Computer_games_and_simulations).

## Critères proposés pour la bêta

Ces objectifs restent à mesurer sur des appareils physiques.

| Test | Seuil proposé |
| --- | --- |
| Première partie de cinq groupes d’amis | Au moins quatre groupes prennent le départ en moins de 90 secondes, sans aide, une fois le serveur lancé. |
| Dix courses à deux puis dix à quatre | Tous les appareils affichent le même classement final à chaque course. Le départ d’un invité ne bloque pas les autres. |
| Réactivité sous charge | Enregistrer les délais aller-retour des commandes. Sur le Wi-Fi de référence, viser moins de 100 ms pour 95 % des échanges. |
| Fluidité sur un Android de milieu de gamme | Pendant 15 minutes, viser un intervalle de 33,3 ms ou moins pour 95 % des images. Noter modèle, navigateur, résolution et échauffement. |
| Intérêt pour une revanche | Observer combien de groupes relancent spontanément une course. Viser quatre sur cinq et relever le premier motif d’abandon. |

Pour une sortie Android, vérifier le type de compte. [Google Play](https://support.google.com/googleplay/android-developer/answer/14151465?hl=fr) demande aux comptes personnels créés après le 13 novembre 2023 un test fermé avec au moins 12 testeurs inscrits pendant 14 jours consécutifs avant la demande d’accès à la production.

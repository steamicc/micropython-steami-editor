# Essai sur carte des PR #299 et #300

Essai du 2026-12-21 sur une V1c (…5819), avec DAPLink 2026-11-29.5 et MicroPython v0.80.0. Chrome
tournait sous Xvfb (fenêtre de 1280 × 720) et se connectait par WebUSB, sur `npm run preview` (port 4600) après `npm ci` et `npm run build -w apps/editor`. L'écran de la carte a été vérifié à la
webcam. Personne n'était près de la carte : le bouton A n'a pas été appuyé.

Résultat : les deux PR sont conformes.

## PR #299 : Essayer juste après Arrêter (fix/try-right-after-stop, eb9c42b)

Programme : [compteur.py](compteur.py). Il redessine un compteur à l'écran toutes les 0,5 s et
écrit la température toutes les 50 ms. Les clics Arrêter puis Essayer sont faits au pointeur
(xdotool), et l'écart réel entre les deux est mesuré.

| Point                  | Résultat                                                                                                                                                                                                                                                                                                                 |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| A.1, écart de 0,2 s    | Conforme 7 fois sur 7. Écarts réels : 0,42 s une fois, 0,29 s trois fois, 0,207 s trois fois. À chaque fois, le second essai tourne : la console gagne une vingtaine de lignes en 1,5 s, et la carte affiche le compteur reparti de zéro. Aucun message d'erreur.                                                        |
| A.1, écart de 0,10 s   | Conforme (un essai de plus, sans attente entre les clics).                                                                                                                                                                                                                                                               |
| A.1, écart de 0,5 s    | Conforme (0,507 s réels). [Photo de la carte](pr299-carte-second-essai.jpg).                                                                                                                                                                                                                                             |
| A.2, état des boutons  | Conforme à chaque passage, relevé toutes les 20 ms. Pendant l'arrêt, Essayer n'a pas `aria-disabled` et Envoyer a `aria-disabled="true"`. Le second clic sur Essayer met ensuite les deux boutons à `aria-disabled="true"` pendant environ 0,25 s, le temps de lancer l'essai. Aucun des deux n'a l'attribut `disabled`. |
| A.3, mode présentation | Conforme 2 fois sur 2 (0,208 s réels). La carte et le simulateur exécutent le second essai : le simulateur affiche 16 environ 8 s après. La légende reste « Simulateur : le même programme, piloté ici ». [Capture](pr299-presentation-second-essai.png).                                                                |

Pour comparer, la version de #293 (c23aa5d) ignorait sans message un Essayer donné 0,2 s après
Arrêter (essai du même jour).

## PR #300 : disque RAM pris bloc par bloc (fix/ram-disk-fits-project, 2c0cf1e)

| Point                                    | Résultat                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| B.1, activites/calibration-accelerometre | Conforme. Exemple ouvert par « Ouvrir dans un nouveau projet » (main.py, calibration.py et show_lines.py), puis Essayer sur la carte. La console ne montre pas d'E31 ([capture](pr300-calibration-console.png)), et l'écran affiche « À plat / écran en haut / A : mesurer » ([photo](pr300-carte-calibration.jpg)). A n'a pas été appuyé, faute de quelqu'un près de la carte. Avec origin/main (4a2fa12), le même exemple donne « Screen: not enough RAM for the screen (28800 bytes in one block)… (E31) » ([capture](main-calibration-console-e31.png)). |
| B.2, fichier de données                  | Conforme, et identique à origin/main. Aucun exemple livré n'ouvre un fichier de données du projet, d'où un petit projet fait pour l'essai : [fichier-donnees.py](fichier-donnees.py) et [donnees.csv](donnees.csv). La console affiche `entete nom,valeur`, `lignes 3 total 42`, `relu total=42` et `dossier /ram ['donnees.csv', 'sortie.txt']` ([capture](pr300-fichier-donnees.png)). Les exemples `stockage/*` qui modifient la zone de configuration ou le disque USB n'ont pas été lancés.                                                             |
| B.3, trois relances sans recharger       | Conforme : trois fois de suite Arrêter puis Essayer, sans E31 ni MemoryError. La console est la même à chaque fois.                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| B.4, mémoire après B.1                   | Mesurée après Arrêter, dans la ligne de commande. `gc.mem_free()` donne 146 240 avec la PR comme avec main. `micropython.mem_info()` donne « max free sz: 9043 » avec les deux (free 146 208 avec la PR, 146 096 avec main). Une fois le programme arrêté, rien ne distingue donc les deux versions. Le gain de la PR est celui du bloc contigu dont l'écran a besoin pendant le programme, et B.1 le montre.                                                                                                                                                |

## Rendu de la carte

battery_status flashé : volume remonté, pas de FAIL.TXT, sortie série reçue (100 %, 4 151 mV). Le
`ASSERT.TXT` du DAPLink (`drag-n-drop/file_stream.c`, ligne 133), déjà présent avant les essais, est
toujours là. Il n'a gêné aucune copie et n'est pas lié à l'éditeur.

import os

total = 0
n = 0
with open("donnees.csv") as f:
    entete = f.readline().strip()
    for ligne in f:
        nom, valeur = ligne.strip().split(",")
        total += int(valeur)
        n += 1
print("entete", entete)
print("lignes", n, "total", total)
with open("sortie.txt", "w") as f:
    f.write("total=%d\n" % total)
with open("sortie.txt") as f:
    print("relu", f.read().strip())
print("dossier", os.getcwd(), sorted(os.listdir()))

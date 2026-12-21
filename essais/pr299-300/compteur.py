from time import sleep_ms

from steami import Buttons, Screen, Temperature

ecran = Screen()
ecran.begin()
boutons = Buttons()
temperature = Temperature()

compteur = 0
tour = 0
while True:
    if boutons.was_pressed("A"):
        compteur = 0
        tour = 0
    if tour % 10 == 0:
        ecran.clear()
        ecran.title("Compteur")
        ecran.value(compteur)
        ecran.show()
        compteur += 1
    print("temperature", temperature.read())
    tour += 1
    sleep_ms(50)

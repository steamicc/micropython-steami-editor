// Scenarios of the examples that use what the DAPLink chip keeps: the file of the USB drive
// (daplink_flash, UsbFile) and the config zone (steami_config). Each example starts on a
// prepared V1c: no file, a zone that holds {"rev":131}. Appending takes about 6 ms a byte
// (puces/daplink.mjs), which the loggers wait for.
export default {
  'stockage/lire-configuration': [
    { texte: 'Code de révision : 131' },
    { texte: 'Release : V1c - trouvée par : config' },
    { fin: true },
  ],
  'stockage/modifier-configuration-v1c': [
    { texte: 'Avant : 131 None' },
    { texte: 'Enregistré' },
    { fin: true },
  ],
  'stockage/echec-enregistrement': [{ texte: 'Enregistré' }, { fin: true }],
  'stockage/fichier-disque-usb': [
    { fichier: 'secondes;temperature\n0;21.50\n' },
    { texte: '30 lignes ajoutées à TEMP.CSV', delai: 40000 },
    { fichier: '29;21.50\n' },
    { fin: true },
  ],
  'stockage/usb': [{ texte: '21.5' }, { fichier: '21.5\n21.5\n' }],
  'daplink-flash/sensor-log': [
    { texte: 'WHO_AM_I du DAPLink Flash : 0x4C' },
    { texte: '200 lignes de données lues.', delai: 45000 },
    { fichier: '199;' },
    { fin: true, delai: 10000 },
  ],
  'bme280/weather-station': [
    { texte: 'T : 21.5 C  P : 1013.0 hPa  H : 45.0 %RH' },
    { fichier: 'temperature;pression;humidite;altitude\n21.5;1013.0;45.0;2\n' },
  ],
  'bq27441/battery-logger': [
    { texte: 'Enregistré : 0,4020,80,-75,520' },
    { fichier: 'seconds,voltage_mv,charge_percent,current_ma,remaining_mah\n0,4020,80,-75,520\n' },
  ],
  'imp34dt05/sound-logger': [
    { texte: 'Fichier : SOUND.CSV' },
    { texte: '10,40.0,40.0,', delai: 15000 },
    { fichier: 'seconds,leq_db_spl,max_db_spl,peak\n10,40.0,40.0,' },
  ],
  'lis2mdl/field-logger': [
    { texte: '0,0.00,19.95,43.05,47.45,21.50' },
    { texte: 'Enregistrement terminé.', delai: 90000 },
    { fichier: 'secondes,x_ut,y_ut,z_ut,norme_ut,temperature_c\n0,' },
    { fin: true },
  ],
};

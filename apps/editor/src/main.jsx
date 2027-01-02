import { createRoot } from 'react-dom/client';
import './polices.css';
// In this order: at the same weight, the rules of a sheet win over those before it.
import './commun.css';
import './tokens.css';
import './style.css';
import './exemples/exemples.css';
import './carte/console.css';
import './partage/partage.css';
import './reference/reference.css';
import './simulateur/simulateur.css';
import './disposition/presentation.css';
import { App } from './App.jsx';
import { isolerPage } from './simulateur/isolation.mjs';

// On a first visit the page is reloaded here, before anything can be typed.
isolerPage({ adresse: `${import.meta.env.BASE_URL}isolation.js` }).then(() =>
  createRoot(document.getElementById('racine')).render(<App />),
);

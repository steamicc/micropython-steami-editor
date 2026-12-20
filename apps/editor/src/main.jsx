import { createRoot } from 'react-dom/client';
import '@fontsource/inter/latin-400.css';
import '@fontsource/inter/latin-500.css';
import '@fontsource/inter/latin-600.css';
import '@fontsource/inter/latin-700.css';
import '@fontsource/jetbrains-mono/latin-400.css';
import '@fontsource/jetbrains-mono/latin-500.css';
import './style.css';
import { App } from './App.jsx';
import { isolerPage } from './simulateur/isolation.mjs';

// On a first visit the page is reloaded here, before anything can be typed.
isolerPage({ adresse: `${import.meta.env.BASE_URL}isolation.js` }).then(() =>
  createRoot(document.getElementById('racine')).render(<App />),
);

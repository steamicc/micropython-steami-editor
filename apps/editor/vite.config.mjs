import { execSync } from 'node:child_process';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// Version of the editor: the last editor-v* tag, without its prefix. A
// shallow clone (CI) has no tag: "dev".
function versionEditeur() {
  try {
    const tag = execSync("git describe --tags --match 'editor-v*' --abbrev=0", {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
    return tag.replace(/^editor-v/, '') || 'dev';
  } catch {
    return 'dev';
  }
}

export default defineConfig({
  plugins: [react()],
  define: {
    __VERSION_EDITEUR__: JSON.stringify(versionEditeur()),
  },
});

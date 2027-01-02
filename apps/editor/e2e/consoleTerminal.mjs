import { expect } from '@playwright/test';

export const lignesRendues = (sortie) => sortie.locator('.xterm-rows');

const normaliserTexte = (texte) =>
  texte
    .split('\n')
    .map((ligne) => ligne.trimEnd())
    .join('\n')
    .trimEnd();

export function texteRendu(sortie) {
  return lignesRendues(sortie).evaluate((element) =>
    element.innerText
      .split('\n')
      .map((ligne) => ligne.trimEnd())
      .join('\n')
      .trimEnd(),
  );
}

export function attendreTexteConsole(sortie, texte, options) {
  return expect.poll(() => texteRendu(sortie), options).toBe(normaliserTexte(texte));
}

export function positionConsole(sortie) {
  return sortie.locator('.xterm-accessibility-tree [aria-posinset]').evaluateAll((lignes) => ({
    premiere: Number(lignes[0]?.getAttribute('aria-posinset')),
    derniere: Number(lignes.at(-1)?.getAttribute('aria-posinset')),
    total: Number(lignes[0]?.getAttribute('aria-setsize')),
  }));
}

export function attendreFragmentConsole(sortie, fragment, options) {
  const rendu = expect.poll(() => texteRendu(sortie), options);
  return typeof fragment === 'string'
    ? rendu.toContain(normaliserTexte(fragment))
    : rendu.toMatch(fragment);
}

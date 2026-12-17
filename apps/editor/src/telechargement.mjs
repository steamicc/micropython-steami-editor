// Hands a file made in the page to the browser, as a download.
export function telechargerOctets({ nom, octets, type }) {
  const url = URL.createObjectURL(new Blob([octets], { type }));
  const lien = document.createElement('a');
  lien.href = url;
  lien.download = nom;
  document.body.append(lien);
  lien.click();
  lien.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

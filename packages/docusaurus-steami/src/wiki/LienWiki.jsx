// <LienWiki to="/docs/…"> : lien vers une page du wiki STeaMi, depuis n'importe quel site.
import React from 'react';
import Link from '@docusaurus/Link';
import useDocusaurusContext from '@docusaurus/useDocusaurusContext';
import { adresseWiki } from './adresse.mjs';

export default function LienWiki({ to, children }) {
  const { siteConfig } = useDocusaurusContext();
  return <Link to={adresseWiki(to, siteConfig.url)}>{children}</Link>;
}

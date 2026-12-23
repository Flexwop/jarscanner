import { lazy, type ComponentType, type LazyExoticComponent } from 'react';

export interface DocPage {
  // also the page's folder name
  slug: string;
  title: string;
  // max 80 chars
  summary: string;
  // 50-160 chars, unique
  description: string;
  inFooter?: boolean;
  Component: LazyExoticComponent<ComponentType>;
}

function page(
  meta: Omit<DocPage, 'Component'>,
  load: () => Promise<{ default: ComponentType }>,
): DocPage {
  return { ...meta, Component: lazy(load) };
}

export const pages: readonly DocPage[] = [
  page(
    {
      slug: 'compare',
      title: 'Compare',
      summary: 'See what is different between two versions or copies of a mod or plugin.',
      description:
        'Compare two Minecraft mod or plugin jars in the browser: new findings, changed classes and methods, new texts and addresses. Nothing is uploaded.',
    },
    () => import('./compare/Compare'),
  ),
  page(
    {
      slug: 'rules',
      title: 'Rules',
      summary: 'What the scanner looks for, why it matters and what ordinary mods match.',
      description:
        'Every rule of the jar scanner: what it looks for in a Minecraft mod or plugin, why that matters, common legitimate uses, severity and sources.',
    },
    () => import('./rules/Rules'),
  ),
  page(
    {
      slug: 'how-it-works',
      title: 'How it works',
      summary: 'What the scanner reads, where it stops and what it cannot see.',
      description:
        'How the jar scanner reads an archive and its class files in the browser, the limits it stops at, and what a static check cannot see.',
    },
    () => import('./how-it-works/HowItWorks'),
  ),
  page(
    {
      slug: 'changes',
      title: 'What’s new',
      summary: 'What is checked right now, and what was added when.',
      description:
        'Which groups of checks the jar scanner has right now, with the number of rules in each, and a dated list of what was added to it.',
    },
    () => import('./changes/Changes'),
  ),
  page(
    {
      slug: 'virustotal-key',
      title: 'VirusTotal key',
      summary: 'How to get a free API key, and what it is for.',
      description:
        'How to get a free VirusTotal API key step by step, what it allows, and how the jar scanner uses it to look up the SHA-256 of a file.',
      inFooter: true,
    },
    () => import('./virustotal-key/VirusTotalKey'),
  ),
  page(
    {
      slug: 'privacy',
      title: 'Privacy',
      summary: 'What this site and its server receive, and what stays on your computer.',
      description:
        'What the jar scanner and its host receive: no file and no scan result. What is sent if you ask Modrinth or VirusTotal, and what your device stores.',
      inFooter: true,
    },
    () => import('./privacy/Privacy'),
  ),
];

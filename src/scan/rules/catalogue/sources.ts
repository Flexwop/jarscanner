import type { Source } from '../indicator';

/** read again on 21 Dec 2026 */
export const fractureiser: Source = {
  title: 'fractureiser technical notes (2023)',
  url: 'https://github.com/fractureiser-investigation/fractureiser/blob/main/docs/tech.md',
};
export const stargazers: Source = {
  title: 'Check Point Research: fake Minecraft mods on GitHub (2025)',
  url: 'https://research.checkpoint.com/2025/minecraft-mod-malware-stargazers/',
};
export const mythStealer: Source = {
  title: 'devmihaylov: Myth Stealer in a counterfeit mod (2026)',
  url: 'https://medium.com/@devmihaylov/myth-stealer-reversing-a-counterfeit-minecraft-mod-that-drops-a-commodity-java-rat-61dca36f07fd',
};
export const jrat: Source = {
  title: 'jarscanner: analysis of JRat',
  url: 'https://jarscanner.github.io/jrat.html',
};
export const xarid: Source = {
  title: 'jarscanner: analysis of Xarid-Stealer',
  url: 'https://jarscanner.github.io/xarid.html',
};
export const weedhack: Source = {
  title: 'McAfee Labs: WeedHack campaign (2026)',
  url: 'https://www.mcafee.com/blogs/other-blogs/mcafee-labs/weedhack-minecraft-malware-as-a-service-campaign-research/',
};

export const silentnet: Source = {
  title: 'SonicWall: fake Minecraft mod uses the Polygon blockchain (2026)',
  url: 'https://www.sonicwall.com/blog/fake-minecraft-mod-uses-the-polygon-blockchain-to-deliver-a-python-infostealer',
};

export const bombay: Source = {
  title: 'Bombay stealer analysis: a mod that runs a PowerShell download (2026)',
  url: 'https://jarscanner.github.io/bombay.html',
};

export const weedhackSample: Source = {
  title: 'WeedHack stealer: technical analysis (2026)',
  url: 'https://0xresetti.github.io/weedhack.html',
};

export const microStealer: Source = {
  title: 'ANY.RUN: MicroStealer, a stealer in Java (2026)',
  url: 'https://any.run/cybersecurity-blog/microstealer-technical-analysis/',
};

export const mmpa: Source = {
  title: 'MMPA: overview with Comet and Ectasy (September 2023)',
  url: 'https://blog.mmpa.info/posts/overview-sep-23',
};

export const blurry: Source = {
  title: 'MMPA: the backdoor Blurry in server plugins (July 2023)',
  url: 'https://blog.mmpa.info/posts/blurry-backdoor',
};

/** read on 22 Dec 2026 */
export const zelix: Source = {
  title: 'Zelix KlassMaster: Reference Obfuscation Tutorial',
  url: 'https://zelix.com.au/klassmaster/docs/tutorials/referenceObfuscationTutorial.html',
};

/** Java SE 25 API, e.g. `java.base/java/lang/Runtime` */
export function javadoc(page: string, title = page.slice(page.lastIndexOf('/') + 1)): Source {
  return {
    title: `Java API: ${title}`,
    url: `https://docs.oracle.com/en/java/javase/25/docs/api/${page}.html`,
  };
}

/** for behaviour that no Minecraft report describes in detail */
export function attack(id: string, title: string): Source {
  return {
    title: `MITRE ATT&CK ${id}: ${title}`,
    url: `https://attack.mitre.org/techniques/${id.replace('.', '/')}/`,
  };
}

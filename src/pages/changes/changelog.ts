export interface Change {
  // ISO date, also pulls in the rules added that day
  date: string;
  items: readonly { text: string; link?: { href: string; name: string } }[];
}

/** newest first */
export const changelog: readonly Change[] = [
  {
    date: '2026-12-26',
    items: [
      {
        text: "New rules from analyses of IRAHook, a fake Xeno cheat and Myth Stealer: the protection of Chrome's cookies, Microsoft sign-ins kept by Windows, rebuilt wallet apps, hidden desktops, switched autostart entries, Ethereum names and checks for a debugger.",
      },
      {
        text: 'Many more rules from analyses of QuimaRAT, NeRAT, JBootstrap, CrowControl, Spark Stealer, SakuraCraft, zEus and others, and from the techniques that MITRE ATT&CK describes: password managers, two-factor codes, game launchers and messengers, keys for cloud and AI services, the keychain of macOS, rarely checked autostart places, the firewall of Linux servers, tunnels, chat bots, shells for someone else, encrypted code and files, and console commands that players or websites can send.',
      },
      {
        text: 'Scans take about as long as before although there are many more rules, because the words of a rule are looked for before its pattern runs.',
      },
      {
        text: 'More published indicators, and more services that tell a program your IP address.',
      },
    ],
  },
  {
    date: '2026-12-25',
    items: [
      {
        text: 'The simplified Java shows if, loops, switch, try and joined conditions. A goto is only left where none of them fits.',
      },
      {
        text: 'Compares the file, jars inside it and Windows programs in it with about 100 files that researchers named in their reports.',
        link: { href: '/rules/#known-files', name: 'The files' },
      },
      {
        text: 'New rules from published analyses of Solar, WeedHack, MicroStealer, STRRAT and other Java programs: methods hidden from tools, scripts run after a download, blocked tools of Windows, rarely checked autostart places, wiped disks, searches for passwords in file names, the microphone, code made native with JNIC and entries that unpack to a huge size.',
      },
      {
        text: 'Existing rules know more: other wallet extensions, Outlook and Foxmail passwords, the Modrinth App, Mullvad, RDP Wrapper, new accounts on Linux, public blockchain nodes and more names of analysis tools.',
      },
      {
        text: 'Mods and plugins can be scanned in GitHub Actions. The README of the project says how.',
      },
      {
        text: 'The short explanation and the advice next to a result can be shown in German.',
      },
      {
        text: 'A method can be shown as simplified Java next to the bytecode, in the Contents tab and from a finding.',
      },
      {
        text: 'If a High or Medium finding matched, there are steps for the case that you already ran the file, chosen by what was found.',
      },
      {
        text: 'The scanner can be installed like an app and works without a connection.',
      },
      {
        text: 'The same rules run from the command line, for example over the plugin folder of a server. The README of the project says how.',
      },
      {
        text: 'New rules from published analyses of JRat, Silentnet and Xarid: private keys in the file, extremely long class names, code put into other programs and files of a remote control program. Queries on browser databases are recognised too.',
      },
      {
        text: 'The Contents tab lists the web addresses in the code and in text files, hidden ones first.',
      },
      {
        text: 'High and Medium findings show what was found right below them, without opening the row.',
      },
      {
        text: 'New rules for VPN sign-ins, Java started without its safety check, a fake Java among the files of Windows, and folders that Windows cannot create.',
      },
    ],
  },
  {
    date: '2026-12-24',
    items: [
      {
        text: 'Finds commands that download a script and run it. A public sample that did this from a mod was only rated Low before.',
        link: { href: '/rules/#CHAIN-008', name: 'The new rule' },
      },
      {
        text: 'New rules for cookie theft through the browser’s debugging interface, control of mouse and keyboard, and closing browsers. More tricks against Windows Defender are recognised.',
      },
      {
        text: 'New rules for remote command lines, uploads to free file hosts and files that delete themselves. More wallet extensions, the Roblox sign-in and changes to Discord two-factor sign-in are recognised.',
      },
      {
        text: 'New rules for deleted backups and logs, Wi-Fi passwords, SSH keys, new accounts and remote desktop, and shutting the computer down.',
      },
      {
        text: 'The result says when part of a file is native code or packed data that the scanner cannot read, and links to a form to report a wrong finding.',
      },
    ],
  },
  {
    date: '2026-12-23',
    items: [
      {
        text: 'Scan several files or a whole mods or plugins folder at once, and see the most serious file first.',
        link: { href: '/how-it-works/#many', name: 'How many files are scanned' },
      },
      {
        text: 'The session token of the game is followed through the code. This finds mods that sign in to servers the ordinary way and also send the token elsewhere. An ordinary sign-in next to an update check is no longer a finding.',
        link: { href: '/how-it-works/#secrets', name: 'How a sign-in is followed' },
      },
      {
        text: 'The rules were tried on 8 public samples of real attacks. If a file does not say what starts it, code that nothing seems to lead to no longer counts less.',
        link: { href: '/how-it-works/#real-files', name: 'The test and its limits' },
      },
      {
        text: 'Ask Modrinth whether exactly this file is published there.',
        link: { href: '/how-it-works/#modrinth', name: 'Asking Modrinth' },
      },
      {
        text: 'Finds plugins whose chat or command handler runs a console command itself, even if the word that triggers it is built at runtime and is not in the file.',
        link: { href: '/rules/#BACK-002', name: 'BACK-002' },
      },
      {
        text: 'New rule for mods and plugins that accept every certificate and also look up addresses past the system. Together these hide where it connects.',
      },
      {
        text: 'Installers that write to one folder and only list it to remove old versions are no longer mistaken for files that copy themselves into every launcher folder.',
        link: { href: '/rules/#FS-003', name: 'FS-003' },
      },
      {
        text: 'Finds Linux service files that start a mod with the system, even if the path is built from parts.',
        link: { href: '/rules/#PERSIST-003', name: 'PERSIST-003' },
      },
      {
        text: 'Each severity has its own colour, and the parts of a result are easier to tell apart.',
      },
      { text: 'This page.' },
    ],
  },
  {
    date: '2026-12-22',
    items: [
      {
        text: 'Compare two files, for example an update with the version before it: new findings, changed classes, new texts.',
        link: { href: '/compare/', name: 'Compare' },
      },
      {
        text: 'Look up the hash of a file at VirusTotal with your own key.',
        link: { href: '/virustotal-key/', name: 'VirusTotal key' },
      },
      {
        text: 'Every result starts with a short summary of what the code can do and what you can do now.',
      },
      { text: 'Look at the code behind a finding, and search all entries and texts of a file.' },
      {
        text: 'Calls are followed from one class to the next, which connects parts that are spread over a mod. More kinds of hidden text are worked out.',
      },
      {
        text: 'New checks for the 2026 attacks SilentNet and WeedHack, backdoors in server plugins, modpacks and odd archives. The token of the game is also recognised in Forge mods for 1.7.10 to 1.20.4.',
      },
      { text: 'Save a result as JSON or Markdown.' },
    ],
  },
  {
    date: '2026-12-21',
    items: [
      {
        text: 'First version: open a mod or plugin in the browser and see its type, metadata, hashes and what could not be read.',
      },
      {
        text: 'The first rules, each with its reason, ordinary uses and sources.',
        link: { href: '/rules/', name: 'Rules' },
      },
    ],
  },
];

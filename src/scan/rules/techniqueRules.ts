import type { TextRule } from './textRules';

// Commands, paths and names from reports and from MITRE ATT&CK, the sources are in the catalogue.
// Same limits as in textRules.ts.

const slash = String.raw`[\\/]+`;
const path = (...names: string[]) => new RegExp(names.join(slash), 'i');
const medium = { severity: 'medium' } as const;
const exe = String.raw`(?:\.exe)?["']?`;
const command = (name: string, rest: string) => new RegExp(`\\b${name}${exe}\\s${rest}`, 'i');

// ids in the Chrome Web Store, from the report on Amatera
const passwordManagers = [
  ...['nngceckbapebfimnlniiiahkandclblb', 'jbkfoedolllekgbhcbcoahefnbanhhlh'],
  ...['hdokiejnpimakedhajhdlcegeplioahd', 'fdjamakpfbbddfjaooikfcpapjohcfmg'],
  ...['gehmmocbbkpblljhkekmfhjpfbkclbph', 'eiaeiblijfjekdanodkjadfinkhbfgcd'],
  ...['oboonakemofpalcgghocfoadofidjkkk', 'jnhjknbfnclancjpknceboifoegiompf'],
];
const authenticators = [
  ...['bhghoamapcdpbohphigoooaddinpkbai', 'gaedmjdfmmahhbjefcbgaolhhanlaolb'],
  ...['ilgcnhelpchnceeipipijaljkblbcobl', 'oeljdldpnmdbchonielidgobddffflal'],
];
const windowsPrograms = String.raw`(?:svchost|csrss|lsass|winlogon|RuntimeBroker|taskhostw|smss|dwm|SecurityHealthService)\.exe`;
const services = String.raw`["']?(?:WinDefend|wscsvc|SecurityHealthService|WdNisSvc|wuauserv|MpsSvc|EventLog|Sysmon(?:64)?)\b`;

export const techniqueRules: readonly TextRule[] = [
  {
    id: 'EXEC-015',
    pattern:
      /\b(?:api\.adoptium\.net\/v3\/(?:binary|installer|assets)|api\.azul\.com\/|corretto\.aws\/downloads|download\.oracle\.com\/java\/)/i,
  },
  {
    id: 'EXEC-016',
    pattern:
      /\bpython\.org\/ftp\/python\/|\bbootstrap\.pypa\.io\/|\bpython-3[\d.]{2,8}-embed-|\bpip3?(?:\.exe)?\s+install\s+\w/i,
  },
  {
    id: 'EXEC-017',
    pattern:
      /\b(?:mshta|rundll32)(?:\.exe)?["']?\s+["']?(?:https?|vbscript|javascript):|\bregsvr32(?:\.exe)?["']?\s[^\n]{0,60}?\/i:https?:|\bmsiexec(?:\.exe)?["']?\s[^\n]{0,60}?\/i\s{0,4}["']?https?:/i,
  },
  // not LoadWithPartialName, scripts get parts of Windows with it
  { id: 'EXEC-018', pattern: /\bReflection\.Assembly\]?::Load\(/i },
  {
    id: 'EXEC-019',
    pattern:
      /\bwmic\b[^\n]{0,80}?\bprocess\s+call\s+create\b|\bInvoke-(?:Wmi|Cim)Method\b[^\n]{0,100}?\bWin32_Process\b/i,
  },
  {
    id: 'EXEC-020',
    pattern:
      /\/dev\/(?:tcp|udp)\/|\bbash\s+-i\s+[0-9]?[>&]|\bnc(?:at)?(?:\.exe)?\s[^\n]{0,80}?-e\s+(?:\/bin\/|cmd|powershell)/,
  },
  {
    id: 'EXEC-021',
    pattern:
      /\/var\/run\/docker\.sock\b|\bnsenter\s+-|\bdocker\s+run\s[^\n]{0,120}?(?:--privileged\b|-v\s+\/:)/,
  },
  {
    id: 'EXEC-022',
    pattern:
      /\byour (?:personal |important )?files (?:have been|are|were) encrypted\b|\bcrimson_info\.txt\b/i,
  },
  // often only read, for a serial number
  {
    ...{ id: 'EXEC-023', severity: 'low' },
    pattern: /\\{2,4}[.?]\\{1,2}PhysicalDrive\d/i,
  },
  {
    id: 'EXEC-023',
    pattern:
      /\bdd\s+if=[^\n]{0,80}?\sof=\/dev\/(?:sd|hd|vd|nvme|disk)|\b(?:mkfs(?:\.\w{1,10})?|shred)\s[^\n]{0,60}?\/dev\//i,
  },
  { id: 'EXEC-024', pattern: /\buser32(?:\.dll)?\s{0,4},\s{0,4}(?:LockWorkStation|BlockInput)\b/i },
  {
    id: 'EXEC-025',
    pattern: /\b(?:udp|tcp|syn|icmp|https?)[ _-]?flood(?:er|ing)?\b|\bslowloris\b/i,
  },
  {
    id: 'EXEC-005',
    pattern: command(
      'taskkill',
      String.raw`[^\n]{0,100}?\b(?:explorer|steam|EpicGamesLauncher|RiotClientServices|Battle\.net|Telegram|exodus)\.exe\b`,
    ),
  },

  { id: 'NET-017', pattern: /\b[a-z2-7]{56}\.onion\b|\bhttps?:\/\/[a-z2-7]{16}\.onion\b/i },
  {
    id: 'NET-018',
    pattern:
      /\.(?<=[\w-]\.)(?<!\bwww\.)(?:duckdns\.org|ddns\.net|hopto\.org|zapto\.org|sytes\.net|no-ip\.(?:org|biz|info)|dynu\.net|gleeze\.com)\b/i,
  },
  { id: 'NET-019', pattern: /\bftp:\/\/[^\s:/@]{1,60}:[^\s/@]{1,60}@\w/i },
  // Telegram, and Discord, where the first part is the number of the bot
  {
    id: 'NET-020',
    pattern: /\b\d{8,10}:AA[\w-]{33}(?![\w-])|\b[MNO][\w-]{23,27}\.[\w-]{6}\.[\w-]{27,38}(?![\w-])/,
  },
  { id: 'NET-021', pattern: /\b(?:grabify\.link|iplogger\.(?:org|com|ru|co)|2no\.co)\b/i },
  { id: 'NET-022', pattern: /\$\{jndi:(?:ldaps?|rmi|dns|iiop|https?):/i },
  { id: 'NET-023', pattern: /\\{2,4}tsclient\\/i },
  { id: 'NET-024', pattern: /\bautorun\.inf\b/i },
  {
    id: 'NET-025',
    pattern:
      /\bpsexec(?:64)?\b|\\\\[^\\\s]{1,60}\\{1,2}(?:ADMIN|C|IPC)\$|\bnet\s+use\s+(?:\w:\s+)?\\\\/i,
  },
  {
    id: 'NET-026',
    pattern:
      /\binterface\s+portproxy\s+add\b|\b(?:ssh|plink)(?:\.exe)?\s[^\n]{0,100}?-R\s{0,4}[\w.:]{0,60}\d:|\bchisel(?:\.exe)?\s+client\b/,
  },

  {
    id: 'CRED-018',
    pattern:
      /\bvaultcmd(?:\.exe)?["']?\s+\/list|\bcmdkey(?:\.exe)?["']?\s+\/list|\bkeymgr\.dll\b|\bAppData[\\/]+(?:Local|Roaming)[\\/]+Microsoft[\\/]+(?:Vault|Credentials)\b/i,
  },
  {
    id: 'CRED-019',
    pattern:
      /\bcomsvcs(?:\.dll)?[\s,]{1,8}(?:MiniDump|#\+?24)\b|\bsekurlsa::|\bprocdump[^\n]{0,60}?\blsass\b|\blsass\.dmp\b/i,
  },
  {
    id: 'CRED-020',
    pattern: command(
      'reg',
      String.raw`{1,4}save\s+["']?(?:HKLM|HKEY_LOCAL_MACHINE)\\{1,2}(?:SAM|SYSTEM|SECURITY)\b`,
    ),
  },
  { id: 'CRED-021', pattern: new RegExp(passwordManagers.join('|')) },
  {
    id: 'CRED-021',
    pattern:
      /\.kdbx\b|\b1Password[\\/]+data\b|\bBitwarden[\\/]+data\b[^\n]{0,20}\.json\b|\bAppData[^\n]{0,20}\bNordPass\b/i,
  },
  {
    id: 'CRED-022',
    pattern:
      /\.aws[\\/]+credentials\b|\bapplication_default_credentials\.json\b|\bazureProfile\.json\b|\.kube[\\/]+config\b/i,
  },
  {
    id: 'CRED-023',
    pattern: /(?:^|[\\/])(?:\.git-credentials|\.npmrc|\.pypirc)$|\.docker[\\/]+config\.json\b/i,
  },
  {
    id: 'CRED-024',
    pattern: path(
      String.raw`\.(?:claude|codex|gemini)`,
      String.raw`(?:\.?credentials|auth|oauth_creds)\.json\b`,
    ),
  },
  { id: 'CRED-025', pattern: new RegExp(`${authenticators.join('|')}|\\bAuthy Desktop\\b`) },
  {
    id: 'CRED-026',
    pattern:
      /\bRiot(?:Games|Client)PrivateSettings\.yaml\b|\bBattle\.net\.config\b|\bEpicGamesLauncher[\\/]+Saved\b/i,
  },
  {
    id: 'CRED-027',
    pattern:
      /\.purple[\\/]+accounts\.xml\b|\bViberPC\b|\bWhatsAppDesktop\b|\bAppData[^\n]{0,20}\bPsi\+?[\\/]+profiles\b/i,
  },
  {
    id: 'CRED-028',
    pattern: /\bMartin Prikryl\b|\bSimonTatham[\\/]+PuTTY[\\/]+Sessions\b|\bWinSCP\.ini\b/i,
  },
  { id: 'CRED-029', pattern: /\/users\/@me\/(?:relationships|billing\/subscriptions)\b/ },
  { id: 'CRED-030', pattern: /\/etc\/shadow\b/ },
  {
    id: 'CRED-031',
    pattern:
      /\bsecurity\s+(?:dump-keychain|unlock-keychain|find-(?:generic|internet)-password)\b|\blogin\.keychain(?:-db)?\b/,
  },
  {
    id: 'CRED-032',
    pattern: /\b(?:Chrom(?:e|ium)|Brave|Microsoft Edge|Opera|Vivaldi|Yandex|Arc) Safe Storage\b/,
  },
  {
    id: 'CRED-033',
    pattern: /(?:^|[\\/~])\.(?:bash|zsh)_history\b|\bConsoleHost_history\.txt\b/,
  },
  { id: 'CRED-034', pattern: /\bUseLogonCredential\b/i },
  { id: 'CRED-035', pattern: /\bdisplay dialog\b[^\n]{0,400}?\bhidden answer\b/i },
  {
    id: 'CRED-035',
    pattern: /\bdscl\s[^\n]{0,20}?-?authonly\b|\bGet-Credential\b|\bPromptForCredential\b/i,
    ...medium,
  },

  {
    id: 'SPY-012',
    pattern:
      /\bCopyFromScreen\b|\bscreencapture\s+-|\bgnome-screenshot\b|^scrot$|\bscrot\s+-|\bxwd\s+-/,
  },
  {
    id: 'SPY-013',
    pattern:
      /\b(?:visit_count|last_visit_time)\b[^\n]{0,160}?\bFROM\s+urls\b|\bFROM\s+moz_(?:places|historyvisits)\b/i,
  },
  {
    id: 'SPY-014',
    pattern:
      /\bCurrentVersion[\\/]+Uninstall\b|\bwmic\s+product\s+get\b|\bSPApplicationsDataType\b/i,
  },
  {
    id: 'SPY-015',
    pattern:
      /\bcsproduct\s+get\s+uuid\b|\bWin32_ComputerSystemProduct\b|\bMachineGuid\b|\bwmic\s[^\n]{0,40}?\bget\s+(?:serialnumber|processorid)\b|\/etc\/machine-id\b|\bIOPlatformUUID\b/i,
  },
  { id: 'SPY-016', pattern: /\bBackupProductKeyDefault\b|\bOA3xOriginalProductKey\b/i },
  {
    id: 'SPY-017',
    pattern:
      /\bnltest(?:\.exe)?\s+\/|\bDomain Admins\b|\bnet1?\s+(?:group|user)\s[^\n]{0,60}?\/domain\b/i,
  },

  { id: 'PERSIST-012', pattern: path('Active Setup', String.raw`Installed Components\b`) },
  { id: 'PERSIST-013', pattern: /\bApp(?:Init_|Cert)DLLs\b/i },
  { id: 'PERSIST-014', pattern: /\bUserInitMprLogonScript\b/i },
  { id: 'PERSIST-015', pattern: /\bSCRNSAVE\.EXE\b/i },
  {
    id: 'PERSIST-016',
    pattern: /\bMicrosoft\.PowerShell_profile\.ps1\b|\bPowerShell[\\/]+profile\.ps1\b/i,
  },
  { id: 'PERSIST-017', pattern: /\.CreateShortcut\s{0,4}\(/i },
  { id: 'PERSIST-019', pattern: /\bchattr\s+(?:-\w{1,4}\s+)?\+\w{0,6}i/ },
  { id: 'PERSIST-020', pattern: /\bExtensionInstallForcelist\b|--load-extension=/i },
  { id: 'PERSIST-021', pattern: /\bmake (?:new )?login item\b|\bSMLoginItemSetEnabled\b/i },
  { id: 'PERSIST-022', pattern: /\b(?:sethc|utilman|atbroker)\.exe\b/i },

  { id: 'DEF-012', pattern: />>?\s{0,4}["']?[^\s"']{0,60}[\\/]etc[\\/]+hosts\b/i },
  {
    id: 'DEF-014',
    pattern: /\bhistory\s+-c\b|\bClear-History\b|\bunset\s+HISTFILE\b|\bHISTFILE=\/dev\/null\b/,
  },
  {
    id: 'DEF-015',
    pattern:
      /\bicacls(?:\.exe)?["']?\s[^\n]{0,200}?\/(?:deny|grant|reset)\b|\btakeown(?:\.exe)?["']?\s+\/f\b/i,
  },
  {
    id: 'DEF-016',
    pattern: /\bUnblock-File\b|\b(?:del|erase|Remove-Item)\s[^\n]{0,200}?\bZone\.Identifier\b/i,
  },
  {
    id: 'DEF-017',
    pattern:
      /\bVBOX__|\bVirtualBox Guest Additions\b|\bVMware, Inc\.[\\/]+VMware Tools\b|\bVMwareVMware\b|\bKVMKVMKVM\b/i,
  },
  // also read to recognise a computer, or by libraries of cloud services
  {
    ...{ id: 'DEF-017', severity: 'low' },
    pattern: /\/sys\/class\/dmi\/id\/(?:product_name|sys_vendor|board_vendor)\b/,
  },
  // the network cards of VMware and VirtualBox
  { id: 'DEF-017', pattern: /^(?:00[:-]0C[:-]29|00[:-]50[:-]56|08[:-]00[:-]27)$/i },
  {
    id: 'DEF-018',
    pattern:
      /\b(?:avp|avgui|avgsvc|AvastUI|AvastSvc|mbam(?:service|tray)?|egui|ekrn|bdagent|mcshield|BullGuard|ClamTray|FortiTray|K7TSecurity)\.exe\b/i,
  },
  {
    id: 'DEF-019',
    pattern: command('(?:sc|net1?)', String.raw`{1,4}(?:stop|delete)\s+${services}`),
  },
  { id: 'DEF-019', pattern: command('sc', String.raw`{1,4}config\s+${services}`) },
  {
    id: 'DEF-019',
    pattern: new RegExp(String.raw`\b(?:Stop|Set)-Service\s[^\n]{0,40}?${services}`, 'i'),
  },
  { id: 'DEF-020', pattern: /\bEnableSmartScreen\b|\bSmartScreenEnabled\b/i },
  {
    id: 'DEF-021',
    pattern:
      /\biptables\s+(?:-t\s+\w+\s+)?-F\b|\bufw\s+disable\b|\bsetenforce\s+0\b|\bsystemctl\s+(?:stop|disable)\s+(?:--now\s+)?(?:firewalld|ufw|nftables)\b/,
  },
  {
    id: 'DEF-022',
    pattern:
      /\bcertutil(?:\.exe)?["']?\s[^\n]{0,60}?-addstore\b|\bsecurity\s+add-trusted-cert\b|\bImport-Certificate\s[^\n]{0,160}?\\Root\b/i,
  },
  {
    id: 'DEF-022',
    pattern: /\bkeytool(?:\.exe)?["']?\s[^\n]{0,60}?-import(?:cert)?\b/i,
    ...medium,
  },
  {
    id: 'DEF-023',
    pattern:
      /\bAutoConfigURL\b|\bInternet Settings\b[^\n]{0,60}?\bProxy(?:Server|Enable)\b|\bnetsh\s+winhttp\s+set\s+proxy\b/i,
  },
  // the real ones are in System32
  {
    id: 'DEF-024',
    pattern: new RegExp(
      String.raw`(?:\bAppData\b|%(?:local)?appdata%|%te?mp%|\bProgramData\b)[^\n]{0,120}?[\\/]${windowsPrograms}|\bAppData[\\/]+(?:(?:Local|Roaming)[\\/]+)?Oracle\b`,
      'i',
    ),
  },
  {
    id: 'DEF-025',
    pattern:
      /\bsc(?:\.exe)?["']?\s+create\s[^\n]{0,200}?\btype=\s{0,4}kernel\b|\bpnputil(?:\.exe)?["']?\s+(?:\/add-driver|-i\s+-a)\b/i,
  },
  {
    id: 'DEF-026',
    pattern: /\bbcdedit(?:\.exe)?["']?\s[^\n]{0,60}?\bsafeboot\b|\bControl[\\/]+SafeBoot\b/i,
  },
  // 12 or more signs, and not all the same like in a bar
  { id: 'OBF-010', pattern: /(?=[\u2801-\u28ff]{12})(?<sign>[\u2801-\u28ff])(?!\k<sign>{11})/ },
  { id: 'OBF-009', pattern: /\bALLATORIxDEMO\b/ },
];

/** all of these in one class, as texts */
export const techniqueCombinations: readonly { id: TextRule['id']; patterns: readonly RegExp[] }[] =
  [
    // the lists of STRRAT, CrowControl and IRAHook
    {
      id: 'SPY-018',
      patterns: [
        /^\.?(?:o-)?key_?log(?:ger)?(?:_\w{1,8})?$/i,
        /^\.?(?:remote-(?:cmd|screen)|rev-proxy|hrdp-new|h-browser|rdp_(?:start|stop)|webcam_\w{1,8}|terminal_open|camlist)$/i,
      ],
    },
    {
      id: 'DEF-024',
      patterns: [/^(?:LOCAL)?APPDATA$/i, new RegExp(`^[\\\\/]?${windowsPrograms}$`, 'i')],
    },
  ];

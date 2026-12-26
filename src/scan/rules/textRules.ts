import type { Severity } from '../findings';
import type { RuleId } from './catalogue';
import { tokenNumber } from './gameNames';
import { techniqueCombinations, techniqueRules } from './techniqueRules';
import { windowsNames } from './windowsNames';

export interface TextRule {
  id: RuleId;
  pattern: RegExp;
  // if weaker than the rule itself
  severity?: Severity;
}

const medium = { severity: 'medium' } as const;

// also as escaped in a regex or JSON
const slash = String.raw`[\\/]+`;
const path = (...names: string[]) => new RegExp(names.join(slash), 'i');
// last part of a path, or the whole text
const file = (name: string) => new RegExp(String.raw`(?:^|[\\/])${name}$`);

/** The input is untrusted, so every pattern has to run in linear time. */
export const textRules: readonly TextRule[] = [
  {
    id: 'NET-003',
    // only zeros or ones: a placeholder
    pattern:
      /discord(?:app)?\.com\/api\/(?:v\d{1,2}\/)?webhooks\/(?!(?<digit>\d)\k<digit>+\/)\d{5,25}\/[\w-]{20,100}/i,
  },
  { id: 'NET-004', pattern: /api\.telegram\.org\/bot/i },
  {
    id: 'NET-005',
    pattern:
      /\b(?:pastebin\.com\/raw|hst\.sh\/raw|rentry\.(?:co|org)\/|hastebin\.com\/raw|paste\.ee\/[rd]\/|dpaste\.(?:com|org)\/)/i,
  },
  { id: 'NET-005', pattern: /\bgist\.githubusercontent\.com\//i, severity: 'low' },
  { id: 'NET-005', pattern: /\braw\.githubusercontent\.com\//i, severity: 'info' },
  // Ethereum JSON-RPC, read what a contract has stored
  {
    id: 'NET-008',
    pattern: /\beth_(?:call|getStorageAt|getLogs|getTransaction(?:ByHash|Receipt))\b/,
  },
  // public nodes that SilentNet and WeedHack ask
  {
    id: 'NET-008',
    pattern:
      /\b(?:eth\.llamarpc\.com|(?:ethereum|polygon-bor)-rpc\.publicnode\.com|(?:eth|polygon)\.drpc\.org|1rpc\.io\/(?:eth|matic)|rpc\.eth\.gateway\.fm|eth\.rpc\.blxrbdn\.com|api\.zan\.top\/polygon-mainnet)\b/i,
  },
  // RFC 8484, and the JSON version of Google and Cloudflare
  {
    id: 'NET-012',
    pattern: /\/dns-query\b|\bapplication\/dns-(?:message|json)\b|\bdns\.google\/resolve\b/i,
  },
  {
    id: 'NET-009',
    pattern:
      /\b(?:cdn\.discordapp\.com\/attachments|(?:www\.|download\d*\.)?mediafire\.com\/|pixeldrain\.com\/|(?:store\d*\.)?gofile\.io\/|files\.catbox\.moe\/|transfer\.sh\/|dropbox\.com\/s(?:cl)?\/|[\w-]{1,63}\.(?:ngrok(?:-free)?\.(?:io|app|dev)|trycloudflare\.com|pages\.dev)\b)/i,
  },

  {
    id: 'NET-015',
    pattern:
      /\bgofile\.io\/(?:contents\/)?uploadfile\b|\bcatbox\.moe\/(?:user\/api\.php|resources\/internals\/api\.php)|\bhttps?:\/\/0x0\.st\b/i,
  },
  {
    id: 'NET-013',
    pattern:
      /\b(?:webhook\.site|(?:[\w-]{1,63}\.)?(?:m\.pipedream\.net|requestbin\.(?:com|net)|beeceptor\.com|interact\.sh|oast\.(?:pro|live|site|online|fun|me)|burpcollaborator\.net|oastify\.com))\b/i,
  },
  {
    id: 'NET-007',
    pattern:
      /\b(?:checkip\.amazonaws\.com|ip-api\.com|api(?:64|6)?\.ipify\.org|ipinfo\.io|icanhazip\.com|ipapi\.co|ipwho\.is|ifconfig\.me|api\.ip\.sb|ident\.me|myexternalip\.com|wtfismyip\.com)\b/i,
  },

  { id: 'EXEC-002', pattern: /^(?:[^"]{0,300}[\\/])?(?:powershell|pwsh|cmd)(?:\.exe)?$/i },
  { id: 'EXEC-002', pattern: /\b(?:powershell|pwsh)(?:\.exe)?["']?\s+-/i },
  { id: 'EXEC-002', pattern: /(?:^|[\\/ "'])cmd(?:\.exe)?["']?\s+\/c\b/i },
  { id: 'EXEC-002', pattern: /(?:^|[\\/ ])(?:ba|z|da)?sh\s+-c\b/ },
  { id: 'EXEC-002', pattern: /^\/bin\/(?:ba|z|da)?sh$/ },
  { id: 'EXEC-002', pattern: /\bosascript\b/ },
  { id: 'EXEC-002', pattern: /\b(?:wscript|cscript|mshta|regsvr32|cmstp)(?:\.exe)?\b/i, ...medium },
  {
    id: 'EXEC-002',
    pattern: /\s-(?:EncodedCommand|enc)\s|-w(?:indowstyle)?\s+hidden\b/i,
    ...medium,
  },
  { id: 'EXEC-002', pattern: /-(?:ExecutionPolicy|ep)\s+bypass\b|-Verb\s+runAs\b/i, ...medium },
  {
    id: 'EXEC-002',
    // PowerShell ignores case, but `.downloadFile(` is a common Java method name too
    pattern: /\bInvoke-(?:Expression|WebRequest)\b|\bNet\.WebClient\)\.Download/i,
    ...medium,
  },
  // downloaded text goes straight into an interpreter
  {
    id: 'EXEC-004',
    pattern:
      /\b(?:irm|iwr|Invoke-RestMethod|Invoke-WebRequest|curl|wget)\b[^|\n]{0,300}\|\s*(?:iex|Invoke-Expression|(?:ba|z)?sh)\b/i,
  },
  {
    id: 'EXEC-004',
    pattern:
      /\b(?:iex|Invoke-Expression)\b[\s(]{1,8}(?:(?:irm|iwr|Invoke-RestMethod|Invoke-WebRequest)\b|[^\n]{0,200}\.DownloadString\b)/i,
  },
  // Minecraft opens links with "rundll32 url.dll,FileProtocolHandler"
  { id: 'EXEC-002', pattern: /\brundll32(?:\.exe)?["']?\s+(?!url\.dll)\S/i, ...medium },

  // launchers pass the token with this option
  { id: 'CRED-001', pattern: /^--accessToken$/ },
  { id: 'CRED-001', pattern: tokenNumber },
  { id: 'CRED-002', pattern: /\blauncher_accounts(?:_microsoft_store)?\.json/i },
  { id: 'CRED-002', pattern: /\blauncher_msa_credentials(?:_microsoft_store)?\.bin/i },
  { id: 'CRED-002', pattern: /\bmicrosoft_accounts\.json/i },
  {
    id: 'CRED-002',
    pattern: path(
      String.raw`(?:\.lunarclient|\.feather|feather|LabyMod|PrismLauncher|PolyMC|MultiMC|\.technic)`,
      String.raw`(?:[\w .-]{1,40}[\\/]+){0,4}accounts\.json`,
    ),
  },
  { id: 'CRED-003', pattern: path('discord(?:canary|ptb|development)?', 'Local Storage') },
  { id: 'CRED-003', pattern: path('Local Storage', 'leveldb') },
  // Prefix of Discord's encrypted token. A token pattern alone is no sign, plugins use one to
  // remove tokens from their reports.
  { id: 'CRED-003', pattern: /\bdQw4w9WgXcQ:/ },
  { id: 'CRED-003', pattern: /\/users\/@me\/billing\/payment-sources\b/ },
  { id: 'CRED-003', pattern: /\/users\/@me\/mfa\// },
  { id: 'CRED-004', pattern: path('User Data', String.raw`(?:Default|Profile|Local State)`) },
  { id: 'CRED-004', pattern: file('Login Data') },
  { id: 'CRED-004', pattern: file(String.raw`(?:key[34]\.db|logins\.json|cookies\.sqlite)`) },
  { id: 'CRED-005', pattern: file(String.raw`(?:wallet\.dat|exodus\.wallet)`) },
  { id: 'CRED-005', pattern: path('Ethereum', 'keystore') },
  { id: 'CRED-005', pattern: path('Electrum', 'wallets') },
  { id: 'CRED-005', pattern: path('(?:atomic|Exodus)', '(?:Local Storage|exodus)') },
  // MetaMask's id in the Chrome Web Store
  { id: 'CRED-005', pattern: /nkbihfbeogaeaoehlefnkodbefgpgknn/ },
  // where Chromium keeps the data of all extensions, and Trust Wallet
  { id: 'CRED-005', pattern: /\bLocal Extension Settings\b|egjidjbpglichdcondbcbdnbeeppgdph/ },
  { id: 'CRED-005', pattern: /\bcom\.liberty\.jaxx\b/ },
  // Phantom, Coinbase, TronLink and Binance wallet in the Chrome Web Store
  {
    id: 'CRED-005',
    pattern:
      /bfnaelmomeimhlpmgjnjophhpkkoljpa|hnfanknocfeofbddgcijnmhnfnkdnaad|ibnejdfjmmkpcnlpebklmnkoeoihofec|fhbohimaelbohpjbbldcngcnapndodjp/,
  },
  // the sign-in cookie of Roblox
  { id: 'CRED-006', pattern: /\.ROBLOSECURITY\b/ },
  { id: 'CRED-006', pattern: path('Telegram Desktop', 'tdata') },
  { id: 'CRED-006', pattern: /\bloginusers\.vdf\b/i },
  { id: 'CRED-006', pattern: path('FileZilla', String.raw`(?:recentservers|sitemanager)\.xml`) },

  { id: 'CRED-009', pattern: /\b(?:Network\.getAllCookies|Storage\.getCookies)\b/ },
  { id: 'CRED-009', pattern: /--remote-debugging-(?:port|pipe)\b/, ...medium },
  {
    id: 'EXEC-005',
    pattern:
      /\btaskkill(?:\.exe)?\b[^\n]{0,100}\b(?:chrome|msedge|firefox|brave|opera|discord(?:canary|ptb)?)\.exe\b/i,
  },
  {
    id: 'DEF-006',
    pattern: /\b(?:ping|timeout)\b[^\n]{0,80}?&{1,2}\s*(?:del|erase|rmdir)\s/i,
  },
  {
    id: 'DEF-007',
    pattern:
      /\bvssadmin(?:\.exe)?\s+delete\s+shadows\b|\bwbadmin(?:\.exe)?\s+delete\b|\bshadowcopy\s+delete\b|\brecoveryenabled\s+no\b/i,
  },
  { id: 'DEF-008', pattern: /\bwevtutil(?:\.exe)?\s+(?:cl|clear-log)\b|\bClear-EventLog\b/i },
  {
    id: 'CRED-010',
    pattern: /\bnetsh(?:\.exe)?\s+wlan\s+show\s+profiles?\b[^\n]{0,120}\bkey\s*=\s*clear\b/i,
  },
  {
    id: 'CRED-012',
    pattern: path('(?:NordVPN|ProtonVPN)', String.raw`[^\n]{0,80}?user\.config\b`),
  },
  // asking a browser database for what it has saved
  {
    id: 'CRED-004',
    pattern:
      /\b(?:password_value|card_number_encrypted|encrypted_value)\b[^\n]{0,120}?\bFROM\b|\bFROM\s+(?:moz_cookies|moz_logins|local_stored_cvc)\b/i,
  },
  { id: 'CRED-006', pattern: path('obs-studio', String.raw`[^\n]{0,80}?service\.json\b`) },
  { id: 'CRED-006', pattern: path('Thunderbird', 'Profiles') },
  // Foxmail and Outlook
  { id: 'CRED-006', pattern: /\bAccount\.rec0\b|^(?:IMAP|POP3|SMTP|HTTP) Password$/ },
  { id: 'EXEC-008', pattern: /\b(?:CreateRemoteThread|WriteProcessMemory)\b/, ...medium },
  { id: 'SPY-008', pattern: /\b(?:remcmdstub\.exe|PCICL32\.dll|client32\.ini|NSM\.lic)\b/i },
  { id: 'CRED-012', pattern: path('OpenVPN Connect', 'profiles') },
  { id: 'CRED-012', pattern: /\bmullvad(?:\.exe)?["']?\s+account\s+get\b/i },
  {
    id: 'EXEC-007',
    pattern: /^(?:-noverify|-Xverify:none|-XX:-BytecodeVerification(?:Remote|Local))$/,
  },
  { id: 'PERSIST-009', pattern: path('Microsoft', 'Windows', String.raw`javaw?\.exe\b`) },
  { id: 'CRED-011', pattern: path('\\.ssh', 'id_(?:rsa|ed25519|ecdsa)\\b') },
  {
    id: 'PERSIST-007',
    pattern:
      /\bnet1?(?:\.exe)?\s+(?:user|localgroup)\s[^\n]{0,120}\s\/add\b|\bfDenyTSConnections\b/i,
  },
  { id: 'PERSIST-007', pattern: /\bRDPW(?:rap|Inst)\b/i },
  {
    id: 'PERSIST-007',
    pattern: /\buseradd\s+-|\busermod\s+-aG\s+(?:sudo|wheel)\b|\/etc\/sudoers\b/,
  },
  { id: 'PERSIST-008', pattern: path('\\.ssh', 'authorized_keys\\b') },
  { id: 'EXEC-006', pattern: /\bshutdown(?:\.exe)?\s+(?:\/[srp]\b|-[hr]\s+(?:now\b|\+?\d))/i },
  // the second key of Chromium, see Myth Stealer
  { id: 'CRED-015', pattern: /\bapp_bound_encrypted_key\b|\bGoogle Chromekey1\b/i },
  { id: 'CRED-016', pattern: /\bTokenBroker[\\/]+(?:Cache|Accounts)\b|\.tbres\b/i },
  { id: 'CRED-017', pattern: /\b(?:exodus|atomic)\b[^\n]{0,80}?\bapp\.asar\b/i },
  // what Firefox decrypts its saved logins with
  { id: 'CRED-004', pattern: /^PK11SDR_Decrypt$/ },
  { id: 'SPY-010', pattern: /^(?:CreateDesktop(?:Ex)?[AW]?$|HVNC_[A-Z]{2,})/ },
  { id: 'PERSIST-011', pattern: /\bExplorer[\\/]+StartupApproved\b/i },
  // ENS: the registry, and text(bytes32,string)
  { id: 'NET-016', pattern: /\b0x00000000000C2E074eC69A0dFb2997BA6C7d2e1e\b|^0x59d1d43c/i },
  { id: 'DEF-011', pattern: /^-?(?:-Xdebug|-?agentlib:jdwp|-?Xrunjdwp)\b|^-?Xdebug$|^jdwp$/i },
  { id: 'CRED-008', pattern: /\bCryptUnprotectData\b|\bProtectedData\]?::Unprotect\b/ },
  { id: 'SPY-003', pattern: /^(?:SetWindowsHookEx[AW]?|GetAsyncKeyState)$/ },

  { id: 'SPY-004', pattern: /(?:^|[\\/ "'])tasklist(?:\.exe)?(?:$|[ "'])/i },
  { id: 'SPY-004', pattern: /\bwmic(?:\.exe)?\s+process\b|^ps\s+(?:-?aux?|-ef|-e)\b/i },
  {
    id: 'DEF-002',
    pattern:
      /\b(?:Wireshark|HTTPDebugger(?:UI|Svc)|tcpview|VBox(?:Service|Tray)|vmtoolsd|vmu?srvc|prl_(?:cc|tools)|SharedIntApp)\.exe\b/i,
  },
  // the same without the ending, compared with a list of processes
  {
    id: 'DEF-002',
    pattern:
      /^(?:vmware(?:tray|user)|vgauthservice|vmacthlp|vmtoolsd|vmu?srvc|vbox(?:service|tray)|xenservice|prl_(?:cc|tools)|qemu-ga)(?:\.exe)?$/i,
  },
  // Windows Sandbox user
  { id: 'DEF-002', pattern: /\bWDAGUtilityAccount\b/i },

  {
    id: 'PERSIST-001',
    pattern: path('Software', 'Microsoft', 'Windows', 'CurrentVersion', String.raw`Run(?:Once)?\b`),
  },
  { id: 'PERSIST-001', pattern: /\bschtasks(?:\.exe)?\b|\b(?:Register|New)-ScheduledTask\b/i },
  { id: 'PERSIST-001', pattern: /\bsc(?:\.exe)?\s+create\s[^\n]{0,200}\bbinPath\s*=/i },
  { id: 'PERSIST-002', pattern: path('Start Menu', 'Programs', 'Startup') },
  { id: 'PERSIST-002', pattern: /\bshell:(?:common )?startup\b/i },
  { id: 'PERSIST-003', pattern: /\/etc\/systemd\/system\b|\.config\/systemd\/user\b/ },
  // systemd unit, also if its path was built from parts
  { id: 'PERSIST-003', pattern: /\bExecStart\s*=\S/ },
  { id: 'PERSIST-003', pattern: /\bsystemctl\s+(?:--user\s+)?enable\b/ },
  { id: 'PERSIST-003', pattern: /\/etc\/cron(?:tab\b|\.\w)|\bcrontab\s+-|^crontab$/ },
  {
    id: 'PERSIST-003',
    pattern:
      /\.config\/autostart\b|(?:^|\/)\.(?:bashrc|bash_profile|zshrc|zprofile)$|\/etc\/profile\.d\b/,
  },
  // the places that PERSIST-001 to PERSIST-004 leave out
  {
    id: 'PERSIST-010',
    pattern:
      /\bCurrentVersion[\\/]+Winlogon\b|\b__EventFilter\b|\bCommandLineEventConsumer\b|\/etc\/ld\.so\.preload\b|\/etc\/rc\.local\b/i,
  },
  // /System belongs to macOS and is read-only, libraries list the services there
  {
    id: 'PERSIST-004',
    pattern: /(?<!\/System\/)\bLibrary\/Launch(?:Agents|Daemons)\b|\blaunchctl\b/,
  },
  // runs its own code when Discord starts
  { id: 'PERSIST-005', pattern: /\bdiscord_desktop_core\b|\bwebpackChunkdiscord_app\b/ },
  {
    id: 'DEF-001',
    pattern:
      /\bWindows Defender[\\/]+Exclusions\b|\s-Exclusion(?:Path|Process|Extension)\b|\bDisable(?:RealtimeMonitoring|AntiSpyware)\b|\bnetsh\s+firewall\b/i,
  },
  // not dos:hidden, ordinary mods use that for a folder of their own
  { id: 'DEF-003', pattern: /\battrib(?:\.exe)?\s+(?:[+-][rsahi]\s+){0,4}\+h\b/i },
  // UAC bypass: read by elevated Windows programs
  {
    id: 'DEF-004',
    pattern:
      /\bms-settings[\\/]+shell[\\/]+open\b|\b(?:fodhelper|computerdefaults|sdclt)(?:\.exe)?\b|\bcmstp(?:\.exe)?["']?\s[^\n]{0,200}\/au\b/i,
  },
  { id: 'DEF-004', pattern: /\b(?:EnableLUA|ConsentPromptBehaviorAdmin)\b/i },
  {
    id: 'MINE-001',
    pattern:
      /\bstratum\+(?:tcp|ssl|tls)\b|\bxmrig\b|\b(?:supportxmr|minexmr|moneroocean|nanopool|2miners|hashvault|unmineable)\.(?:com|org|stream|pro)\b/i,
  },
  {
    id: 'DEF-009',
    pattern:
      /\bImage File Execution Options\b|\bDisable(?:TaskMgr|RegistryTools|CMD|Shutdown)\b|\btaskkill(?:\.exe)?\b[^\n]{0,100}\b(?:taskmgr|regedit|procexp(?:64)?|procmon|processhacker|MsMpEng)(?:\.exe)?\b/i,
  },
  { id: 'DEF-010', pattern: /\bSecurityCenter2?\b|\b(?:AntiVirus|Firewall|AntiSpyware)Product\b/i },
  {
    id: 'EXEC-009',
    pattern:
      /\bcertutil(?:\.exe)?["']?\s[^\n]{0,80}?-(?:urlcache|verifyctl|decode(?:hex)?)\b|\bbitsadmin(?:\.exe)?["']?\s[^\n]{0,80}?\/(?:transfer|addfile|setnotifycmdline)\b/i,
  },
  // the whole disk or home folder, not a folder of its own
  {
    id: 'EXEC-010',
    pattern:
      /\b(?:rd|rmdir|del|erase)\s(?:\/[a-z]\s+){1,5}["']?(?:c:|%systemdrive%|%userprofile%|%systemroot%)\\?(?:\*(?:\.\*)?)?["']?(?=$|\s*[&|"'])|\bformat\s+c:|\brm\s+-(?:rf|fr)\s+(?:--no-preserve-root\s+)?(?:\/|~|\$HOME)\/?\*?(?=$|\s*[;&|"'])|\btaskkill(?:\.exe)?\b[^\n]{0,60}\b(?:csrss|winlogon|svchost|lsass)\.exe\b/i,
  },
  // switches off script scanning, or removes what Defender knows
  {
    id: 'DEF-001',
    pattern: /\bamsiInitFailed\b|\bMpCmdRun(?:\.exe)?["']?\s+-RemoveDefinitions\b/i,
  },
  { id: 'DEF-001', pattern: /\b(?:Add|Set)-MpPreference\b|\bnetsh\s+advfirewall\b/i },
  ...techniqueRules,
  // looked up by name, e.g. with Function.getFunction of JNA
  ...windowsNames.map(({ id, names, severity }) => ({
    id,
    pattern: new RegExp(`^(?:${names.join('|')})[AW]?$`),
    ...(severity && { severity }),
  })),
];

/** paths are often built from parts, so all of these in one class */
export const textCombinations: readonly { id: RuleId; patterns: readonly RegExp[] }[] = [
  // reflection, see gameNames.ts
  {
    id: 'CRED-001',
    patterns: [
      /^net[./]minecraft[./](?:class_3[12]0|util[./]Session|client[./](?:Minecraft(?:Client)?|User|(?:session|util)[./]Session))$/,
      /^(?:getAccessToken|accessToken|getSessionId)$/,
    ],
  },
  {
    id: 'CRED-002',
    patterns: [
      /^accounts\.json$/i,
      /^(?:\.lunarclient|\.?feather|LabyMod|PrismLauncher|PolyMC|MultiMC|\.technic)$/i,
    ],
  },
  { id: 'CRED-003', patterns: [/^Local Storage$/, /^leveldb$|^(?:discord\w*|lightcord)$/i] },
  { id: 'CRED-004', patterns: [/^User Data$/, /^(?:Local State|Cookies|Web Data|Default)$/] },
  { id: 'CRED-005', patterns: [/^Ethereum$/i, /^keystore$/] },
  { id: 'CRED-005', patterns: [/^Electrum$/i, /^wallets$/] },
  { id: 'CRED-006', patterns: [/^Telegram Desktop$/, /^tdata$/] },
  { id: 'PERSIST-002', patterns: [/^Start Menu$/, /^Startup$/] },
  // Prism Launcher and MultiMC, `javaArgs` is the vanilla launcher
  {
    id: 'PERSIST-006',
    patterns: [
      /(?:^|[\\/])(?:instance\.cfg|launcher_profiles\.json|prismlauncher\.cfg|multimc\.cfg)$/i,
      /-javaagent:|\b(?:PreLaunchCommand|WrapperCommand|PostExitCommand)\b/,
    ],
  },
  {
    id: 'CRED-002',
    patterns: [
      /^(?:ModrinthApp|com\.modrinth\.theseus|Badlion Client)$/,
      /^(?:app\.db|accounts\.json)$/,
    ],
  },
  // MicroStealer: borrows the rights of the process that checks sign-ins
  {
    id: 'CRED-013',
    patterns: [/^lsass(?:\.exe)?$/i, /^(?:RunAsPPL|SeDebugPrivilege|ImpersonateLoggedOnUser)$/],
  },
  // file names a stealer goes through
  {
    id: 'CRED-014',
    patterns: [
      /^(?:seed(?:[ _-]?phrase)?|mnemonic|private[ _-]?key|recovery[ _-]?phrase)$/i,
      /^(?:2fa|(?:backup|recovery)(?:[ _-]?codes?)?)$/i,
      /^passwords?$/i,
      /^(?:wallets?|crypto|metamask)$/i,
    ],
  },
  { id: 'DEF-003', patterns: [/^attrib(?:\.exe)?$/i, /^\+h$/i] },
  { id: 'EXEC-002', patterns: [/^(?:\/bin\/)?(?:ba|z|da)?sh$/, /^-c$/] },
  { id: 'EXEC-002', patterns: [/^rundll32(?:\.exe)?$/i, /^(?!url\.dll)[^,]{1,300}\.dll,/i] },
  ...techniqueCombinations,
];

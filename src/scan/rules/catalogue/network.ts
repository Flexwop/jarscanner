import type { Indicator } from '../indicator';
import { attack, fractureiser, javadoc, silentnet, stargazers, weedhack, irahook } from './sources';

export const networkIndicators = [
  {
    id: 'NET-001',
    severity: 'info',
    title: 'Makes network connections',
    looksFor:
      'Calls that open a connection: URL.openConnection and openStream, HttpClient.send, Socket, DatagramSocket, SocketChannel.open.',
    why: 'On its own it means little. But stolen data has to leave the computer somehow, and downloaded code has to come from somewhere.',
    legitimateUses: 'Update checks, usage statistics, voice chat, web maps, skins, translations.',
    evidence: ['call'],
    sources: [javadoc('java.base/java/net/URL'), javadoc('java.net.http/java/net/http/HttpClient')],
  },
  {
    id: 'NET-002',
    severity: 'info',
    title: 'Waits for connections from others',
    looksFor: 'Calls that create a ServerSocket, a ServerSocketChannel or an HttpServer.',
    why: 'Other programs, and depending on the network other computers, can connect to it. An early part of fractureiser opened a port to find copies of itself.',
    legitimateUses:
      'Web maps, voice chat, remote consoles, finding a free port, and signing in through the browser.',
    evidence: ['call'],
    sources: [javadoc('java.base/java/net/ServerSocket'), fractureiser],
  },
  {
    id: 'NET-003',
    severity: 'high',
    title: 'Contains a Discord webhook address',
    looksFor:
      'A complete webhook address with its number and token, also when it is hidden. In a file that is only a server plugin it counts as Medium.',
    why: 'Whoever has the address can post to one Discord channel without an account. Attacks use it as a free drop for stolen data.',
    legitimateUses:
      'Plugins that report to a Discord channel, but they normally let you enter your own address. A fixed one always reports to the author.',
    evidence: ['text'],
    sources: [
      stargazers,
      {
        title: 'Discord: webhook documentation',
        url: 'https://docs.discord.com/developers/resources/webhook',
      },
    ],
  },
  {
    id: 'NET-004',
    severity: 'medium',
    title: 'Uses the Telegram bot interface',
    looksFor: 'The address api.telegram.org/bot, also when it is hidden.',
    why: 'Like a Discord webhook, a Telegram bot can receive stolen data without a server of its own.',
    legitimateUses: 'Plugins that connect the chat of a server with Telegram.',
    evidence: ['text'],
    sources: [
      { title: 'Telegram: Bot API', url: 'https://core.telegram.org/bots/api' },
      attack('T1567', 'Exfiltration Over Web Service'),
    ],
  },
  {
    id: 'NET-005',
    severity: 'medium',
    title: 'Reads from a paste site',
    looksFor:
      'Addresses of raw pages on Pastebin, Rentry, Hastebin, hst.sh, Paste.ee or dpaste. GitHub Gist counts as Low, files in a GitHub repository (raw.githubusercontent.com) as Info.',
    why: 'The text behind such an address can be changed at any time. Attacks keep the current address of their server or the next download there.',
    legitimateUses:
      'Update checks and lists of supporters on GitHub, and mods in which players load their own texts or models from a paste site.',
    evidence: ['text'],
    sources: [stargazers, attack('T1102.001', 'Dead Drop Resolver')],
  },
  {
    id: 'NET-006',
    severity: 'medium',
    title: 'Contains a fixed public IP address',
    looksFor:
      'An http, https, ws or ftp address with a public IP address instead of a name. An IP address alone counts in a class that uses java.net or when it is hidden. Private addresses, public name servers and texts that look like versions are left out.',
    why: 'Ordinary services have a name. A bare address is typical of a server that was rented for a short time.',
    legitimateUses:
      'Small services without a domain. Several mods that show capes load them from a server they only know by its address.',
    evidence: ['text'],
    sources: [
      fractureiser,
      stargazers,
      {
        title: 'IANA: special-purpose IPv4 addresses',
        url: 'https://www.iana.org/assignments/iana-ipv4-special-registry/iana-ipv4-special-registry.xhtml',
      },
    ],
  },
  {
    id: 'NET-007',
    severity: 'low',
    title: 'Asks a service for your public IP address',
    looksFor:
      'Addresses of services that do nothing else: checkip.amazonaws.com, ip-api.com, ipify, ipinfo.io, ipapi.co, ipwho.is, icanhazip.com, ifconfig.me and similar ones.',
    why: 'Your address says roughly where you are. The attack described by Check Point sent it along with the stolen data.',
    legitimateUses:
      'Plugins that show the country of players or the address of the server, and licence checks of paid plugins.',
    evidence: ['text'],
    sources: [stargazers, attack('T1016', 'System Network Configuration Discovery')],
  },
  {
    id: 'NET-008',
    severity: 'medium',
    title: 'Reads from a blockchain',
    looksFor:
      'eth_call, eth_getStorageAt, eth_getLogs, eth_getTransactionByHash or eth_getTransactionReceipt, the reading methods of the interface of Ethereum, Polygon and similar networks, and the addresses of some public nodes, also when they are hidden.',
    why: 'Anyone can store a text in a contract and change it later, and nobody can take it down. SilentNet and WeedHack look up the current address of their server like this.',
    legitimateUses: 'Plugins that connect a server with a cryptocurrency or with tokens.',
    evidence: ['text'],
    sources: [
      silentnet,
      weedhack,
      {
        title: 'Google: EtherHiding on public blockchains (2025)',
        url: 'https://cloud.google.com/blog/topics/threat-intelligence/dprk-adopts-etherhiding',
      },
      {
        title: 'Ethereum: JSON-RPC API',
        url: 'https://ethereum.org/en/developers/docs/apis/json-rpc/',
      },
    ],
  },
  {
    id: 'NET-011',
    severity: 'low',
    title: 'Accepts every certificate',
    looksFor:
      'A class for checking certificates (X509TrustManager) whose method checkServerTrusted calls nothing and throws nothing.',
    why: 'An encrypted connection then says nothing about who is at the other end. Attacks do this so that their server works without a certificate that somebody has to issue.',
    legitimateUses:
      'Libraries that offer it as an option, and mods that talk to a device or server with a certificate of its own.',
    evidence: ['method'],
    sources: [silentnet, javadoc('java.base/javax/net/ssl/X509TrustManager')],
  },
  {
    id: 'NET-012',
    severity: 'low',
    title: 'Looks up addresses past the system',
    looksFor:
      'The path /dns-query, application/dns-message, application/dns-json or dns.google/resolve, also when hidden. This is DNS over HTTPS, done by the code itself.',
    why: 'Filters and logs of the computer or the router do not see which server is looked up.',
    legitimateUses: 'Network libraries that offer it as an option, and tools for server lists.',
    evidence: ['text'],
    sources: [
      silentnet,
      { title: 'RFC 8484: DNS Queries over HTTPS', url: 'https://www.rfc-editor.org/rfc/rfc8484' },
      attack('T1071.004', 'Application Layer Protocol: DNS'),
    ],
  },
  {
    id: 'NET-014',
    added: '2026-12-23',
    severity: 'medium',
    title: 'Hides its connection two ways at once',
    looksFor:
      'The same archive both accepts every certificate (NET-011) and looks up addresses past the system (NET-012).',
    why: 'Libraries offer each of these as an option. Together, in a mod or plugin, they hide where it connects and who answers. The SilentNet loader reached its server this way.',
    legitimateUses:
      'None known in a mod or plugin. Network libraries bring one or the other, not both.',
    evidence: ['method', 'text'],
    combines: ['NET-011', 'NET-012'],
    sources: [silentnet],
  },
  {
    id: 'NET-015',
    added: '2026-12-24',
    severity: 'medium',
    title: 'Uploads files to a free file host',
    looksFor: 'The upload addresses of Gofile, Catbox, Litterbox and 0x0.st.',
    why: 'Stealers pack what they collected and put it on such a host, then send only the link.',
    legitimateUses: 'Mods that let you share a screenshot or a log.',
    evidence: ['text'],
    sources: [attack('T1567', 'Exfiltration Over Web Service')],
  },
  {
    id: 'NET-013',
    added: '2026-12-23',
    severity: 'medium',
    title: 'Names a service that records what is sent to it',
    looksFor:
      'Addresses at webhook.site, Pipedream, RequestBin, Beeceptor, Burp Collaborator or interact.sh, also when hidden.',
    why: 'Developers use them to look at a request. Anyone gets such an address without an account, so it can receive stolen data like a webhook.',
    legitimateUses: 'An address from a test that was forgotten in the code.',
    evidence: ['text'],
    sources: [attack('T1567.004', 'Exfiltration Over Webhook')],
  },
  {
    id: 'NET-009',
    severity: 'low',
    title: 'Names a file hosting or tunnel service',
    looksFor:
      'Addresses of files on the Discord CDN, MediaFire, Pixeldrain, Gofile, Catbox, transfer.sh or Dropbox, and names under ngrok, trycloudflare.com or pages.dev.',
    why: 'Files there can be uploaded without an identity and replaced or removed quickly.',
    legitimateUses: 'Links to pictures or resource packs, and small websites hosted on pages.dev.',
    evidence: ['text'],
    sources: [weedhack, fractureiser],
  },
  {
    id: 'NET-016',
    added: '2026-12-26',
    severity: 'medium',
    title: 'Finds its server through an Ethereum name',
    looksFor: 'The registry of the Ethereum Name Service, or its question for a text record.',
    why: 'The address of the server can be changed there at any time and nobody can take it down. IRAHook looks its server up this way.',
    legitimateUses: 'Programs that work with Ethereum names.',
    evidence: ['text'],
    sources: [irahook],
  },
] as const satisfies readonly Indicator[];

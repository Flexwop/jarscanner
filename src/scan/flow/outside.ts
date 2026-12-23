import type { Call } from './methodFlow';
import { connection, noLabels, type Labels, type LabelTable } from './labels';

/** What methods outside the jar do with a value. Goes by names only, so it's a guess at best. */
export interface Effect {
  result: Labels;
  object: Labels;
  sent: Labels;
  started: Labels;
  // went somewhere we can't follow
  isLost: boolean;
}

// also when shaded into another package
const library =
  /(?:^|\/)(?:okhttp3|okio|retrofit2|org\/apache\/(?:http|hc|commons|logging)|com\/google\/common|gson|com\/fasterxml|org\/json|org\/slf4j|org\/jsoup|io\/netty|kotlinx?|kong\/unirest|org\/java_websocket|io\/ktor|reactor)\//;
export const isLibrary = (owner: string) => library.test(owner);

// the game gets the token to sign in, that's fine
const game = /^(?:net\/minecraft|com\/mojang)\//;
const isSignIn = (name: string) => name === 'joinServer';

// returns a number or checksum, the text can't be recovered
const oneWay =
  /MessageDigest$|(?:^|\/)Mac$|\/Hash(?:ing|Function|Code|er)\b|DigestUtils$|\/Checksum$|\/CRC32$|java\/util\/UUID$/;

const opensConnection =
  /^(?:java\/net\/URL\.open(?:Connection|Stream)|java(?:x)?\/net\/(?:ssl\/)?(?:SSL)?SocketFactory\.createSocket|java\/net\/(?:Datagram)?Socket\.<init>|java\/nio\/channels\/(?:Socket|Datagram)Channel\.open)$/;
// writes go to the connection they were made from
const passesOn = /(?:OutputStream|Writer|Connection|Channel|Socket|PrintStream|Sink|WebSocket)$/;
// know the address they were created with
const hasTarget =
  /(?:URL|URI|HttpUrl|Uri|Request\w*|Builder|Connection|Stream|Writer|Socket|Channel|Address|Http\w+|Call|WebSocket\w*|Sink|Spec)$/;
const isText = /^java\/lang\/(?:String\w*|CharSequence|Object)$/;
// take an address as text
const aims =
  /^java\/net\/(?:URL|URI|Socket|InetSocketAddress)\.<init>$|\/HttpHost\.<init>$|^java\/net\/(?:URI\.create|InetAddress\.get(?:All)?ByName)$|\/Http(?:Post|Get|Put|Patch|Delete|Request|UriRequest)\w*\.<init>$|\/HttpUrl(?:\$Companion)?\.(?:parse|get)$|\/Jsoup\.connect$|\/URIBuilder\.<init>$|WebSocketClient\.<init>$|\.(?:url|uri|setUrl|setUri|setURI|baseUrl)$/;

// take a bare host name
const hosts = /^java\/net\/(?:Socket|InetSocketAddress|InetAddress)\.|\/HttpHost\./;

const sends =
  /^(?:send|sendAsync|sendText|sendBinary|execute|executeAsync|enqueue|newCall|newWebSocket|openStream|openConnection|getContent|get|post|put|patch|request|exchange|connect|asString|asJson)$/;
const sender =
  /(?:^|\/)(?:java\/net\/URL|(?!\w*Http(?:Url|Headers|Response|Entity)$)\w*Http\w*|Jsoup|Connection|Unirest|RestTemplate|Call|WebSocket)$/;

const starts = /^java\/lang\/(?:ProcessBuilder\.(?:<init>|command)|Runtime\.exec)$/;

// open or call something that was only named before
const reads =
  /^(?:read\w*|lines|invoke|invokeExact|newBufferedReader|newInputStream|newByteChannel|copy|open|parse|loadFactory|load)$/;
// `field.get(object)`, `options.get("--accessToken")`
const holdsNamed = /(?:Map|Properties|reflect\/Field)$/;
const reader = /(?:FileInputStream|FileReader|RandomAccessFile|Scanner|FileChannel)$/;

// write an object with all its fields
const writesObjects =
  /^(?:toJson\w*|writeValue\w*|writeObject|serialize|valueOf|toString|format|append|encode\w*|makeConcat\w*)$/;

// keep what they're given
const keeps =
  /^(?:<init>|set|put|add|append|write|insert|offer|push|with|header|param|field|query|body|data|form|property|print|update|concat|POST|PUT|method|url|uri|part|text|value|name|compute|merge|replaceAll|transfer|accept|complete)/;
// shared by everyone, so nothing comes back out
const keepsNothing = /Log(?:ger|Manager)?$|Gson$|Mapper$|Client$|Executor\w*$|Encoder$|Pattern$/;

// nothing leaves through these except what's listed above
const understood =
  /^(?:java\/lang\/|java\/util\/|java\/net\/UR[IL]$|java\/net\/URLEncoder|java\/net\/http\/|java\/security\/|java\/io\/(?:PrintStream|ByteArray\w+|String\w+)$)|Log(?:ger|Manager)?$|Gson$|\/Json\w+$|\/JSON\w+$|^kotlin\//;

const replaces = /^replace(?:All|First)?$/;

export function callOutside(call: Call, operands: readonly Labels[], table: LabelTable): Effect {
  const { owner, name, descriptor, isStatic } = call;
  const none = {
    result: noLabels,
    object: noLabels,
    sent: noLabels,
    started: noLabels,
    isLost: false,
  };
  if (game.test(owner) || isSignIn(name)) return none;
  const member = `${owner}.${name}`;
  const isConstructor = name === '<init>';
  let all = noLabels;
  for (const labels of operands) all |= labels;
  if (writesObjects.test(name)) all = table.written(all);
  const isRead =
    reads.test(name) ||
    (isConstructor && reader.test(owner)) ||
    (name.startsWith('get') && holdsNamed.test(owner));
  if (isRead) all = table.read(all);
  if (aims.test(member)) {
    for (const labels of isStatic ? operands : operands.slice(1)) {
      all |= table.aim(labels, hosts.test(member));
    }
  }
  if (opensConnection.test(member)) all |= connection;

  const secrets = all & table.secretMask;
  let sent = noLabels;
  if (secrets !== noLabels && (isSent(call, operands) || isRequest(call))) {
    sent = secrets | (all & (table.targetMask | connection)) | targetsOf(operands, table);
  }
  const started = starts.test(member) ? secrets : noLabels;
  // a server's answer isn't the secret, and a connection doesn't return what was sent
  const isOpen = (all & connection) !== noLabels;
  if (isOpen || sent !== noLabels) all = table.withoutSecrets(all);

  const object = isStatic ? noLabels : (operands[0] ?? noLabels);
  if (replaces.test(name) && isRedaction(operands, table)) all = object;
  const returned = descriptor.slice(descriptor.indexOf(')') + 1);
  return {
    result: oneWay.test(owner) ? noLabels : resultOf(all, returned, table),
    object:
      !isStatic && keeps.test(name) && !keepsNothing.test(owner) && !oneWay.test(owner)
        ? forType(all, owner, table)
        : noLabels,
    ...{ sent, started },
    isLost: secrets !== noLabels && sent === noLabels && !understood.test(owner),
  };
}

function isSent({ name }: Call, operands: readonly Labels[]): boolean {
  if (name === '<init>') return false;
  return operands.some((labels) => (labels & connection) !== noLabels);
}

function isRequest({ owner, name, descriptor }: Call): boolean {
  if (name === '<init>') return false;
  if (owner !== 'java/net/URL' && descriptor.includes('Ljava/net/URL;')) return true;
  return sends.test(name) && sender.test(owner);
}

function targetsOf(operands: readonly Labels[], table: LabelTable): Labels {
  let targets = noLabels;
  for (const labels of operands) targets |= labels & table.targetMask;
  return targets;
}

// `text.replace(token, "***")`
function isRedaction(operands: readonly Labels[], { secretMask }: LabelTable): boolean {
  const [, searched = noLabels] = operands;
  return (searched & secretMask) !== noLabels;
}

// numbers and booleans say nothing about a text, a single char does
function resultOf(labels: Labels, type: string, table: LabelTable): Labels {
  if (!/^[C[L]/.test(type)) return noLabels;
  return forType(labels, type.replace(/^\[*L?|;$/g, ''), table);
}

function forType(labels: Labels, type: string, table: LabelTable): Labels {
  const isPlain = isText.test(type) || !hasTarget.test(type);
  let known = isPlain ? table.asText(labels) : labels;
  if (!passesOn.test(type)) known &= ~connection;
  return known;
}

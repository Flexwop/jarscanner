// German for the explanation next to a result. The rest of the site is English.
import type { Severity } from '../../../scan/findings';
import type { RuleId } from '../../../scan/rules/catalogue';
import type { Entry } from '../entries';
import type { StepKey } from './steps';

const passwords = 'Zugangsdaten';

// a phrase continues "Der Code in dieser Datei kann", a text with a full stop stands alone,
// null says nothing to someone who does not know Java
const phrases: Record<RuleId, string | null> = {
  'CHAIN-001': `${passwords} auslesen und über das Internet verschicken`,
  'CHAIN-002': 'Code aus dem Internet laden und ausführen',
  'CHAIN-003': 'eine Datei aus dem Internet laden und als Programm starten',
  'CHAIN-004': 'nach Werkzeugen suchen, mit denen man Programme untersucht, etwa Wireshark',
  'CHAIN-005': 'ein Programm einrichten, das mit dem Computer startet',
  'CHAIN-006': 'einen Text benutzen, der in der Datei versteckt ist',
  'CHAIN-007':
    'von Anfang an als native Bibliothek laufen, in die diese Prüfung nicht schauen kann',
  'CHAIN-008': 'ein Skript herunterladen und ausführen',
  'CHAIN-009': 'jemanden im Netzwerk Befehle auf deinem Computer eingeben lassen',
  'EXEC-001': 'andere Programme starten',
  'EXEC-002': 'Systembefehle benutzen',
  'EXEC-003': 'Dateien oder Webseiten öffnen',
  'EXEC-004': 'ein Skript herunterladen und ausführen',
  'EXEC-005': 'deinen Browser oder Discord schließen',
  'EXEC-006': 'deinen Computer ausschalten oder neu starten',
  'EXEC-007': 'Java starten, ohne dessen Code prüfen zu lassen',
  'EXEC-008': 'Code in andere Programme einschleusen',
  'EXEC-009': 'mit einem Werkzeug von Windows Dateien herunterladen oder entpacken',
  'EXEC-010': 'eine ganze Festplatte löschen oder das System zum Absturz bringen',
  'EXEC-011': 'sich selbst noch einmal als eigenes Programm starten',
  'DEF-001': 'den Schutz von Windows verändern',
  'DEF-002': 'nach Werkzeugen suchen, mit denen man Programme untersucht, etwa Wireshark',
  'DEF-003': 'Dateien verstecken, sodass du sie in ihrem Ordner nicht siehst',
  'DEF-004': 'Administratorrechte bekommen, ohne dass Windows nachfragt',
  'DEF-006': 'sich selbst löschen, um Spuren zu verwischen',
  'DEF-007': 'die Sicherungen von Windows löschen',
  'DEF-008': 'die Protokolle von Windows leeren',
  'DEF-009': 'verhindern, dass der Task-Manager und andere Werkzeuge von Windows starten',
  'DEF-010': 'abfragen, welche Schutzprogramme du hast',
  'CRED-001': 'das Anmelde-Token des laufenden Spiels auslesen',
  'CRED-002': 'die Kontodateien von Minecraft-Launchern auslesen',
  'CRED-003': 'die Anmeldung der Discord-App auslesen',
  'CRED-004': 'im Browser gespeicherte Passwörter oder Cookies auslesen',
  'CRED-005': 'die Dateien von Krypto-Wallets auslesen',
  'CRED-006': 'die Kontodateien anderer Programme auslesen',
  'CRED-007': `${passwords} an ein anderes Programm übergeben, das er startet`,
  'CRED-008': 'Passwörter auslesen, die Windows und andere Programme verschlüsselt speichern',
  'CRED-009': 'die Cookies deines Browsers auslesen',
  'CRED-010': 'deine gespeicherten WLAN-Passwörter auslesen',
  'CRED-011': 'deine privaten SSH-Schlüssel auslesen',
  'CRED-012': 'deine VPN-Anmeldung auslesen',
  'CRED-013': 'sich die Rechte des Windows-Prozesses nehmen, der Anmeldungen prüft',
  'CRED-014': 'nach Dateien suchen, deren Name nach Passwort oder Wallet klingt',
  'LOAD-001': 'Code nachladen und ausführen',
  'LOAD-002': 'während des Laufens Klassen laden oder erzeugen',
  'LOAD-003': 'Code im Arbeitsspeicher entpacken und ausführen, ohne ihn als Datei zu speichern',
  'LOAD-004': 'einen Teil von Java benutzen, dessen Namen er versteckt',
  'LOAD-005': 'Code aus einer .jar-Datei ausführen, die er selbst geschrieben hat',
  'LOAD-006': 'aus den Pixeln eines Bildes Code machen',
  'LOAD-007': 'Code in ein anderes laufendes Java-Programm laden',
  'LOAD-008': 'ein Plugin herunterladen und auf dem Server starten',
  'LOAD-009': 'ein Skript herunterladen und ausführen',
  'DESER-001':
    'Der Code baut Java-Objekte aus dem, was ein Spieler oder Server schickt. Das können andere ausnutzen.',
  'REFL-001': 'eine Methode aufrufen, deren Namen er versteckt',
  'REFL-002': 'Methoden so aufrufen, dass nicht erkennbar ist, welche es sind',
  'NATIVE-001': 'native Bibliotheken laden',
  'NATIVE-002': 'mit nativem Code starten, in den diese Prüfung nicht schauen kann',
  'NATIVE-003': 'Die Datei enthält ein Windows-Programm.',
  'NATIVE-004': null,
  'NATIVE-005':
    'Ein Eintrag der Datei kann eine gepackte native Bibliothek sein, die versteckt, was sie ist.',
  'NATIVE-006':
    'Ein enthaltenes Windows-Programm kann Passwörter oder Schlüssel lesen oder Dateien laden.',
  'NATIVE-007':
    'Methoden der Datei wurden in nativen Code umgewandelt, in den diese Prüfung nicht schauen kann.',
  'OBF-001': null,
  'OBF-002': null,
  'OBF-003': null,
  'OBF-004': 'Daten mit einem Schlüssel entschlüsseln, der in der Datei liegt',
  'OBF-005': null,
  'OBF-006': null,
  'OBF-007':
    'etwas Ernstes in einer Methode tun, die vor Werkzeugen zum Lesen von Code versteckt ist',
  'OBF-008':
    'Die Datei hat eine Methode mit einem Namen, wie ihn der Angriff fractureiser vergeben hat.',
  'SCAN-003': null,
  'SCAN-004': null,
  'NET-001': 'sich mit dem Internet verbinden',
  'NET-002': 'auf Verbindungen von anderen Programmen oder Computern warten',
  'NET-003': 'über einen Webhook Nachrichten in einen festen Discord-Kanal schicken',
  'NET-004': 'Nachrichten über einen Telegram-Bot schicken',
  'NET-005': 'Texte oder Dateien von GitHub oder einer Paste-Seite lesen',
  'NET-006': 'einen Server benutzen, von dem nur die IP-Adresse bekannt ist',
  'NET-007': 'bei einem Webdienst nach deiner öffentlichen IP-Adresse fragen',
  'NET-008': 'Text aus einer Blockchain lesen, der jederzeit geändert werden kann',
  'NET-009': 'eine Datei von einem Filehoster benutzen',
  'NET-011': 'sich mit einem Server verbinden, ohne zu prüfen, wer er ist',
  'NET-012': 'Adressen so nachschlagen, dass Filter es nicht sehen',
  'NET-013': 'Daten an einen Dienst schicken, der aufzeichnet, was ankommt',
  'NET-014': 'verbergen, wohin er sich verbindet und wer antwortet',
  'NET-015': 'Dateien zu einem kostenlosen Filehoster hochladen',
  'SPY-001': 'die Zwischenablage lesen',
  'SPY-002': 'Bilder vom ganzen Bildschirm machen',
  'SPY-003': 'jede Taste mitlesen, die du drückst, auch außerhalb des Spiels',
  'SPY-004': 'die laufenden Programme auflisten',
  'SPY-005': 'die Adresse einer Krypto-Wallet austauschen, die du kopiert hast',
  'SPY-006': 'die Kamera benutzen',
  'SPY-007': 'für dich die Maus bewegen und tippen',
  'SPY-008': 'ein Programm einrichten, das deinen Computer fernsteuert',
  'SPY-009': 'über dein Mikrofon aufnehmen',
  'MINE-001': 'für jemand anderen Kryptowährung schürfen',
  'PERSIST-001': 'ein Programm einrichten, das mit dem Computer startet',
  'PERSIST-002': 'ein Programm einrichten, das mit dem Computer startet',
  'PERSIST-003': 'ein Programm einrichten, das mit dem Computer startet',
  'PERSIST-004': 'ein Programm einrichten, das mit dem Computer startet',
  'PERSIST-005': 'die Discord-App so verändern, dass sie beim Start anderen Code ausführt',
  'PERSIST-006': 'einen Launcher so verändern, dass er vor dem Spiel anderen Code ausführt',
  'PERSIST-007': 'ein Konto anlegen oder Remotedesktop öffnen',
  'PERSIST-008': 'ändern, wer sich per SSH anmelden darf',
  'PERSIST-009': 'sich als Teil von Windows ausgeben',
  'PERSIST-010': 'ein Programm einrichten, das mit dem Computer startet',
  'FILE-001': 'Die Datei enthält ein Skript, das Minecraft selbst nie ausführt.',
  'FILE-002': 'Ein Eintrag der Datei ist nicht das, was sein Name sagt.',
  'FILE-003': 'Die Datei hat Code unter einem Namen, der nicht nach Code aussieht.',
  'FILE-004': null,
  'FILE-005': 'Ein Bild in der Datei trägt andere Daten mit sich.',
  'FILE-006': 'Die Datei enthält einen privaten Schlüssel.',
  'ZIP-002': 'Die Datei zeigt verschiedenen Programmen verschiedene Inhalte.',
  'ZIP-003': 'Die Datei hat einen Eintrag doppelt.',
  'ZIP-004': 'Einige Einträge der Datei teilen sich dieselben Daten.',
  'ZIP-005': 'Die Datei hat Einträge, deren Pfad aus ihrem Ordner herausführt.',
  'ZIP-006': 'Die Datei hat Einträge, die Java selbst nicht öffnen kann.',
  'ZIP-007': 'Die Datei hat Ordner, die Windows nicht anlegen kann.',
  'ZIP-008': 'Die Datei hat einen Eintrag, der beim Entpacken riesig wird.',
  'SIG-001': null,
  'SIG-002': 'Die Datei wurde geändert, nachdem ihr Autor sie signiert hat.',
  'TIME-001': null,
  'FS-002': 'andere .jar-Dateien auf dem Computer verändern',
  'FS-003': 'sich in die Ordner anderer Launcher kopieren',
  'GAME-001': 'in deinem Namen oder im Namen des Servers Befehle schicken',
  'BACK-001': 'einen Spieler zum Operator machen, je nachdem was er schreibt oder wann er beitritt',
  'BACK-002':
    'Serverbefehle ausführen, wenn ein Spieler einen bestimmten Text in den Chat schreibt',
  'PACK-001': 'Das Modpack lädt Dateien von einer ungewöhnlichen Adresse.',
  'PACK-002': 'Das Modpack legt Dateien außerhalb des Spielordners ab.',
  'PACK-003': 'Das Modpack hat Einstellungen, die mit dem Spiel noch etwas anderes starten.',
  'META-001': null,
  'META-002': 'Eine Klasse, die die Datei als ihren Start nennt, fehlt.',
  'META-003': null,
  'META-007': 'auch per Doppelklick gestartet werden',
  'META-009': 'ins Internet gehen und etwas laden oder starten, benutzt dabei aber nie das Spiel',
  'META-010': 'Die Datei hat ein Paket mit einem irreführenden Namen.',
  'MAN-001': 'den Code anderer Klassen ändern, während sie laufen, auch den des Spiels',
  'MAN-002': null,
  'MAN-003': 'Die Datei lässt Java Klassen von außerhalb ihres Ordners laden.',
  'NAME-001': 'Der Name der Datei ist irreführend.',
  'IOC-001': 'Die Datei hat etwas mit Dateien gemeinsam, die Forscher gemeldet haben.',
  'IOC-002': 'Forscher haben genau diese Datei oder eine darin in einem Bericht genannt.',
};

const maxShown = 6;
const isSerious = (severity: Severity) => severity === 'high' || severity === 'medium';

export function germanSummary(entries: readonly Entry[]) {
  const serious = entries.filter(({ main }) => isSerious(main.severity));
  const shown = serious.length > 0 ? serious : entries;
  const all = [
    ...new Set(
      shown.flatMap(({ main: { id } }) =>
        Object.hasOwn(phrases, id) ? (phrases[id as RuleId] ?? []) : [],
      ),
    ),
  ];
  return {
    abilities: all.filter((text) => !text.endsWith('.')).slice(0, maxShown),
    facts: all.filter((text) => text.endsWith('.')).slice(0, maxShown),
    more: Math.max(0, all.length - maxShown),
    isOrdinary: serious.length === 0,
    hasMatch: entries.length > 0,
  };
}

const then =
  'ändere deine Passwörter von einem anderen Gerät aus, zuerst die deiner E-Mail und von Discord. Melde dich dann bei deinem Microsoft-Konto überall ab, weil Minecraft es benutzt, und lass einen vollständigen Virenscan auf diesem Computer laufen.';
const origin =
  'Es zählt, woher die Datei kommt. Hol sie von der offiziellen Seite des Projekts und vergleiche den SHA-256-Wert, falls der Autor einen veröffentlicht. Starte keine Datei, die dir jemand Unbekanntes geschickt hat.';
const ordinary = {
  lead: null,
  text: `Diese Funde allein sind kein Grund, die Datei zu meiden. Sie zeigen aber auch nicht, dass sie in Ordnung ist. ${origin}`,
};

export const germanAdvice: Record<
  Severity | 'none' | 'unread',
  { lead: string | null; text: string }
> = {
  high: {
    lead: 'Starte diese Datei nicht.',
    text: `Ein Fund ist kein Beweis, aber das Risiko lohnt sich nicht. Wenn du die Mod oder das Plugin willst, hol sie von der offiziellen Seite des Projekts. Falls du die Datei schon gestartet hast: ${then}`,
  },
  medium: {
    lead: 'Starte diese Datei nicht, bevor du weißt, warum sie das kann.',
    text: `Schau auf der offiziellen Seite des Projekts nach oder frag den Autor, und hol die Datei dort, falls diese woanders her ist. Falls du sie schon gestartet hast und keinen guten Grund findest: ${then}`,
  },
  low: ordinary,
  info: ordinary,
  none: { lead: 'Kein Treffer heißt nicht, dass die Datei in Ordnung ist.', text: origin },
  unread: {
    lead: 'Es wurde nichts geprüft, behandle die Datei also als unbekannt.',
    text: 'Hol sie noch einmal von der offiziellen Seite des Projekts und prüfe die neue Kopie.',
  },
};

export const germanSteps: Record<StepKey, string> = {
  offline:
    'Trenne diesen Computer vom Internet und mach die nächsten Schritte auf einem anderen Gerät, zum Beispiel am Handy.',
  microsoft:
    'Microsoft-Konto: Passwort ändern und „Überall abmelden“ benutzen. Minecraft meldet sich damit an, und ein gestohlenes Token gilt sonst weiter.',
  discord:
    'Discord: Passwort ändern, das beendet auch alte Anmeldungen. Autorisierte Apps und Zwei-Faktor-Einstellungen prüfen.',
  browser:
    'Im Browser gespeicherte Passwörter: jedes ändern, zuerst das der E-Mail. Wo eine Seite es anbietet, alle Sitzungen abmelden, denn kopierte Cookies funktionieren ohne Passwort.',
  cards:
    'Im Browser gespeicherte Karten: Abrechnungen prüfen und die Karte bei der Bank sperren lassen, wenn etwas nicht stimmt.',
  wallets:
    'Krypto-Wallets: auf einem anderen Gerät eine neue Wallet mit neuer Wiederherstellungsphrase anlegen und das Guthaben dorthin verschieben. Ein neues Passwort reicht nicht.',
  programs:
    'Steam, Telegram, Roblox, FTP- und Mailprogramme: Passwörter ändern und andere Sitzungen beenden. Bei OBS neue Stream-Keys erstellen.',
  wifi: 'WLAN: das Passwort deines Netzwerks ändern.',
  ssh: 'SSH: neue Schlüssel erzeugen und die alten sowie unbekannte von jedem Server entfernen.',
  vpn: 'VPN: das Passwort des VPN-Kontos ändern.',
  autostart:
    'Programme, die von selbst starten: Autostart, Dienste und geplante Aufgaben auf unbekannte Einträge prüfen. Discord deinstallieren und neu installieren.',
  launcher: 'Launcher: Java-Argumente entfernen, die du nicht selbst gesetzt hast.',
  accounts:
    'Windows: nach Konten suchen, die du nicht angelegt hast, und Remotedesktop ausschalten. Auf einem Linux-Server auch die Gruppe sudo prüfen.',
  tools:
    'Gesperrte Werkzeuge: Wenn der Task-Manager oder der Registrierungs-Editor nicht startet, ist die Sperre noch da. Lass sie von jemandem entfernen, der sich auskennt, oder setz Windows neu auf.',
  backup:
    'Dateien: Wenn welche fehlen, benutze diesen Datenträger nicht weiter und stell sie auf einem anderen Gerät aus einer Sicherung wieder her.',
  defender:
    'Windows-Sicherheit: Ausnahmen entfernen, die du nicht hinzugefügt hast, und den Schutz wieder einschalten.',
  jars: 'Andere Jars: solcher Code kann sie verändern. Lösche deine Mods und Plugins und lade sie neu von den offiziellen Seiten.',
  scan: 'Lass dann einen vollständigen Virenscan auf diesem Computer laufen. Wenn du weiter Anzeichen findest, ist eine Neuinstallation des Systems der sicherste Weg.',
};

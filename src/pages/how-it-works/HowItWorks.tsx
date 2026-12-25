import { defaultLimits as limits } from '../../scan/limits';
import { descriptorNames } from '../../scan/metadata/descriptor';
import { maxFiles } from '../scanner/many/maxFiles';
import { formatBytes, formatNumber } from '../scanner/numbers';
import { formatNames } from '../scanner/formatNames';
import { problemCodes } from '../scanner/problemTexts';
import { Link } from '../../router/Link';
import styles from './HowItWorks.module.css';

const limitRows: [name: string, value: string][] = [
  ['Size of the file', formatBytes(limits.fileBytes)],
  ['Size of the list of entries', formatBytes(limits.directoryBytes)],
  ['Entries, with those of jars inside the jar', formatNumber(limits.entries)],
  ['Unpacked data of the whole scan', formatBytes(limits.totalBytes)],
  ['Unpacked size of one entry', formatBytes(limits.entryBytes)],
  ['Unpacked size of one class file', formatBytes(limits.classBytes)],
  ['Size of one metadata file', formatBytes(limits.metadataBytes)],
  ['Part of a text file that is searched', formatBytes(limits.textBytes)],
  [
    'Unpacked size compared to packed size',
    `${formatNumber(limits.ratio)} times, from ${formatBytes(limits.ratioFromBytes)} on`,
  ],
  ['Levels of jars inside jars', String(limits.nestedDepth)],
  ['Jars inside the jar', formatNumber(limits.nestedArchives)],
  ['Steps for working out hidden texts', formatNumber(limits.foldSteps)],
  ['Methods whose calls are followed', formatNumber(limits.graphMethods)],
  ['Calls that are followed', formatNumber(limits.graphCalls)],
  ['Steps for following a sign-in', formatNumber(limits.flowSteps)],
  ['Classes read again for that, unpacked', formatBytes(limits.flowBytes)],
];

export default function HowItWorks() {
  return (
    <>
      <h2>Reading the file</h2>
      <p>
        A .jar is a ZIP archive. The page reads its list of entries, unpacks each entry in memory
        and parses the .class files as the{' '}
        <a href="https://docs.oracle.com/javase/specs/jvms/se26/html/jvms-4.html">
          Java Virtual Machine Specification
        </a>{' '}
        describes them. Jars inside the jar are read the same way. For damaged or odd archives, the
        page does what Java does, because Java is what loads the file later.
      </p>
      <p>
        This happens in a separate worker of your browser, without network access to other sites.
        The page never uploads the file and never executes anything from it.
      </p>

      <h2>Checking the code</h2>
      <p>
        The page goes through the instructions of every method and notes which Java methods they
        call and which texts they use. It also reads the text files in the jar and recognises
        programs and archives by their first bytes. The <Link href="/rules/">rules</Link> look at
        these notes.
      </p>
      <p>
        A single match says little. Many mods use the network, and some load classes. That is why
        the page also checks which matches belong together.
      </p>

      <h3 id="calls">Following the calls</h3>
      <p>
        The page works out which methods lead to which others, across all classes and jars inside
        the jar. It starts where a loader or server starts: at the classes named in the metadata, in
        the manifest and for the ServiceLoader, at Forge mods and event subscribers, at mixins and
        at plugins for other mods. This is used for two things:
      </p>
      <ul className={styles.list}>
        <li>
          A combined finding (CHAIN) needs one method that leads to all of its parts, for most of
          them in a few calls. “Show where” lists the calls. This also finds a mod that downloads in
          one class and starts the download in another.
        </li>
        <li>
          Code that nothing leads to counts one step less. This needs three things: every entry
          could be read, the file says what a loader, server or Java starts, and no class is loaded
          by a name that is put together while the mod runs. A service of a bundled library, such as
          a database driver, does not say how the file is started.
        </li>
      </ul>
      <p>
        Where Java decides at run time which class is meant, all possible classes count. Calls
        through reflection are only followed when the name of the class is in the same method. A
        text that one class keeps in a static field is known in the other classes too, if it is set
        only once in the whole file. Parts that exchange other data through a field or a file,
        without a common method, are not connected. The token of the game and the content of account
        files are the exception, they are followed themselves.{' '}
        <Link href="/how-it-works/#secrets">How, and where that ends</Link>. If the calls cannot be
        followed, the page looks for parts in the same class or package instead and says so.
      </p>

      <h3 id="secrets">Following a sign-in</h3>
      <p>
        For <Link href="/rules/#CHAIN-001">CHAIN-001</Link>, the scan starts where the code gets the
        token of the game or opens an account file. It follows whatever is made from it: a longer
        text, an encoded or encrypted one, a list, a request. That goes into other methods and back,
        into fields and every method that reads them, and into code that runs later. It ends where
        the secret is written to a connection or sent with a request. A helper that sends one thing
        to Mojang and another one elsewhere is looked at once for each.
      </p>
      <p>This is where it ends without an answer, so a secret can still get out unseen:</p>
      <ul className={styles.list}>
        <li>
          through a file, a database, the clipboard, another program, a native library or a message
          to the game server you are on;
        </li>
        <li>
          through a method that is chosen while the code runs: by a name that is not known, by one
          of more than eight possible classes, or by a method of the file (REFL-002);
        </li>
        <li>
          through a library that the scan does not know by name, if it neither gives back what it
          got nor is called like something that sends;
        </li>
        <li>
          through a condition: code that looks at each letter and sends another one for it passes on
          the token without a value going from one to the other;
        </li>
        <li>
          when it takes more than 12 calls one inside the other, or more steps than a scan has.
        </li>
      </ul>
      <p>
        Fields are not told apart by object. If two objects of one class have two addresses, both
        count for both. An ordinary mod can get a Medium finding from that. The scan takes for
        granted that the token is in the right place in anything that belongs to Minecraft or
        Mojang’s own libraries. If the token could not be followed to its end, the rule falls back
        to parts that are only a few calls apart, and the finding says so.
      </p>
      <h3 id="hidden-texts">Working out hidden texts</h3>
      <p>
        Some code hides its texts. The page calculates with the numbers and texts it knows and
        checks the results like any other text. It never runs anything from the file. It covers:
      </p>
      <ul className={styles.list}>
        <li>
          texts built from single bytes or characters, at once or one after the other, also after
          arithmetic such as XOR;
        </li>
        <li>
          Base64 and hexadecimal numbers, texts that were turned around, joined or had parts
          replaced, and words that are split by characters nobody sees;
        </li>
        <li>
          static methods that turn a text, bytes or numbers into a text this way, also in another
          class, and with a key kept in a constant;
        </li>
        <li>
          tables of such texts in a static field, whether they are decrypted one by one or all at
          once. Classes that use a table or a method of another class are read a second time when
          all classes are known.
        </li>
      </ul>
      <p>
        It does not cover encryption such as AES, keys that depend on the calling method or on
        something outside the file, methods and fields that belong to an object, or calculations
        with long numbers. It stops after a fixed number of steps, and the result says so
        (SCAN-003).
      </p>

      <h3 id="archive">Looking at the archive</h3>
      <p>
        A ZIP can be read by the list of entries at its end, or from start to end. Java has both.
        This page uses the list, as Java does when it loads classes, and reports what the list
        leaves out. This matters because{' '}
        <a href="https://github.com/PaperMC/Velocity/blob/dev/3.0.0/proxy/src/main/java/com/velocitypowered/proxy/plugin/loader/java/JavaPluginLoader.java">
          Velocity
        </a>{' '}
        reads the description of a plugin from start to end and{' '}
        <a href="https://github.com/FabricMC/fabric-loader/blob/master/src/main/java/net/fabricmc/loader/impl/discovery/ModDiscoverer.java">
          Fabric Loader
        </a>{' '}
        jars inside a mod.
      </p>
      <p>
        The page also checks which jars inside the jar the metadata names. For a signed file, it
        computes the checksums of the entries again and compares them with the signed ones. It does
        not check the signature itself and cannot say who signed the file.
      </p>

      <h3 id="classes">Looking at the code yourself</h3>
      <p>
        “Show code” opens the class below the finding, in a box that scrolls on its own, and marks
        the instruction. In the tab “Contents”, every entry of the file and every text of its code
        can be searched, and every class can be opened. A class is shown as a list of its fields,
        methods and instructions, about as the Java tool{' '}
        <a href="https://docs.oracle.com/en/java/javase/25/docs/specs/man/javap.html">javap</a>{' '}
        prints them. This is not source code, but it is exactly what is in the file. Tools that turn
        it back into source code have to guess and can be misled. If a called method is in the file,
        you can jump to it and back. Texts such as settings open as they are.
      </p>
      <p>
        “Show as Java (simplified)” writes a method with if, loops, switch and try, rebuilt from the
        jumps of the bytecode. A part only gets brackets if nothing jumps into its middle. Where
        that is not so, a goto or a comment says where the code goes on. Names of variables are made
        up, and a boolean kept in one can show as 0 or 1.
      </p>
      <p>
        Characters that cannot be seen or that turn the text around are written as numbers, such as
        \u202E. Long lists come in parts of 100, which the page gets from its worker. Nothing leaves
        your browser for this either.
      </p>

      <h2 id="reading-a-finding">How to read a finding</h2>
      <ul className={styles.list}>
        <li>
          “In short” is put together from the findings with fixed sentences. It says what the code
          can do. Whether it ever does so cannot be seen in the file.
        </li>
        <li>
          Findings that are about the same code are one item of the list: the parts of a combined
          finding, how a text in it was hidden, and rules that matched the same text. The others are
          under “Also matched”, with all their places. The numbers at the top count the items of the
          list.
        </li>
        <li>
          Each finding is a row with its severity, title, rule and number of places, the most
          serious first. The row opens below itself. Up to 20 places are listed for each rule.
        </li>
        <li>
          “Show where” gives the text or the called method, the class, the method and the offset of
          the instruction, as the Java tool javap prints it.
        </li>
        <li>
          Compare the finding with what the mod says it does. A mod that shows videos may start
          ffmpeg. A mod that adds blocks has no reason to.
        </li>
        <li>
          A combined finding (CHAIN) weighs more than its parts. Many mods use the network and some
          start programs, but few download a program and start it.
        </li>
        <li>If in doubt, do not run the file. Get the mod from the page its author links to.</li>
      </ul>

      <h2 id="report">Saving the result</h2>
      <p>
        In the tab “Details”, you can save the result as JSON with everything the page knows, or as
        Markdown to read or paste into an issue. It is made in your browser. There are no links to
        results, because anyone could make one that says what they like. A saved report can be
        changed too. If it matters, scan the file yourself.
      </p>

      <h2 id="compare">Comparing two files</h2>
      <p>
        <Link href="/compare/">Compare</Link> scans both files one after the other, in one worker,
        with the same rules and limits as a single scan. Then it reads the entries of both again and
        compares them byte by byte, whatever their dates and checksums say.
      </p>
      <ul className={styles.list}>
        <li>
          Findings are compared by rule, place and text, not by the offset, because one added line
          moves all code after it. A finding is new if the rule does not match the first file or
          counts less there. A rule that matches both files is listed with the places that only the
          second has.
        </li>
        <li>
          Classes are compared method by method: the instructions with the texts, methods and fields
          they name. Another order of the constants or methods makes no difference. Lambdas are
          found again when the compiler has numbered them differently.
        </li>
        <li>
          Jars inside the jar are compared with the one of the same name, or of the same name but
          for the version. The content of a jar that only one file has is not listed, but its
          findings and the texts in its code are.
        </li>
        <li>
          Static initialisers come first, because added code is often started there: fractureiser
          put a method into the main class of a mod and called it from there (
          <a href="https://github.com/fractureiser-investigation/fractureiser/blob/main/docs/tech.md">
            fractureiser, technical details
          </a>
          ).
        </li>
      </ul>
      <p>What cannot be told apart, or looks like more than it is:</p>
      <ul className={styles.list}>
        <li>
          Line numbers, names for debuggers and the constants that no code uses are not compared. A
          class in which only these differ is listed as “only built again”. So is one that was only
          compiled for another version of Java. New texts are listed in any case.
        </li>
        <li>
          Another compiler can make other instructions from the same source, and an obfuscator gives
          everything other names. Then many classes are different although nobody changed the
          source.
        </li>
        <li>
          A class that was moved or renamed shows up as one gone and one new. Classes without a name
          are numbered, and one more can make those after it look different.
        </li>
        <li>Entries that do not parse cannot be compared. The page says how many there are.</li>
      </ul>
      <p>
        The page cannot know which of the two is the original. If there is no new finding, that does
        not mean the change is fine.
      </p>

      <h2 id="many">Scanning many files</h2>
      <p>
        Several files, or a folder, become a list with the most serious file at the top. Files that
        could not be checked come before those with only Low or Info findings, because nothing is
        known about them.
      </p>
      <ul className={styles.list}>
        <li>
          Up to {formatNumber(maxFiles)} files at once. Of a folder and the folders in it, only
          names ending in .jar, .zip, .mrpack or .litemod are read, also with .disabled behind them.
        </li>
        <li>
          Up to three files are read at the same time, each in a worker of its own, and large ones
          alone. If one cannot be read or stops responding, the others go on.
        </li>
        <li>
          The results stay in memory until you scan other files, reload the page or close it. The
          unpacked files do not. When you look at the code or the contents of one, it is read again.
          If the results get too long to keep them all, a file whose result was not kept is scanned
          again when you open it.
        </li>
        <li>
          Each file is checked on its own. The page does not see what one mod does with the help of
          another.
        </li>
        <li>
          Modrinth and VirusTotal are never asked about the whole list, only about a file you have
          opened, when you press the button.
        </li>
      </ul>

      <h2>Type and declared metadata</h2>
      <p>
        The type comes from the metadata files that the loaders and servers themselves look for. A
        jar can have several of them and then runs on several platforms.
      </p>
      <table className={styles.table}>
        <tbody>
          {Object.entries(descriptorNames).map(([name, format]) => (
            <tr key={name}>
              <th scope="row">{name}</th>
              <td>{formatNames[format]}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p>
        NeoForge before 20.5 also used mods.toml, so that name does not always tell the platform. A
        modpack for Modrinth is a list of files to download and a folder with the rest. The page
        checks where the list points to and reads the mods in the folder, but it cannot see what is
        downloaded later. Name, version, authors and dependencies are what the file claims. Nothing
        confirms that they are true. Metadata of jars inside the jar is not shown.
      </p>

      <h2>Hashes</h2>
      <p>
        A hash is a short number computed from the whole file. Two files with the same SHA-256 have
        the same content, so you can compare it with one the author has published. SHA-1 and MD5 are
        older and can be forged. They are only here because some sites still list them. The scan
        compares the file, jars inside it and Windows programs in it with the hashes in{' '}
        <Link href="/rules/#known-files">published reports</Link>, in your browser. The link to
        VirusTotal sends the SHA-256 when you click it, and never the file.
      </p>
      <p>
        The tab “Look up” can ask two other sites, each only when you press its button. The question
        goes through a server of this site. No other part of the page uses it.{' '}
        <Link href="/privacy/">What is sent and kept</Link>
      </p>

      <h3 id="modrinth">Asking Modrinth</h3>
      <p>
        The page computes the SHA-512 of the file and asks whether a file with it is published on{' '}
        <a href="https://docs.modrinth.com/api/operations/versionfromhash/">Modrinth</a>. SHA-512 is
        used because nobody knows a way to make a second file with the same one.
      </p>
      <ul className={styles.list}>
        <li>
          If there is one, your file is the published one, unchanged. That does not tell you what it
          does. Projects and the accounts of their authors can be taken over.
        </li>
        <li>
          If there is none, that alone means little. The mod may only be on another site or be
          passed on privately, or the version may have been removed.
        </li>
        <li>
          Then the page looks for a project whose address is the id or name that the file declares.
          The author of a file can write any name into it, and different mods can share one. This
          only tells you where an original could be, to download it and{' '}
          <Link href="/compare/">compare</Link> the two.
        </li>
      </ul>

      <h3 id="virustotal">Asking VirusTotal</h3>
      <p>
        This needs an API key of your own. The button sends the SHA-256 and your key. What the
        engines there say is shown as their judgement and changes nothing in the findings.{' '}
        <Link href="/virustotal-key/">How to get a key</Link>
      </p>

      <h2>Limits</h2>
      <p>
        A small archive can unpack to more data than your computer can hold. The scan counts what
        really comes out and stops at these limits. The result then says what was left out.
      </p>
      <table className={styles.table}>
        <tbody>
          {limitRows.map(([name, value]) => (
            <tr key={name}>
              <th scope="row">{name}</th>
              <td>{value}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <h2>Problems and their codes</h2>
      <p>
        An error means that something was not read. A warning means that it was read but is put
        together in an unusual way. Neither says that a file is harmful. A broken download causes
        errors too. ZIP-002 to ZIP-006 are also rules and show up in the findings as well.
      </p>
      <table className={styles.table}>
        <tbody>
          {Object.entries(problemCodes).map(([code, text]) => (
            <tr key={code} id={code}>
              <th scope="row">{code}</th>
              <td>{text}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <h2 id="real-files">Test with real harmful files</h2>
      <p>
        On 23 December 2026, the page’s rules were run over 8 public samples from two families of
        attacks: fractureiser (2023) and WeedHack (2026). The files were only read, never started.
      </p>
      <ul className={styles.list}>
        <li>With everything on, 8 of 8 got a High finding.</li>
        <li>
          Without the fixed marks from published reports (
          <Link href="/rules/#IOC-001">IOC-001</Link>
          ), 7 of 8 did. The eighth got a Medium one. Its own code is packed as native code, which
          the page cannot read.
        </li>
        <li>
          Before this test it was 5 of 8 without the marks. A rule about code that nothing seems to
          start was then corrected using these same files. The 7 of 8 is therefore not an
          independent result.
        </li>
      </ul>
      <p>
        These are few and old files, and many of the rules were written from reports about the same
        attacks. The numbers do not say how many new harmful files the page would find.
      </p>

      <h2>What it cannot see</h2>
      <ul className={styles.list}>
        <li>Code that is downloaded after the game or server has started.</li>
        <li>What native libraries (.dll, .so, .dylib) inside the jar do.</li>
        <li>Text and code that is decrypted with a key from somewhere else.</li>
        <li>Behaviour that depends on the server you join.</li>
        <li>
          Whether the file is the original. A copy of a known mod can be changed and uploaded again.
          For mods on Modrinth, you can <Link href="#modrinth">ask there</Link>.
        </li>
      </ul>
    </>
  );
}

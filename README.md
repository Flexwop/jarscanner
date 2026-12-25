# flexwop's jar scanner

Shows what a Minecraft mod or plugin `.jar` can do, without running it: https://scanner.flexwop.studio

It looks for things that harmful mods are known to do and lists every match with its place, the
reason and a source. It can also scan a whole mods folder and compare two jars. It gives no verdict
on a file.

The jar is read in a Web Worker and never uploaded. Modrinth (by hash or name) and VirusTotal (by
hash, with your own API key) are only asked when you click the button.

## Running it

Needs Node 22.12 or newer.

```sh
npm ci
npm run dev
```

`npm run dev` doesn't serve the two functions in `netlify/functions/`, use `npx netlify dev` for that.

| Script                 |                                                    |
| ---------------------- | -------------------------------------------------- |
| `npm run build`        | type check, client and SSR build, prerender `dist` |
| `npm run preview`      | serve `dist`                                       |
| `npm run check-dist`   | check `dist`: CSP, links, sizes, headers           |
| `npm test`             | Vitest                                             |
| `npm run typecheck`    |                                                    |
| `npm run lint`         |                                                    |
| `npm run format:check` | `npm run format` fixes it                          |

## Command line

The same rules without the page, for example to check the plugin folder of a server:

```
npm run scan -- path/to/plugins
npm run scan -- --json --fail-on medium some.jar
```

It ends with 0 if nothing at or above the level matched (High if you give none), 1 if something
did and 2 if a file could not be checked. A 0 does not show that a file is fine.

`npm run` starts in the folder of this repo. To use paths from where you are, run
`node path/to/jarscanner/scripts/scan.mjs plugins` instead.

## GitHub Actions

The repo is also an action, for example to check the plugins of a server that are kept in a repo, or
a mod after it was built:

```yaml
jobs:
  scan:
    runs-on: ubuntu-latest
    permissions:
      contents: read
    steps:
      - uses: actions/checkout@v7
      - uses: Flexwop/jarscanner@main
        with:
          path: |
            plugins
            build/libs
          fail-on: high
```

| Input     |                                                                             |
| --------- | --------------------------------------------------------------------------- |
| `path`    | folder or `.jar`, one per line. Folders are searched with all their folders |
| `fail-on` | `high` (default), `medium` or `never`                                       |

The step fails like the command line does, also if a file could not be read or there is no jar. A
step that passes does not show that a file is fine. `main` changes with every new rule. If you want
to decide when that happens, use the full SHA of a commit instead.

It runs on the runner, sends nothing anywhere and needs no secrets. Installing it takes packages from
npm, fixed by `package-lock.json`.

`.github/workflows/ci.yml` checks this repo itself on every push.

## Where things are

- `src/scan/` is the scanner. It runs in the worker and doesn't use the DOM.
- `src/scan/rules/` has the rules, `catalogue/` their texts and sources.
- `src/pages/` has one folder per page. New pages also go into `registry.ts`.
- `netlify/functions/` asks Modrinth and VirusTotal. It stores and logs nothing, and `/privacy/` says
  so.

## Adding a rule

1. Add it to `src/scan/rules/catalogue/` and `severities.ts`.
2. Add a sentence in `src/pages/scanner/summary/sentences.ts` and a line in
   `src/pages/changes/changelog.ts`.
3. Add cases to `rules.test.ts` that match, and some that look similar and don't.
4. Run it over a folder of ordinary mods. High should stay at zero.

```sh
node scripts/scan-corpus.mjs --all <folder with jars>
```

`scripts/compare-jars.mjs` does the same for comparisons. The jars are not part of the repo, and no test uses real malware.

## Credits

- Each rule names the reports it is based on.
- [Eabusham2/Minecraft-mod-malware-checker](https://github.com/Eabusham2/Minecraft-mod-malware-checker)
  (MIT, Copyright (c) 2026 Eyad) helped to find gaps. No code or text was copied.
- The SRG numbers in `src/scan/rules/gameNames.ts` are from
  [MCPConfig](https://github.com/MinecraftForge/MCPConfig), Copyright (c) 2018 Forge Development LLC,
  zlib-like licence.
- IBM Plex Sans and Mono, latin subset, from `@fontsource/ibm-plex-sans` 5.3.1 and
  `@fontsource/ibm-plex-mono` 5.3.2. SIL Open Font License 1.1, see `public/fonts/OFL.txt`.

## License

MIT, see `LICENSE`.

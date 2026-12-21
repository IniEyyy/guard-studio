# Guard Studio

A local-first Lua AST obfuscator with a browser studio and a command line tool.

The Studio is live at [inieyyy.github.io/guard-studio](https://inieyyy.github.io/guard-studio/).

Guard parses Lua, renames locals, strips comments, optionally masks string literals, and can flatten selected functions. The Studio runs entirely in the browser. Source code is never uploaded, saved automatically, or executed.

## What it does

- **Renames locals and upvalues** with scope-aware replacement.
- **Strips comments and compacts output** while preserving AST behavior.
- **Masks string literals** in the `balanced` profile and decodes them once at startup.
- **Offers a custom profile** that combines local renaming, string masking, constant encoding, global masking, and opaque branches independently.
- **Encodes number and boolean literals** with runtime keys so plain constants are not readable as-is.
- **Masks global names** by routing global access through `_ENV`, so string masking also hides the names.
- **Adds opaque branches** around function bodies without `goto` or labels for low-cost reading friction.
- **Flattens selected functions** into a dispatch loop when their body only uses supported statements.
- **Supports UTF-8 and Latin-1 byte source** without changing downloaded bytes.
- **Keeps builds reproducible** when a seed is supplied.
- **Runs in a Web Worker** with cancellation and a 15 second timeout.

## What it does not do

Guard is a protection layer, not a security boundary.

- String masking is reversible. The seed and decoder are shipped in the output.
- Strings can still be recovered at runtime.
- Guard has no virtual machine layer and is not equivalent to a custom VM protector.
- Constant encoding and global masking are reversible from the shipped output. Opaque branches only add low-cost reading friction.
- Flattening is limited to assignment, call, if, and return statements. It rejects locals, loops, goto, and nested functions, and it is slow on hot functions.
- Luau, `local <const>`, and `local <close>` are not supported.
- Code that depends on debug local names, source inspection, or extreme register/upvalue limits needs separate testing.
- The benchmark results cover synthetic local workloads. They are not a protection-strength or executor benchmark.

The Studio's Comparison view lists each Guard layer and its measured runtime.

## Requirements

- Node.js `^20.19.0` or `>=22.12.0` for Vite.
- Native Lua 5.4.8 with `lua` and `luac` for engine tests, benchmark runs, and browser parity checks. Set `LUA_BIN` and `LUAC_BIN` to custom paths if needed. In the development workspace, `../build/lua(.exe)` and `../build/luac(.exe)` are detected automatically.
- Optional: Playwright (`playwright` or `playwright-core`) and Chrome or Chromium for browser tests.

## Run the Studio locally

```bash
npm install
npm run dev
```

Open `http://127.0.0.1:5173`.

For a production build:

```bash
npm run build
npm run preview
```

Open `http://127.0.0.1:4173`.

The Studio processes files with the browser's `File` and `TextEncoder` APIs. It makes no upload requests. The 2 MiB limit and Latin-1 fallback apply to both pasted and uploaded source.

## Command line

```bash
node guard.mjs input.lua -o output.lua --profile balanced
```

Options:

| Option | Description |
| --- | --- |
| `-o, --output FILE` | Required. Writes a new file and refuses to overwrite existing input or output. |
| `--profile fast` | Renames locals and strips comments. No string masking. |
| `--profile balanced` | Adds string masking and startup decoding. This is the default. |
| `--profile custom` | Renames locals by default and enables only the custom layers you request. |
| `--mask-strings` | Enables string masking for the `custom` profile. |
| `--encode-numbers` | Enables number and boolean encoding for the `custom` profile. |
| `--mask-globals` | Routes global access through `_ENV` for the `custom` profile. |
| `--opaque-branches` | Wraps eligible function bodies in opaque branches for the `custom` profile. |
| `--flatten NAME[,NAME]` | Flattens selected named functions. |
| `--seed TEXT` | Reproducible build seed. Uses a random seed when omitted. |
| `--pretty` | Keeps multiline formatting. |
| `--no-rename` | Keeps local names, for example for debugging. |
| `-h, --help` | Prints help. |

The CLI does not execute input, does not use the network, and does not generate `load` or `loadstring` calls. It reads and writes files as Latin-1 bytes so Lua source bytes are preserved.

## JavaScript API

```js
import { obfuscate } from './src/pipeline.mjs';

const source = `local secret = "value"\nprint(secret)`;
const { code, stats } = obfuscate(source, {
  profile: 'custom',
  rename: true,
  maskStrings: true,
  encodeNumbers: true,
  maskGlobals: true,
  opaqueBranches: true,
  seed: 'demo',
  pretty: true,
  flatten: ['price'],
});
```

`obfuscate` returns `code` and `stats`. Pass a fixed `seed` for reproducible output. The CLI and Studio generate a random seed when none is entered.

`rename: false` disables local renaming for any profile. `maskStrings`, `encodeNumbers`, `maskGlobals`, and `opaqueBranches` only apply to the `custom` profile: `balanced` always masks strings, and `fast` keeps the source minimal. In the Studio, choosing Custom reveals checkboxes for each layer, while Advanced options still controls flattening, seed, and formatting. Global masking rewrites global reads, writes, and function declarations through `_ENV`; locals, parameters, `self`, table field names, and labels are left alone. Opaque branches skip functions that contain `goto` or labels.

## Profiles and benchmark

| Workload | Original | Fast | Balanced | Balanced + flatten |
| --- | ---: | ---: | ---: | ---: |
| Arithmetic | 0.185 s | 1.049× | 1.043× | - |
| Strings | 0.257 s | 1.058× | 1.160× | - |
| Selected function | 0.145 s | 1.000× | 0.986× | 4.310× |

Values are median Lua CPU seconds for 5 samples on native Lua 5.4.8. They include string decoding and exclude compilation and `loadfile`. Factors below 1× reflect measurement variation, not acceleration. Raw data is in [`test/bench-results.json`](test/bench-results.json).

The Custom profile has no single benchmark row because each combination of layers has its own cost. Measure the exact combination you plan to ship.

Run the benchmark again with `npm run bench`. It updates that file.

## Tests

```bash
npm test
```

This runs the 32 engine tests and 8 web boundary tests. Engine tests require native Lua 5.4.8. Run only the browser-independent checks with `npm run test:web`.

Optional browser checks:

```bash
npm run dev
node test/test_browser.mjs [playwright-entry] [chrome-path] [url]
```

The browser script covers all protection profiles, custom layer selection, uploads, clipboard, downloads, cancellation, comparison rendering, mobile overflow, console errors, network requests, and parity against native Lua. Without arguments it uses `playwright` and `http://127.0.0.1:5173`. It writes screenshots and downloads to a temporary directory.

For printer and runtime round-trip diagnostics, run `npm run test:roundtrip`.

## Project layout

```text
guard.mjs              CLI
src/pipeline.mjs       Parse, transform, print
src/parser.mjs         luaparse wrapper and parenthesis preservation
src/names.mjs          Scope-aware local renaming
src/strings.mjs        Reversible string masking prelude
src/constants.mjs      Runtime-key encoding for numbers and booleans
src/globals.mjs        Scope-aware _ENV lookup rewriting
src/opaque.mjs         Opaque branch wrapper for eligible functions
src/flatten.mjs        Selected function flattening
src/locals.mjs         Lua 200-local budget check
src/host.mjs           Native Lua test helpers
web/app.mjs            Studio UI
web/worker.mjs         Web Worker entry point
web/encoding.mjs       UTF-8 and Latin-1 byte helpers
index.html             Studio markup
test/                  Engine, web, browser, benchmark, and corpus tests
```

## Privacy and security

- Studio source stays in the browser tab. There is no backend, account, telemetry, or source upload.
- The page loads static assets from the same origin. Browser tests assert that only same-host GET requests occur.
- Obfuscation increases the cost of reading source. It does not hide secrets that must be available to the client at runtime.
- Keep real secrets, API keys, and authorization decisions on a server.

## License

ISC. See [`LICENSE`](LICENSE).

# Tooling, CLI, KudaScript, and Editor Integration

[[toc]]

The `kuda` command-line toolchain bundles compilation, checking, linting, formatting, tree-sitter highlighting, formal verification, profiling, package signing, Kubernetes manifest synthesis, LSP 3.17, and MCP 2025-03-26 into one `CGO_ENABLED=0` binary. Flags are accepted before or after positional paths, and arguments for guest programs follow `--`.

## Complete CLI Subcommand Reference

| Command | Purpose |
| --- | --- |
| `new [--script] <name> [--template=...]` | Scaffold a `kuda.toml` project (`cli`, `cell`, `web`, `sci`, `scene3d`) or executable script |
| `init [--template=...]` | Initialize `kuda.toml` in the current directory |
| `doctor [--json]` | Probe `go`, `ftlc`, `zig`, `clang`, `gcc`, `cells`, Vulkan, `naga`, `node`, `hypha`, `stdlib`, and `x` |
| `api [--json\|--compact\|--all\|--source] <topic\|mod\|sym>` | Query the embedded offline v0.11.0 API reference and ranked `search` |
| `doc [--short] [--format=md\|mdpp\|html\|json] <target> [Sym]` | Render truth-first GoDoc API docs across files, `std.*`, and `x.*` |
| `build [flags] <target>` | Compile to `bin` (default), `native`, `gopkg`, `wasm32`, `js`, or `ptx` |
| `run [flags] <file\|project> [-- args...]` | Compile and execute a project, file, or shebang script |
| `eval`, `-e '<expr-or-stmts>'` | Evaluate a capability-safe Kuda one-liner (`--uses /io/stdout:wo`) |
| `check [--locked] [--opt] <path>` | Incremental Merkle check for files, `.kdm`, projects, or workspaces |
| `lint [--strict] [--arch] [--json] [path...]` | Run quality lints (`KD7010`-`KD7014`) and architecture guards (`KD7001`-`KD7004`) |
| `fmt [-w] [--check] <file.kd\|file.kdm>` | Zero-config canonical formatter for `.kd` and `.kdm` |
| `highlight [--html\|--json] [file.kd\|-]` | Emit tree-sitter HTML or JSON spans from `kuda.bin` and `highlights.scm` |
| `test [flags] <file\|dir\|./...>` | Run unit/property/simulation tests and `--bench` comparisons |
| `pprof [--top\|--web\|--list REGEX] FILE` | Inspect CPU or memory profiles collected by `run`/`test` |
| `verify [flags] <file.kd\|file.kdm>` | Discharge contracts, `@fsm`, `@realtime`, fusion proofs, TLA+, and Lean 4 |
| `miri [--fn name] [--max-steps N] [--json]` | Interpret Typed MIR with strict overflow, aliasing, and enum checks |
| `explain [--line N] <file.kd>` | Expand `@derive`, `@wire` layouts, `uses` rows, and sandbox policy |
| `explain-error [--all] [--json] <KDxxxx>` | Display catalog docs, bad/good examples, and remediation |
| `fix [--json] <file.kd>` | Emit structured AutoFix edits for compiler and lint diagnostics |
| `verify-receipt <bin> <receipt.json>` | Verify SLSA v1.0 provenance and optional CycloneDX SBOM |
| `lock [dir\|kuda.toml]` | Write deterministic cryptographic `kuda.lock` v2 |
| `audit [--strict] [--json] [dir]` | Check capability-diff supply-chain firewall (`KD4305`, `KD4306`) |
| `mod <pack\|verify> <dir\|file.kdmod>` | Pack or verify Ed25519 / hybrid signed `.kdmod` archives |
| `k8s emit [flags] <file.kd\|dir>` | Derive least-privilege Kubernetes/CellPool YAML from receipts |
| `cell-run <file.kd>` | Compile and execute inside a hardened Tier-1 `cells` sandbox |
| `web-build <file.kdm\|file.kd> -o <dir>` | Build HTML, islands, WASM, CSS, and WebGPU shader bundles |
| `dev <file.kdm>` | Live SSE hot-reload development server with diagnostic overlay |
| `serve <file.kdm>` | Fail-closed production HTTP server for `.kdm` apps |
| `scene-render --backend=vulkan -o out.ppm` | Direct `CGO_ENABLED=0` Vulkan 1.3 offscreen frame render |
| `task manifest\|inspect` | Emit task manifests and inspect durable journal frames |
| `resume [--journal dir] [--inspect] <id>` | Replay or inspect a durable execution journal |
| `arb <compile\|verify\|eval> <file.arb>` | Compile, verify, or evaluate Arbiter policy DSL files |
| `eos <verify\|compile> <file.eos>` | Verify VRAM/Lean 4 proofs or 6-target compile Eos pipelines |
| `bootstrap [--emit-kudac] [--json]` | Run Stage 1->2->3 self-hosting fixed-point bootstrap |
| `emit-c23-parser [-o dir]` | Generate Stage-2 C23 batch parser and verify CST parity |
| `port <cobol\|fortran> [--verify] <file>` | Agent-verifiable COBOL/Fortran porting with differential oracle |
| `lsp [--root dir] [--probe] [--json]` | Run LSP 3.17 server or offline capability probe |
| `mcp [--workspace dir]` | Run zero-dependency MCP 2025-03-26 stdio server |
| `acid <file.kd:line>` | Inspect inferred signature, `uses`, Merkle digest, and callers |
| `version` | Print toolchain version |

## Single-File KudaScript (`#!/usr/bin/env -S kuda run`)

For quick automation, log filters, and ops tools, Kuda runs executable `.kd` scripts directly via OS shebang dispatch with zero `kuda.toml` manifest required.

```kuda
#!/usr/bin/env -S kuda run

func main() -> i32 uses /io/stdout:wo, /io/stdin:ro {
    let arg: str = if os.argc() > 1 { os.argv(1) } else { "world" }
    arena scratch(4KiB) {
        let data: []u8 = io.read_stdin(scratch)
        let text: str = str.from_bytes(data)
        println("arg={} stdin={} len={}", arg, text, data.len)
    }
    return 0
}
```

### Script execution rules and environment

- **Optional package header**: Single-file scripts may omit `pkg main`. Kuda synthesizes the entry package automatically.
- **Content-addressed script cache**: Compiled script ELFs are stored under `KUDA_SCRIPT_CACHE` (mode `0700`) keyed by content hash. Warm re-runs skip compilation and execute the cached ELF directly.
- **CLI arguments and stdin**: Access positional arguments with `os.argc()` and `os.argv(i)`. Read streaming stdin into a lexical arena with `io.read_stdin(scratch)`.
- **Zero-shell subprocess execution**: Combine scripts with `uses /proc:exec` and `proc.run(bin, args, stdin, out, &mut out_len, timeout_ms)` to invoke external tools safely without `/bin/sh`.
- **Scaffolding**: Create a new executable script with `kuda new --script mytool.kd`.

:::tip
In scripts that read unbounded input, bound `scratch` explicitly and handle truncation rather than assuming stdin fits in memory.
:::

## Tree-Sitter Highlighting (`kuda highlight`)

`kuda highlight` exposes Kuda's canonical `gotreesitter` syntax highlighter backed directly by `grammar/kuda.bin` and `grammar/highlights.scm`. It handles Go-style ASI newlines automatically via `InsertSemicolonsWithMap`, projects byte ranges back onto the exact input bytes, escapes all HTML, and coalesces adjacent spans with matching classes (so `@` + `wire` emits one `@wire` span and `.` + `Invalid` emits one `.Invalid` span).

```sh
kuda highlight --html examples/hello_cell.kd
kuda highlight --json - < snippet.kd
kuda highlight --html --grammar assets/grammar/kuda.bin --query grammar/highlights.scm file.kd
```

| Flag | Default | Description |
| --- | --- | --- |
| `--html` | `true` | Emit raw HTML fragment (`<span class="tk-...">...</span>`) with no `<pre>` wrapper |
| `--json` | `false` | Emit JSON array of `{start, end, capture, class}` spans |
| `--grammar` | embedded | Load an explicit `kuda.bin` blob from disk |
| `--query` | embedded | Load an explicit `highlights.scm` query from disk |
| `[file.kd\|-]` | stdin | Read from file path, or stdin when omitted or `-` |

| Tree-sitter capture | HTML class |
| --- | --- |
| `comment` | `tk-com` |
| `keyword` | `tk-kw` |
| `keyword.modifier` | `tk-mod` |
| `type`, `type.builtin`, `type.definition`, `type.parameter` | `tk-ty` |
| `function`, `function.call`, `function.method` | `tk-fn` |
| `attribute` | `tk-at` |
| `string.special.path` | `tk-path` |
| `constant`, `constant.builtin` | `tk-const` |
| `boolean` | `tk-bool` |
| `string` | `tk-str` |
| `number`, `number.float` | `tk-num` |
| `property` | `tk-prop` |
| `variable.parameter` | `tk-param` |
| `namespace` | `tk-ns` |

## Offline API Reference (`kuda api`) and Cross-File GoDoc (`kuda doc`)

The full Kuda v0.11.0 API reference lives inside the `kuda` binary itself, parsed directly from the 16 embedded `std.*` modules, 7 embedded `x.*` modules, built-ins, attributes, and `KDxxxx` diagnostic catalog so agents never need a repository checkout or network access.

```sh
kuda api
kuda api capabilities
kuda api std.math.SinF64
kuda api --compact std.collections
kuda api --json std.wire
kuda api search split_at_mut_left
kuda doc std.math.SinF64
kuda doc --short . MyStruct
```

- **Truth-first ordering**: Every symbol leads with compiler-extracted facts (signature, attributes, `uses` capabilities, fields/variants, attached cross-file `impl` methods, and `file:line`), followed by the first-sentence summary and GoDoc comment.
- **Zero-prose agent mode**: Pass `--compact` to `kuda api` or `--short` to `kuda doc` to emit only signatures, attributes, and capability rows without prose comments.
- **Cross-file GoDoc links**: Reference symbols across files and embedded modules with `[Symbol]`, `[Type.Member]`, `[pkg.Symbol]`, `[std.mod.Sym]`, or `[x.mod.Sym]` in doc comments; both `kuda doc` and LSP hover resolve them and attach `impl` methods declared in sibling files.
- **14 embedded guide topics**: `overview`, `syntax`, `types`, `memory`, `errors`, `capabilities`, `concurrency`, `simd`, `web`, `mdpp`, `cli`, `builtins`, `diagnostics`, and `recipes`.

## LSP 3.17 Server and Editor Support

Run `kuda lsp --root .` to launch the Language Server Protocol 3.17 server over stdio. Ready-to-install editor configurations live under `editors/vscode`, `editors/neovim`, and `editors/zed`.

- **Offline capability probe**: `kuda lsp --probe --client neovim --json` verifies client settings without starting an editor session.
- **Editor grammars**: Both `grammar/highlights.scm` (plus `grammar/tags.scm`) and TextMate grammars (`editors/vscode/syntaxes/kuda.tmLanguage.json` and `kdm.tmLanguage.json`) match Kuda v0.11.0 tokens including `i128`/`u128`, `func`, `guard`, `errdefer`, `trait`, `impl`, `linear`, `capability`, `timeout`, `"""..."""`, `??`, and `exec` capability mode.

## Agent-Native MCP Server (`mcp/`)

`kuda mcp --workspace .` starts a zero-dependency Model Context Protocol (`2025-03-26`) stdio server providing 24 structured compiler tools (25 with `--allow-benchmarks`), including `kuda_api` and `kuda_doc`, 26 read-only resources (including `kuda://api`), and 4 guided prompts for coding agents. Agents can check, lint, format, verify, explain diagnostics, inspect wire layouts, and query capability graphs without shelling out to fragile regex parsers.

## Plan 9 `acid` Inspection

Inspired by Plan 9's `acid` debugger, `kuda acid <file.kd:line>` inspects the enclosing function's inferred signature, exact `uses` capability row, two-tier Merkle digest, and known callers directly from the compiler's checked index.

## Supply-Chain Security and Attestation

Every build can emit verifiable provenance and hardening metadata:

```sh
kuda lock .
kuda audit --strict .
kuda build --target=bin --attest -o dist/app .
kuda verify-receipt dist/app dist/app.slsa.json --sbom dist/app.cdx.json
kuda mod pack --out dist/pkg.kdmod .
kuda mod verify dist/pkg.kdmod
```

- **SLSA v1.0 / in-toto provenance**: Written to `.slsa.json` with reproducible source, manifest, and target digests.
- **CycloneDX 1.5 SBOM**: Minimal dependency bill of materials written to `.cdx.json`.
- **Capability firewall (`kuda audit`)**: Fails with `KD4305` or `KD4306` if a dependency silently widens its capability row compared to `kuda.lock`.
- **Signed `.kdmod` archives**: Supports Ed25519 and hybrid `ed25519+wots-sha256` signatures with zero arbitrary build scripts.

:::note
`kuda k8s emit` reads the verified build receipt, `uses` rows, `@budget` annotations, and `kuda.lock` to generate least-privilege Kubernetes manifests with read-only root filesystems and restricted network policies.
:::

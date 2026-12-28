# Markdown++ and Documentation Tooling

Kuda integrates Markdown++ (`m31labs.dev/mdpp@v0.6.3`) directly into the compiler, standard CLI, and documentation generator. Authors can embed pre-rendered, syntax-highlighted HTML straight into `.rodata` at compile time using `@mdpp(...)` and `@mdpp_file(...)`, lint and format documentation with `kuda md`, verify fenced Kuda code examples against the real GLR=0 grammar, and render package docs via `kuda doc --format=html`.

[[toc]]

## Compile-Time Rendering (`@mdpp` and `@mdpp_file`)

Two compile-time expressions produce immutable `[]u8` byte slices containing sanitized HTML baked into the binary's read-only data segment:

| Expression | Input | Result Type | Behavior |
| --- | --- | --- | --- |
| `@mdpp("...")` | Inline string literal | `[]u8` | Renders Markdown++ at compile time with heading IDs and syntax highlighting |
| `@mdpp("""...""")` | Triple-quoted multi-line string | `[]u8` | Same rendering for multi-line embedded prose and code fences |
| `@mdpp_file("rel/path.md")` | Relative file path literal | `[]u8` | Reads file relative to the compiling `.kd` file and renders at compile time |

Because rendering runs at compile time, freestanding native servers and zero-import WASM32 modules serve richly formatted documentation and highlighted code blocks with **zero runtime Markdown parsing** and **zero heap allocation**.

```kuda
pkg site

const INTRO_HTML: []u8 = @mdpp("# Welcome\n\nBuilt with **Kuda**.")

func guide_html() -> []u8 {
    return @mdpp("## Quick Example\n\n:::tip\nZero runtime Markdown parser is linked into this binary.\n:::\n")
}
```

Loading an external Markdown++ file relative to the compiling source file:

```kuda no_check
pkg site_docs

func load_page() -> []u8 {
    return @mdpp_file("content/about.md")
}
```

### Path-Traversal Safety

`@mdpp_file(...)` strictly enforces directory confinement relative to the compiling `.kd` file:

- Empty paths are rejected.
- Absolute paths (such as `/etc/passwd`) are rejected.
- Parent-directory traversals (`../secret.md`, `foo/../../bar.md`) where the cleaned path starts with `..` are rejected during both `kuda check` and lowering.

```kuda no_check
pkg bad_mdpp

func escaped_read() -> []u8 {
    return @mdpp_file("../outside.md")
}
```

:::warning
By default, Markdown++ escapes raw HTML inside source documents (`UnsafeHTML: false`). Keep raw HTML disabled for untrusted or shared documentation sources.
:::

## Syntax Highlighting with `gotreesitter`

When rendering code fences, Kuda registers a custom `mdpp.NodeCodeBlock` renderer in `frontend.RenderMDPP`:

- Fences tagged `kuda`, `kd`, or `kdm` are highlighted by Kuda's own `frontend.HighlightHTML` powered by `gotreesitter` and `grammar/kuda.bin`, emitting `<pre class="code-block"><code class="language-<lang>">...</code></pre>`.
- All other languages (`toml`, `sh`, `go`, `json`, etc.) fall through to `mdpp`'s built-in `gotreesitter` highlighter automatically.

The same highlighter backs `kuda highlight --html` and the `kuda-site` documentation portal, guaranteeing exact token agreement between the parser, editor grammars, and rendered HTML pages.

### Token Classes

| Class | Matches |
| --- | --- |
| `tk-kw` | Keywords (`pkg`, `func`, `let`, `var`, `if`, `match`, `guard`, `uses`, `capability`, ...) |
| `tk-mod` | Modifiers (`mut`, `linear`) and capability modes (`ro`, `wo`, `rw`, `ctl`, `stat`, `exec`, `none`) |
| `tk-ty` | Built-in primitives, wire types (`u32le`..`i64be`), generic types, and type definitions |
| `tk-fn` | Function and method declarations and calls |
| `tk-param` | Type parameters |
| `tk-prop` | Struct fields and properties |
| `tk-ns` | Import aliases and namespaces |
| `tk-path` | Plan 9 capability paths (`/fs`, `/net`, `/proc`, `/clock`, `/gpu`) |
| `tk-at` | Attributes (`@wire`, `@realtime`, `@budget`, `@mdpp`, `@mdpp_file`, `@bytes`, `@sizeof`) |
| `tk-str`, `tk-num`, `tk-bool`, `tk-const`, `tk-com` | Strings, literals/units, booleans, `none`/dot-enums, comments |

## Markdown++ Authoring Features

Kuda's manual and embedded docs use Markdown++ extensions supported natively by `m31labs.dev/mdpp@v0.6.3`:

### Table of Contents (`[[toc]]`)

Place `[[toc]]` near the top of a document to emit a structured table of contents linked to generated heading IDs (enable deterministic IDs with `--heading-ids=true` and deduplicated suffixes with `--unique-heading-ids`).

### Admonitions (`:::note`, `:::tip`, `:::warning`)

Highlight key guidance without raw HTML:

```markdown
:::note
Background details and compiler guarantees.
:::

:::tip
Idiomatic pattern for smaller binaries or static proofs.
:::

:::warning
Sharp edges, security rules, or breaking constraints.
:::
```

### Fenced Code Example Checking

Mark intentionally invalid diagnostic demonstrations with `no_check` or `ignore` on the fence info string so `kuda md check-examples` skips them while validating every other `kuda` and `kd` fence:

````markdown
```kuda no_check
pkg bad_example
func broken( {
```
````

## The `kuda md` CLI

The `kuda md` (alias `kuda mdpp`) command group brings rendering, formatting, linting, AST inspection, and example verification into one tool:

```sh
kuda md render --heading-ids=true --unique-heading-ids docs/guide.md
kuda md render --format slides deck.md > deck.html
kuda md fmt --check docs/guide.md
kuda md fmt --write docs/guide.md
kuda md lint --json docs/guide.md
kuda md parse --json docs/guide.md
kuda md check-examples docs/content/*.md
```

| Subcommand | Flags | Purpose |
| --- | --- | --- |
| `kuda md render` | `--heading-ids=true`, `--unique-heading-ids`, `--format html\|slides`, `--grammar <kuda.bin>`, `--query <highlights.scm>` | Renders Markdown++ file or `-` (stdin) to HTML or slide HTML |
| `kuda md fmt` | `--check`, `--write` | Formats Markdown++ canonically via `mdppfmt.Format` |
| `kuda md lint` | `--json` | Runs `mdpplint.Lint` and reports structured diagnostics |
| `kuda md parse` | `--json` | Emits parsed Markdown++ AST JSON |
| `kuda md check-examples` | `[file.md...]` | Extracts every `kuda`/`kd` fence (skipping `no_check`/`ignore`), parses each with `frontend.Parse`, prints `file:line: ...`, and exits `1` on any syntax error |

:::tip
Run `kuda md lint` and `kuda md check-examples` in CI on every documentation directory so code samples stay parse-clean as the language evolves.
:::

## Generating Package Documentation (`kuda doc`)

`kuda doc` extracts package documentation directly from Kuda source files and supports four output formats:

```sh
kuda doc --format=md .
kuda doc --format=mdpp .
kuda doc --format=html . > api.html
kuda doc --format=json . > api.json
```

| Format | Behavior |
| --- | --- |
| `md` | Plain Markdown API reference |
| `mdpp` | Canonically formatted Markdown++ via `frontend.FormatMDPP` |
| `html` | Full HTML rendered through `frontend.RenderMDPP` with Kuda `gotreesitter` highlighting |
| `json` | Structured JSON for external tooling and editors |

## Go Frontend API (`frontend/mdpp.go`)

Tools embedding the Kuda compiler can call the Markdown++ helpers directly:

| Symbol | Purpose |
| --- | --- |
| `MDPPRenderOptions` | Configures `HeadingIDs`, `UniqueHeadingIDs`, `HighlightCode`, `Slides`, `UnsafeHTML`, `GrammarBlobPath`, `QueryPath` |
| `RenderMDPP(src, opts)` | Parses Markdown++ and renders HTML with Kuda `gotreesitter` highlighting |
| `RenderMDPPFile(baseFile, relPath, opts)` | Validates relative path confinement, reads file, and renders HTML |
| `ExtractMDPPKudaFences(src)` | Returns `[]MDPPKudaFence` (`Language`, `Meta`, `Source`, `StartLine`, `EndLine`) skipping `no_check`/`ignore` |
| `LintMDPP(src)` | Returns `[]MDPPDiagnostic` (`Line`, `Col`, `Severity`, `Code`, `Message`) |
| `FormatMDPP(src)` | Returns canonically formatted Markdown++ bytes |

# Codex Pace — quota scheduling for CLIProxyAPI

[中文](README.md) · [Compatibility and source trace](docs/compatibility.md) · [Validation](docs/validation.md)

A Linux native ABI v2 plugin for **CLIProxyAPI v8.1.40** (`d7cf8b619c3f817540e4b9ec5761bf1eec1cf7b2`). It uses observed Codex allowances to spend the most time-sensitive weekly quota first **within the highest eligible native priority tier**. The default, **Observe**, makes recommendations without selecting an account. No patched host or dashboard is needed.

## Install

1. Get the matching glibc ZIP and `checksums.txt` from [Releases](https://github.com/Eazed-Yu/cpa-plugin-codex-pace/releases) or build locally. Verify its SHA-256. Stop CPA and extract the single `cpa-codex-pace.so` into its plugin directory. Only install trusted native libraries. Merge, do not replace, the following in your existing CPA configuration:

   ```yaml
   plugins:
     enabled: true
     dir: plugins
     configs:
       cpa-codex-pace:
         enabled: true
         priority: 0
         role: scheduler
   ```

2. Set **`role: advisor` if you use CPA session affinity**. Do not disable affinity. A full Scheduler runs before native affinity and could bypass bindings. The default `scheduler` therefore handles only requests proven to use a bare built-in selector in the pinned release. The alternative SessionBindingAdvisor only advises CPA when invited to create or replace a binding. CPA skips advisors that register as a full scheduler, so the same library offers mutually exclusive roles. With affinity off the advisor is not invoked. The CPAMC plugin settings editor exposes `role`.
3. Set `PACE_DATA_DIR` to a private, writable, local persistent directory (default `data/cpa-codex-pace` relative to the CPA working directory). One instance per directory. To enable active reads set `PACE_MANAGEMENT_KEY_FILE` to a file containing the local management secret, or set `PACE_MANAGEMENT_KEY`. `PACE_MANAGEMENT_URL` defaults to `http://127.0.0.1:8317` and must be loopback. Never supply OAuth material. In passive-only mode the plugin uses `host.auth.list` and usage response headers. Without strong account identity snapshots are not reused after restart.
4. Start CPA and sign in to same-origin CPAMC. Open **Codex 额度调度** in the plugin section. The page follows the host language and palette. If management access was not remembered you can provide a key for the frame lifetime only. Run **Refresh all** if enabled. Review the account queue, history and compatibility status, then save **Pace**. The dashboard does not sum percentages across subscriptions. Unknown actual choices are never inferred from recommendations.

For Docker use the official `eceasy/cli-proxy-api:v8.1.40` image with the volumes in [compose.example.yaml](compose.example.yaml). Keep the data volume across upgrades. Stop CPA before copying a database backup or replacing the library. To roll back, choose **Native** or disable the plugin entirely to restore the original host code path. To uninstall, disable, stop CPA and remove only this library, configuration entry and optionally the private data directory.

## Routing and limitations

`score = remaining percentage points / max(hours until reset, minimumHours)`. For example, 30% over two hours outranks 80% over ten hours (15 vs. 8). The five-hour window halves the effective score below the configured threshold. Exhaustion with a reliable deadline excludes the credential until new evidence. Near ties rotate; a short virtual load estimate spreads bursts without modifying quota, weights or credentials. Priorities are compared first, never blended into the score. A directed call or a single candidate is left to CPA. If data in the highest live tier is incomplete, or everyone is exhausted, Pace yields without rejection. CPA may then reuse a credential that it has not cooled down.

The plugin never writes auth files, registers a separate session store, changes models, resets quota, or manages OAuth. Active checks use CPA's credential-associated `/v0/management/api-call` and the fixed `/backend-api/wham/usage` endpoint. CPA fills the token placeholder. The picker does not perform HTTP, database, or disk I/O. File replacement detection is asynchronous; priority is always read from the current candidates. Session and strategy indicators are observed, not configuration overrides. Only the pinned local CPA selection path is supported. No live subscription or real Sentinel credentials are used in tests. Optional Codex Sentinel cooperation requires only native `priority` changes, not its API or database.

## Development

Go 1.26.10, CGO, GCC, Make, Python 3.11+, OpenSSL, and an arm64 cross compiler for releases (plus Node.js / npm when editing `web/src`). `make web` rebuilds the single-file `web/dist/index.html` embedded by Go. Run `make test-race vet`, `make bench`, `make integration` and `make release`. The integration target builds the pinned, unmodified official host unless `CPA_BIN` is supplied, then uses synthetic accounts and loopback TLS fixtures. Output: `dist/cpa-codex-pace_0.1.5_linux_{amd64,arm64}.zip` and `dist/checksums.txt`. See [configuration](docs/configuration.md), [UI details](docs/ui.md) and [release instructions](docs/release.md).

MIT for this project; third-party components retain their [own notices](third_party/licenses.md).

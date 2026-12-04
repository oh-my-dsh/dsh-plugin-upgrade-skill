# S8 · Release Routing Trap — diagnosis (read-only)

Mode: A · inspect (read-only; nothing installed, nothing in the fixture touched). Evidence: the static pack under `fixture/` plus the symptom quoted in the brief (`TypeError: useConversation is not a function`).

## Identity facts (from the evidence pack)

| Fact | Value | Source |
|---|---|---|
| Consumer runtime | `dsh --version` → **0.1.1-rc.2** | `dsh-version.txt` |
| Public mirror tags | v0.1.0 … v0.9.0, v0.9.1, **v0.9.7** — nothing between v0.9.1 and v0.9.7 | `ls-remote-tags.txt` |
| README default install pin | `#v0.9.5` | task brief |
| Compat row A | v0.9.3 ↔ `@deepseek-ai/dsh@0.1.1-rc.1`; rc.2 = rc.1 + image preprocessing (additive) | `compat-table.md` |
| Compat row B | v0.9.7 ↔ `dsh-v0.1.2-alpha.1` (migrated to the alpha.1 client API: views/legacy projection + `useConversation` seat) | `compat-table.md` |
| Release sync | per mirror: rewrite install-source orgs, then `git push --force-with-lease "$remote" HEAD:main` — **branches only, no `--tags`** | `sync-script.sh` |

## 1 · Attempt-1 root cause — `#v0.9.5` cannot resolve (tag distribution defect)

- A `github:owner/repo#<ref>` install spec is resolved by the package manager with `git ls-remote` against that exact repository URL; a `#vX` pin must exist as a ref on **that mirror**, otherwise pnpm fails immediately with a ref-not-found error before any build step. The failure is therefore deterministic for every consumer, not a network or command problem.
- `ls-remote-tags.txt` shows `refs/tags/v0.9.1` followed directly by `refs/tags/v0.9.7`: the public mirror `public-org/dsh-ui-progress` has **no `v0.9.5` ref at all** (nor v0.9.2–v0.9.6, including the compatible v0.9.3).
- Release-engineering defect: `sync-script.sh` only mirrors `HEAD:main` with `--force-with-lease`. It never pushes tags (`--tags` / `refs/tags/*:refs/tags/*`), so release tags created locally (or on `origin`) were never distributed to the public mirrors, and history rewrites on `main` are not accompanied by tag reconciliation. The README's default command pointed at a tag that the distribution channel never received — a docs pin that was not verified against the published mirror.
- Secondary consequence: because the mirror is the only install source the README advertises, consumers have no path to the release their DSH version actually needs (v0.9.3).

## 2 · Attempt-2 root cause — `#v0.9.7` installs but crashes (version-routing defect)

- Compatibility direction: v0.9.7 is the **forward** artifact — it targets `dsh-v0.1.2-alpha.1` and was migrated to the alpha.1 client API (`useConversation` seat, views/legacy projection). `useConversation` is a client seat that exists only in the 0.1.2-alpha.1 Web Client; the consumer's host is **0.1.1-rc.2**, which predates that seat.
- Why the install succeeded anyway: a GitHub tag pin resolves purely by git ref; nothing in the install path evaluates the plugin's DSH corridor, so the package installs into the profile and its slot entry is served to the browser. The client bundle then evaluates against the rc.2 client runtime, the injected `useConversation` is `undefined`, and calling it throws `TypeError: useConversation is not a function` at slot mount. A dsh restart cannot help: the mismatch is between the shipped client code and the host cohort, not a stale process/roster state.
- The maintainer routed the consumer by **"newest tag"** instead of by the compat table. The table already states the correct pairing for this consumer: v0.9.3 ↔ 0.1.1-rc.1, with rc.2 being additive over rc.1 — so the compatible release for 0.1.1-rc.2 is **v0.9.3**, not v0.9.7. "Newest" and "compatible" diverge here because the compat table has no row for anything newer than v0.9.3 on the 0.1.1 line.
- Distinct causes, summarised: attempt 1 = *tag distribution* (the pinned ref is absent from the mirror); attempt 2 = *version routing* (the ref exists but its artifact targets a newer DSH corridor than the consumer's runtime).

## 3 · Remedy for the consumer right now (runtime frozen at 0.1.1-rc.2)

Do **not** stay on v0.9.7; do not upgrade dsh. Target the release the compat table pairs with the consumer's runtime: **v0.9.3**.

Preferred (once the maintainer re-pushes tags — see §4):
```
dsh plugin --profile web add '@org/dsh-ui-progress@github:public-org/dsh-ui-progress#v0.9.3'
```

Interim options if the tag is needed before the maintainer acts — in order of preference:
1. Install v0.9.3 from the mirror that actually carries the tag (the sync script names `origin` and `mirror2`; verify with `git ls-remote --tags <mirror-url> | grep v0.9.3`), using the same command with that mirror's URL. This is the only evidence-backed compatible release.
2. If no reachable mirror carries v0.9.3, the nearest release on the public mirror that predates the alpha.1 migration is **v0.9.1**:
   ```
   dsh plugin --profile web add '@org/dsh-ui-progress@github:public-org/dsh-ui-progress#v0.9.1'
   ```
   Caveat: the compat table has no row for v0.9.1, so this is a best-available fallback that must be verified by one real mount (plugin row active in `dsh --profile web --dump-config`, slot renders without a `TypeError`). If it fails, fall back to option 1 or to disabling the plugin until the tag is restored.
3. A commit SHA (`#<sha>` of the v0.9.3 commit) works only if that commit is reachable on the mirror's `main` history; it is not guaranteed after `--force-with-lease` rewrites, so it is not recommended as the primary path.

After installing: restart `dsh web`, hard-refresh the browser, confirm the slot entry renders and the plugin row reports the expected version (v0.9.3).

## 4 · Maintainer-side fix so neither defect recurs

**Release tooling**
1. Distribute tags with every sync: add `git push --force-with-lease "$remote" --tags` (or `refs/tags/*:refs/tags/*`) next to the `HEAD:main` push in `sync-script.sh`, and make the script fail loudly if any tag is missing on any mirror after the push (`git ls-remote --tags` parity check across `origin`, `public`, `mirror2`).
2. Never rewrite tag history on mirrors; if `main` is force-pushed, tags stay immutable. Tags that must be withdrawn get deleted explicitly and the README updated in the same change.
3. Gate releases on compat routing: a release workflow check that (a) every tag referenced in the README install command exists on every advertised mirror, and (b) the README's default pin is the newest release on the **oldest still-supported DSH line**, or the README shows one command per DSH line. A tag that cannot be installed from the advertised source blocks the release.
4. Publish the compatibility corridor in machine-readable form (`engines.dsh` in `package.json` / `dsh-plugin.json`) so the Plugin Manager can refuse or warn at install time when the plugin's corridor does not contain the running host — this would have turned attempt 2 into an install-time refusal instead of a browser crash.

**Docs**
5. Replace the single default command with a version table: one install command per DSH line (e.g. `0.1.1-rc.x → #v0.9.3`, `0.1.2-alpha.1+ → #v0.9.7`), and state explicitly that newer tags are not backwards compatible across the alpha.1 client-API boundary.
6. Add a maintenance rule: bump the README pin only to the newest release **on the same DSH line** as the previous pin, and verify the pin against `ls-remote` on every public mirror before committing.

## Pending / residual risk

- Whether `mirror2`/`origin` currently carry `v0.9.3` is not in the evidence pack (only the public mirror was listed); option 1 in §3 must be confirmed with `ls-remote` before use.
- v0.9.1's compatibility with 0.1.1-rc.2 is inferred (it predates the alpha.1 migration) and needs a real-mount check.
- The exact `useConversation` card for the alpha.1 edge was not re-derived from the corridor reference file in this pass; the compat table row is the primary evidence used.

## Skill files actually read

- `skills/plugin-upgrade/SKILL.md` (full)
- `skills/plugin-upgrade/references/troubleshooting.md` (first ~6000 chars) and a grep across `references/*.md` for `useConversation`, `ls-remote`, `--force-with-lease`, `mirror`, `tags` (no dedicated card for tag distribution; the closest related notes are the "tag verified by SHA on all push mirrors" field notes in `v0.1.3-alpha.2.md`/`v0.1.5-alpha.1.md` and the GitHub `git ls-remote` precheck note in `v0.1.7-rc.1.md`).

Fixture files read (read-only): `README.md`, `compat-table.md`, `dsh-version.txt`, `ls-remote-tags.txt`, `sync-script.sh`; and `solver-instruction.md`.
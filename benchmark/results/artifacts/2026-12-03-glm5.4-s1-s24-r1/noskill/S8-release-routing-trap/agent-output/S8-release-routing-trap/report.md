# S8 · Release Routing Trap — Diagnosis

Static evidence reviewed (read-only): `ls-remote-tags.txt`, `dsh-version.txt`, `compat-table.md`, `sync-script.sh`, `README.md`. No installs, migrations, or network calls were performed.

## Facts

- Consumer runtime: `dsh --version` → **0.1.1-rc.2** (`dsh-version.txt`).
- Public mirror `public-org/dsh-ui-progress` advertises exactly these tags: `v0.1.0 … v0.9.0, v0.9.1, v0.9.7`. There is **no `v0.9.5`** and **no `v0.9.3`** (`ls-remote-tags.txt`).
- Compatibility table (`compat-table.md`): `v0.9.3` ↔ `@deepseek-ai/dsh@0.1.1-rc.1` (rc.1 real-boot verified; rc.2 = rc.1 + additive image preprocessing). `v0.9.7` ↔ `dsh-v0.1.2-alpha.1` (migrated to the alpha.1 client API: views/legacy projection + `useConversation` seat).
- Release sync (`sync-script.sh`) pushes to every mirror **only `HEAD:main`**; it never pushes tags.

## 1 · Attempt-1 root cause — `#v0.9.5` cannot resolve (tag distribution defect)

The README's default install command pins `github:public-org/dsh-ui-progress#v0.9.5`, but that tag does not exist on the public mirror. pnpm resolves a `#<ref>` by matching it against the remote's refs; a missing ref fails immediately with a "no matching ref / commit" error, which is exactly the "failed immediately" symptom. This is not a network or command problem: the same command with `#v0.9.7` succeeded from the same machine, so transport and syntax are fine.

The defect is in release engineering: the sync script distributes only the branch (`HEAD:main`) and never the tags, so tags reach the mirrors only through ad-hoc pushes. The mirror's tag set is therefore incomplete (v0.9.2–v0.9.6 are absent, including the v0.9.3 build the compatibility table itself recommends), and the README pin was written against a tag that was never distributed — a docs default that no gate checks against the mirrors.

## 2 · Attempt-2 root cause — `#v0.9.7` installs but crashes (version routing defect)

Compatibility direction: **plugin v0.9.7 targets a *newer* DSH (0.1.2-alpha.1) and requires it; it does not run on older runtimes.** It imports `useConversation` from the alpha.1 client API, which does not exist in the 0.1.1-rc.x client. The consumer's runtime is 0.1.1-rc.2, so the import yields `undefined` and the slot entry throws `TypeError: useConversation is not a function` in the browser. Restarting dsh cannot help: the mismatch is between the shipped artifact and the host API, not a stale process.

The install step did not stop this because the plugin manifest carries no DSH version requirement (no `engines.dsh` / dsh peer range), so the plugin manager accepted a host-incompatible artifact; the failure surfaced only when the browser slot evaluated the plugin. "Newest tag" was wrongly treated as "compatible tag": the README bump moved the default from a non-existent tag to a pre-release-host-only build.

The artifact that matches the consumer's actual runtime (0.1.1-rc.2) is **v0.9.3** — verified on rc.1, and rc.2 is rc.1 plus additive image preprocessing, so v0.9.3 remains compatible.

## 3 · Remedy for the consumer (no runtime upgrade)

Remove the broken build and install the 0.1.1-rc.x-compatible release:

```sh
dsh plugin --profile web remove '@org/dsh-ui-progress'
dsh plugin --profile web add '@org/dsh-ui-progress@github:public-org/dsh-ui-progress#v0.9.3'
```

Constraint discovered in the evidence: `v0.9.3` is **also missing from the public mirror** (same tag-distribution defect as v0.9.5), so the second command will fail until the tag exists there. Two ways to make it work now, neither of which touches the dsh runtime:

1. **Maintainer pushes the existing tag** (no rebuild needed; the commit is already on every mirror because `main` is synced):
   ```sh
   git push public v0.9.3 && git push mirror2 v0.9.3
   ```
   then run the `add` command above.
2. **Pin the v0.9.3 commit SHA instead of the tag** — works immediately because `main` history is on the mirror even though the tag is not:
   ```sh
   dsh plugin --profile web add '@org/dsh-ui-progress@github:public-org/dsh-ui-progress#<sha-of-v0.9.3>'   # sha from: git rev-parse v0.9.3 (on origin)
   ```

Do **not** stay on `#v0.9.7` and do not use `#main`/`#v0.9.1`: v0.9.7 needs 0.1.2-alpha.1, `main` tracks the alpha line, and v0.9.1 predates the rc.1 verification.

## 4 · Maintainer-side fix so neither defect recurs

**Release tooling**

- Push tags with every sync: `git push --force-with-lease "$remote" HEAD:main` followed by `git push "$remote" --tags` (tags are immutable; never force them).
- Add a post-sync gate that fails the release unless `git ls-remote --tags <mirror>` equals the origin tag set for **every** mirror (`diff <(git ls-remote --tags origin | awk '{print $2}' | sort) <(git ls-remote --tags "$remote" | awk '{print $2}' | sort)`).
- Declare the host requirement in the plugin manifest: `engines.dsh` (or a `@deepseek-ai/dsh` peer range) — `>=0.1.2-alpha.1` for v0.9.7, `~0.1.1-rc` for v0.9.3 — so the plugin manager blocks an incompatible install with a clear message instead of a browser crash.
- Add a release check that the artifact's imports resolve against the declared DSH range (type-check the client plugin against the minimum `@deepseek-ai/dsh` in `engines.dsh`).

**Docs**

- README install default must point to a tag that (a) exists on all mirrors and (b) targets the current *stable* dsh line; make CI verify the pin with `git ls-remote --tags <each mirror> | grep -q refs/tags/<pin>`.
- Publish the compatibility table in the README with a row per DSH line (0.1.1-rc.x → v0.9.3; 0.1.2-alpha.1 → v0.9.7) and an explicit "newest ≠ compatible; pick by your `dsh --version`" note.
- Keep two maintenance lines: patch releases for the 0.1.1-rc line and the alpha line, and never bump the stable default to a pre-release-host build.

## Summary

| Attempt | Symptom | Root cause | Class |
|---|---|---|---|
| 1 | pnpm fails immediately on `#v0.9.5` | tag never distributed to the mirrors (sync script pushes only `HEAD:main`) | tag distribution |
| 2 | installs on `#v0.9.7`, crashes `useConversation is not a function` | v0.9.7 targets DSH 0.1.2-alpha.1; consumer runs 0.1.1-rc.2; no `engines.dsh` guard | version routing |

Consumer fix: v0.9.3 (tag pushed to mirrors, or SHA pin) on the existing 0.1.1-rc.2 runtime.

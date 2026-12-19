# Release diagnosis for the web profile

**Consumer decision.** Keep DSH `0.1.1-rc.2` and select plugin `v0.9.3`. The supplied evidence identifies no immediately usable install command from the named public mirror. That mirror lacks the compatible tag too.

## 1. Why the README pin failed

The README command asks pnpm to resolve the exact Git ref `refs/tags/v0.9.5` on `public-org/dsh-ui-progress`. The mirror’s tag inventory jumps from `v0.9.1` to `v0.9.7`. The release loop visits every remote but its sole push refspec is `HEAD:main`, which updates a branch. It has no explicit step to distribute release tags or check their arrival. A release commit can therefore reach a mirror while its advertised tag remains absent. The inventory establishes the missing ref on this mirror only. (Evidence: `ls-remote-tags.txt:1–14`, `sync-script.sh:2–6`.)

## 2. Why the newest release installed and then crashed

Plugin `v0.9.7` exists on the mirror, so pnpm could resolve the install. Its web slot was migrated to the **DSH 0.1.2-alpha.1** client API and expects a callable `useConversation`. The consumer runs **DSH 0.1.1-rc.2**, whose older client does not supply that hook as expected. The browser fails when the slot invokes it. Restarting reloads the same plugin/runtime pairing. (Evidence: `ls-remote-tags.txt:14`, `compat-table.md:5–6`, `dsh-version.txt:1–2`, and the browser error reported in the brief.)

## 3. Restore service on the frozen runtime

Use plugin `v0.9.3` for the 0.1.1 RC line. The compatibility table records a real boot on rc.1 and describes rc.2’s image-preprocessing change as additive. This supports the rc.2 route by inference; an rc.2 mount has yet to be verified. The table supplies no compatibility claim for `v0.9.1` or `v0.9.5`.

Obtain the authentic `v0.9.3` release from a maintainer-verified source, or have the maintainer backfill its tag on the advertised mirror. The evidence supplies neither a verified alternate repository URL nor a commit SHA. Once the public mirror exposes the verified tag, replace the web profile’s `v0.9.7` selection with this pin:

```sh
dsh plugin --profile web add '@org/dsh-ui-progress@github:public-org/dsh-ui-progress#v0.9.3'
```

Check that the profile resolves a single active copy at `v0.9.3`, restart the web profile, and open a conversation to confirm that its progress slot renders on rc.2.

## 4. Prevent both failures

1. Make immutable release tags explicit release artifacts. Backfill missing advertised and supported tags, including `v0.9.5` and `v0.9.3`, from verified historical releases. For each remote, push the intended tag explicitly (e.g. `git push "$remote" "refs/tags/$tag:refs/tags/$tag"`). If mirror-specific source rewrites change commit IDs, map and verify each mirror’s intended release commit. Never repoint an existing tag on mismatch. Gate release announcements and docs on checking every advertised tag through `git ls-remote --tags` against each public URL and verifying its release target.
2. Put `dsh --version` first in the README. Provide a compatibility table with exact, mirror-verified install commands per runtime, including plugin `v0.9.3` for 0.1.1 RC and `v0.9.7` for 0.1.2-alpha.1. Distinguish directly tested versions from inferred compatibility. Generate or check README pins from this table and smoke-test a real web slot mount on each supported runtime before labeling the pairing verified.

**Scope and skill use.** Used the supplied plugin-upgrade skill’s Mode A read-only workflow to distinguish package identity, Git source, release availability and runtime compatibility. Compared the release script’s comments with its executed refspec and the compatibility claims with the recorded runtime. Only the static pack was inspected for case evidence. Live Git queries, installation, migration, publishing and runtime tests were outside scope. No fixture changes or rollback were required.

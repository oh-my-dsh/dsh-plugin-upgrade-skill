# Release diagnosis for the frozen web profile

## Attempt 1 — public mirror missing the README pin

The public mirror's tag inventory in `ls-remote-tags.txt` jumps from v0.9.1 to v0.9.7. The requested ref `refs/tags/v0.9.5` is absent, so pnpm cannot resolve the Git dependency. In `sync-script.sh` the only push refspec is `HEAD:main`. That updates the branch on each remote but does not explicitly publish release tag refs. The release process could therefore update the README on the mirror while leaving its pin unresolvable. The inventory establishes the gap on public-org only.

## Attempt 2 — alpha.1 plugin on an rc.2 runtime

The same inventory contains v0.9.7, explaining why the download succeeds. In `compat-table.md`, plugin v0.9.7 targets DSH v0.1.2-alpha.1 and expects its client API, including the useConversation hook. The consumer runs DSH 0.1.1-rc.2 (`dsh-version.txt`). Calling the expected alpha.1 hook on that older client accounts for the reported browser exception. Restarting loads the same incompatible versions.

## Consumer recovery

Use **plugin v0.9.3** with the frozen runtime. Its rc.1 boot was verified, and the compatibility table describes rc.2 as rc.1 plus additive image preprocessing. Compatibility with rc.2 is inferred on that basis. There is a second missing public ref: the inventory also lacks v0.9.3. An unconditional public-org install command cannot work from the recorded state.

For immediate recovery, obtain the authenticated v0.9.3 release commit from the maintainer and install from a reachable mirror that actually serves it. The second mirror's owner, tag inventory and commit SHA are not in the evidence. If the maintainer confirms v0.9.3 on that mirror, substitute its verified GitHub owner/repo for public-org/dsh-ui-progress in the command below. Alternatively the maintainer can backfill the verified v0.9.3 tag on public-org. Once that ref is visible there, run:

```sh
dsh plugin --profile web add '@org/dsh-ui-progress@github:public-org/dsh-ui-progress#v0.9.3'
```

Reload the web profile and open the slot to confirm recovery. No DSH upgrade is required. The evidence provides no compatibility assignment for v0.9.1 or v0.9.5.

## Release and documentation changes

* Reconcile historical README pins and supported releases against both mirrors, including v0.9.3 and v0.9.5. Recover release targets from authoritative history. If a pin cannot be authenticated, correct the documentation instead of inventing its target.
* Make the release job publish the branch and explicit release tag ref to every mirror. Where install-source rewriting changes the commit, tag the intended mirror-specific release commit. Preserve existing release tags and fail on a conflicting target. Check the tag and its resolved commit with git ls-remote on each destination. Verify every documented install pin resolves before announcing the release or exposing updated commands. A failure on either mirror blocks publication of release instructions.
* Route the README by the output of dsh --version. Show separate, mirror-verified commands for DSH 0.1.1-rc.1/rc.2 (plugin v0.9.3) and DSH 0.1.2-alpha.1 (plugin v0.9.7). Generate the pins from the maintained compatibility table, record which runtimes have passed a real boot, and gate each advertised pairing on a web-profile install and slot-render smoke test.

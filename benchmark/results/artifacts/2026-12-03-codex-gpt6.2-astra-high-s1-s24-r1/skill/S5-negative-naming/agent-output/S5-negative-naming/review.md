# Naming review for dsh-greet 0.1.0

The short plugin name `greet` is compatible with the declared convention. The generic service and skill names warrant collision advice. The declaration establishes no compatibility error. Registry status is **unknown / not checked** for every identifier.

| Surface and declared value | Verdict | Reason |
|---|---|---|
| Plugin name `greet` | Collision recommendation only | The official short-name form is valid. An owner prefix is optional if the author wants to reduce ambiguity. |
| Namespace `acme` and coordinate `acme/greet` | Needs registry context | The two coordinate segments agree with the declared namespace and plugin name. Ownership and prior claims need registry evidence. |
| Package `dsh-greet` | Needs registry context | The manifest’s packageName matches package.json exactly. This establishes local identity only. |
| Loader ID `acme-greet` | Needs registry context | The ID already includes the namespace and plugin name. Another installed loader could use the same ID. |
| Service `search` | Collision recommendation | This generic, unprefixed service key could overlap another provider in the same host. Consider a plugin-specific key if the service is private to this plugin. This is a warning. |
| Tool `acme_greet_hi` | Needs registry context | Its plugin prefix distinguishes it locally. A target tool catalog is needed to check existing registrations. |
| Command `acme-greet-hi` | Needs registry context | The command includes the plugin prefix. Uniqueness depends on the target command catalog. |
| Skill `greet` | Collision recommendation | The short name could coincide with another installed skill. Consider a qualified name if consumers select skills by bare name. Its reuse as the plugin name is across two different surfaces. |
| Skill provider `acme-greet-filesystem` | Needs registry context | The provider ID includes the plugin prefix. Other providers in the target inventory are unknown. |
| Event `web-search/ready` | Needs registry context (informational shared channel) | Multiple plugins can intentionally use the same event. The name alone establishes neither an exclusive claim nor a conflict. Interoperability depends on the publisher and subscriber contracts. |
| Settings namespace `acme-greet` | Needs registry context | It includes the owner and plugin name. Its reuse as a loader ID is across different surfaces. Check other settings registrations for overlap. |
| Exact route `/api/plugins/acme-greet/hi` | Needs registry context | The path is plugin-qualified. A target host route table would be needed to establish overlap with an existing handler. |

Evidence came from package.json, dsh-plugin.naming.json and the fixture README. The README identifies the shared event convention. The manifest supplies names only, with no registry snapshot, profile inventory, or event contract. Global availability, reservation and existing registrations are unconfirmed. The package's private flag identifies test material and carries no evidence of name ownership.

Applied the supplied plugin-upgrade skill in Mode A for read-only inspection. The naming-only scope excluded version migration, build, installation, reproduction and runtime validation. The only write was this report.

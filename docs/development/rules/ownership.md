# Architecture and ownership

Use the [owner map](../DEVELOPMENT.md#finding-the-owner-of-a-change) before introducing a module.

- Start with the feature that owns the invariant. Put reusable operations behind its service
  or the existing Core entry. Adapters translate input, state and errors. They must not recreate
  domain validation, persistence or a second registry.
- Compose at the application boundary. Keep domain logic independent of UI, transport and process
  lifetime. Share a helper only where meaning and change reasons agree. Resolve a cycle by moving
  responsibility to its owner, not by hiding the dependency behind a dynamic import.
- Resolve the selected scope before opening Core. Preserve owner keys through aggregate reads,
  selections, links, caches and writes. See [scope contracts](../standards.md#scope-and-transport).
- Keep the embedded engine independently maintainable. Integrate through declared package exports
  and the work-source adapter. Do not import host internals into the engine, grant a new capability
  through an adapter, or introduce a second server or initialization flow.
- For changed ownership inspect both callers and consumers, including packaged workers. Correct
  affected map records via the [architecture instructions](../../../AGENTS.md#devkit-architecture)
  within the authorized scope.

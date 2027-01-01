# Architecture and ownership

Trace the affected entry point through its [owner](../DEVELOPMENT.md#finding-the-owner-of-a-change)
and back to each consumer. Check shared helpers, invalidation, lifecycle and platform
variants. Follow the dependencies far enough to identify other sites with the same risk.

- Start with the feature that owns the invariant. Put reusable operations behind its service
  or the existing Core entry. Adapters translate input, state and errors. They must not recreate
  domain validation, persistence or a second registry.
- Compose at the application boundary. Keep domain logic independent of UI, transport and process
  lifetime. Share a helper only where meaning and change reasons agree. Break cycles at the owning
  boundary. A dynamic import cannot fix an ownership cycle.
- Resolve the selected scope before opening Core. Preserve owner keys through aggregate reads,
  selections, links, caches and writes. See [scope contracts](../standards.md#scope-and-transport).
- Keep the embedded engine independently maintainable. Integrate through declared package exports
  and the work-source adapter. Do not import host internals into the engine, grant a new capability
  through an adapter, or introduce a second server or initialization flow.
- Include packaged workers and exports when the dependency reaches them. Correct
  affected map records via the [architecture instructions](../../../AGENTS.md#devkit-architecture)
  within the authorized scope.

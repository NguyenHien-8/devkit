---
type: Groma Flow
title: Scan and reconcile architecture
groma:
  id: scan-and-reconcile-architecture
---

DevKit runs the configured scanners against source files. The engine compares their observations with the saved map, keeps curated file ownership and writes the updated OKF records for review in Git.

## Steps

| From | To | Action |
| --- | --- | --- |
| [Commands](../systems/devkit-md/containers/devkit-cli/components/commands.md "commands") | [Groma architecture engine](../systems/devkit-md/containers/devkit-cli/components/groma.md "groma") | Dispatches devkit architecture scan |
| [Groma architecture engine](../systems/devkit-md/containers/devkit-cli/components/groma.md "groma") | [Source scanners](../systems/devkit-md/containers/devkit-cli/components/groma-scanners.md "groma-scanners") | Collects observations from the configured scanners |
| [Source scanners](../systems/devkit-md/containers/devkit-cli/components/groma-scanners.md "groma-scanners") | [Architecture analysis](../systems/devkit-md/containers/devkit-cli/components/groma-analysis.md "groma-analysis") | Matches observations to existing elements and checks drift |
| [Architecture analysis](../systems/devkit-md/containers/devkit-cli/components/groma-analysis.md "groma-analysis") | [OKF architecture model](../systems/devkit-md/containers/devkit-cli/components/groma-okf.md "groma-okf") | Writes the reconciled records and derived relationships |

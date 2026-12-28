import { parseScannerDiscovery } from '@groma/scanner'
import type { ScannerDiscoveryRule } from '@groma/scanner'

import manifests from './official-scanners.json' with { type: 'json' }

export interface OfficialScanner {
  id: string
  package: string
  technologies: string[]
  description: string
  rules: ScannerDiscoveryRule[]
}

/** Embedded metadata describes detection, never claims a release is published. */
export function scannerCatalogEntry(manifest: {
  name: string; version: string; description: string; private?: boolean
  groma: { scanner: { id: string; discovery: unknown } }
}): OfficialScanner {
  const discovery = parseScannerDiscovery(manifest.groma.scanner.discovery)
  return {
    id: manifest.groma.scanner.id, package: manifest.name, description: manifest.description,
    technologies: discovery.technologies, rules: discovery.rules,
  }
}

// Only detection metadata from the upstream scanner manifests is bundled.
// The configured package version and the installed scanner remain external.
export const officialScannerCatalog: readonly OfficialScanner[] = manifests.map(scannerCatalogEntry)

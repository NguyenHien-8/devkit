import type { ScannerDiscoveryRule } from '@groma/scanner'
import { parseScannerDiscovery } from '@groma/scanner'
import ada from '../../../../../plugins/scanners/ada/package.json'
import angular from '../../../../../plugins/scanners/angular/package.json'
import blood from '../../../../../plugins/scanners/blood/package.json'
import c from '../../../../../plugins/scanners/c/package.json'
import cobol from '../../../../../plugins/scanners/cobol/package.json'
import cpp from '../../../../../plugins/scanners/cpp/package.json'
import csharp from '../../../../../plugins/scanners/csharp/package.json'
import dart from '../../../../../plugins/scanners/dart/package.json'
import elixir from '../../../../../plugins/scanners/elixir/package.json'
import go from '../../../../../plugins/scanners/go/package.json'
import java from '../../../../../plugins/scanners/java/package.json'
import javascript from '../../../../../plugins/scanners/javascript/package.json'
import kotlin from '../../../../../plugins/scanners/kotlin/package.json'
import mojo from '../../../../../plugins/scanners/mojo/package.json'
import mql5 from '../../../../../plugins/scanners/mql5/package.json'
import nasm from '../../../../../plugins/scanners/nasm/package.json'
import php from '../../../../../plugins/scanners/php/package.json'
import python from '../../../../../plugins/scanners/python/package.json'
import r from '../../../../../plugins/scanners/r/package.json'
import react from '../../../../../plugins/scanners/react/package.json'
import ruby from '../../../../../plugins/scanners/ruby/package.json'
import rust from '../../../../../plugins/scanners/rust/package.json'
import scala from '../../../../../plugins/scanners/scala/package.json'
import swift from '../../../../../plugins/scanners/swift/package.json'
import typescript from '../../../../../plugins/scanners/typescript/package.json'
import vue from '../../../../../plugins/scanners/vue/package.json'

export interface OfficialScanner {
  id: string
  package: string
  technologies: string[]
  description: string
  rules: ScannerDiscoveryRule[]
}

/** Embedded metadata describes detection, never claims a release is published. */
export function scannerCatalogEntry(manifest: {
  name: string
  version: string
  description: string
  private?: boolean
  groma: { scanner: { id: string; discovery: unknown } }
}): OfficialScanner {
  const discovery = parseScannerDiscovery(manifest.groma.scanner.discovery)
  return {
    id: manifest.groma.scanner.id,
    package: manifest.name,
    description: manifest.description,
    technologies: discovery.technologies,
    rules: discovery.rules,
  }
}

// This is the official selection. Imported JSON is embedded by the DevKit build.
// Detection and compatibility information live exclusively in the selected packages.
export const officialScannerCatalog: readonly OfficialScanner[] = [
  typescript,
  java,
  scala,
  kotlin,
  c,
  cpp,
  ada,
  dart,
  mql5,
  mojo,
  blood,
  cobol,
  nasm,
  angular,
  vue,
  react,
  csharp,
  go,
  rust,
  python,
  php,
  swift,
  javascript,
  r,
  ruby,
  elixir,
].map(scannerCatalogEntry)

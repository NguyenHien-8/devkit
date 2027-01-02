import type { ScannerPlugin } from '@groma/scanner'
import * as ts from '../../framework-compiler.ts'
import { readTypeScriptOutline } from '../../typescript-outline.ts'
import { angularSourceFiles } from './project.ts'
import { checkAngularReadiness, scanAngular } from './scan.ts'

export { scanAngular } from './scan.ts'

export default {
  id: 'angular',
  checkReadiness: checkAngularReadiness,
  listSourceFiles: (root, _settings, candidates) => angularSourceFiles(root, candidates),
  // Templates and stylesheets in a component's Code declare nothing.
  readCodeStructure: (root, references) =>
    ts.withCompiler(
      root,
      () =>
        readTypeScriptOutline(
          ts,
          root,
          references.filter(reference => reference.file.endsWith('.ts')),
        ),
      true,
    ),
  scan: scanAngular,
} satisfies ScannerPlugin

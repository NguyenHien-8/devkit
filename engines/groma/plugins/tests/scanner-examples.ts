import { readdir, rename } from 'node:fs/promises'
import path from 'node:path'

export const examples: Record<string, string> = {
  r: 'r-source',
  c: 'c-source',
  cpp: 'cpp-source',
  ada: 'ada-source',
  mql5: 'mql5-source',
  mojo: 'mojo-source',
  blood: 'blood-source',
  ruby: 'ruby-coverage',
  elixir: 'elixir-mix',
  typescript: 'operation-wiring',
  python: 'python-project',
  java: 'java-maven',
  go: 'go-module',
  javascript: 'javascript-source',
  rust: 'rust-semantic',
  csharp: 'csharp-operations',
  angular: 'angular-output',
  react: 'react-callback',
  vue: 'vue-output',
  php: 'php-source',
  scala: 'scala-sbt-single',
  kotlin: 'kotlin-source',
  dart: 'dart-source',
  swift: 'swift-source',
  cobol: 'cobol-source',
  nasm: 'nasm-source',
}

export async function prepareFiles(root: string): Promise<void> {
  for (const entry of await readdir(root, { withFileTypes: true })) {
    const file = path.join(root, entry.name)
    if (entry.isDirectory()) await prepareFiles(file)
    else if (entry.name.endsWith('.fixture')) await rename(file, file.slice(0, -'.fixture'.length))
  }
}

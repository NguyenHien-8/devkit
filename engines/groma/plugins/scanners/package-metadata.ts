import engine from '../../package.json'

export function scannerRepository(id: string) {
  return { ...engine.repository, directory: `engines/groma/plugins/scanners/${id}` }
}

/** Keep the scanner's package metadata. Bundled adapters supply their own entry points and runtime. */
export function scannerMetadata(source: Record<string, unknown>) {
  const {
    dependencies,
    devDependencies,
    optionalDependencies,
    peerDependencies,
    scripts,
    exports,
    groma,
    ...metadata
  } = source
  return metadata
}

import engine from '../../package.json'

export function scannerRepository(id: string) {
  return { ...engine.repository, directory: `engines/groma/plugins/scanners/${id}` }
}

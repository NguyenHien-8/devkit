import dark from '../../../../../../../.github/assets/devkit-lockup-dark.svg' with { type: 'text' }
import light from '../../../../../../../.github/assets/devkit-lockup-light.svg' with { type: 'text' }

// Keep one SVG in the header so the same layout applies to both themes.
export const lockup = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 335 120" aria-label="DevKit" role="img">
  <style>.devkit-dark{display:var(--dark-logo,inline)}.devkit-light{display:var(--light-logo,none)}</style>
  <g class="devkit-light">${light}</g><g class="devkit-dark">${dark}</g>
</svg>`

/** The static SVG renderer has neither a document theme nor media queries. */
export function coverLockup(scheme: 'light' | 'dark'): string {
  return scheme === 'dark' ? dark : light
}

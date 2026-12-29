import light from '../../../../../../../.github/assets/devkit-lockup-light.svg' with { type: 'text' }
import dark from '../../../../../../../.github/assets/devkit-lockup-dark.svg' with { type: 'text' }

// Keep one SVG in the header so the same layout applies to both themes.
export const lockup = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 335 120" aria-label="DevKit" role="img">
  <style>.devkit-dark{display:none}@media(prefers-color-scheme:dark){html:not([data-theme]) .devkit-dark{display:inline}html:not([data-theme]) .devkit-light{display:none}}html[data-theme="devkit-dark"] .devkit-dark{display:inline}html[data-theme="devkit-dark"] .devkit-light{display:none}</style>
  <g class="devkit-light">${light}</g><g class="devkit-dark">${dark}</g>
</svg>`

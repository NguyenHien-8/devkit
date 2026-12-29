/** The DevKit document mark, shared by Live work and generic task badges. */
export const DEVKIT_MARK = '<span class="devkit-mark" aria-hidden="true"></span>'

export const devkitMarkCss = `
  .devkit-mark {
    display: inline-block; width: 18px; height: 22px; flex: none;
    background: var(--devkit-mark-image) center / contain no-repeat;
  }
`

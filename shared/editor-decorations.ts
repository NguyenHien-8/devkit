import { type DecorationSet, type EditorView, ViewPlugin, type ViewUpdate } from "@codemirror/view";
export function viewportDecorations(build: (view: EditorView) => DecorationSet) {
	return ViewPlugin.fromClass(
		class {
			decorations: DecorationSet;
			constructor(view: EditorView) {
				this.decorations = build(view);
			}
			update(update: ViewUpdate) {
				if (update.docChanged || update.viewportChanged) this.decorations = build(update.view);
			}
		},
		{ decorations: (plugin) => plugin.decorations },
	);
}

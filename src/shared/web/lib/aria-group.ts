// Named groups within composite widgets (board lanes and listbox options)
// are not form controls. A fieldset also changes the layout of flex children.
export function namedGroup(name: { "aria-label": string } | { "aria-labelledby": string }) {
	return { role: "group", ...name } as const;
}

/** Quote one argument for the shell commands printed by both CLIs. */
export function quoteShellArgument(argument: string): string {
	return /^[\w@+:,./-]+$/.test(argument) ? argument : `'${argument.replaceAll("'", "'\\''")}'`;
}

export function errorMessage(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}

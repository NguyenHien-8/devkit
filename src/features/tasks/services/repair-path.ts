import { relative, sep } from "node:path";

export function projectRelativePath(rootDir: string, path: string): string {
	return relative(rootDir, path).split(sep).join("/");
}

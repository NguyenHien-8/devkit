import { join } from "node:path";

export function getTestCliPath(): string {
	return process.env.DEVKIT_TEST_CLI_BUNDLE?.trim() || join(process.cwd(), "src", "app", "cli.ts");
}

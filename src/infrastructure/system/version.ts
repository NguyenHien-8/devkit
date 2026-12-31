import packageJson from "../../../package.json" with { type: "json" };

declare const __EMBEDDED_VERSION__: string | undefined;

export async function getVersion(): Promise<string> {
	return typeof __EMBEDDED_VERSION__ === "undefined" ? packageJson.version : __EMBEDDED_VERSION__;
}

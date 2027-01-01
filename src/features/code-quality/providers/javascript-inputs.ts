import { existsSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { isWithin } from "../../../shared/path-within.ts";
import type { Provider } from "../domain/provider.ts";

import { testExecutable } from "./profiles.ts";

export function javascriptInputs(check: "biome" | "types" | "test"): Provider["inputs"] {
	return async (
		{ core, root, source },
		{ file },
		{ include, record, limit, signal, paths: inventory },
		selection,
		plan,
	) => {
		const paths = [
			"package.json",
			"bun.lock",
			"bun.lockb",
			"package-lock.json",
			"yarn.lock",
			"pnpm-lock.yaml",
			"bunfig.toml",
			"tsconfig.json",
			"biome.json",
			"biome.jsonc",
			".editorconfig",
			".gitignore",
		];

		let checkout = source;
		while (!existsSync(join(checkout, ".git")) && dirname(checkout) !== checkout) checkout = dirname(checkout);
		if (existsSync(join(checkout, ".git"))) {
			const packages = (await inventory()).filter(
				(p) => p.endsWith("/package.json") && !/(^|\/)(node_modules|vendor|fixtures|dist)\//.test(p),
			);
			for (const manifest of packages) {
				const directory = dirname(manifest);
				if (!isWithin(root, resolve(root, directory))) throw new Error("Invalid package path.");
				for (const name of [
					"package.json",
					"tsconfig.json",
					"bun.lock",
					"bunfig.toml",
					".gitignore",
					"biome.json",
					"biome.jsonc",
				]) {
					const path = join(directory, name);
					if (existsSync(join(root, path))) paths.push(path);
				}
				if (existsSync(join(root, directory, "node_modules"))) limit("installed-dependencies");
			}
		}
		if (check === "test") {
			if (file) {
				paths.push(file);
				// A test may import the owner configuration as fixture data. Keep that
				// input even when only a policy threshold or its formatting changes.
				const policy = join(core.fs.devkitDir, "quality.json");
				if (
					existsSync(policy) &&
					isWithin(root, policy) &&
					(await core.fs.readProjectFileText(resolve(root, file))).includes("quality.json")
				)
					paths.push(relative(root, policy));
			}
			for (const pass of selection?.passes ?? []) paths.push(...pass.files.map((path) => "./" + path));
		}
		for (const path of paths) await include(path);
		if (check !== "biome") {
			for (const path of [".env", ".env.local", ".env.test", ".env.test.local"]) await include(path);
			for (const [key, value] of Object.entries(process.env).sort(([a], [b]) => a.localeCompare(b))) {
				if (
					!/^(?:(?:[A-Z0-9]+_)*TEST_[A-Z0-9_]+|CI|RUN_INTERACTIVE_TUI_TESTS|NODE_ENV|NODE_OPTIONS|BUN_OPTIONS|PATH)$/i.test(
						key,
					)
				)
					continue;
				record([key, value]);
			}
			// Only the launching environment can name a trusted executable outside the checkout.
			for (const env of [process.env, ...(Array.isArray(plan) ? plan : []).map((pass) => pass.env ?? {})]) {
				for (const [key, value] of Object.entries(env)) {
					if (!value || !testExecutable.test(key)) continue;
					const path = env === process.env && !/[\\/]/.test(value) ? (Bun.which(value, { cwd: root }) ?? value) : value;
					const bundle = /_BUNDLE$/i.test(key);
					const physical = await include(path, env === process.env);
					if (!physical) limit("unresolved-executable");
					else if (env !== process.env)
						selection?.executables.push({ path: relative(root, resolve(root, path)).split(sep).join("/"), bundle });
					if (bundle) limit("bundle-assets");
				}
			}
			if (selection && !plan) {
				for (const executable of selection.executables) {
					if (!(await include(executable.path))) limit("unresolved-executable");
					if (executable.bundle) limit("bundle-assets");
				}
			}
		}
		const configs = paths.filter((path) => /(?:^|[\\/])(?:tsconfig\.json|biome\.jsonc?|bunfig\.toml)$/.test(path));
		const visited = new Set<string>();
		for (const path of configs) {
			signal?.throwIfAborted();
			if (visited.has(path) || !existsSync(resolve(root, path))) continue;
			visited.add(path);
			try {
				const text = await core.fs.readProjectFileText(resolve(root, path));
				const parsed = path.endsWith("bunfig.toml") ? Bun.TOML.parse(text) : Bun.JSONC.parse(text);
				if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("Invalid configuration.");
				const config: Record<string, unknown> = { ...parsed };
				const references: unknown[] = [config.extends];
				if (path.endsWith("bunfig.toml")) {
					references.push(config.preload);
					if (config.test !== undefined) {
						if (!config.test || typeof config.test !== "object") throw new Error("Invalid test configuration.");
						if ("preload" in config.test) references.push(config.test.preload);
					}
				} else if (config.references !== undefined) {
					if (!Array.isArray(config.references)) throw new Error("Invalid project references.");
					for (const ref of config.references) {
						if (typeof ref?.path !== "string") throw new Error("Invalid project reference.");
						references.push(ref.path);
					}
				}
				for (const ref of references.flat()) {
					if (ref === undefined) continue;
					if (typeof ref !== "string" || !ref) {
						limit("unresolved-config");
						continue;
					}
					let target = resolve(root, dirname(path), ref);
					if (!isWithin(root, target)) {
						limit("outside-project");
						continue;
					}
					if (!existsSync(target) && existsSync(target + ".json")) target += ".json";
					if (existsSync(join(target, "tsconfig.json"))) target = join(target, "tsconfig.json");
					if (!existsSync(target)) {
						limit("unresolved-config");
						continue;
					}
					const physical = await include(target);
					if (physical && /\.jsonc?$/.test(target)) configs.push(relative(root, physical));
				}
			} catch {
				limit("unresolved-config");
			}
		}
		if (existsSync(join(root, "node_modules"))) limit("installed-dependencies");
		if (existsSync(join(root, "package.json"))) {
			const manifest = JSON.parse(await core.fs.readProjectFileText(join(root, "package.json")));
			const packages = Object.keys({
				...manifest.dependencies,
				...manifest.devDependencies,
				...manifest.optionalDependencies,
				...manifest.peerDependencies,
			}).sort();
			if (packages.length) limit("installed-dependencies");
			for (const name of packages) {
				signal?.throwIfAborted();
				if (!/^(?:@[\w.-]+\/)?[\w-][\w.-]*$/.test(name)) continue;
				const pkg = await include(join("node_modules", name, "package.json"));
				if (!pkg) continue;
				try {
					const metadata = JSON.parse(await core.fs.readProjectFileText(pkg));
					const binaries = typeof metadata.bin === "object" ? Object.values(metadata.bin ?? {}) : [metadata.bin];
					for (const entry of [
						metadata.main || "index.js",
						metadata.module,
						metadata.types || metadata.typings || "index.d.ts",
						...binaries,
					])
						if (typeof entry === "string" && entry) await include(resolve(dirname(pkg), entry));
				} catch {
					limit("unresolved-package");
				}
			}
		}
		if (check === "types") limit("project-script");
	};
}

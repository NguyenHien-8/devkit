import { strict as assert } from "node:assert";
import { mkdtemp, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { $ } from "bun";
import { Core } from "../../src/app/devkit.ts";
import { evaluate } from "../../src/features/code-quality/domain/policy.ts";
import { planQuality, runQuality } from "../../src/features/code-quality/services/application.ts";
import { compact, referenceOf } from "../../src/features/code-quality/services/evidence-store.ts";
import { DEVKIT_DATA_VERSION } from "../../src/shared/constants/index.ts";

const root = await realpath(await mkdtemp(join(tmpdir(), "devkit-native-go-")));
try {
	const write = (name: string, text: string) => Bun.write(join(root, name), text);
	await write("devkit/config.yml", "project_name: Native\ndevkit_data_version: " + DEVKIT_DATA_VERSION + "\n");
	await write("go.mod", "module example.org/native\n\ngo 1.20\n");
	await write("value.go", "package native\nfunc Value(b bool) int { if b { return 1 }; return 2 }\n");
	await write(
		"value_test.go",
		'package native\nimport "testing"\nfunc TestValue(t *testing.T) { if Value(true)!=1 { t.Fatal("value") } }\n',
	);
	await $`git init -q`.cwd(root).quiet();
	await $`git add .`.cwd(root).quiet();
	await $`git -c commit.gpgsign=false -c user.name=Fixture -c user.email=test@example.org commit -qm fixture`
		.cwd(root)
		.quiet();
	const core = new Core(root, { enableWatchers: false });
	const request = { allowExecution: true, coverage: true };
	const start = performance.now();
	assert.equal((await planQuality(core, request)).provider, "go");
	const discovery = performance.now() - start;
	const run = () => runQuality(core, request, new AbortController().signal);
	const result = await run();
	console.log(
		result.version,
		result.status,
		result.reason,
		result.execution.collectionMs,
		discovery,
		result.durationMs,
		result.raw?.steps?.map((s) => s.durationMs),
		result.inventory?.campaign?.metrics.repository,
		result.raw?.reportErrors,
		result.raw?.stderr.slice(-330),
	);
	assert.equal(result.summary.passed, 1);
	assert.equal(result.evidence.verified, true);
	assert.equal(result.evidence.reusable, false);
	assert.equal(result.inventory?.campaign?.metrics.repository.statements?.found, 3);
	assert.equal(result.inventory?.campaign?.metrics.repository.statements?.hit, 2);
	assert.equal(result.inventory?.campaign?.units[0]?.path, "value.go");
	const body = compact(result, "go", request);
	const record = { ...body, reference: referenceOf(body) };
	const step = { id: "go", capabilities: ["test" as const], coverage: true };
	assert.equal(evaluate(step, record, { completeReports: true }).passed, true);
	assert.equal(evaluate(step, record, { minCoverage: 1 }).passed, false);
	await write("value_test.go", 'package native\nimport "testing"\nfunc TestFail(t *testing.T){t.Fatal("expected")}\n');
	const failed = await run();
	assert.equal(failed.status, "failed");
	assert.equal(failed.evidence.verified, false);
} finally {
	await rm(root, { recursive: true, force: true });
}

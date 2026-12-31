import { execFileSync } from "node:child_process";
import { appendFileSync, cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { manifestName, publicationManifest, readMapSnapshot } from "../../shared/publication.ts";

const branch = "groma-previews";
const markerFile = ".groma-previews";
const marker = "DevKit Pages\n";
const commentMarker = "<!-- groma-comparison -->";
const sha = /^[a-f0-9]{40}$/;

function run(command, args, options = {}) {
	return execFileSync(command, args, { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"], ...options }).trim();
}

function repositoryContext(env) {
	const {
		GITHUB_REPOSITORY: repo,
		GITHUB_SERVER_URL: server,
		GH_TOKEN: token,
		PULL_REQUEST: number,
		REVISION: revision,
		BASE: base,
	} = env;
	if (!/^[\w.-]+\/[\w.-]+$/.test(repo ?? "") || !server || !token || !sha.test(revision ?? "")) {
		throw new Error("Expected the repository, server URL, token and exact build revision.");
	}
	const preview = Boolean(number);
	if (preview && (!/^[1-9]\d*$/.test(number) || !sha.test(base ?? ""))) {
		throw new Error("Expected a positive pull request number and an exact base revision.");
	}
	return { repo, server, token, preview, number, revision, base };
}

function currentPullRequest({ repo, number, revision, base }) {
	const pr = JSON.parse(run("gh", ["api", `repos/${repo}/pulls/${number}`]));
	return pr.state === "open" && pr.head.sha === revision && pr.base.sha === base;
}

export function readComparison(artifact, revision) {
	// Use the renderer's comparison data. An exported snapshot is data, so parse its JSON without executing it.
	const snapshot = readMapSnapshot(join(artifact, "architecture", "auto"));
	const from = snapshot.comparison?.from?.id;
	if (snapshot.revision?.id !== revision || !sha.test(from ?? "")) {
		throw new Error("Comparison revision does not match the build.");
	}
	const count = (statuses) => {
		const counts = { added: 0, modified: 0, removed: 0 };
		for (const status of statuses) {
			if (status === "unchanged") continue;
			if (!Object.hasOwn(counts, status)) throw new Error("Unknown comparison status.");
			counts[status]++;
		}
		return counts;
	};
	return {
		from,
		components: count(Object.values(snapshot.comparison.components).map((change) => change.status)),
		relationships: count(Object.values(snapshot.comparison.relationships)),
	};
}

function gitEnvironment(env, server, token) {
	const count = Number(env.GIT_CONFIG_COUNT ?? "0");
	if (!Number.isSafeInteger(count + 1) || count < 0) throw new Error("Invalid Git config count.");
	if (Object.keys(env).some((key) => key.toUpperCase() === "GIT_SSL_NO_VERIFY")) {
		throw new Error("Git TLS verification must stay enabled.");
	}
	const authorization = Buffer.from(`x-access-token:${token}`).toString("base64");
	return {
		...env,
		GIT_CONFIG_COUNT: String(count + 1),
		[`GIT_CONFIG_KEY_${count}`]: `http.${server}/.extraheader`,
		[`GIT_CONFIG_VALUE_${count}`]: `AUTHORIZATION: basic ${authorization}`,
	};
}

export async function storeSite(env, context, checkPullRequest = currentPullRequest) {
	const { repo, server, token, preview, number, revision } = context;
	const artifact = resolve(env.PAGES_ARTIFACT);
	const architecture = join(artifact, "architecture");
	if (!existsSync(join(architecture, "auto", "index.html"))) throw new Error("Missing architecture export.");
	if (preview) readComparison(artifact, revision);
	else if (!existsSync(join(artifact, "devkit", "index.html"))) throw new Error("Missing DevKit browser export.");

	const site = mkdtempSync(join(env.RUNNER_TEMP, "devkit-pages-"));
	const gitEnv = gitEnvironment(env, server, token);
	const git = (...args) => run("git", args, { cwd: site, env: gitEnv });
	git("init", "--quiet", "-b", branch);
	git("remote", "add", "origin", `${server}/${repo}.git`);
	if (
		preview
			? !checkPullRequest(context)
			: git("ls-remote", "--heads", "origin", "refs/heads/main").split("\t")[0] !== revision
	) {
		console.log("Skipped an outdated Pages build.");
		return;
	}

	if (!preview) {
		const directory = join(artifact, "devkit");
		const manifest = readFileSync(join(directory, manifestName), "utf8");
		const rebuilt = await publicationManifest(directory, revision);
		if (rebuilt.map !== "../architecture/auto/" || JSON.stringify(rebuilt) !== manifest)
			throw new Error("Incomplete or inconsistent DevKit publication");
	}

	if (git("ls-remote", "--heads", "origin", `refs/heads/${branch}`)) {
		git("fetch", "--depth=1", "origin", branch);
		if (/^120000 /m.test(git("ls-tree", "-r", "FETCH_HEAD"))) throw new Error("Pages cannot deploy symbolic links.");
		git("reset", "--hard", "FETCH_HEAD");
		const owner = readFileSync(join(site, markerFile), "utf8");
		if (owner !== marker && owner !== "Groma PR previews\n")
			throw new Error("Unexpected ownership of the Pages branch.");
	}

	// Replace only the selected subtree inside the temporary checkout.
	const replace = (name, source) => {
		const destination = join(site, name);
		rmSync(destination, { recursive: true, force: true });
		cpSync(source, destination, { recursive: true });
	};
	if (preview) replace(`comparison/pr-${number}`, architecture);
	else {
		replace("architecture", architecture);
		replace("devkit", join(artifact, "devkit"));
	}
	writeFileSync(join(site, markerFile), marker);
	writeFileSync(join(site, ".nojekyll"), "");
	git("add", "--all");
	if (/^120000 /m.test(git("ls-files", "-s"))) throw new Error("Pages cannot deploy symbolic links.");
	if (git("status", "--porcelain")) {
		git(
			"-c",
			"user.name=github-actions[bot]",
			"-c",
			"user.email=41898282+github-actions[bot]@users.noreply.github.com",
			"commit",
			"--quiet",
			"-m",
			`DevKit Pages ${preview ? `PR #${number} ` : ""}${revision}`,
		);
		git("push", "origin", `HEAD:${branch}`);
	}
	rmSync(join(site, ".git"), { recursive: true, force: true });
	appendFileSync(env.GITHUB_OUTPUT, `site=${site}\n`);
}

function updatePreviewComment(env, context) {
	const { repo, server, number, revision } = context;
	if (!currentPullRequest(context)) return;
	const summary = readComparison(resolve(env.PAGES_ARTIFACT), revision);
	const page = new URL(`comparison/pr-${number}/auto/`, env.PAGE_URL);
	const commits = `${server}/${repo}/commit/`;
	const row = (label, counts) => `| ${[label, counts.added, counts.modified, counts.removed].join(" | ")} |`;
	const body = [
		commentMarker,
		"### DevKit architecture comparison",
		"",
		"| Changes | Added | Modified | Removed |",
		"| --- | ---: | ---: | ---: |",
		row("Components", summary.components),
		row("Relationships", summary.relationships),
		"",
		`[Open before / after comparison](${page.href})`,
		"",
		"Compared [" +
			summary.from.slice(0, 7) +
			"](" +
			commits +
			summary.from +
			") (merge base) → [" +
			revision.slice(0, 7) +
			"](" +
			commits +
			revision +
			").",
	].join("\n");
	const issue = `repos/${repo}/issues/${number}/comments`;
	const existing = JSON.parse(run("gh", ["api", "--paginate", "--slurp", issue]))
		.flat()
		.find((comment) => comment.user?.login === "github-actions[bot]" && comment.body?.startsWith(commentMarker));
	const path = existing ? `repos/${repo}/issues/comments/${existing.id}` : issue;
	run("gh", ["api", "--method", existing ? "PATCH" : "POST", path, "-f", `body=${body}`]);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
	const context = repositoryContext(process.env);
	switch (process.argv[2]) {
		case "store":
			await storeSite(process.env, context);
			break;
		case "comment":
			if (!context.preview) throw new Error("A pull request is required to post a preview comment.");
			updatePreviewComment(process.env, context);
			break;
		default:
			throw new Error("Expected store or comment.");
	}
}

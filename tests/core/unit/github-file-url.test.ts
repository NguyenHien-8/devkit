import { describe, expect, it } from "bun:test";
import { buildGitHubFileUrl } from "../../../src/shared/github-file-url.ts";

describe("GitHub file URLs", () => {
	it.each(["git@github.com:NguyenHien-8/devkit.git", "https://github.com/NguyenHien-8/devkit.git"])(
		"builds a branch URL for %s remotes and encodes path segments",
		(remote) => {
			expect(
				buildGitHubFileUrl(
					remote,
					"tasks/back-707-add-tui-yank-menu",
					"devkit/tasks/back-208 - Add-paste-as-markdown-support-in-Web-UI.md",
				),
			).toBe(
				"https://github.com/NguyenHien-8/devkit/blob/tasks/back-707-add-tui-yank-menu/devkit/tasks/back-208%20-%20Add-paste-as-markdown-support-in-Web-UI.md",
			);
		},
	);

	it("omits links when the remote, branch, or repository-relative path is unavailable", () => {
		expect(buildGitHubFileUrl("git@gitlab.com:owner/repo.git", "main", "devkit/task.md")).toBeNull();
		expect(buildGitHubFileUrl("git@github.com:owner/repo.git", "", "devkit/task.md")).toBeNull();
		expect(buildGitHubFileUrl("git@github.com:owner/repo.git", "main", "../outside/task.md")).toBeNull();
	});
});

## Task Execution Guide

Read this guide before planning, claiming, updating, or implementing an existing DevKit task.

### Planning Workflow

Follow this order before writing code for non-trivial work:

1. **Read the task:** `devkit task view {{TASK_ID:123}}`
2. **Review its current status, description, acceptance criteria, questions, dependencies, references, and documentation:** Confirm eligibility and scope. Check `Questions and Answers` for unanswered questions before coding and resolve open blockers first. In `Dependency Graph`, `Depends on` shows upstream blockers and `Dependents` shows downstream waiters; `unknown task ID` and `ambiguous task ID` are unresolved identities (run `devkit doctor` rather than treating them as satisfied).
   - To see which tasks can start together, run `devkit task flow --json`. Step zero includes ready and started work. A null step means a blocker needs attention. Add `-m m-1` to focus on a milestone and keep outside prerequisites visible.
3. **Claim and activate:** `devkit task edit {{TASK_ID:123}} -s "{{STATUS_ACTIVE}}" -a @your-name` (inspect configured statuses via `devkit task edit --help`).
   - For interrupted or multi-session work, use `devkit continuity resume {{TASK_ID:123}} --agent <family> --json` first. For a new handoff, add `--checkpoint <family>` when claiming an active Task. Use the same project, family and private store across accounts. See `devkit continuity --help`.
   - Lists can include work on other branches and in linked checkouts. Edit only the selected project's file here. If the task is read-only, follow the branch named by DevKit.
   - If the task already has an assignee, the first edit stops without changing it. Review the holder, even when the name matches yours. Only when taking over intentionally, repeat the single-task edit with the printed `--take-over` revision. A different holder needs a fresh review.
4. **Research the current system.** Read linked docs and project decisions. Search for related guidance with `devkit search "exports" --type document,decision` or in the system the team uses. Check which decisions are current and approved. Inspect relevant code, tests, conventions and recent changes.
   - If the project uses DevKit Architecture, follow `devkit architecture agent-instructions devkit`. Use `devkit architecture view src/components/CartDrawer.tsx --plain` to find the owning component. Add a planned link with `devkit task edit {{TASK_ID:123}} --add-ref cartdrawer` to keep existing references.
5. **Record the current plan in the task before coding:**
   - `devkit task edit {{TASK_ID:123}} --plan $'1. First step\n2. Second step'`
   - Extend an existing plan with repeatable `--append-plan`, or combine `--plan` and `--append-plan` to replace first and append in CLI order (`devkit task edit {{TASK_ID:123}} --plan "1. Revised approach" --append-plan "2. Verify it"`).
6. **Review checkpoint:** If the plan contains a material product, architecture, or workflow decision, or the project or user requires plan review, present it and wait for explicit approval before implementation.

### Execution Workflow

Work in short verified loops:

1. Implement a focused slice and run relevant checks/tests.
   - Use `devkit quality inspect --json` and `devkit quality plan test --json` to inspect a selected repository without running its tools. Only use `--allow-execution` on trusted code with permission. If the Task selects a quality profile, inspect `devkit quality status --task <id> --json` and run only missing authorized checks with `devkit continuity run <id> --agent <agent> --expected <snapshot> --check quality --allow-execution` or `devkit quality run --task <id> --allow-execution`. Cite verified evidence and scope separately from acceptance.
2. Record meaningful progress, file links, and collaboration comments:
   - `devkit task edit {{TASK_ID:123}} --append-notes "Implemented parser and added unit tests."` (execution progress)
   - Record each changed file with `devkit task edit {{TASK_ID:123}} --add-modified-file src/parser.ts`; paths recorded earlier stay in place. `--modified-file` replaces the complete list. DevKit Architecture links these project-relative paths to their saved owners.
   - `devkit task edit {{TASK_ID:123}} --comment "Confirmed schema edge case with API team." --author @your-name` (append-only discussion) Use `--author` to label comments and workflow changes with your own name. This is self-reported and leaves the assignee unchanged.
3. Keep choices about this task in its **Questions and Answers**.
   - `devkit task ask {{TASK_ID:123}} "Which columns should this export include?" --author @your-name`
   - Find open questions with `devkit task list --needs-feedback`. Read question numbers with `devkit task view {{TASK_ID:123}}` and record the answer with `devkit task answer {{TASK_ID:123}} 1 "Order ID and total." --author @your-name`.
   - Each `task answer` appends a reply. The first reply clears the question from `--needs-feedback`. Leave all replies on the task. Use `devkit task promote-answer` only if an answer sets a rule for future work across the project.
4. Keep scope aligned:
   - If new work falls outside acceptance criteria, stop and ask whether to expand the task or create follow-up work.
   - Each Definition of Done item must be one line. Repeat `--dod` for separate items.
   - `--ac` appends a single-line criterion; `--acceptance-criteria` replaces the full list while preserving check state on matching trimmed lines. Edit check states separately via `--check-ac` / `--uncheck-ac`.
   - Editing `--title` renames the Markdown file while preserving the task ID.
   - For subtasks, complete one subtask at a time with its own plan, notes, checked criteria, and summary; if assigned a single subtask, ask before starting the next.

When the work produces reusable guidance, update the relevant doc or create one. You can propose a project decision when a choice affects future tasks. Link relevant records with `devkit task edit {{TASK_ID:123}} --add-doc doc-1 --add-decision decision-1`. If the team keeps either elsewhere, link the original URL or path with `--add-doc`.

Run `devkit task edit --help` before changing unfamiliar fields. Read `devkit agent-instructions records` for docs, project decisions and drafts.

### Handoff to Finalization

Do not check acceptance criteria, write `--final-summary`, or move the task to a terminal status from this guide alone. When implementation appears complete, read `devkit agent-instructions task-finalization` and verify every criterion with objective evidence first.

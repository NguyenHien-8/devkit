## Maintainer approval

Before opening a PR, wait for a project maintainer's approval in a GitHub issue.
Paste a link to the comment where the maintainer agreed to a PR for this specific change.
If the maintainer requested the PR in the issue description, link the issue itself.

## Summary

Briefly explain the purpose of this pull request.

## Related DevKit task

Link the associated DevKit task (for example, `BACK-123`). If this PR closes the approved issue, include `Closes #123`.
If you need to create a task, use `devkit task create "Your task title"` and follow the [task guidelines](https://github.com/NguyenHien-8/devkit/blob/main/AGENTS.md).
Keep the task small and give it clear, testable acceptance criteria.

## Task Checklist

- [ ] This PR has a corresponding task in `devkit/tasks/`
- [ ] The task has clear acceptance criteria
- [ ] I have added an implementation plan to the task
- [ ] All acceptance criteria in the task are marked as completed

## Testing

List the commands you ran and their results. Describe platform limits or checks you could not run.

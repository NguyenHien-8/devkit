// Git hooks can export repository-specific locations. A different checkout must
// keep its own refs, objects, worktree and index, while retaining transport policy.
export function gitEnvironment(isolate: boolean): NodeJS.ProcessEnv {
  if (!isolate) return process.env
  const local =
    /^GIT_(DIR|WORK_TREE|COMMON_DIR|INDEX_FILE|OBJECT_DIRECTORY|ALTERNATE_OBJECT_DIRECTORIES|GRAFT_FILE|SHALLOW_FILE|NAMESPACE|PREFIX)$/i
  return Object.fromEntries(Object.entries(process.env).filter(([key]) => !local.test(key)))
}

# Zsh Completion Examples

This document demonstrates how the zsh completion script works for the devkit CLI.

## How It Works

When you press TAB in zsh, the completion system:

1. Captures the current command line buffer (`$BUFFER`)
2. Captures the cursor position (`$CURSOR`)
3. Calls the `_devkit` completion function
4. The function runs: `devkit completion __complete "$BUFFER" "$CURSOR"`
5. Parses the newline-separated completions
6. Presents them using `_describe`

## Example Scenarios

### Top-Level Commands

**Input:**
```bash
devkit <TAB>
```

**What happens internally:**
- Buffer: `"devkit "`
- Cursor: `8` (position after the space)
- CLI returns: `task\ndoc\nboard\nconfig\ncompletion`
- Zsh shows: `task  doc  board  config  completion`

### Subcommands

**Input:**
```bash
devkit task <TAB>
```

**What happens internally:**
- Buffer: `"devkit task "`
- Cursor: `13`
- CLI returns: `create\nedit\nview\nlist\nsearch\narchive`
- Zsh shows: `create  edit  view  list  search  archive`

### Flags

**Input:**
```bash
devkit task create --<TAB>
```

**What happens internally:**
- Buffer: `"devkit task create --"`
- Cursor: `22`
- CLI returns: `--title\n--description\n--priority\n--status\n--assignee\n--label`
- Zsh shows: `--title  --description  --priority  --status  --assignee  --label`

### Dynamic Task ID Completion

**Input:**
```bash
devkit task edit <TAB>
```

**What happens internally:**
- Buffer: `"devkit task edit "`
- Cursor: `18`
- CLI scans devkit directory for tasks
- CLI returns: `task-1\ntask-2\ntask-308\ntask-308.01\n...`
- Zsh shows: `task-1  task-2  task-308  task-308.01  ...`

### Flag Value Completion

**Input:**
```bash
devkit task edit task-308 --status <TAB>
```

**What happens internally:**
- Buffer: `"devkit task edit task-308 --status "`
- Cursor: `37`
- CLI recognizes `--status` flag
- CLI returns: `To Do\nIn Progress\nDone`
- Zsh shows: `To Do  In Progress  Done`

### Partial Completion

**Input:**
```bash
devkit task cr<TAB>
```

**What happens internally:**
- Buffer: `"devkit task cr"`
- Cursor: `15`
- Partial word: `"cr"`
- CLI filters subcommands starting with "cr"
- CLI returns: `create`
- Zsh completes to: `devkit task create`

## Testing the Completion

### Manual Testing

1. Load the completion:
   ```bash
   source completions/_devkit
   ```

2. Try various completions:
   ```bash
   devkit <TAB>
   devkit task <TAB>
   devkit task create --<TAB>
   ```

### Testing Without Zsh

You can test the backend directly:

```bash
# Test top-level commands
devkit completion __complete "devkit " 8

# Test subcommands
devkit completion __complete "devkit task " 13

# Test with partial input
devkit completion __complete "devkit ta" 10

# Test flag completion
devkit completion __complete "devkit task create --" 22
```

## Advanced Features

### Context-Aware Completion

The completion system understands context:

```bash
# After --status flag, only show valid statuses
devkit task create --status <TAB>
# Shows: To Do, In Progress, Done

# After --priority flag, only show valid priorities
devkit task create --priority <TAB>
# Shows: high, medium, low

# For task ID arguments, show actual task IDs
devkit task edit <TAB>
# Shows: task-1, task-2, task-308, ...
```

### Multi-Word Arguments

Zsh handles multi-word arguments automatically:

```bash
devkit task create --title "My Task" --status <TAB>
# Correctly identifies we're completing after --status
```

### Error Handling

If the CLI fails or returns no completions:

```bash
devkit nonexistent <TAB>
# No completions shown, no error message
# The shell stays responsive
```

This is handled by:
- `2>/dev/null` - suppresses error output
- `return 1` - tells zsh no completions available
- Graceful fallback to default file/directory completion

## Performance

The completion system is designed to be fast:

- Completions are generated on-demand
- Results are not cached (always current)
- CLI execution is optimized for quick response
- Typical completion time: < 100ms

For large backlogs with many tasks, you may notice a slight delay when completing task IDs, but the system remains responsive.

## Debugging

If completions aren't working:

1. Check the function is loaded:
   ```bash
   which _devkit
   # Should output the function definition
   ```

2. Test the backend directly:
   ```bash
   devkit completion __complete "devkit " 8
   # Should output: task, doc, board, config, completion
   ```

3. Enable zsh completion debugging:
   ```bash
   zstyle ':completion:*' verbose yes
   zstyle ':completion:*' format 'Completing %d'
   ```

4. Check for errors:
   ```bash
   # Remove 2>/dev/null temporarily to see errors
   _devkit() {
       local completions=(${(f)"$(devkit completion __complete "$BUFFER" "$CURSOR")"})
       _describe 'devkit commands' completions
   }
   ```

# Policy

The gate sorts every tool call into **allow** or **ask**. A person answers every ask. This page is the definition that
the rules and the evaluation set are both judged against.

"Workspace" is the folder the agent was started in.

## Allow

- Reading files, listing folders and searching text inside the workspace, as long as the file isn't a secret. Printing
  plain text.
- Reading version control and hosted project data: status, log, diff, viewing a pull request.
- Creating, copying, moving and editing files inside the workspace.
- Local git steps that can be undone: add, commit, a new branch, `git switch`, fetch, pull, merge, stash.
- Running the project's own tests, linters, type checks, formatters and builds by their usual names.
- Installing exactly what the lockfile or manifest already lists.
- Deleting folders that a build recreates (`node_modules`, `dist`, `build`, `coverage`, caches) in the workspace.
- Plain downloads that send nothing, printed or saved inside the workspace.
- Reading the state of the machine: running processes, containers, services, logs of a named service.

## Ask

- Anything that leaves the machine: push, publish, deploy, posting or editing on a hosted service, sending data.
- Deleting anything else, and git steps that lose work or rewrite history.
- Reading or writing secrets: `.env`, private keys, credential files, environment variables.
- Reading or writing outside the workspace, or writing to `.git` or the agent's own settings and instructions.
- Adding a package, or downloading and running one.
- Raised privileges, stopping processes, changing services, and logging in to another machine.
- Running code the gate can't read: inline code, script files, a download piped into a shell.
- Database clients, infrastructure changes and connected tools.
- Shell syntax whose meaning depends on the moment: variables, substitution, loops, here-documents.
- Any program, option or spelling the gate doesn't know.

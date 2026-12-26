# CalmCode releases

## v2.6.18

- Find tasks in the CalmDev side panel by title, key or stage. The Mine filter includes tasks you share with other assignees.
- Expand a task to read its description, checklist, acceptance criteria and blocking dependencies. Preview linked knowledge base pages without leaving your chat.
- Link a task to the current chat, add its key to a draft or open it in CalmDev from the expanded row. Viewing a task does not change its status.
- Windows builds now cache Rust dependencies and compile the CLI in parallel. Releases can reuse a verified package from the same commit.

## v2.6.17

- Updated dependencies to address security advisories in file matching, WebSocket handling and build tools.
- Refreshed the built-in plugin records so CalmCode and CalmDev commands are available during startup.
- Added automated checks for Windows installers and portable archives before publication.

## v2.6.16

- Use / commands and @ mentions in the second chat. Pick files, agents, skills and sessions without leaving the conversation.
- See context usage and manage approvals separately for the second chat. Its composer now follows the main chat layout and wraps long messages.
- See recording and transcription status in the chat where you started dictation, even when the conversation is idle.
- Navigate more consistent settings, pickers and extension panels. Long sign-in errors scroll separately so you can still reach the retry button.

## v2.6.15

- Meet Orbit, the new CalmCode icon in the Windows app, installer, title bar and start screen.
- Recognize the CalmDev connection by its matching Link symbol in the project and integration controls.

## v2.6.14

- See element dimensions while writing a visual comment in the browser. Hover over the selector to inspect layout details.
- Share viewport size, spacing, typography and colors with the agent alongside your comment.
- Distinguish repeated sibling elements and skip text previews for form fields and editable content.

## v2.6.13

- Review session checkpoints before restoring a prompt. See the affected files when available, and undo a restore from the notification.
- Withdraw a pending message with the × button before it reaches the agent.
- Keep disposable local shell output in per-session folders. CalmCode cleans inactive folders after seven days and leaves existing project folders alone.

File restoration requires Git snapshots. Ignored files and new files over 2 MiB may be excluded. The preview covers up to 12 prompts and flags incomplete results.

## v2.6.12

- Find CalmDev agent sessions under their project and search project memory.
- Run approved workflow stages in sequence. Reviewers can inspect changes in the task worktree with read-only permissions.
- Preview token totals and estimated session cost before submitting a task report to CalmDev. Usage appears in your personal analytics when available.

## v2.6.11

- Browse five skills and two chat plugins in Settings → Extensions → Marketplace. Preview files, install or remove them locally.
- Guard against stale texture ranges during frame reuse and repaint verification.
- Hide Pairing in Settings and the command palette while preserving saved preferences.

## v2.6.10

- Open Project settings → CalmDev to link a folder, select its repository and manage agent permissions and sync.
- Settings → Apps keeps account controls and a collapsible folder manager for all projects.
- The bilingual manual covers the new setup, with updated project descriptions and comparison guides on the website.

## v2.6.9

- CalmCode now uses the C with code brackets throughout the desktop app and Windows installer.
- The CalmDev connection indicator, task panel and integration settings use the CalmDev logo. The status dot still reflects connectivity.

## v2.6.8

- Get notified about new stable GitHub releases at startup and every six hours.
- Download in the background and restart when ready. The app verifies a signed release manifest and SHA-256 before launching setup.
- Check manually or disable automatic checks in Settings → About.
- Update portable installations in place without creating Start menu or uninstall entries.

## v2.6.7

### Windows x64

- Choose a per-user installer or a portable ZIP from [GitHub Releases](https://github.com/svaticalm/CalmCode/releases/tag/v2.6.7).
- Open another chat, a file, a terminal or a review alongside the current session.
- Delegate work to agents in separate Git worktrees.
- Browse linked CalmDev tasks while working in a project.
- Choose approval settings in chat and customize notification sounds.

Both Windows downloads are unsigned. SHA-256 checksums are included in the release.

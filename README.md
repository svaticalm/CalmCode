<div align="center">
  <img src="calmcode/assets/calmcode.png" alt="" width="76">
  <h1>CalmCode</h1>
  <p>CalmCode is an open-source AI coding harness for Windows. Connect a model to your repository, terminal and MCP tools. Give parallel agents separate Git worktrees and review their changes side by side.</p>
  <p><b>English</b> · <a href="README.ru.md">Русский</a></p>
  <p><strong><a href="https://github.com/svaticalm/CalmCode/releases/latest/download/CalmCode-Setup-x64.exe">Download for Windows x64</a></strong> &nbsp;·&nbsp; <a href="https://calmcode.svatic.com/en/">Website</a> &nbsp;·&nbsp; <a href="https://calmcode.svatic.com/en/docs/">Documentation</a> &nbsp;·&nbsp; <a href="#build-on-windows">Build from source</a> &nbsp;·&nbsp; <a href="https://github.com/svaticalm/CalmCode/issues">Issues</a></p>
</div>

![CalmCode reviewing a reconnect fix, with project chats on the left and approval controls in the composer](calmcode/assets/chat-en.png)

## From a task to a reviewed change

A reconnect bug needs a fix, a regression test, and a second opinion. Open the repository in CalmCode and press **Ctrl+Shift+J** to open the workspace. Assign each part to a different agent, or keep the whole task in one chat.

- **Split the work.** Give a developer and a tester separate Git worktrees starting from the same commit. Each agent can edit its own files. Review their diffs and decide what to merge.
- **Keep a second chat open.** Drag a tab to the right of the window. Ask one agent to trace a bug while you check a proposed fix in the other chat.
- **Pick up where you left off.** Jump to an earlier prompt, bookmark an important response, or search across project chats. Project notes and plans stay with the folder.
- **Undo one turn.** Inspect the affected files before reverting an agent’s edits. The conversation and Git staging area stay intact.

<details>
<summary><strong>See the workspace and project notes</strong></summary>

![Project notes in the CalmCode workspace](calmcode/assets/center-en.png)

</details>

## Controls for everyday work

| Feature | How to use it |
| --- | --- |
| Chat permissions | Open the lock beside the prompt to ask for approval, follow project settings, or confirm full access for this chat. Mandatory approvals still apply. |
| Local dictation | Speak a prompt in your own language. Whisper detects the language on your computer. Review the transcript before sending it. |
| Reusable skills | Turn a review routine into a project skill. Edit the instructions in `SKILL.md` and reuse them across sessions. |
| Usage | Type `/usage` to see context consumption separately from account limits when the provider reports them. |
| Notifications | Choose a sound for each event or turn it off. Calm · Finish signals a completed turn. Calm · Drop calls for attention. |

## Bring in a CalmDev task

Connect [CalmDev](https://calmdev.svatic.com/) in **Settings → Apps**, then link a project to the local folder. Type **`/calmdev`** to open tasks beside the chat. Search by title or key, link a task to the session, or add its key to a draft without sending it.

The task panel is optional. With MCP configured, an agent can also create tasks, update their status and submit a report within the permissions you grant.

## Install on Windows

[Run the Windows x64 installer](https://github.com/svaticalm/CalmCode/releases/latest/download/CalmCode-Setup-x64.exe) to add CalmCode to your Start menu. No administrator access is required.

[Download the Windows x64 ZIP](https://github.com/svaticalm/CalmCode/releases/latest/download/CalmCode-Windows-x64.zip), extract the whole folder, and open **CalmCode.exe**. No installer is required. The build is unsigned. The [release page](https://github.com/svaticalm/CalmCode/releases/latest) includes SHA-256 checksums.

From 2.6.8, CalmCode checks GitHub at startup and every six hours. Use **Settings → About** to check manually or turn checks off. Download when ready and restart after saving your work. Users of 2.6.7 need to install the new version manually once.

1. Choose **Add project** and open a folder you trust.
2. Connect a model provider or sign in with ChatGPT. Provider accounts and usage charges are separate.
3. Start a session and try *“Trace the reconnect logic and show me where a regression test belongs. Wait before editing.”*

For optional dictation, install Python 3.13 x64 and run the following from the **output directory**. The first run downloads the speech model and dependencies.

```powershell
.\install-voice.ps1 -InstallDir $PWD.Path
```

## Build on Windows

The current build targets **Windows x64**. Use Git, PowerShell 7, Bun 1.4.4, Rust 1.99.1 with the MSVC toolchain, and Visual Studio C++ Build Tools with a Windows SDK.

```powershell
git clone https://github.com/svaticalm/CalmCode.git
cd CalmCode
pwsh -File .\calmcode\build.ps1
```

The [build script](calmcode/build.ps1) prints the output directory. Launch **CalmCode.exe** there. Keep `calmcode-cli.exe`, `calmcode-cli.version`, `bin` and `plugins` beside it. This is an unsigned development build.

[Setup guide](https://calmcode.svatic.com/en/docs/installation/)

## Credits and license

CalmCode is an independent project by [svatic](https://github.com/svaticalm), built on [OpenCode](https://github.com/anomalyco/opencode/tree/fc932c8cc17b4fe9120c5d5fa2b24de9ec6b6f06). Thanks to the upstream contributors. The original copyright notice is preserved in the [MIT license](LICENSE).

<p align="center">
  <a href="https://calmcode.svatic.com/en/"><img src="calmcode/assets/calmcode.png" alt="CalmCode" width="82" height="82"></a>
</p>

<h1 align="center">CalmCode</h1>
<p align="center"><strong>An open-source AI coding harness for Windows.</strong></p>
<p align="center">
  <strong><a href="https://github.com/svaticalm/CalmCode/releases/latest/download/CalmCode-Setup-x64.exe">Download for Windows x64</a></strong> ·
  <a href="https://github.com/svaticalm/CalmCode/releases/latest/download/CalmCode-Windows-x64.zip">Portable ZIP</a> ·
  <a href="https://github.com/svaticalm/CalmCode/releases/latest">Latest release</a>
</p>
<p align="center">
  <a href="https://calmcode.svatic.com/en/">Website</a> ·
  <a href="https://calmcode.svatic.com/en/docs/">Documentation</a> ·
  <a href="#calmdev">CalmDev</a> ·
  <a href="#build-from-source">Build from source</a> ·
  <a href="https://github.com/svaticalm/CalmCode/issues">Issues</a>
</p>
<p align="center"><strong>English</strong> · <a href="README.ru.md">Русский</a></p>

Run coding agents in your own repository with the model and tools you choose. Give each agent a separate Git worktree, keep a second chat open for review and inspect the diff before merging.

[![CalmCode reviewing a reconnect fix with the project sidebar and chat controls visible](calmcode/assets/navigation-en.png)](https://calmcode.svatic.com/en/docs/interface/navigation/)

## Working with agents

| Feature | How it works |
| --- | --- |
| [**Parallel work**](https://calmcode.svatic.com/en/docs/interface/workspace/) | Open the workspace with **Ctrl+Shift+J**. Start agents from the same commit in separate worktrees to compare two approaches without mixing edits. |
| [**Second chat**](https://calmcode.svatic.com/en/docs/interface/beside/) | Use `/beside` to open another session next to the first. Each chat has its own model, agent and mode. |
| [**Checkpoints**](https://calmcode.svatic.com/en/docs/checkpoints/) | Review the affected files before undoing a turn. Your own edits may be included. Undo preserves the chat and Git index and skips binary files. |
| [**Permissions**](https://calmcode.svatic.com/en/docs/permissions/) | Choose when a chat should ask for approval. Review the command and affected paths before granting access. |
| [**MCP**](https://calmcode.svatic.com/en/docs/mcp/) · [**Skills**](https://calmcode.svatic.com/en/docs/skills/) | Connect external tools through MCP and keep repeatable project instructions in `SKILL.md`. |
| [**Local dictation**](https://calmcode.svatic.com/en/docs/interface/voice/) | Whisper detects the language on your computer. Review the transcript in the composer before sending it. |

## CalmDev

Open [CalmDev](https://calmdev.svatic.com/en/) tasks alongside the chat with **`/calmdev`**. Link a task to the session or add its key to a draft. With write access, the agent can update the task and submit a report for review.

Connect your account under **Settings → Apps**, then select a project under **Project settings → CalmDev**. Each folder has its own permissions. [Connection guide](https://calmcode.svatic.com/en/docs/calmdev/)

## Windows setup

Use the [installer](https://github.com/svaticalm/CalmCode/releases/latest/download/CalmCode-Setup-x64.exe) or extract the entire [ZIP](https://github.com/svaticalm/CalmCode/releases/latest/download/CalmCode-Windows-x64.zip) and run **CalmCode.exe**. The build is unsigned. Verify your download against [SHA256SUMS.txt](https://github.com/svaticalm/CalmCode/releases/latest/download/SHA256SUMS.txt).

Connect a [model provider](https://calmcode.svatic.com/en/docs/models/). Provider access and usage fees are separate. Check for updates under **Settings → About**.

<details>
<summary><strong>Optional · Set up dictation</strong></summary>

Install Python 3.13 x64 and PowerShell 7. Run this from the CalmCode installation folder to download the local speech model and dependencies.

```powershell
.\install-voice.ps1 -InstallDir $PWD.Path
```

</details>

## Build from source

**Windows x64** · Git · PowerShell 7 · Bun 1.4.4 · Rust 1.99.1 (MSVC) · Visual Studio C++ Build Tools · Windows SDK

```powershell
git clone https://github.com/svaticalm/CalmCode.git
cd CalmCode
pwsh -File .\calmcode\build.ps1
```

The [build script](calmcode/build.ps1) prints the output directory. Keep **CalmCode.exe** together with `calmcode-cli.exe`, `calmcode-cli.version`, `bin` and `plugins`.

## Credits and license

CalmCode is an independent project by [svatic](https://github.com/svaticalm), built on [OpenCode](https://github.com/anomalyco/opencode/tree/fc932c8cc17b4fe9120c5d5fa2b24de9ec6b6f06). The [MIT license](LICENSE) includes the original copyright notice.

const { heading, rule } = require("./workspace")
const ui = require("@opencode/ui")
module.exports = ({
  ctx,
  Server,
  Workspace,
  Sessions,
  Store,
  Layout,
  Dialog,
  current,
  projectKey,
  tr,
  refresh,
  line,
  btn,
  label,
  companion,
}) => {
  const proc = ctx.GetService("Process")
  const groups = Store.Value("groups", {})
  const checks = Store.Value("checks", {})
  const latest = Store.Value("results", {})
  const status = new Map(),
    locked = new Set(),
    previews = new Map(),
    running = new Set()
  const key = (s) => JSON.stringify([s.serverId, s.directory, s.id])
  const local = (s) => s && s.serverId === "local" && s.directory && Server.IsLocal()
  const here = (s) => current() && key(current()) === key(s) && local(s)
  const run = async (s, program, args, stdin, timeout = 30) => {
    if (s.serverId !== "local" || !s.directory) throw Error("Local projects only")
    const r = await proc.RunAsync({
      program,
      args,
      cwd: s.directory,
      stdin,
      timeout,
      env: { GIT_TERMINAL_PROMPT: "0", GH_PROMPT_DISABLED: "1" },
    })
    if (!r.ok) throw Error((r.error || r.stderr || r.stdout || program + " · " + r.code).slice(-550))
    return r.stdout
  }
  const action = async (s, fn) => {
    const k = key(s)
    if (!here(s) || !Server.CanWrite() || locked.has(k)) return
    locked.add(k)
    status.set(k, "…")
    refresh()
    try {
      status.set(k, await fn())
    } catch (e) {
      status.set(k, String(e.message || e))
    } finally {
      locked.delete(k)
      refresh()
    }
  }
  const preview = async (s, m) => {
    const k = key(s)
    previews.delete(k)
    if (!Server.CanWrite() || s.busy) throw Error(tr("Дождитесь завершения", "Wait for completion"))
    const result = await Server.RequestAsync(
      "GET",
      "/api/session/" +
        Server.EncodeUri(s.id) +
        "/diff?from=" +
        Server.EncodeUri(m.id) +
        "&to=" +
        Server.EncodeUri(m.id),
    )
    const files = result.json?.data
    if (!result.ok || !Array.isArray(files) || !files.length)
      throw Error(tr("Нет сохранённых изменений", "No recorded changes"))
    if (
      files.some(
        (f) =>
          f.more ||
          !/^diff --git /m.test(f.patch) ||
          !/^@@ /m.test(f.patch) ||
          /^(?:GIT binary patch|old mode|new mode|.*mode 120000|.*mode 160000)/m.test(f.patch),
      )
    )
      throw Error(
        tr(
          "Есть двоичные, неполные или специальные файлы. Отмена недоступна.",
          "Binary, partial or special file. Cannot reverse.",
        ),
      )
    if (files.reduce((size, f) => size + f.patch.length, 0) > 2_000_000)
      throw Error(tr("Слишком большой патч для безопасного отката", "Patch too large for safe undo"))
    const patch = files.map((f) => (f.patch.endsWith("\n") ? f.patch : f.patch + "\n")).join("")
    if ((await run(s, "git", ["rev-parse", "--show-prefix"])).trim())
      throw Error(tr("Откройте корень Git", "Open the Git root"))
    let conflict = ""
    try {
      await run(s, "git", ["apply", "--reverse", "--check", "-"], patch)
    } catch (e) {
      conflict = String(e.message || e)
    }
    if (!here(s)) return ""
    const pages = []
    for (const f of files) {
      const lines = f.patch
        .replace(/\n$/, "")
        .split("\n")
        .flatMap((l) => (l.length > 1200 ? l.match(/[\s\S]{1,1200}/gu) : [l]))
      for (let n = 0; n < lines.length; n += 45)
        pages.push({ name: f.file + "   +" + f.additions + "  −" + f.deletions, lines: lines.slice(n, n + 45) })
    }
    previews.set(k, { patch, version: s.messagesVersion, pages, index: 0, conflict })
    return conflict
      ? tr("Конфликт. Откат заблокирован. ", "Conflict. Undo blocked. ") + conflict
      : tr("Изменения за ход · файлов ", "Changes this turn · files ") +
          files.length +
          tr(". Чат сохранится.", ". Chat will be kept.")
  }
  const apply = async (s) => {
    const k = key(s),
      plan = previews.get(k)
    previews.delete(k)
    const fresh = Sessions.Get(s.id, s.serverId)
    if (
      !here(s) ||
      !plan ||
      plan.conflict ||
      !fresh ||
      fresh.busy ||
      !Server.CanWrite() ||
      plan.version !== fresh.messagesVersion
    )
      throw Error(tr("Повторите проверку", "Check again"))
    await run(s, "git", ["apply", "--reverse", "--check", "-"], plan.patch)
    const now = Sessions.Get(s.id, s.serverId)
    if (!here(s) || !Server.CanWrite() || !now || now.busy || now.messagesVersion !== plan.version)
      throw Error(tr("Сессия изменилась", "Session changed"))
    await run(s, "git", ["apply", "--reverse", "--whitespace=nowarn", "-"], plan.patch)
    return tr("Изменения хода отменены", "Turn reverted")
  }
  const jobs = ctx.CreateEditor("")
  let owner = ""
  const workers = async (s) => {
    const tasks = jobs
      .Text()
      .split(/\r?\n/)
      .map((x) => x.trim())
      .filter(Boolean)
    if (!tasks.length || tasks.length > 6) throw Error(tr("Нужно от 1 до 6 строк", "Use 1 to 6 lines"))
    const k = key(s),
      batch = Date.now().toString(36)
    const members = []
    if ((await run(s, "git", ["status", "--porcelain"])).trim())
      throw Error(tr("Для запуска нужна чистая ветка Git", "Commit or stash local changes first"))
    const head = (await run(s, "git", ["rev-parse", "HEAD"])).trim()
    const root = (await run(s, "git", ["rev-parse", "--show-toplevel"])).trim()
    for (const [i, task] of tasks.entries()) {
      if (!here(s) || !Server.CanWrite()) throw Error("Session changed")
      const name = batch + "-" + (i + 1),
        branch = "calm/" + name,
        dir = root + "-calm-" + name
      await run(s, "git", ["worktree", "add", "-b", branch, "--", dir, head], undefined, 120)
      const item = { branch, dir, task }
      members.push(item)
      groups.Set({
        ...groups.Get(),
        [k]: [...members, ...(groups.Get()[k] || []).filter((a) => !members.some((b) => a.branch === b.branch))],
      })
      if (!here(s)) throw Error("Session changed")
      const created = await Server.RequestAsync("POST", "/api/session", {
        location: { directory: dir },
        title: task.slice(0, 72),
      })
      const id = created.json?.data?.id
      if (!created.ok || !id)
        throw Error(tr("Откройте созданное дерево вручную — ", "Open the new worktree manually — ") + dir)
      item.id = id
      groups.Set({ ...groups.Get(), [k]: groups.Get()[k].map((a) => (a.branch === branch ? { ...item } : a)) })
    }
    if (!here(s)) throw Error(tr("Сессия изменилась. Отправка отменена.", "Session changed. Sending cancelled."))
    const results = await Promise.all(
      members.map(async (m) => {
        if (!here(s)) return false
        try {
          const r = await Server.RequestAsync("POST", "/api/session/" + Server.EncodeUri(m.id) + "/prompt", {
            text: m.task,
          })
          return !!r.ok
        } catch (_) {
          return false
        }
      }),
    )
    if (owner === k && results.every(Boolean)) jobs.SetText("")
    return tr("Принято заданий · ", "Tasks submitted · ") + results.filter(Boolean).length + " / " + tasks.length
  }
  const checkBranch = async (s, item) => {
    const w = { ...s, directory: item.dir }
    if ((await run(w, "git", ["branch", "--show-current"])).trim() !== item.branch) throw Error("Branch changed")
    for (const tree of [s, w])
      if ((await run(tree, "git", ["status", "--porcelain"])).trim())
        throw Error(tr("Есть незакоммиченные правки — ", "Uncommitted edits — ") + tree.directory)
    const ref = "refs/heads/" + item.branch
    const diff = await run(s, "git", ["diff", "--stat", "HEAD..." + ref])
    await run(s, "git", ["diff", "--check", "HEAD..." + ref])
    await run(s, "git", ["merge-tree", "--write-tree", "HEAD", ref])
    return (
      tr("Конфликтов нет. Слияние не выполнялось.", "No conflicts. Branches kept separate.") + "\n" + diff.slice(-500)
    )
  }
  const verify = async (s, mode) => {
    if (!here(s) || !Server.CanWrite()) return
    const k = key(s)
    if (running.has(k)) return
    running.add(k)
    try {
      if (mode === "bun") await run(s, "bun", ["run", "test"], undefined, 300)
      else if (mode === "cargo") await run(s, "cargo", ["test"], undefined, 300)
      else await run(s, "git", ["diff", "--check", "HEAD"])
      latest.Set({ ...latest.Get(), [k]: mode + " · OK" })
    } catch (e) {
      latest.Set({ ...latest.Get(), [k]: mode + " · " + tr("ошибка", "failed") })
      status.set(k, String(e.message || e))
    } finally {
      running.delete(k)
      refresh()
    }
  }
  Server.OnEvent("session.execution.succeeded").Connect((event) => {
    const s = current()
    const data = event.data?.sessionID ? event.data : event.data?.data
    if (!s || s.parentId || s.id !== data?.sessionID || !here(s) || event.serverId !== s.serverId) return
    const mode = checks.Get()[key(s)]
    if (mode) verify(s, mode)
  })
  const team = require("./team")({
    ctx,
    Server,
    Store,
    Sessions,
    Dialog,
    tr,
    refresh,
    line,
    btn,
    label,
    run,
    key,
    here,
    checkBranch,
    companion,
  })
  let section = "tests"
  let checkpointPage = []
  function render(s) {
    if (s.serverId !== "local") return [label("local", tr("Только локальные проекты", "Local projects only"))]
    const k = key(s)
    if (owner !== k) {
      jobs.SetText("")
      checkpointPage = []
      owner = k
    }
    const rows = []
    if (!previews.has(k))
      rows.push(
        line(
          "git-sections",
          [
            ["tests", tr("Проверки", "Checks")],
            ["reverse", tr("Контрольные точки", "Checkpoints")],
            ["branches", tr("Ветки", "Branches")],
            ["team", tr("Команда", "Team")],
          ].map(([id, title]) =>
            btn(
              "section-" + id,
              title,
              () => {
                if (!locked.has(k)) {
                  section = id
                  status.delete(k)
                  refresh()
                }
              },
              section === id,
            ),
          ),
        ),
        rule("sections-line"),
      )
    if (section === "team" && !previews.has(k)) return [...rows, ...team.render(s)]
    const text = status.get(k)
    if (text) rows.push(label("report", text))
    if (previews.has(k)) {
      const plan = previews.get(k)
      const page = plan.pages[plan.index]
      const move = (n) => {
        plan.index = n
        refresh()
      }
      rows.push(heading("patch-title", page.name))
      if (plan.pages.length > 1)
        rows.push(
          line("paging", [
            btn("previous", "‹", () => move(plan.index - 1), false, plan.index === 0),
            ui.text(plan.index + 1 + " / " + plan.pages.length, { size: 12, color: "text-muted" }),
            btn("next", "›", () => move(plan.index + 1), false, plan.index + 1 === plan.pages.length),
          ]),
        )
      rows.push(
        ui.col(
          { key: "hunk-" + plan.index, w: "full", gap: 2 },
          page.lines.map((l, i) =>
            ui.text(l || " ", {
              key: "patch-" + i,
              size: 12,
              lineHeight: 17,
              wrap: true,
              w: "full",
              color: l.startsWith("+")
                ? "status-success"
                : l.startsWith("-")
                  ? "status-danger"
                  : l.startsWith("@@")
                    ? "text-strong"
                    : "text-muted",
            }),
          ),
        ),
      )
      rows.push(
        line("confirm", [
          btn(
            "apply",
            tr("Отменить правки", "Reverse changes"),
            () => action(s, () => apply(s)),
            true,
            !!plan.conflict || locked.has(k) || s.busy || plan.version !== s.messagesVersion,
          ),
          btn("dismiss", tr("Назад", "Back"), () => {
            previews.delete(k)
            status.delete(k)
            refresh()
          }),
        ]),
      )
      return rows
    }
    if (!local(s))
      rows.push(label("offline", tr("Автономный режим · запуск недоступен", "Offline · execution unavailable"), true))
    if (section === "tests") {
      const mode = checks.Get()[k]
      rows.push(
        heading("auto", tr("Проверка после ответа", "Check after reply")),
        ...(running.has(k) || latest.Get()[k]
          ? [label("test-status", running.has(k) ? tr("Выполняется…", "Running…") : latest.Get()[k], true)]
          : []),
        line(
          "checks",
          ["off", "git", "bun", "cargo"].map((id, i) =>
            btn(
              "check-" + id,
              [tr("Выкл.", "Off"), "git diff --check", "bun run test", "cargo test"][i],
              () => {
                if (!here(s) || !Server.CanWrite()) return
                checks.Set({ ...checks.Get(), [k]: i ? id : null })
                refresh()
              },
              i ? mode === id : !mode,
            ),
          ),
        ),
        label(
          "trust",
          tr(
            "Тесты запускают код проекта. Включайте только для доверенных папок.",
            "Tests run project code. Enable only in trusted folders.",
          ),
          true,
        ),
      )
      if (mode) rows.push(btn("verify", tr("Проверить сейчас", "Run now"), () => verify(s, mode)))
      rows.push(
        line("integrations", [
          btn("github-live", "GitHub · PR", () =>
            action(s, async () => (await run(s, "gh", ["pr", "status"])).slice(0, 800)),
          ),
          btn("unity-live", "Unity · Packages", () =>
            action(s, async () => {
              const r = await Workspace.ReadFileAsync(s.directory + "/Packages/manifest.json")
              if (!r.text) throw Error("Packages/manifest.json")
              return Object.entries(JSON.parse(r.text).dependencies || {})
                .slice(0, 25)
                .map(([name, value]) => name + "  " + (/^[0-9.]+$/.test(value) ? value : ""))
                .join("\n")
            }),
          ),
        ]),
      )
      return rows
    }
    if (section === "reverse") {
      if (!local(s) || !Server.IsLive())
        return [...rows, label("offline", tr("Подключитесь к локальному проекту, чтобы увидеть снимки.", "Connect to a local project to see snapshots."), true)]
      rows.push(
        heading("undo", tr("Снимки по запросам", "Turn snapshots")),
        label(
          "preview-hint",
          tr(
            "Выберите ход для просмотра правок перед откатом.",
            "Select a turn to inspect the diff before undoing it.",
          ),
          true,
        ),
      )
      const cursor = checkpointPage[checkpointPage.length - 1]
      const path =
        "/api/session/" +
        Server.EncodeUri(s.id) +
        "/message?type=user&limit=24&order=desc" +
        (cursor ? "&cursor=" + Server.EncodeUri(cursor) : "")
      const result = Server.Resource(path, [s.usageMessageId, s.busy, s.messages].join("/"))
      const turns = result.json?.data || []
      const next = result.json?.cursor?.next
      if (cursor || next)
        rows.push(
          line("turn-pager", [
            btn(
              "newer",
              tr("Новее", "Newer"),
              () => {
                checkpointPage.pop()
                status.delete(k)
                refresh()
              },
              false,
              !cursor,
            ),
            ui.text(String(checkpointPage.length + 1), { size: 12, color: "text-muted" }),
            btn(
              "older",
              tr("Раньше", "Older"),
              () => {
                checkpointPage.push(next)
                status.delete(k)
                refresh()
              },
              false,
              !next,
            ),
          ]),
        )
      if (result.status === "error")
        rows.push(label("checkpoint-error", tr("Не удалось загрузить историю", "Could not load history"), true))
      else if (result.status === "loading")
        rows.push(label("loading", tr("Загружаем историю…", "Loading history…"), true))
      else if (!turns.length)
        rows.push(label("empty-checkpoints", tr("Пока нет доступных запросов", "No prompts available yet"), true))
      for (const m of turns)
        rows.push(
          ui.row(
            {
              w: "full",
              key: "undo-" + m.id,
              role: "button",
              label: (m.text || m.id).slice(0, 200),
              focusable: true,
              align: "center",
              gap: 8,
              py: 5,
              px: 6,
              hover: "surface-hover",
              onPress: () => action(s, () => preview(s, m)),
            },
            [
              ui.icon("arrow-undo-down", { size: 14, color: "icon-weak" }),
              ui.text((m.text || m.id).slice(0, 200), { truncate: true, shrink: true, grow: 1, size: 13 }),
            ],
          ),
        )
      if (!turns.length) rows.push(label("no-turns", tr("Нет доступных ходов", "No available turns"), true))
      return rows
    }
    rows.push(
      heading("workers", tr("Параллельные чаты в отдельных ветках Git", "Parallel chats in separate Git branches")),
      ui.field({
        key: "jobs",
        editor: jobs,
        w: "full",
        multiline: true,
        minH: 92,
        maxH: 140,
        placeholder: tr("По одной задаче на строку, до шести", "One task per line, up to six"),
      }),
      btn(
        "dispatch",
        tr("Создать ветки и отправить задания", "Create branches and send tasks"),
        () => action(s, () => workers(s)),
        true,
        !local(s) || !Server.CanWrite() || locked.has(k),
      ),
      label("branch-help", !local(s) || !Server.CanWrite()
        ? tr("Для создания веток нужен локальный проект с правом записи.", "Creating branches requires write access to a local project.")
        : tr("Каждая строка создаст отдельную ветку и чат. Сначала сохраните изменения в Git.", "Each line starts a separate branch and chat. Commit your changes first."), true,
      ),
    )
    for (const item of groups.Get()[k] || []) {
      const t = item.id && Sessions.Get(item.id, s.serverId)
      rows.push(
        rule("branch-rule-" + item.branch),
        ui.row({ key: "branch-" + item.branch, w: "full", gap: 8, align: "center" }, [
          ui.icon("branch", { size: 15, color: "accent" }),
          ui.text(item.branch, { size: 13, weight: "semibold", color: "text-strong", shrink: true, truncate: true, help: item.branch }),
        ]),
        label("task-" + item.branch, item.task, true),
        line("actions-" + item.branch, [
          ...(item.id
            ? [
                btn("open-" + item.id, tr("Открыть", "Open"), () => {
                  Dialog.Close()
                  ctx.GetService("Tabs").Open({ sessionId: item.id, server: s.serverId, focus: true })
                }),
              ]
            : []),
          ...(t?.busy ? [btn("stop-" + item.id, tr("Остановить", "Stop"), () => companion.stop(t))] : []),
          btn("merge-" + item.branch, tr("Проверить слияние", "Check merge"), () =>
            action(s, () => checkBranch(s, item)),
          ),
        ]),
      )
    }
    return rows
  }
  return {
    render,
    team: team.panel,
    showTeam: () => {
      section = "team"
      previews.clear()
    },
    reset: () => {
      checkpointPage = []
      previews.clear()
      status.clear()
    },
  }
}

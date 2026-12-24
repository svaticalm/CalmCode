const plugin = require("@opencode/plugin")
const ui = require("@opencode/ui")

module.exports = plugin.defineWindow((ctx) => {
  const Sessions = ctx.GetService("Sessions")
  const Store = ctx.GetService("Store")
  const Layout = ctx.GetService("Layout")
  const Dialog = ctx.GetService("Dialog")
  const Tabs = ctx.GetService("Tabs")
  const Workspace = ctx.GetService("Workspace")
  const Composer = ctx.GetService("Composer")
  const Server = ctx.GetService("Server")
  const I18n = ctx.GetService("I18n")
  const tr = (ru, en) => (I18n.Locale().id === "ru" ? ru : en)
  const update = ctx.CreateSignal()
  const notes = Store.Value("notes", {})
  const revisions = Store.Value("versions", {})
  const used = Store.Value("insertions", {})
  let local = null
  let writing = false
  const editor = ctx.CreateEditor("")
  const filter = ctx.CreateEditor("")
  const title = () => tr("Рабочий центр", "Workspace")
  let page = "project"
  let origin = null
  let summary = ""
  let skill = null
  let notice = ""
  let generation = 0
  const current = () => Sessions.Routed()
  const projectKey = (s) => JSON.stringify([s.serverId, s.directory])
  const same = () => origin && current() && current().id === origin.id && projectKey(current()) === projectKey(origin)
  const refresh = () => update.Fire()
  const say = (msg) => {
    notice = msg
    refresh()
  }
  const { btn, heading, rule, shell, row } = require("./workspace")
  const line = (key, children) => ui.row({ key, w: "full", gap: 6, wrap: true, align: "center" }, children)
  const label = (key, value, muted) =>
    ui.text(value, { key, size: 13, lineHeight: 19, color: muted ? "text-muted" : "text-base", wrap: true, w: "full" })
  require("./integrations")({ ctx, tr, current, Composer, refresh, Dialog, Sessions, Server })
  const dictate = require("./voice")({ ctx, tr, current, Composer, refresh, Dialog })
  const companion = require("./companion")({
    dictate,
    ctx,
    Sessions,
    Layout,
    Server,
    Composer,
    Store,
    Dialog,
    tr,
    current,
    projectKey,
    notes,
    line,
    label,
    btn,
    refresh,
  })
  const operations = require("./operations")({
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
  })
  const insert = (value) => {
    if (!same() || !Composer.Active() || !value.trim())
      return say(tr("Откройте поле ввода исходного чата", "Return to the original chat"))
    Dialog.Close()
    Composer.InsertText(value + "\n")
  }
  const draft = (prompt) => {
    if (!same()) return
    Dialog.Close()
    Layout.NewDraft(origin.directory, prompt)
  }
  const key = () => (page === "personal" ? "personal" : projectKey(origin))
  const drafts = new Map()
  const editingKey = () => (skill ? skillKey(skill.path) : page !== "project" && page !== "personal" ? null : key())
  function remember() {
    if (!origin) return
    const id = editingKey()
    if (!id) return
    const saved = skill ? skill.original : notes.Get()[id] || ""
    if (editor.Text() === saved) drafts.delete(id)
    else drafts.set(id, { saved, text: editor.Text() })
  }
  const select = (name, initial = false) => {
    if (!initial && page === name && !skill && !local && name !== "skills") return
    if (!initial) remember()
    if (name !== "project") stopWatching()
    generation++
    notice = ""
    page = name
    local = null
    skill = null
    filter.SetText("")
    if (page === "project" || page === "personal") editor.SetText(drafts.get(key())?.text ?? notes.Get()[key()] ?? "")
    refresh()
  }
  let watcher
  const stopWatching = () => {
    watcher?.Close()
    watcher = undefined
  }
  const openPage = (initialPage) => {
    stopWatching()
    origin = current()
    if (!origin) return
    summary = ""
    select(initialPage, true)
    Dialog.Open("hub", {})
  }
  const open = () => openPage("project")
  const scan = async () => {
    const run = ++generation
    const dir = origin.directory
    if (origin.serverId !== "local") return say(tr("Карта доступна для локальных проектов", "Local projects only"))
    say(tr("Читаю структуру…", "Reading project…"))
    try {
      const files = await Workspace.ListDirAsync(dir)
      if (generation !== run || !same()) return
      const folders = files
        .filter(
          (f) => f.isDir && ![".git", "node_modules", "target", "dist", "build", "vendor", ".venv"].includes(f.name),
        )
        .map((f) => f.name)
        .sort()
      const manifests = files
        .filter((f) =>
          /^(package\.json|Cargo\.toml|go\.mod|pyproject\.toml|AGENTS\.md|README\.md|.*\.sln|Makefile|bun\.lock|pnpm-lock\.yaml)$/i.test(
            f.name,
          ),
        )
        .map((f) => f.name)
      const rows = [
        tr("Папки — ", "Directories — ") + folders.slice(0, 30).join(", "),
        tr("Файлы — ", "Files — ") + manifests.join(", "),
      ]
      if (manifests.includes("package.json")) {
        const pkg = await Workspace.ReadFileAsync(dir + "/package.json")
        if (generation !== run || !same()) return
        const json = JSON.parse(pkg.text || "{}")
        rows.push(
          tr("Скрипты — ", "Scripts — ") +
            Object.keys(json.scripts || {})
              .slice(0, 24)
              .join(", "),
        )
        rows.push(
          tr("Зависимости — ", "Dependencies — ") +
            Object.keys(json.dependencies || {})
              .slice(0, 20)
              .join(", "),
        )
      }
      const entry = files
        .filter((f) => /^(?:index|main|app|server|program)\.(?:[jt]sx?|py|go|cs|rs)$/i.test(f.name))
        .map((f) => f.name)
      if (entry.length) rows.push(tr("Точки входа — ", "Entry points — ") + entry.join(", "))
      if (folders.includes("Assets") && folders.includes("ProjectSettings")) {
        const version = await Workspace.ReadFileAsync(dir + "/ProjectSettings/ProjectVersion.txt")
        if (generation !== run || !same()) return
        rows.push("Unity · " + (version.text || "").split(/\r?\n/)[0].replace(/^m_EditorVersion: /, ""))
      }
      const modules = []
      for (const folder of ["packages", "apps", "libs"].filter((name) => folders.includes(name))) {
        if (generation !== run || !same()) return
        const subs = await Workspace.ListDirAsync(dir + "/" + folder).catch(() => [])
        for (const sub of subs.filter((e) => e.isDir).slice(0, 32)) {
          if (generation !== run || !same()) return
          const data = await Workspace.ReadFileAsync(dir + "/" + folder + "/" + sub.name + "/package.json").catch(
            () => null,
          )
          if (!data?.text || data.text.length > 200000) continue
          try {
            const pkg = JSON.parse(data.text)
            if (pkg.name)
              modules.push({
                name: pkg.name,
                deps: Object.keys({ ...pkg.dependencies, ...pkg.devDependencies, ...pkg.peerDependencies }),
              })
          } catch (_) {}
        }
      }
      if (generation !== run || !same()) return
      const names = new Set(modules.map((m) => m.name))
      for (const m of modules) {
        const deps = m.deps.filter((name) => names.has(name))
        if (deps.length) rows.push(m.name + " → " + deps.join(", "))
      }
      if (!watcher) {
        try {
          watcher = Workspace.WatchPath(".")
          watcher.Changed.Connect((path) => {
            if (
              watcher &&
              same() &&
              page === "project" &&
              /(?:package\.json|AGENTS\.md|Cargo\.toml|ProjectVersion\.txt|pyproject\.toml|go\.mod)$/i.test(path)
            )
              scan()
          })
        } catch (_) {}
      }
      summary = rows.join("\n")
      say("")
    } catch (_) {
      if (run === generation)
        say(tr("Не удалось прочитать папку или манифест", "Cannot read project folder or manifest"))
    }
  }
  const memory = () => {
    const personal = page === "personal"
    const rows = []
    rows.push(
      ui.field({
        key: "calm-memory",
        editor,
        w: "full",
        multiline: true,
        minH: personal ? 180 : 108,
        maxH: personal ? 340 : 220,
        placeholder: personal
          ? tr("Мои предпочтения и привычные способы работы…", "My preferences and working habits…")
          : tr("Решения, ограничения, следующие шаги…", "Decisions, constraints, next steps…"),
      }),
    )
    rows.push(
      line("notes-actions", [
        btn(
          "save",
          tr("Сохранить", "Save"),
          () => {
            const copy = { ...notes.Get() }
            const value = editor.Text().trim()
            if (value.length > 12000) return say(tr("Максимум 12 000 символов", "Limit 12,000 characters"))
            if (value) copy[key()] = value
            else delete copy[key()]
            notes.Set(copy)
            drafts.delete(key())
            say(tr("Сохранено локально", "Saved locally"))
          },
          true,
        ),
        btn("insert", tr("Вставить в чат", "Insert into chat"), () => insert(editor.Text())),
        ui.spacer(),
        btn("clear", tr("Очистить", "Clear"), () => {
          editor.SetText("")
          say(tr("Сохраните, чтобы удалить заметку", "Save to delete this note"))
        }),
      ]),
    )
    rows.push(
      label(
        "hint",
        tr(
          "Вставка добавляет текст в черновик без отправки.",
          "Notes stay on this device. Insert adds text to the draft without sending.",
        ),
        true,
      ),
    )
    if (!personal) {
      rows.push(
        line("project-actions", [
          btn("scan", tr("Карта проекта", "Project map"), scan),
          btn("audit", tr("План и проверка", "Plan and verify"), () =>
            draft(
              tr(
                "Изучи AGENTS.md и структуру проекта. Составь план, отмечай прогресс, после изменений запусти подходящие проверки и сообщи результаты. Задача — ",
                "Read AGENTS.md and inspect the project. Track a plan and run relevant checks after edits. Task — ",
              ),
            ),
          ),
        ]),
      )
      rows.push(rule("notes-rule"), ...companion.preferences(origin))
      if (summary)
        rows.push(
          label("map", summary),
          btn("use-map", tr("Вставить карту", "Insert map"), () => insert(summary)),
        )
    }
    return rows
  }
  const skillKey = (path) => JSON.stringify([projectKey(origin), path])
  function editable(path) {
    if (origin.serverId !== "local" || typeof path !== "string") return false
    const normalize = (s) => s.replace(/\\/g, "/").replace(/\/+$/, "")
    const root = normalize(origin.directory)
    const file = normalize(path)
    if (!root || !file.startsWith(root + "/")) return false
    const relative = file.slice(root.length + 1)
    return /^(?:\.opencode\/skills?|\.claude\/skills|\.agents\/skills)\/[a-zA-Z0-9_-]+\/SKILL\.md$/.test(relative)
  }
  async function editSkill(path) {
    if (!editable(path)) return
    const run = ++generation
    try {
      const result = await Workspace.ReadFileAsync(path)
      if (run !== generation || !same()) return
      if (!result.text || result.text.length > 32000)
        return say(
          tr(
            "Файл вне проекта, пуст или больше 32 000 символов",
            "File outside project, empty or over 32,000 characters",
          ),
        )
      skill = { path, original: result.text }
      const draft = drafts.get(skillKey(path))
      editor.SetText(draft?.text ?? result.text)
      say(draft ? tr("Восстановлен черновик", "Draft restored") : "")
    } catch (_) {
      if (run === generation) say(tr("Нет доступа к файлу", "Cannot read file"))
    }
  }
  async function saveSkill() {
    const target = skill
    const value = editor.Text()
    if (writing || !target || !editable(target.path) || !same() || value === target.original) return
    if (
      value.length > 32000 ||
      !/^---\r?\n[\s\S]+?\r?\n---\r?\n\s*\S/.test(value) ||
      !/^name:\s*\S/m.test(value) ||
      !/^description:\s*\S/m.test(value)
    )
      return say(tr("Проверьте заголовок, описание и текст SKILL.md", "Check SKILL.md header, description and body"))
    const run = ++generation
    try {
      writing = true
      const fresh = await Workspace.ReadFileAsync(target.path)
      if (run !== generation || !same()) return
      if (fresh.text !== target.original)
        return say(tr("Файл изменился на диске. Откройте его заново.", "File changed on disk. Reopen it."))
      const k = skillKey(target.path)
      const versions = revisions.Get()
      const result = await Workspace.WriteFileAsync(target.path, value)
      if (result.ok) revisions.Set({ ...versions, [k]: [target.original, ...(versions[k] || [])].slice(0, 5) })
      if (run !== generation || !same()) return
      if (!result.ok) return say(result.error || tr("Ошибка записи", "Write failed"))
      target.original = value
      drafts.delete(k)
      say(tr("Файл сохранён", "File saved"))
    } catch (_) {
      if (run === generation) say(tr("Ошибка доступа к файлу", "File access failed"))
    } finally {
      writing = false
    }
  }
  async function localSkills() {
    if (!same() || origin.serverId !== "local") return
    const run = ++generation
    const found = []
    const root = origin.directory.replace(/[\\/]+$/, "")
    say(tr("Читаю скиллы проекта…", "Reading project skills…"))
    for (const dir of [".opencode/skills", ".opencode/skill", ".agents/skills", ".claude/skills", ".codex/skills"]) {
      if (run !== generation || !same()) return
      const base = root + "/" + dir
      const folders = await Workspace.ListDirAsync(base).catch(() => [])
      for (const folder of folders) {
        if (run !== generation || !same()) return
        if (!folder.isDir || !/^[a-zA-Z0-9_-]+$/.test(folder.name)) continue
        const sub = base + "/" + folder.name
        const files = await Workspace.ListDirAsync(sub).catch(() => [])
        for (const file of files) {
          if (file.isDir || !["SKILL.md", "SKILL.md.calm-off"].includes(file.name)) continue
          found.push({ name: folder.name, dir, path: sub + "/SKILL.md", off: file.name !== "SKILL.md" })
        }
      }
    }
    if (run !== generation || !same()) return
    local = found
    say(found.length ? "" : tr("Локальные скиллы не найдены", "No local skills found"))
  }
  async function toggle(item) {
    if (writing || !same() || !editable(item.path) || !item.dir.startsWith(".opencode/")) return
    const run = ++generation
    const off = item.path + ".calm-off"
    try {
      writing = true
      const result = await Workspace.RenameFileAsync(item.off ? off : item.path, item.off ? item.path : off, {
        overwrite: false,
      })
      if (run !== generation || !same()) return
      if (!result.ok) return say(result.error || tr("Не удалось переименовать файл", "Rename failed"))
      item.off = !item.off
      say(
        tr(
          "Файл переименован. Если список не обновился, перезапустите проект.",
          "File renamed. Reopen the project if the list is stale.",
        ),
      )
    } catch (_) {
      if (run === generation) say(tr("Ошибка доступа", "Access failed"))
    } finally {
      writing = false
    }
  }
  function skills() {
    if (skill) {
      const versions = revisions.Get()[skillKey(skill.path)] || []
      return [
        label("path", skill.path, true),
        ui.field({ key: "skill-source", editor, mono: true, multiline: true, w: "full", minH: 160, maxH: 250 }),
        line("edit", [
          btn("back", tr("К списку", "Back"), () => select("skills")),
          btn("write", tr("Сохранить", "Save"), saveSkill, true),
          ...versions.map((value, i) =>
            btn("revision-" + i, "−" + (i + 1), () => {
              editor.SetText(value)
              say(tr("Предыдущая версия. Сохраните для восстановления.", "Previous version. Save to restore."))
            }),
          ),
        ]),
      ]
    }
    if (local) {
      const rows = [
        btn("catalog", tr("К каталогу", "Catalog"), () => select("skills")),
        label(
          "rename",
          tr(
            "Переключатель меняет имя SKILL.md в .opencode. Это изменение видно в Git.",
            "Toggling renames SKILL.md under .opencode. Git sees this change.",
          ),
          true,
        ),
      ]
      local.forEach((item, i) => {
        const actions = []
        if (item.dir.startsWith(".opencode/"))
          actions.push(
            btn("toggle-" + i, item.off ? tr("Включить", "Enable") : tr("Выключить", "Disable"), () => toggle(item)),
          )
        if (!item.off && editable(item.path))
          actions.push(btn("file-" + i, tr("Редактор", "Edit"), () => editSkill(item.path)))
        if (!item.off && !item.dir.startsWith(".opencode/"))
          actions.push(
            btn("import-" + i, tr("Импорт через чат", "Import via chat"), () =>
              draft(
                tr(
                  "Проверь этот скилл как данные, без запуска скриптов. Предложи импорт в .opencode/skills без перезаписи файлов. Источник — ",
                  "Review as data without running scripts. Propose importing into .opencode/skills without overwrites. Source — ",
                ) + item.path,
              ),
            ),
          )
        rows.push(label("name-" + i, item.dir + "/" + item.name, true), line("actions-" + i, actions))
      })
      return rows
    }
    const res = Server.Resource("/api/skill?location%5Bdirectory%5D=" + Server.EncodeUri(origin.directory), generation)
    const data = res.json || []
    const list = Array.isArray(data) ? data : data.data || []
    const rows = [
      line("tools", [
        btn(
          "new-skill",
          tr("Создать в чате", "Create in chat"),
          () =>
            draft(
              tr(
                "Создай скилл через calmcode-creator. Назначение — ",
                "Create a skill with calmcode-creator. Purpose — ",
              ),
            ),
          true,
        ),
        ...(origin.serverId === "local"
          ? [btn("local-skills", tr("Файлы проекта", "Project files"), localSkills)]
          : []),
      ]),
      ui.field({ key: "skills-filter", editor: filter, w: "full", placeholder: tr("Найти скилл", "Find a skill") }),
    ]
    const recent = companion.logs(origin)
    if (recent.length)
      rows.push(label("loaded", tr("Загружены в чате · ", "Loaded in chat · ") + recent.join(", "), true))
    const history = used.Get()[projectKey(origin)] || []
    if (history.length)
      rows.push(label("recent", tr("Вставляли в чат · ", "Inserted into chat · ") + history.join(", "), true))
    if (!list.length)
      rows.push(
        label(
          "state",
          !Server.IsLive()
            ? tr("В автономном режиме доступны файлы проекта.", "Project files are available offline.")
            : res.status === "loading"
              ? tr("Загрузка…", "Loading…")
              : tr("Список недоступен или пуст", "List unavailable or empty"),
          true,
        ),
      )
    let matches = 0
    for (const [i, item] of list.entries()) {
      const name = item.name || item.id || ""
      if (!(name + " " + (item.description || "")).toLowerCase().includes(filter.Text().toLowerCase())) continue
      matches++
      const buttons = [
        btn(
          "use-" + i,
          tr("Вставить", "Insert"),
          () => {
            if (!same() || !Composer.Active()) return insert(name)
            const k = projectKey(origin)
            used.Set({ ...used.Get(), [k]: [name, ...history.filter((n) => n !== name)].slice(0, 5) })
            insert(tr("Используй скилл ", "Use skill ") + name + ". ")
          },
          true,
        ),
        btn("test-" + i, tr("Проверить", "Test"), () =>
          draft(
            tr(
              "Проверь скилл без записи файлов и запуска команд. Покажи тестовый запрос, ожидаемый результат и неоднозначности. Скилл — ",
              "Review the skill without writing or executing. Show a test prompt, expected result and ambiguities. Skill — ",
            ) + name,
          ),
        ),
      ]
      if (editable(item.path)) buttons.push(btn("edit-" + i, tr("Редактор", "Edit"), () => editSkill(item.path)))
      rows.push(
        rule("rule-" + i),
        heading("skill-name-" + i, name),
        ...(item.description ? [label("desc-" + i, item.description.slice(0, 220), true)] : []),
        line("skill-" + i, buttons),
      )
    }
    if (list.length && !matches)
      rows.push(label("not-found", tr("Совпадений нет. Измените запрос.", "No matches. Try a different query."), true))
    return rows
  }
  const models = ctx.GetService("Models")
  const system = ctx.GetService("System")
  const compactNumber = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, " ")
  const stamp = (ms) => {
    const d = new Date(ms)
    const pad = (n) => String(n).padStart(2, "0")
    return pad(d.getDate()) + "." + pad(d.getMonth() + 1) + " · " + pad(d.getHours()) + ":" + pad(d.getMinutes())
  }
  function usage(s) {
    const rows = []
    const u = s.usage
    const limit =
      s.usageProviderId && s.usageModelId ? models.Get(s.usageProviderId, s.usageModelId)?.contextLimit : null
    const total = u
      ? [u.input, u.output, u.reasoning, u.cacheRead, u.cacheWrite].reduce((n, x) => n + (x || 0), 0)
      : null
    const pct = total !== null && limit > 0 ? (100 * total) / limit : null
    rows.push(heading("context-title", tr("Окно контекста", "Context window")))
    rows.push(
      label(
        "window-size",
        total === null
          ? tr("Появится после ответа модели", "Available after the first response")
          : compactNumber(total) +
              (pct === null
                ? tr(" токенов", " tokens")
                : " / " + compactNumber(limit) + "   ·   " + Math.round(pct) + "%"),
        total === null,
      ),
    )
    if (pct !== null)
      rows.push(
        ui.row(
          { key: "context-meter", w: "full", gap: 3 },
          Array.from({ length: 32 }, (_, i) =>
            ui.row(
              {
                key: "tick-" + i,
                grow: 1,
                h: 5,
                radius: 2,
                fill: i < Math.round(pct * 0.32) ? "accent" : "surface-hover",
              },
              [],
            ),
          ),
        ),
      )
    if (!Server.IsLive() || !s.directory) return rows
    const result = Server.Resource(
      "/api/experimental/usage/chatgpt?location%5Bdirectory%5D=" + Server.EncodeUri(s.directory),
      [generation, s.usageMessageId, s.busy].join("/"),
    )
    if (result.status === "ready" && result.json?.data === null) return rows
    if (result.status !== "ready" && s.providerId !== "openai" && s.usageProviderId !== "openai") return rows
    const r = result.json?.data?.reading
    const now = Date.now()
    const windows = (r?.windows || []).filter((w) => (!w.reset || w.reset > now) && now - r.at < 900000)
    rows.push(rule("plan-line"), heading("usage-title", tr("Лимиты ChatGPT", "ChatGPT limits")))
    if (r?.exhausted && (r.retryAt ? r.retryAt > now : now - r.at < 900000))
      rows.push(
        label(
          "exhausted",
          tr("Лимит исчерпан", "Limit reached") +
            (r.retryAt ? tr(" · обновление ", " · resets ") + stamp(r.retryAt) : ""),
        ),
      )
    else if (windows.length) {
      windows.forEach((w, i) => {
        const period = w.minutes
          ? w.minutes % 1440 === 0
            ? w.minutes / 1440 + tr(" дн.", " d")
            : w.minutes % 60 === 0
              ? w.minutes / 60 + tr(" ч", " h")
              : w.minutes + tr(" мин", " min")
          : "ChatGPT"
        rows.push(
          label(
            "quota-" + i,
            period +
              "   ·   " +
              tr("осталось ", "remaining ") +
              Math.round((100 - w.used) * 10) / 10 +
              "%" +
              (w.reset ? tr("   ·   сброс ", "   ·   resets ") + stamp(w.reset) : ""),
          ),
        )
      })
      rows.push(label("measured", tr("По ответу от ", "Reported ") + stamp(r.at), true))
    } else
      rows.push(
        label(
          "no-data",
          result.status === "loading"
            ? tr("Проверяем…", "Checking…")
            : tr(
                "Данных от ChatGPT пока нет. Остаток и время сброса можно проверить в аккаунте.",
                "No reading yet. Check remaining usage and resets in your account.",
              ),
          true,
        ),
      )
    rows.push(
      line("quota-actions", [
        btn("open-usage", tr("Лимиты в ChatGPT ↗", "ChatGPT usage ↗"), () =>
          system.OpenExternal("https://chatgpt.com/settings/usage"),
        ),
        btn("reload-usage", tr("Обновить", "Refresh"), () => {
          generation++
          refresh()
        }),
      ]),
    )
    return rows
  }
  function activity(view) {
    const s = current()
    const rows = [
      ...(s.serverId === "local"
        ? [
            btn(
              "team",
              tr("Собрать команду", "Build a team"),
              () => {
                operations.showTeam()
                select("ops")
              },
              true,
            ),
            ...operations.team(s),
          ]
        : []),
      ...usage(s),
    ]
    const metric = (title, n) =>
      ui.col({ grow: 1, shrink: true, minW: 0, gap: 5 }, [
        ui.text(title, { size: 12, color: "text-muted", truncate: true }),
        ui.text(String(n ?? 0).replace(/\B(?=(\d{3})+(?!\d))/g, " "), {
          size: 18,
          weight: "semibold",
          color: "text-strong",
          truncate: true,
        }),
      ])
    if (s.usage)
      rows.push(
        heading("tokens", tr("Последний ответ · токены", "Last reply · tokens")),
        ui.row({ key: "stats", w: "full", gap: 12, py: 12, px: 14, radius: 9, fill: "surface-selected" }, [
          metric(tr("Вход", "Input"), s.usage.input),
          metric(tr("Выход", "Output"), s.usage.output),
          metric(tr("Кеш", "Cache"), s.usage.cacheRead),
        ]),

      )
    const list = companion.messages(s)
    const repeat = companion.repeats(list)
    if (repeat)
      rows.push(label("warning", tr("Три одинаковые ошибки подряд · ", "Three identical failures · ") + repeat))
    const recent = companion.tools(list).slice(0, 6)
    if (recent.length)
      rows.push(
        label("tools", recent.map((t) => t.name + (t.state?.status === "error" ? " ×" : "")).join("  ·  "), true),
      )
    rows.push(
      btn(
        "side",
        tr("Второй чат рядом", "Second chat"),
        () => {
          Dialog.Close()
          Layout.OpenPanel("companion", { sessionId: s.id })
        },
        true,
      ),
    )
    const active = Sessions.List({ server: s.serverId }).filter((t) => t.busy || t.parentId === s.id || t.id === s.id)
    for (const t of active) {
      const state = t.busy
        ? tr("Работает", "Running")
        : t.lastErrorStatus
          ? tr("Ошибка", "Error")
          : tr("Ожидает", "Idle")
      const controls = ui.row({ align: "center", gap: 5 }, [
        ...(t.busy ? [ui.box({ w: 7, h: 7, radius: 4, fill: "accent", loop: view.reducedMotion ? undefined : "blink:2.1:0.38" })] : []),
        ...(t.id !== s.id
          ? [
              ui.iconButton({
                key: "beside-" + t.id,
                label: tr("Открыть рядом", "Open beside"),
                icon: "layout-right",
                variant: "ghost",
                size: "small",
                onPress: () => companion.openSide(s, t),
              }),
            ]
          : []),
        ...(t.busy ? [btn("interrupt-" + t.id, tr("Стоп", "Stop"), () => companion.stop(t))] : []),
        ui.iconButton({
          key: "session-" + t.id,
          icon: "arrow-up-right",
          label: tr("Открыть чат", "Open chat"),
          variant: "ghost",
          size: "small",
          onPress: () => {
            Dialog.Close()
            Tabs.Open({ server: t.serverId, sessionId: t.id, focus: true })
          },
        }),
      ])
      rows.push(
        row(
          "agent-" + t.id,
          t.parentId ? "branch-out" : "comment",
          t.title || t.id,
          (t.id === s.id
            ? tr("Текущий чат", "Current chat")
            : t.parentId
              ? tr("Подзадача", "Subtask")
              : tr("Чат", "Chat")) +
            " · " +
            state,
          controls,
        ),
      )
    }
    return rows
  }
  function work() {
    const s = current()
    const rows = companion.checklist(s, insert)
    rows.push(rule("plan-rule"), heading("connections", tr("Интеграции", "Integrations")))
    const res = Server.Resource("/api/mcp?location%5Bdirectory%5D=" + Server.EncodeUri(s.directory), generation)
    const services = res.json?.data || []
    rows.push(
      label(
        "services",
        Array.isArray(services) && services.length
          ? "MCP   ·   " + services.map((m) => (m.name || m.id) + " — " + (m.status?.status || "…")).join(", ")
          : tr("MCP · нет данных о подключениях", "MCP · no connection data"),
        true,
      ),
    )
    rows.push(
      label("drafts", tr("Открыть черновик запроса", "Open draft prompt"), true),
      line("recipes", [
        btn("notion", "Notion", () =>
          draft(
            tr(
              "Через подключённый Notion прочитай задачу, выдели требования и критерии проверки. Ничего не меняй в Notion. Задача — ",
              "Read the linked Notion task and outline acceptance criteria. No changes. Task — ",
            ),
          ),
        ),
        btn("github", "GitHub", () =>
          draft(
            tr(
              "Проверь изменения текущей ветки и связанные проверки GitHub. Не публикуй комментарии. Укажи риски и тесты.",
              "Review the branch diff and GitHub checks. Do not publish comments. List risks and tests.",
            ),
          ),
        ),
        btn("unity", "Unity", () =>
          draft(
            tr(
              "Проверь версию Unity, Packages/manifest.json, сборки asmdef и ошибки проекта. Не меняй сцены или настройки.",
              "Review the Unity version, Packages/manifest.json, asmdefs and errors. Leave scenes and settings untouched.",
            ),
          ),
        ),
      ]),
    )
    if (services.some((m) => /notion|github|unity/i.test(m.name))) {
      const catalog = Server.Resource(
        "/api/mcp/resource?location%5Bdirectory%5D=" + Server.EncodeUri(s.directory),
        generation,
      )
      const resources = catalog.json?.data?.resources || []
      for (const [i, r] of resources
        .filter((r) => /notion|github|unity/i.test(r.server))
        .slice(0, 12)
        .entries()) {
        rows.push(
          row(
            "mcp-" + i,
            "link",
            r.name,
            r.server,
            btn("attach-" + i, tr("Вставить", "Insert"), () => insert(r.uri)),
          ),
        )
      }
    }
    return rows
  }
  editor.Changed.Connect(() => {
    if (notice === tr("Сохранено локально", "Saved locally") || notice === tr("Файл сохранён", "File saved")) say("")
  })
  filter.Changed.Connect(refresh)
  ctx.AddCommand({
    id: "open",
    title: title(),
    group: "CalmCode",
    bind: "mod+shift+j",
    requiresSession: true,
    slash: { name: "calm" },
    run: open,
  })
  ctx.AddCommand({
    id: "limits",
    title: tr("Контекст и лимиты ChatGPT", "Context and ChatGPT limits"),
    group: "CalmCode",
    requiresSession: true,
    run: () => openPage("activity"),
  })
  ctx.AddMenuItem({
    menu: "session.panel", id: "companion", order: 1, icon: "comment",
    title: tr("Второй чат", "Second chat"),
    when: (sid) => !!sid && !!Sessions.Get(sid),
    run: (sid) => Layout.OpenPanel("companion", { sessionId: sid }),
  })
  ctx.AddCommand({
    id: "companion",
    title: tr("Второй чат рядом", "Second chat"),
    group: "CalmCode",
    requiresSession: true,
    slash: { name: "beside" },
    run: () => {
      const s = current()
      if (s) Layout.OpenPanel("companion", { sessionId: s.id })
    },
  })
  ctx.AddSlot({
    id: "hub",
    at: "session.header",
    order: 5,
    render: (_, props) =>
      props.compact
        ? ui.iconButton({
            key: "calm-hub",
            icon: "grid-plus",
            label: title(),
            size: "small",
            variant: "ghost",
            onPress: open,
          })
        : ui.button({
            key: "calm-hub",
            icon: "grid-plus",
            text: title(),
            size: "small",
            variant: "ghost",
            onPress: open,
          }),
  })
  ctx.AddDialog({
    id: "hub",
    title: title(),
    size: "large",
    onDismiss: () => {
      operations.reset()
      stopWatching()
      remember()
      generation++
    },
    render: (v) => {
      if (!same())
        return label("changed", tr("Сессия изменилась. Откройте центр заново.", "Session changed. Reopen this window."))
      const items =
        page === "ops"
          ? operations.render(current())
          : page === "work"
            ? work()
            : page === "activity"
              ? activity(v)
              : page === "skills"
                ? skills()
                : memory()
      return shell({
        page,
        select,
        origin,
        notice,
        items,
        tr,
        close: () => Dialog.Close(),
        narrow: Layout.Narrow(),
        dark: v.dark,
        editing: !!skill,
      })
    },
  })
})

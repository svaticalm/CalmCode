const ui = require("@opencode/ui")

// The host already scopes MCP calls to the bound folder and session.
// Keep results in memory for one route only. Never send task text to the model automatically.
module.exports = ({ ctx, tr, current, Composer, Server, System, refresh, scope, route, state, rpc, reason, reload, openApps, openTask }) => {
  const layout = ctx.GetService("Layout")
  const search = ctx.CreateEditor("")
  const filters = [
    ["ready", tr("Можно взять", "Ready"), { ready: true }],
    ["active", tr("В работе", "In progress"), { status: "В работе" }],
    ["review", tr("Проверка", "In review"), { status: "Проверка" }],
    ["all", tr("Все", "All"), {}],
  ]
  let page
  const identity = () => {
    const v = state()
    return JSON.stringify([route(), v.binding, v.pid, v.state, v.revoked, v.connected, Server.IsLive()])
  }
  const valid = (p) => p === page && p.id === identity()
  const clear = () => {
    page = null
    search.SetText("")
  }
  const load = async (p, mode = p.mode, offset = 0, query = p.query) => {
    if (!valid(p) || p.busy && p.serial && mode === p.mode && offset === p.offset && query === p.query) return
    const serial = ++p.serial
    Object.assign(p, { mode, query, offset, busy: true, error: "", items: [], next: null })
    refresh()
    try {
      const result = await rpc("call", {
        ...scope(), binding: state().binding, tool: "search",
        args: { scope: "tasks", query, limit: 12, offset, ...filters.find(f => f[0] === mode)[2] },
      })
      if (!valid(p) || p.serial !== serial) return
      if (result.isError) throw Error("offline")
      const data = JSON.parse(result.content[0].text)
      if (data.project?.id !== state().pid || !Array.isArray(data.items)) throw Error("binding")
      p.items = data.items
      p.next = data.next_offset
      p.total = data.total
    } catch (e) {
      if (valid(p) && p.serial === serial) p.error = reason(e)
    } finally {
      if (valid(p) && p.serial === serial) {
        p.busy = false
        refresh()
      }
    }
  }
  const button = (key, text, onPress, variant = "ghost", disabled = false) =>
    ui.button({ key, text, onPress, variant, size: "small", disabled })
  const line = (key, children) => ui.row({ key, align: "center", gap: 6, w: "full", wrap: true }, children)
  const note = (text, color = "text-muted") => ui.text(text, { size: 13, lineHeight: 19, color, wrap: true, w: "full" })
  const title = text => ui.text(text, { size: 16, weight: "semibold", lineHeight: 22, color: "text-strong", w: "full", wrap: true })
  const visit = async (p, ref) => {
    if (!valid(p) || p.opening) return
    p.opening = ref
    p.message = ""
    refresh()
    try {
      const info = await rpc("previewTask", { ...scope(), binding: state().binding, task: ref })
      if (valid(p) && info.pid === state().pid && info.ref === ref) System.OpenExternal(info.url)
    } catch (e) {
      if (valid(p)) p.message = reason(e)
    } finally {
      p.opening = null
      refresh()
    }
  }
  const render = (view, props) => {
    const pulse = () => ui.box({
      w: 7, h: 7, radius: 4, fill: "accent",
      loop: view.reducedMotion ? undefined : "blink:2.1:0.38",
    })
    const s = current()
    if (!s || s.id !== props.sessionId) return null
    const v = state()
    if (page && !valid(page)) clear()
    const project = v.projects?.find(x => x.id === v.pid)
    const nodes = [line("cd-tools", [
      ui.icon("calmdev-mark", { size: 18, color: "accent" }),
      ui.text("CalmDev", { size: 15, weight: "semibold", color: "text-strong" }),
      ui.spacer(),
      button("cd-settings", tr("Подключение", "Connection"), openApps),
    ]), ui.divider({ color: "border-weak" })]
    if (!Server.IsLocal() || !Server.IsLive() || !project || !v.binding || !v.connected || v.revoked || v.state !== "ready") {
      nodes.push(ui.col({ key: "cd-offline", w: "full", gap: 12, px: 16, py: 18, radius: 12, fill: "surface-1" }, [
        ui.icon("checklist", { size: 22, color: "accent" }),
        title(tr("Задачи проекта", "Project tasks")),
        note(!Server.IsLocal() || !Server.IsLive() ? tr("Откройте локальный проект и проверьте соединение.", "Open a local project and check the connection.")
          : !v.connected ? tr("Подключите CalmDev и выберите проект для этой папки.", "Connect CalmDev and choose a project for this folder.")
          : !v.binding ? tr("Выберите проект для этой папки в настройках подключения.", "Choose a project for this folder in connection settings.")
          : tr("Проверьте доступ к проекту и привязку папки.", "Check project access and the folder link.")),
        line("cd-connect", [button("cd-link", tr("Настроить", "Set up"), openApps, "neutral"), button("cd-retry", tr("Обновить", "Refresh"), () => reload())]),
      ]))
    } else {
      if (!page || !valid(page)) {
        const p = page = { id: identity(), serial: 0, busy: true, mode: "ready", query: "", items: [] }
        setTimeout(() => { if (!p.serial && valid(p)) load(p) }, 0)
      }
      const p = page
      const submit = () => {
        const q = search.Text().trim()
        return load(p, q ? "all" : p.mode, 0, q)
      }
      nodes.push(title(project.name))
      if (!v.write) nodes.push(note(tr("Доступ только для чтения", "Read-only access")))
      if (v.task) nodes.push(line("cd-bound", [note(tr("Задача чата", "Linked to this chat")), button("cd-current", v.task, () => visit(p, v.task), "neutral")]))
      nodes.push(line("cd-search", [
        ui.field({ key: "cd-query", editor: search, label: tr("Поиск задач", "Search tasks"), placeholder: tr("Название или код задачи", "Title or task key"), grow: 1, shrink: true, minW: 96, onSubmit: submit }),
        button("cd-go", tr("Найти", "Find"), submit, "neutral"),
        button("cd-refresh-list", tr("Обновить", "Refresh"), () => load(p, p.mode, p.offset), "ghost", p.busy),
      ]), line("cd-filters", filters.map(([mode, label]) => button("cd-" + mode, label, () => load(p, mode, 0, search.Text().trim()), p.mode === mode ? "neutral" : "ghost"))))
      if (p.query) nodes.push(line("cd-reset", [button("cd-clear", tr("Сбросить поиск", "Clear search"), () => { search.SetText(""); load(p, p.mode, 0, "") })]))
      if (p.message) nodes.push(note(p.message, "status-danger"))
      if (p.busy) nodes.push(line("cd-progress", [pulse(), ui.text(tr("Загружаем задачи…", "Loading tasks…"), { role: "status", size: 13, color: "text-muted" })]))
      else if (p.error) nodes.push(note(p.error, "status-danger"), button("cd-again", tr("Повторить", "Retry"), () => load(p, p.mode, p.offset), "neutral"))
      else if (!p.items.length) nodes.push(note(p.query ? tr("Совпадений нет. Попробуйте другой запрос.", "No matches. Try another search.") : tr("Здесь пока нет задач. Проверьте другой фильтр.", "No tasks here yet. Try another filter.")))
      else {
        for (const t of p.items) {
          const linked = v.task === t.ref
          const status = { "План": "Planned", "В работе": "In progress", "Проверка": "In review", "Готово": "Done", "Блокер": "Blocked" }[t.status]
          nodes.push(ui.col({ key: "cd-item-" + t.id, gap: 7, w: "full", py: 12, px: 12, radius: 10, fill: linked ? "surface-selected" : "surface-1" }, [
            line("meta", [
              ...(t.status === "В работе" ? [pulse()] : []),
              ui.text([t.ref, tr(t.status, status || t.status), t.due].filter(Boolean).join("  ·  "), { size: 12, weight: "medium", color: "accent", shrink: true, wrap: true }),
            ]),
            note(t.title, "text-strong"),
            line("actions", [
              ...(!linked ? [button("link", tr("Привязать", "Link to chat"), () => valid(p) && openTask(t.ref), "neutral")] : []),
              button("insert", tr("В черновик", "Add to draft"), () => {
                if (!valid(p) || !Composer.Active()) return
                Composer.InsertText((Composer.Text() ? " " : "") + t.ref + " ")
                Composer.Focus()
              }, "ghost", !Composer.Active()),
              button("visit", p.opening === t.ref ? tr("Открываю…", "Opening…") : tr("На сайте", "Website"), () => visit(p, t.ref), "ghost", !!p.opening),
            ]),
          ]))
        }
      }
      if (!p.busy && !p.error && (p.offset || p.next)) nodes.push(line("cd-pages", [
        button("cd-prev", tr("Назад", "Previous"), () => load(p, p.mode, Math.max(0, p.offset - 12)), "neutral", !p.offset),
        ui.text(String(1 + Math.floor(p.offset / 12)) + " / " + Math.max(1, Math.ceil(p.total / 12)), { size: 12, color: "text-muted" }),
        button("cd-next", tr("Далее", "Next"), () => load(p, p.mode, p.next), "neutral", !p.next),
      ]))
    }
    return ui.col({ key: "cd-project-tasks", enter: view.reducedMotion ? "none" : "fade spring:0.18", w: "full", h: "full", scrollY: true, px: 16, py: 14, gap: 12 }, nodes)
  }
  ctx.AddPanel({ id: "calmdev-tasks", title: "CalmDev", icon: "calmdev-mark", order: 2,
    width: 420, onClose: clear, mobile: { kind: "menu", order: 3, title: "CalmDev", icon: "calmdev-mark" }, render })
  ctx.AddCommand({ id: "project-tasks", title: tr("Задачи CalmDev", "CalmDev tasks"), group: "CalmDev", requiresSession: true,
    slash: { name: "calmdev" }, run: () => { if (current()) layout.OpenPanel("calmdev-tasks", { sessionId: current().id }) } })
  return clear
}

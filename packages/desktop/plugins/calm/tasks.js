const ui = require("@opencode/ui")

// The host already scopes MCP calls to the bound folder and session.
// Keep results in memory for one route only. Never send task text to the model automatically.
module.exports = ({ ctx, tr, current, Composer, Server, System, refresh, scope, route, state, rpc, reason, reload, openApps, openTask }) => {
  const layout = ctx.GetService("Layout")
  const search = ctx.CreateEditor("")
  const filters = [
    ["ready", tr("Можно взять", "Ready"), { ready: true }],
    ["mine", tr("Мои", "Mine"), {}],
    ["active", tr("В работе", "In progress"), { status: "В работе" }],
    ["review", tr("Проверка", "In review"), { status: "Проверка" }],
    ["all", tr("Все", "All"), {}],
  ]
  let page
  const identity = () => {
    const v = state()
    return JSON.stringify([route(), v.binding, v.pid, v.username, v.write, v.state, v.revoked, v.connected, Server.IsLive()])
  }
  const valid = (p) => p === page && p.id === identity()
  const clear = () => {
    page = null
    search.SetText("")
  }
  const load = async (p, mode = p.mode, offset = 0, query = p.query) => {
    if (!valid(p) || p.busy && p.serial && mode === p.mode && offset === p.offset && query === p.query) return
    const serial = ++p.serial
    Object.assign(p, { mode, query, offset, detail: null, message: "", busy: true, error: "", items: [], next: null })
    refresh()
    try {
      const result = await rpc("call", {
        ...scope(), binding: state().binding, tool: "search",
        args: { scope: "tasks", query, ...(mode === "mine" ? { owner: state().username } : {}), limit: 12, offset, ...filters.find(f => f[0] === mode)[2] },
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
  const line = (key, children) => ui.row({ key, align: "center", gap: 8, w: "full", wrap: true }, children)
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
  const inspect = async (p, t) => {
    if (!valid(p)) return
    const detail = p.detail = { task: t }
    p.message = ""
    refresh()
    try {
      const result = await rpc("call", { ...scope(), binding: state().binding, tool: "context", args: { ref: t.ref } })
      if (!valid(p) || p.detail !== detail) return
      if (result.isError) throw Error("offline")
      const data = JSON.parse(result.content[0].text)
      if (data.item?.ref !== t.ref || data.item.id !== t.id) throw Error("binding")
      detail.data = data
    } catch (e) {
      if (valid(p) && p.detail === detail) detail.error = reason(e)
    } finally {
      if (valid(p) && p.detail === detail) refresh()
    }
  }
  const glyph = (key, icon, label, onPress, disabled = false) =>
    ui.iconButton({ key, icon, label, help: label, size: "small", variant: "ghost-muted", onPress, disabled })
  const caption = (text, color = "text-muted") => ui.text(text, { size: 12, color, weight: "medium", wrap: true, shrink: true })
  const statusText = t => tr(t.status, {
    "План": "Planned", "В работе": "In progress", "Проверка": "In review",
    "Готово": "Done", "Блокер": "Blocked", "Архив": "Archived",
  }[t.status] || t.status)
  const detailNodes = (p, t, linked) => {
    const { data, error } = p.detail
    const row = data?.item || t
    const actions = line("actions", [
      ...(!linked ? [button("link", tr("Привязать к чату", "Link to chat"), () => valid(p) && openTask(t.ref), "primary")] : []),
      button("insert", tr("В черновик", "Add to draft"), () => {
        if (!valid(p) || !Composer.Active()) return
        Composer.InsertText((Composer.Text() ? " " : "") + t.ref + " ")
        Composer.Focus()
      }, "neutral", !Composer.Active()),
      button("visit", p.opening === t.ref ? tr("Открываю…", "Opening…") : tr("На сайте", "Website"), () => visit(p, t.ref), "ghost", !!p.opening),
    ])
    const nodes = [ui.divider({ color: "border-weak" }), actions]
    const people = [row.owner, ...(row.collaborators || [])].filter(Boolean)
    const priority = tr(row.priority, { "Высокий": "High", "Низкий": "Low", "Обычный": "Normal" }[row.priority])
    const agent = data?.agent_handles?.find(x => x.id === row.assigned_agent)?.label
    nodes.push(note([people.join(", ") || tr("Без исполнителя", "Unassigned"),
      priority && tr("Приоритет ", "Priority ") + priority, agent || row.worker].filter(Boolean).join("    ·    ")))
    if (error) return [...nodes, note(error, "status-danger"), button("retry-detail", tr("Повторить", "Retry"), () => inspect(p, t), "neutral")]
    if (!data) return [...nodes, note(tr("Загружаем описание…", "Loading details…"))]
    if (row.body) {
      nodes.push(ui.markdown({ source: row.body.length > 560 && !p.detail.full ? row.body.slice(0, 560) + "…" : row.body, lineHeight: 20, w: "full" }))
      if (row.body.length > 560) nodes.push(button("body", p.detail.full ? tr("Свернуть", "Show less") : tr("Читать целиком", "Read more"), () => {
        p.detail.full = !p.detail.full
        refresh()
      }))
    }
    const deps = data.dependencies?.filter(x => x.status !== "Готово").map(x => x.ref)
    if (deps?.length) nodes.push(note(tr("Сначала завершите ", "Complete first · ") + deps.join(", "), "status-warning"))
    for (const [name, list, done] of [
      [tr("Чек-лист", "Checklist"), row.checks, x => x.done],
      [tr("Критерии приёмки", "Acceptance criteria"), row.acceptance, x => x.verified],
    ]) {
      if (!list?.length) continue
      nodes.push(ui.divider({ color: "border-weak" }), caption(name + "   " + list.filter(done).length + " / " + list.length, "text-strong"))
      for (const x of list) {
        const failed = x.result === "failed"
        const marker = failed ? tr("Не пройдено · ", "Failed · ") : done(x) ? "✓  " : "•  "
        nodes.push(note(marker + x.text, failed ? "status-danger" : done(x) ? "status-success" : "text-chrome"))
      }
    }
    if (data.documents?.length) {
      nodes.push(ui.divider({ color: "border-weak" }), caption(tr("База знаний", "Knowledge base"), "text-strong"))
      for (const doc of data.documents) {
        const open = p.detail.doc === doc.id
        nodes.push(ui.row({ key: "doc-" + doc.id, role: "button", focusable: true, label: doc.title,
          cursor: "pointer", hover: "surface-2", radius: 6, w: "full", align: "center", gap: 8, px: 8, py: 8,
          onPress: () => { p.detail.doc = open ? null : doc.id; refresh() },
        }, [
          ui.icon(open ? "chevron-down" : "chevron-right", { size: 14, color: "icon-weak" }),
          caption(doc.ref + "   " + doc.title, "text-interactive"),
        ]))
        if (open) {
          nodes.push(ui.markdown({ source: doc.body || doc.title, lineHeight: 20, w: "full" }))
          if (doc.truncated) nodes.push(note(tr("Показано начало статьи. Полная версия в CalmDev.", "Preview only. Read the full page in CalmDev.")))
        }
      }
    }
    return nodes
  }
  const render = (view, props) => {
    const s = current()
    if (!s || s.id !== props.sessionId) return null
    const v = state()
    if (page && !valid(page)) clear()
    const project = v.projects?.find(x => x.id === v.pid)
    const nodes = []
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
      const submit = () => load(p, p.mode, 0, search.Text().trim())
      const reset = () => { search.SetText(""); load(p, "all", 0, "") }
      nodes.push(ui.row({ key: "cd-tools", align: "center", w: "full", gap: 8 }, [
        ui.text(project.name, { size: 16, weight: "semibold", color: "text-strong", grow: 1, shrink: true, minW: 0, truncate: true, help: project.name }),
        ...(!v.write ? [caption(tr("Только чтение", "Read only"))] : []),
        glyph("cd-refresh-list", "refresh", tr("Обновить", "Refresh"), () => load(p, p.mode, p.offset), p.busy),
        glyph("cd-settings", "settings-gear", tr("Подключение", "Connection"), openApps),
      ]))
      if (v.task) nodes.push(line("cd-bound", [
        caption(tr("В этом чате", "Linked to chat"), "text-interactive"),
        button("cd-current", v.task, () => { search.SetText(v.task); load(p, "all", 0, v.task) }, "neutral"),
        button("cd-visit", tr("На сайте", "Website"), () => visit(p, v.task), "ghost", !!p.opening),
      ]))
      nodes.push(ui.row({ key: "cd-search", align: "center", gap: 8, w: "full" }, [
        ui.field({ key: "cd-query", editor: search, label: tr("Поиск задач", "Search tasks"), placeholder: tr("Название, код или этап", "Title, task key or stage"), grow: 1, shrink: true, minW: 64, onSubmit: submit }),
        ...(p.query ? [glyph("cd-clear", "close", tr("Очистить поиск", "Clear search"), () => { search.SetText(""); load(p, p.mode, 0, "") })] : []),
        button("cd-go", tr("Найти", "Find"), submit, "neutral"),
      ]), line("cd-filters", filters.filter(([mode]) => mode !== "mine" || v.username).map(([mode, label]) =>
        button("cd-" + mode, label + (p.mode === mode && !p.busy && !p.error ? "  " + p.total : ""),
          () => load(p, mode, 0, search.Text().trim()), p.mode === mode ? "neutral" : "ghost"))))
      if (p.message) nodes.push(note(p.message, "status-danger"))
      if (p.busy) nodes.push(ui.text(tr("Загружаем задачи…", "Loading tasks…"), { role: "status", size: 13, color: "text-muted" }))
      else if (p.error) nodes.push(note(p.error, "status-danger"), button("cd-again", tr("Повторить", "Retry"), () => load(p, p.mode, p.offset), "neutral"))
      else if (!p.items.length) {
        nodes.push(note(p.query ? tr("В этом фильтре совпадений нет.", "No matches in this filter.") : tr("Здесь пока нет задач.", "No tasks here yet.")))
        if (p.query || p.mode !== "all") nodes.push(button("cd-reset", tr("Показать все задачи", "Show all tasks"), reset, "neutral"))
      } else {
        const rows = []
        for (const item of p.items) {
          const expanded = p.detail?.task.id === item.id
          const t = expanded && p.detail.data ? p.detail.data.item : item
          const linked = v.task === t.ref
          const active = t.status === "В работе"
          const blocked = t.blocked_by?.length || t.status === "Блокер"
          const color = blocked ? "status-danger" : active ? "text-interactive" : t.status === "Проверка" ? "status-warning" : t.status === "Готово" ? "status-success" : "text-muted"
          const meta = [
            caption(t.ref, linked ? "text-interactive" : "text-muted"),
            ui.box({ w: 6, h: 6, radius: 3, fill: color, loop: active && !view.reducedMotion ? "blink:2.1:0.38" : undefined }),
            caption(statusText(t), color),
          ]
          if (t.priority === "Высокий") meta.push(caption(tr("Высокий", "High"), "status-warning"))
          if (linked) meta.push(caption(tr("В чате", "Linked"), "text-interactive"))
          if (t.blocked_by?.length) meta.push(caption(tr("Зависимости · ", "Blocked by · ") + t.blocked_by.length, "status-danger"))
          const wide = props.width >= 580
          const info = [!wide && t.phase, !expanded && t.owner, t.due].filter(Boolean).join("   ·   ")
          const summary = ui.row({
            key: "cd-select-" + t.id, role: "button", focusable: true, cursor: "pointer", w: "full",
            label: [t.ref, t.title, statusText(t), expanded ? tr("Свернуть", "Collapse") : tr("Подробнее", "Details")].join(", "),
            radius: 6, hover: "surface-2", px: 12, py: 12, gap: 8, align: "center",
            onPress: () => {
              if (!valid(p)) return
              if (!expanded) return inspect(p, item)
              p.detail = null
              refresh()
            },
          }, [
            ui.col({ gap: 4, grow: 1, minW: 0, shrink: true }, [
              line("meta", meta),
              ui.text(t.title, { size: 14, weight: "medium", lineHeight: 20, color: "text-strong", wrap: true, w: "full" }),
              ...(info ? [note(info)] : []),
            ]),
            ...(wide && t.phase ? [ui.text(t.phase, { size: 13, color: "text-muted", truncate: true, maxW: 192, help: t.phase })] : []),
            ui.icon(expanded ? "chevron-down" : "chevron-right", { size: 14, color: "icon-weak" }),
          ])
          if (rows.length) rows.push(ui.divider({ color: "border-weak" }))
          rows.push(ui.col({ key: "cd-item-" + t.id, w: "full", radius: 6, ...(expanded ? { fill: "surface-1" } : {}) }, [
            summary,
            ...(expanded ? [ui.col({ key: "detail", w: "full", gap: 12, px: 12, pb: 12, pt: 4 }, detailNodes(p, t, linked))] : []),
          ]))
        }
        nodes.push(ui.col({ key: "cd-list", w: "full", gap: 4 }, rows))
      }
      if (!p.busy && !p.error && (p.offset || p.next)) nodes.push(line("cd-pages", [
        button("cd-prev", tr("Назад", "Previous"), () => load(p, p.mode, Math.max(0, p.offset - 12)), "neutral", !p.offset),
        ui.text(String(1 + Math.floor(p.offset / 12)) + " / " + Math.max(1, Math.ceil(p.total / 12)), { size: 12, color: "text-muted" }),
        button("cd-next", tr("Далее", "Next"), () => load(p, p.mode, p.next), "neutral", !p.next),
      ]))
    }
    return ui.col({ key: "cd-project-tasks", enter: view.reducedMotion ? "none" : "fade spring:0.18", w: "full", h: "full", scrollY: true, px: props.width < 480 ? 12 : 16, py: 16, gap: 12 }, nodes)
  }
  ctx.AddPanel({ id: "calmdev-tasks", title: "CalmDev", icon: "calmdev-mark", order: 2,
    width: 420, onClose: clear, mobile: { kind: "menu", order: 3, title: "CalmDev", icon: "calmdev-mark" }, render })
  ctx.AddCommand({ id: "project-tasks", title: tr("Задачи CalmDev", "CalmDev tasks"), group: "CalmDev", requiresSession: true,
    slash: { name: "calmdev" }, run: () => { if (current()) layout.OpenPanel("calmdev-tasks", { sessionId: current().id }) } })
  return clear
}

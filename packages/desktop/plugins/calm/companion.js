const ui = require("@opencode/ui")
module.exports = ({
  ctx,
  dictate,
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
}) => {
  const options = Store.Value("project-options", {})
  const queue = Store.Value("checklist", {})
  const events = ctx.GetService("Notifications")
  const active = new Map()
  const sessionKey = (s) => JSON.stringify([s.serverId, s.id])
  const prefs = (s) => options.Get()[projectKey(s)] || {}
  const { row, heading, rule } = require("./workspace")
  const flag = (s, k, icon, title, description) => {
    const checked = !!prefs(s)[k]
    return row(
      "setting-" + k,
      icon,
      title,
      description,
      ui.row(
        {
          key: "option-" + k,
          label: title,
          role: "switch",
          selected: checked,
          focusable: true,
          align: "center",
          justify: checked ? "end" : "start",
          w: 32,
          h: 18,
          px: 3,
          radius: 9,
          cursor: "pointer",
          fill: checked ? "accent" : "surface-4",
          hover: checked ? "accent" : "surface-3",
          pressScale: 0.94,
          onPress: () => {
            const id = projectKey(s)
            if (k === "memory" && checked && current()?.id === s.id) {
              const attachment = attached.get(sessionKey(s))
              if (typeof attachment === "string") Composer.DetachAttachment(attachment)
              attached.delete(sessionKey(s))
            }
            options.Set({ ...options.Get(), [id]: { ...prefs(s), [k]: !prefs(s)[k] } })
            refresh()
          },
        },
        [ui.box({ w: 12, h: 12, radius: 6, fill: checked ? "text-on-accent" : "text-muted" })],
      ),
    )
  }
  const path = (s) => "/api/session/" + Server.EncodeUri(s.id)
  const messages = (s) => {
    const res = Server.Resource(path(s) + "/message?limit=40&order=desc", s.messagesVersion)
    return Array.isArray(res.json?.data) ? res.json.data : []
  }
  const tools = (list) => list.flatMap((m) => (m.content || []).filter((p) => p.type === "tool").reverse())
  const repeats = (list) => {
    const recent = tools(list).slice(0, 3)
    const first = recent[0]
    return recent.length === 3 &&
      recent.every(
        (t) =>
          t.state?.status === "error" &&
          t.name === first.name &&
          JSON.stringify(t.state.input) === JSON.stringify(first.state.input),
      )
      ? first.name
      : ""
  }
  Sessions.Changed.Connect((s) => {
    if (!s?.id) return
    const id = sessionKey(s)
    if (s.busy) active.set(id, true)
    else if (active.delete(id) && prefs(s).notify) {
      events.Notify({
        title: s.lastErrorStatus ? tr("Ошибка выполнения", "Run failed") : tr("Работа завершена", "Run finished"),
        body: s.title,
        sessionId: s.id,
        server: s.serverId,
        sound: false,
      })
    }
  })
  const words = (text) =>
    new Set(
      text
        .toLowerCase()
        .split(/[^a-zа-яё0-9_-]+/i)
        .filter((w) => w.length > 3),
    )
  const attached = new Map()
  Composer.Submitted.Connect(() => {
    const s = current()
    if (s) attached.delete(sessionKey(s))
  })
  Composer.TextChanged.Connect((text) => {
    const s = current()
    if (
      !s ||
      !Composer.Active() ||
      s.serverId !== "local" ||
      Composer.Directory() !== s.directory ||
      !text.trim() ||
      text.trimStart().startsWith("/") ||
      !prefs(s).memory ||
      attached.has(sessionKey(s))
    )
      return
    const memo = notes.Get()[projectKey(s)]
    if (!memo || text.length < 12) return
    const query = words(text.slice(0, 4000))
    const relevant = memo
      .split(/\r?\n/)
      .map((line) => ({ line, score: [...words(line)].filter((w) => query.has(w)).length }))
      .filter((x) => x.score >= 2)
      .sort((a, b) => b.score - a.score)
      .slice(0, 3)
      .map((x) => x.line)
      .join("\n")
      .slice(0, 1200)
    if (!relevant) return
    const k = sessionKey(s)
    if (attached.size >= 128) attached.delete(attached.keys().next().value)
    attached.set(k, true)
    const id = Composer.AttachNote({
      text: relevant,
      title: tr("Память проекта", "Project memory"),
      origin: "CalmCode",
    })
    if (!id) attached.delete(k)
    else attached.set(k, id)
  })
  const preferences = (s) => [
    ...(s.serverId === "local"
      ? [
          flag(
            s,
            "memory",
            "brain",
            tr("Память проекта", "Project memory"),
            tr("Добавлять до трёх строк при совпадении двух слов.", "Attach up to three lines matching two words."),
          ),
        ]
      : []),
    flag(
      s,
      "guard",
      "circle-ban-sign",
      tr("Защита от повторов", "Repeat protection"),
      tr("Остановить чат после трёх одинаковых сбоев подряд.", "Stop after three identical tool failures in a row."),
    ),
    flag(
      s,
      "notify",
      "clock",
      tr("Уведомления", "Notifications"),
      tr("Сообщать о завершении работы в фоне.", "Notify when background work ends."),
    ),
  ]
  const tasks = ctx.CreateEditor("")
  tasks.Changed.Connect(refresh)
  let taskKey = ""
  const checklist = (s, insert) => {
    const id = projectKey(s)
    if (taskKey !== id) {
      tasks.SetText("")
      taskKey = id
    }
    const all = queue.Get()[id] || []
    const save = (items) => {
      queue.Set({ ...queue.Get(), [id]: items })
      refresh()
    }
    const done = all.filter((t) => t.done).length
    const add = () => {
      const text = tasks.Text().trim()
      if (!text || text.length > 2000) return
      save([...all, { text, done: false }])
      tasks.SetText("")
    }
    const rows = [
      ui.row({ key: "new-task", w: "full", gap: 8, align: "center" }, [
        ui.field({
          key: "task",
          editor: tasks,
          grow: 1,
          minW: 0,
          shrink: true,
          onSubmit: add,
          placeholder: tr("Следующая задача", "Next task"),
        }),
        btn("add-task", tr("Добавить", "Add"), add, true),
      ]),
      ...(tasks.Text().length > 2000
        ? [label("limit", tr("Максимум 2 000 символов", "Limit 2,000 characters"), true)]
        : []),
    ]
    if (!all.length) {
      rows.push(ui.col({ key: "empty-plan", w: "full", gap: 5, px: 14, py: 16, radius: 9, fill: "surface-selected" }, [
        ui.text(tr("В плане пока нет задач", "No tasks yet"), { size: 14, weight: "semibold", color: "text-strong" }),
        label("empty-hint", tr("Введите первый шаг выше. Готовые задачи можно отметить и убрать из списка.", "Add your first step above. Check off completed tasks and clear them when you’re ready."), true),
      ]))
    } else {
      rows.push(
        ui.row({ w: "full", align: "center", gap: 8 }, [
          ui.text(tr("Выполнено", "Completed") + "  " + done + " / " + all.length, { size: 12, color: "text-muted" }),
          ui.spacer(),
          ...(done
            ? [btn("clean", tr("Убрать готовые", "Clear completed"), () => save(all.filter((t) => !t.done)))]
            : []),
        ]),
      )
    }
    all.forEach((t, i) => {
      const update = () => save(all.map((v, n) => (n === i ? { ...v, done: !v.done } : v)))
      const children = [
        ui.row(
          {
            key: "done-" + i,
            role: "checkbox",
            selected: t.done,
            focusable: true,
            justify: "center",
            align: "center",
            cursor: "pointer",
            label: t.done ? tr("Вернуть в работу", "Reopen") : tr("Отметить готовой", "Complete"),
            onPress: update,
            w: 25,
            h: 26,
          },
          [
            ui.row(
              {
                w: 16,
                h: 16,
                radius: 5,
                border: t.done ? "accent" : "icon-weak",
                borderWidth: 1,
                fill: t.done ? "accent" : undefined,
                align: "center",
                justify: "center",
              },
              t.done ? [ui.icon("check", { size: 12, color: "icon-on-accent" })] : [],
            ),
          ],
        ),
        ui.col(
          {
            key: "insert-" + i,
            role: "button",
            label: t.text,
            help: tr("Вставить в чат", "Insert into chat"),
            grow: 1,
            shrink: true,
            minW: 0,
            py: 4,
            px: 4,
            radius: 5,
            focusable: true,
            hover: "surface-hover",
            onPress: () => insert(t.text),
          },
          [
            ui.text(t.text, {
              size: 13,
              lineHeight: 19,
              color: t.done ? "text-muted" : "text-strong",
              wrap: true,
              w: "full",
            }),
          ],
        ),
        ...(i
          ? [
              ui.iconButton({
                key: "up-" + i,
                icon: "arrow-up",
                variant: "ghost",
                size: "small",
                label: tr("Выше", "Move up"),
                onPress: () => {
                  const a = all.slice()
                  a.splice(i, 1)
                  a.splice(i - 1, 0, t)
                  save(a)
                },
              }),
            ]
          : []),
      ]
      rows.push(ui.row({ key: "task-" + i, w: "full", gap: 4, align: "start" }, children))
    })
    return rows
  }
  const activated = Store.Value("activated-skills", {})
  const payload = (e) => (e.data?.sessionID ? e.data : e.data?.data)
  Server.OnEvent("session.skill.activated").Connect((e) => {
    const data = payload(e)
    if (!data?.sessionID || !data.name) return
    const id = JSON.stringify([e.serverId, data.sessionID])
    const all = activated.Get()
    const recent = [data.name, ...(all[id] || []).filter((n) => n !== data.name)].slice(0, 20)
    const entries = Object.entries(all)
      .filter(([k]) => k !== id)
      .slice(-99)
    activated.Set({ ...Object.fromEntries(entries), [id]: recent })
    refresh()
  })
  const logs = (s) => {
    const list = messages(s)
    const seen = list.filter((m) => m.type === "skill").map((m) => m.name)
    const calls = tools(list)
      .filter((t) => t.name === "skill" && t.state?.status === "completed")
      .map((t) => t.state.input?.name)
      .filter(Boolean)
    return [...new Set([...(activated.Get()[sessionKey(s)] || []), ...seen, ...calls])].slice(0, 8)
  }
  const stop = async (s) => {
    if (s.serverId !== current()?.serverId || !Server.CanWrite() || !Sessions.Get(s.id, s.serverId)?.busy) return
    const res = await Server.RequestAsync("POST", path(s) + "/interrupt", {})
    if (!res.ok) events.Notify({ title: tr("Не удалось остановить", "Stop failed"), body: s.title, sound: false })
    refresh()
  }
  // Check only failures in the current request, never history from an earlier run.
  let failures = []
  const resetFailures = () => {
    failures = []
  }
  Sessions.RoutedChanged.Connect(resetFailures)
  Server.OnEvent("session.execution.started").Connect((e) => {
    if (payload(e)?.sessionID === current()?.id) resetFailures()
  })
  Server.OnEvent("session.tool.success").Connect((e) => {
    if (payload(e)?.sessionID === current()?.id) resetFailures()
  })
  Server.OnEvent("session.tool.failed").Connect(async (e) => {
    const s = current(),
      d = payload(e)
    if (
      !s ||
      s.id !== d?.sessionID ||
      s.serverId !== e.serverId ||
      !d.id ||
      !s.busy ||
      !prefs(s).guard ||
      failures.includes(d.id)
    )
      return
    failures = [d.id, ...failures].slice(0, 3)
    if (failures.length < 3) return
    const ids = failures
    try {
      const data = await Server.RequestAsync("GET", path(s) + "/message?limit=12&order=desc")
      if (!data.ok || !Array.isArray(data.json?.data) || failures !== ids || current()?.id !== s.id || !prefs(s).guard)
        return
      const history = data.json.data
      const calls = tools(history)
      if (!ids.every((id, i) => calls[i]?.id === id) || !repeats(history)) return
      resetFailures()
      await stop(s)
      events.Notify({
        title: tr("Три одинаковые ошибки", "Repeated tool failures"),
        body: s.title,
        sessionId: s.id,
        server: s.serverId,
        sound: false,
      })
    } catch (_) {
      resetFailures()
    }
  })
  const peers = new Map()
  const openSide = (s, t) => {
    if (!s || s.id === t.id || s.serverId !== t.serverId) return
    peers.set(sessionKey(s), t.id)
    Dialog.Close()
    Layout.OpenPanel("companion", { sessionId: s.id })
    refresh()
  }
  const timeline = ctx.GetService("Timeline")
  const system = ctx.GetService("System")
  const models = ctx.GetService("Models")
  const workspace = ctx.GetService("Workspace")
  const editors = new Map()
  const draftChanges = ctx.CreateSignal()
  const scope = (t) => ({ server: t.serverId, directory: t.directory })
  const alive = (t) => current()?.serverId === t.serverId && Sessions.Get(t.id, t.serverId)
  const attach = async (t, state) => {
    if (state.sending || state.picking || !alive(t)) return
    if (!Server.IsLocal()) {
      state.error = tr("Для удалённого сервера откройте чат во вкладке", "Open remote chat in a full tab to attach files")
      refresh()
      return
    }
    state.picking = true
    try {
      const paths = await workspace.PickFileAsync({ multiple: true, title: tr("Прикрепить файлы", "Attach files") })
      if (!alive(t)) return
      for (const raw of paths || []) {
        const path = raw.replace(/\\/g, "/")
        if (!/^(?:[A-Za-z]:\/|\/(?!\/))/.test(path)) throw new Error("local path")
        const parts = path.split("/")
        const uri = "file:///" + parts.map((p, i) => i === 0 ? p : Server.EncodeUri(p)).join("/").replace(/^\//, "")
        if (!state.files.some((f) => f.uri === uri)) state.files.push({ uri, name: parts[parts.length - 1] })
      }
      state.error = ""
    } catch (_) {
      state.error = tr("Не удалось прикрепить файл", "Could not attach file")
    } finally {
      state.picking = false
      refresh()
    }
  }
  const choose = async (t, state, kind) => {
    if (state.changing || state.sending) return
    state.changing = true
    state.error = ""
    refresh()
    try {
      const agent = kind === "agent"
      const variant = kind === "variant"
      const modelID = t.modelId
      const providerID = t.providerId
      const title = agent ? tr("Агент", "Agent") : variant ? tr("Режим модели", "Model variant") : tr("Модель", "Model")
      const data = Server.IsLive()
        ? (await Server.RequestAsync("GET", agent ? "/api/agent" : "/api/model", undefined, scope(t))).json?.data
        : null
      if (!alive(t)) return
      const list = data || []
      const options = agent
        ? list.filter((a) => !a.hidden && a.mode !== "subagent").map((a) => ({ value: a.id, label: a.name, description: a.description }))
        : variant
          ? [{ value: "default", label: tr("По умолчанию", "Default") },
              ...(list.find((m) => m.id === modelID && m.providerID === providerID)?.variants || [])
                .filter((v) => v.id !== "default").map((v) => ({ value: v.id, label: v.id }))]
          : (list.length ? list.filter((m) => m.enabled && (!m.type || m.type === "chat") && m.providerID !== "opencode-go").map((m) => ({
              value: JSON.stringify([m.providerID, m.id]), label: m.name, group: m.providerID,
            })) : models.List().filter((m) => m.providerId !== "opencode-go").map((m) => ({
              value: JSON.stringify([m.providerId, m.modelId]), label: m.name, group: m.providerName || m.providerId,
            })))
      if (!options.length) throw new Error("empty catalog")
      const value = agent ? t.agent : variant ? t.variant || "default" : JSON.stringify([providerID, modelID])
      const picked = await Dialog.SelectAsync({ title, options, value, placeholder: tr("Поиск", "Search") })
      if (!picked || picked === value || !alive(t)) return
      if (!Server.CanWrite()) throw new Error("readonly")
      const [provider, id] = agent || variant ? [providerID, modelID] : JSON.parse(picked)
      const model = { providerID: provider, id, ...(variant && picked !== "default" ? { variant: picked } : {}) }
      const result = await Server.RequestAsync("POST", path(t) + (agent ? "/agent" : "/model"),
        agent ? { agent: picked } : { model }, scope(t))
      if (!result.ok) throw new Error("switch")
    } catch (_) {
      state.error = tr("Не удалось изменить настройки чата. Проверьте подключение.", "Could not change chat settings. Check the connection.")
    } finally {
      state.changing = false
      refresh()
    }
  }
  const suggestions = require("./peer-suggestions")
  const stateFor = (s) => {
    const k = sessionKey(s)
    if (!editors.has(k)) {
      const editor = ctx.CreateEditor("")
      let filled = false
      editor.Changed.Connect(() => {
        const next = !!editor.Text().trim()
        if (next !== filled) { filled = next; draftChanges.Fire() }
      })
      const state = { editor, files: [], sending: false, error: "" }
      state.suggest = suggestions({
        ctx, editor, target: s, Server, scope, tr,
        sessions: () => Sessions.List({ server: s.serverId }),
        local: (id) => {
          const t = alive(s)
          if (!t) return
          if (id === "open") return ctx.GetService("Tabs").Open({ sessionId: t.id, server: t.serverId, focus: true })
          if (id === "attach") return attach(t, state)
          return choose(t, state, id)
        },
      })
      editors.set(k, state)
    }
    return editors.get(k)
  }
  const send = async (root, t, state, fixed) => {
    const text = state.editor.Text().trim()
    if (
      (!text && !state.files.length) || state.changing || state.picking ||
      state.sending ||
      current()?.id !== root.id ||
      current()?.serverId !== t.serverId ||
      (fixed || peers.get(sessionKey(root))) !== t.id ||
      !Server.CanWrite() ||
      !Sessions.Get(t.id, t.serverId) ||
      t.parentId
    )
      return
    state.sending = true
    state.error = ""
    refresh()
    try {
      const body = state.suggest.payload(state.files)
      if (t.busy) body.delivery = "queue"
      const res = await Server.RequestAsync("POST", path(t) + (body.name ? "/command" : "/prompt"), body, scope(t))
      if (!res.ok) throw new Error(String(res.status))
      state.files = []
      if (state.editor.Text().trim() === text) state.editor.SetText("")
      Server.Invalidate(path(t) + "/message")
    } catch (_) {
      state.error = tr("Проверьте историю перед повторной отправкой", "Check history before retrying")
    } finally {
      state.sending = false
      refresh()
    }
  }
  ctx.AddPanel({
    id: "companion",
    list: (_, open) =>
      open.map((instance) => ({
        instance,
        title:
          (instance.startsWith("peer-") && Sessions.Get(instance.slice(5), current()?.serverId)?.title) ||
          tr("Второй чат", "Second chat"),
      })),
    title: tr("Второй чат", "Second chat"),
    icon: "comment",
    render: (view, props) => {
      const s = current()
      if (!s || s.id !== props.sessionId) return null
      const fixed = props.instance?.startsWith("peer-") ? props.instance.slice(5) : null
      const id = fixed || peers.get(sessionKey(s))
      const t = id && Sessions.Get(id, s.serverId)
      if (fixed && !t) return label("unavailable", tr("Чат недоступен", "Chat unavailable"), true)
      if (!t || t.serverId !== s.serverId || t.id === s.id)
        return ui.col({ key: "choose", w: "full", gap: 6, px: 12, pt: 12, scrollY: true }, [
          label("choose-title", tr("Открыть рядом", "Open alongside")),
          ...Sessions.List({ server: s.serverId })
            .filter((a) => a.id !== s.id && !a.parentId)
            .sort((a, b) => Number(b.directory === s.directory) - Number(a.directory === s.directory))
            .map((a) =>
              ui.row({
                key: "choose-" + a.id, role: "button", label: a.title || a.id, focusable: true,
                w: "full", gap: 10, px: 10, py: 9, radius: 10, hover: "surface-2", cursor: "pointer", align: "center",
                onPress: () => {
                  peers.set(sessionKey(s), a.id)
                  refresh()
                },
              }, [
                ui.icon("comment", { size: 16, color: "icon-weak" }),
                ui.col({ grow: 1, shrink: true, minW: 0, gap: 3 }, [
                  ui.text(a.title || a.id, { size: 13, weight: "medium", truncate: true }),
                  ui.text(a.directory || "", { size: 11, color: "text-muted", truncate: true }),
                ]),
              ]),
            ),
        ])
      draftChanges.Version()
      const state = stateFor(t)
      const limit = state.limit || 40
      const resource = Server.Resource(path(t) + "/message?limit=" + limit + "&order=desc", t.messagesVersion, { server: t.serverId })
      const data = resource.json?.data
      const turns = Array.isArray(data) && data.length
        ? data.slice().reverse()
        : timeline.Turns(t.id).slice(-limit).map((turn) => ({
            id: turn.id, type: turn.role, text: turn.text,
          }))
      const modelName = (provider, id) => provider && id ? models.Get(provider, id)?.modelName || id : id || ""
      const model = modelName(t.providerId, t.modelId)
      const provider = t.providerId && t.modelId && models.Get(t.providerId, t.modelId)?.providerName
      const muted = (text) => ui.text(text, { size: 12, lineHeight: 18, color: "text-muted", shrink: true, truncate: true })
      const icon = (key, name, title, onPress) =>
        ui.iconButton({ key, icon: name, label: title, help: title, variant: "ghost-muted", size: "small", onPress })
      const openTab = () => ctx.GetService("Tabs").Open({ sessionId: t.id, server: t.serverId, focus: true })
      const rows = []
      if (turns.length === limit) {
        rows.push(btn("older-peer", limit < 200 ? tr("Показать предыдущие", "Show earlier") : tr("Открыть всю историю", "Open full history"), () => {
          if (limit >= 200) return openTab()
          state.limit = limit + 40
          refresh()
        }))
      }
      for (const m of turns) {
        const parts = m.content || []
        const body = m.text || parts.filter((p) => p.type === "text").map((p) => p.text).join("\n\n")
        const calls = parts.filter((p) => p.type === "tool")
        if (calls.length) {
          const failed = calls.some((p) => p.state?.status === "error")
          rows.push(ui.row({ key: "tools-" + m.id, w: "full", radius: 8, fill: "surface-2", px: 10, py: 6, gap: 7, align: "center" }, [
            ui.icon("terminal", { size: 14, color: "icon-weak" }),
            muted((failed ? tr("Ошибка · ", "Error · ") : "") + calls.map((p) => p.name).join(" · ")),
          ]))
        }
        if (m.type === "user" && m.files?.length) {
          rows.push(ui.row({ key: "attachments-" + m.id, w: "full", justify: "end", gap: 5, wrap: true },
            m.files.map((file, i) => ui.row({
              key: "sent-" + i, px: 9, py: 6, maxW: 230, radius: 9, fill: "surface-2", align: "center", gap: 5,
            }, [ui.icon("calm-clip", { size: 14, color: "icon-weak" }), muted(file.name || file.mime || tr("Файл", "File"))]))))
        }
        if (!body) continue
        if (m.type === "user") {
          rows.push(ui.row({ key: "turn-" + m.id, w: "full", justify: "end" }, [
            ui.row({ w: "82%", justify: "end" }, [
              ui.col({ shrink: true, maxW: 565, radius: 17, fill: "surface-2", px: 12, py: 9 }, [
                ui.text(body, { size: 14, lineHeight: 21, wrap: true, color: "text-chrome" }),
              ]),
            ]),
          ]))
          continue
        }
        const author = modelName(m.model?.providerID, m.model?.id) || (m.model ? "" : model)
        rows.push(ui.col({ key: "turn-" + m.id, w: "full", gap: 5 }, [
          ui.markdown({ source: body, lineHeight: 22, w: "full" }),
          ui.row({ w: "full", align: "center", gap: 6 }, [
            icon("copy-" + m.id, "outline-copy", tr("Копировать", "Copy"), () => system.CopyText(body)),
            ui.box({ w: 7, h: 7, radius: 4, fill: "accent" }, []),
            muted(author || "CalmCode"),
          ]),
        ]))
      }
      if (t.busy) rows.push(ui.row({ key: "peer-working", gap: 8, align: "center", py: 4 }, [
        ui.box({ w: 7, h: 7, radius: 4, fill: "accent", loop: view.reducedMotion ? undefined : "blink:2.1:0.38" }),
        muted(tr("Работает…", "Working…")),
      ]))
      if (!rows.length) {
        if (resource.status === "error") {
          rows.push(muted(tr("Не удалось загрузить историю", "Could not load messages")),
            btn("retry-peer", tr("Повторить", "Retry"), () => Server.Invalidate(path(t) + "/message")))
        } else {
          rows.push(muted(resource.status === "loading" ? tr("Загрузка…", "Loading…") : tr("Начните разговор", "Start a conversation")))
        }
      }
      const submit = () => state.suggest.accept() || send(s, t, state, fixed)
      const disabled = (!state.editor.Text().trim() && !state.files.length) || state.sending || state.changing || state.picking || !Server.CanWrite()
      const action = t.busy ? tr("В очередь", "Queue") : tr("Отправить", "Send")
      const narrow = props.width < 620
      const compact = props.width < 460
      const upper = (name) => name && name[0].toUpperCase() + name.slice(1)
      const usage = t.usage
      const used = usage && [usage.input, usage.output, usage.reasoning, usage.cacheRead, usage.cacheWrite]
        .reduce((n, count) => n + (count || 0), 0)
      const capacity = usage && t.usageModelId && t.usageProviderId
        ? models.Get(t.usageProviderId, t.usageModelId)?.contextLimit : null
      const percent = capacity > 0 ? Math.round(100 * used / capacity) : null
      const meter = usage ? [ui.row({
        key: "peer-context", align: "center", gap: 6, px: 8, h: 26, radius: 6, fill: "surface-2",
        help: tr("Контекст", "Context") + " · " + used + (capacity ? " / " + capacity : "") + tr(" токенов", " tokens"),
      }, [
        ...(percent === null ? [] : [
          ...(!narrow ? [ui.row({ gap: 2 }, Array.from({ length: 6 }, (_, i) =>
            ui.box({ key: "segment-" + i, w: 3, h: 11, radius: 1, fill: i < Math.ceil(percent * .06) ? "text-interactive" : "icon-weak" }))) ] : []),
          ui.text(percent + "%", { size: 12, weight: "medium", color: "text-interactive" }),
        ]),
        ...(!compact || percent === null ? [ui.text(used >= 1000 ? Math.round(used / 100) / 10 + "k" : String(used),
          { size: 12, color: "text-chrome" })] : []),
      ])] : []
      const project = (t.directory || "").split(/[\\/]/).filter(Boolean).pop()
      return ui.col({ key: "companion-" + t.id, w: "full", h: "full", px: 12, pb: 12, gap: 6 }, [
        ui.row({ key: "options", w: "full", h: 44, gap: 8, px: 4, align: "center" }, [
          ui.icon("folder", { size: 15, color: "icon-weak" }),
          ui.text((project || "") + (fixed ? "" : "  /  " + t.title), {
            grow: 1, shrink: true, minW: 0, truncate: true, size: 13, weight: "medium", help: t.directory,
          }),
          ...meter,
          ...(fixed ? [] : [btn("switch", tr("Сменить", "Switch"), () => {
            peers.delete(sessionKey(s))
            refresh()
          })]),
          icon("full", "arrow-up-right", tr("Открыть в основной вкладке", "Open in main tab"), openTab),
        ]),
        ui.col({ key: "chat-log-" + t.id, w: "full", grow: 1, minH: 0, pb: 12, scrollY: true, stickBottom: true }, [
          ui.row({ w: "full", justify: "center" }, [
            ui.col({ w: "full", maxW: 720, px: 12, gap: 18 }, rows),
          ]),
        ]),
        ...(t.parentId ? [] : [
          ...state.suggest.render(props.height).map(menu => ui.row({ w: "full", justify: "center" }, [
            ui.col({ w: "full", maxW: 720 }, [menu]),
          ])),
          ui.row({ w: "full", justify: "center" }, [ui.col({
            key: "peer-composer", w: "full", maxW: 720, px: 8, pt: 16, pb: 8, gap: 6, radius: 20,
            fill: "surface-1", border: "border-weak", borderWidth: 1,
          }, [
            ...(state.files.length ? [ui.row({ key: "peer-files", w: "full", wrap: true, gap: 5 },
              state.files.map((file, i) => ui.row({
                key: "file-" + i, gap: 4, align: "center", radius: 8, fill: "surface-2", pl: 8, maxW: 210,
              }, [
                muted(file.name),
                ui.iconButton({ key: "remove-" + i, icon: "close", label: tr("Убрать", "Remove") + " " + file.name,
                  size: "small", variant: "ghost-muted", disabled: state.sending,
                  onPress: () => { state.files = state.files.filter((f) => f !== file); refresh() } }),
              ])))] : []),
            ui.row({ w: "full", px: 8 }, [ui.field({
              key: "side-text-" + t.id, label: tr("Сообщение во втором чате", "Side chat message"),
              editor: state.editor, w: "full", multiline: true, variant: "bare",
              minH: 30, maxH: 140, onSubmit: submit, keys: state.suggest.keys(),
              placeholder: turns.length ? tr("Добавьте следующее сообщение, / — команды, @ — контекст…", "Add a follow-up, / for commands, @ for context…") : tr("Спросите что угодно, / — команды, @ — контекст…", "Ask anything, / for commands, @ for context…"),
            })]),
            ui.row({ w: "full", gap: 4, align: "center", wrap: true }, [
              icon("peer-attach", "plus", tr("Прикрепить файлы", "Attach files"), () => attach(t, state)),
              ...(props.showAgent ? [btn("peer-agent", upper(t.agent) || tr("Агент", "Agent"), () => choose(t, state, "agent"))] : []),
              ui.row({ grow: 1, shrink: true, minW: 72, align: "center" }, [
                ui.row({
                  key: "peer-model", role: "button", focusable: true, cursor: "pointer", radius: 6, hover: "surface-2",
                  label: tr("Выбрать модель", "Choose model"), help: [provider, model].filter(Boolean).join(" / "),
                  shrink: true, minW: 0, h: 28, px: 6, align: "center", gap: 6, onPress: () => choose(t, state, "model"),
                }, [
                  ...(!narrow && provider ? [ui.text((provider === "openai" ? "OpenAI" : upper(provider)) + "  /", { size: 13, color: "text-muted", truncate: true, shrink: true })] : []),
                  ui.text(model || tr("Модель", "Model"), { size: 13, weight: "medium", color: "text-chrome", shrink: true, truncate: true }),
                  ...(!t.modelId ? [ui.icon("chevron-down", { size: 12, color: "icon-weak" })] : []),
                ]),
                ...(t.modelId ? [ui.row({ key: "peer-variant", role: "button", focusable: true, cursor: "pointer",
                  label: tr("Режим модели", "Model variant"), h: 28, radius: 6, hover: "surface-2", gap: 4,
                  align: "center", pr: 4, onPress: () => choose(t, state, "variant") }, [
                  ...(!compact ? [ui.text(upper(t.variant) || tr("Режим", "Mode"), { size: 13, color: "text-muted" })] : []),
                  ui.icon("chevron-down", { size: 12, color: "icon-weak" }),
                ])] : []),
              ]),
              ...(typeof ui.calmChatAccess === "function" ? [ui.calmChatAccess({ sessionId: t.id, wide: !narrow })] : []),
              dictate("peer-" + sessionKey(t), (text) => {
                if (!alive(t) || current()?.id !== s.id || (fixed || peers.get(sessionKey(s))) !== t.id) return false
                const prev = state.editor.Text()
                state.editor.SetText(prev + (prev ? " " : "") + text)
                refresh()
                return true
              }, "peer-dictate"),
              ...(t.busy ? [btn("stop", tr("Остановить", "Stop"), () => stop(t))] : []),
              ui.row({
                key: "send-side", role: "button", label: action, help: action + " · Ctrl+Enter",
                w: 29, h: 29, radius: 15, align: "center", justify: "center", fill: "accent",
                disabled, opacity: disabled ? 0.55 : 1, focusable: !disabled, cursor: disabled ? "not-allowed" : "pointer",
                onPress: disabled ? undefined : submit,
              }, [ui.icon("arrow-up", { size: 16, color: "icon-on-accent" })]),
            ]),
          ])]),
        ]),
        ...(state.error ? [label("error", state.error)] : []),
      ])
    },
  })
  return { preferences, checklist, logs, stop, openSide, messages, tools, repeats }
}

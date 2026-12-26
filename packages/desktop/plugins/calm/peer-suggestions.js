const ui = require("@opencode/ui")

// One completion controller per peer draft. Offsets use the same UTF-16 units as prompt mentions.
module.exports = ({ ctx, editor, target, Server, scope, tr, local, sessions }) => {
  const signal = ctx.CreateSignal()
  let menu, timer, last = editor.Text(), marks = []
  const close = () => {
    clearTimeout(timer)
    if (!menu) return
    menu = null
    signal.Fire()
  }
  const query = () => {
    const text = editor.Text()
    const { start, stop } = editor.SelectionUtf16()
    if (start !== stop) return
    const before = text.slice(0, stop)
    const match = /^\s*(\/[^\s/]*)$/.exec(before) || /(?:^|[\s([{])(@[^\s@]*)$/.exec(before)
    if (!match) return
    const token = match[1]
    return { start: stop - token.length, stop, token, slash: token[0] === "/", q: token.slice(1).toLowerCase() }
  }
  const live = (m) => {
    const q = query()
    return menu === m && q && q.token === m.token && q.start === m.start
  }
  const uri = (name) => {
    const path = name.replace(/\\/g, "/")
    const abs = /^(?:[A-Za-z]:\/|\/)/.test(path) ? path : target.directory.replace(/\\/g, "/").replace(/\/$/, "") + "/" + path
    return "file:///" + abs.replace(/^\//, "").split("/").map((s, i) => !i && /^[A-Za-z]:$/.test(s) ? s : Server.EncodeUri(s)).join("/")
  }
  const choose = (m, item) => {
    if (!item || !live(m)) return close()
    close()
    const token = (m.slash ? "/" : "@") + item.name
    editor.SetSelectionUtf16(m.start, m.stop)
    editor.Insert(item.local ? "" : token + " ")
    editor.Focus()
    if (item.local) return local(item.local)
    if (editor.Text().slice(m.start, m.start + token.length) === token)
      marks.push({ ...item, token, start: m.start, end: m.start + token.length })
  }
  const cache = new Map()
  const get = async (url) => {
    const cached = cache.get(url)
    if (cached && Date.now() - cached.at < 15000) return cached.rows
    const res = await Server.RequestAsync("GET", url, undefined, scope(target))
    if (!res.ok) throw Error("unavailable")
    const data = res.json?.data
    const rows = Array.isArray(data) ? data : []
    if (url === "/api/agent" || url === "/api/command" || url === "/api/skill") {
      // Keep metadata only. Skill files can be large.
      cache.set(url, { at: Date.now(), rows: rows.map(({id, name, description, mode, hidden}) => ({id, name, description, mode, hidden})) })
    }
    return rows
  }
  const populate = async (m) => {
    if (!live(m)) return
    const rows = []
    const add = (kind, name, detail, props = {}) => {
      if (!name || typeof name !== "string") return
      const label = name.toLowerCase()
      const rank = label.startsWith(m.q) ? 0 : label.includes(m.q) ? 1 : 2
      if (rank === 2 && kind !== "file" && !String(detail || "").toLowerCase().includes(m.q)) return
      rows.push({ kind, name, detail, rank, ...props })
    }
    if (m.slash) {
      for (const [id, desc] of [
        ["model", tr("Выбрать модель", "Choose model")],
        ["agent", tr("Выбрать агента", "Choose agent")],
        ["variant", tr("Режим модели", "Model variant")],
        ["attach", tr("Прикрепить файл", "Attach file")],
        ["open", tr("Открыть в основной вкладке", "Open in main tab")],
      ]) add("local", id, desc, { local: id })
    } else {
      for (const s of sessions()) if (s.id !== target.id && s.title && s.directory === target.directory && !s.parentId)
        add("session", s.title, tr("Сессия", "Session"), { id: s.id })
    }
    const show = () => {
      if (!live(m)) return
      const selected = m.moved && m.items[m.index]
      m.items = rows.slice().sort((a,b) => a.rank - b.rank || Number(a.kind === "session") - Number(b.kind === "session"))
      m.index = Math.max(0, m.items.indexOf(selected))
      signal.Fire()
    }
    m.loading = Server.IsLive()
    show()
    if (!m.loading) return
    const read = async (url, visit) => {
      try { for (const row of await get(url)) visit(row) } catch (_) { m.failed = true }
      show()
    }
    if (m.slash) {
      await read("/api/command", c => {
        if (!rows.some(r => r.name === c.name)) add("command", c.name, c.description || tr("Команда проекта", "Project command"))
      })
    } else {
      await Promise.all([
        read("/api/fs/find?type=file&limit=40&query=" + Server.EncodeUri(m.token.slice(1)), f => {
          const path = typeof f === "string" ? f : f.path
          if (path) add("file", path, tr("Файл", "File"), { uri: uri(path) })
        }),
        read("/api/agent", a => {
          if (!a.hidden && a.mode !== "primary") add("agent", a.id, a.description || a.name)
        }),
        read("/api/skill", s => add("skill", s.name, s.description || tr("Скилл", "Skill"), { id: s.id })),
      ])
    }
    m.loading = false
    show()
  }
  editor.Changed.Connect(() => {
    const text = editor.Text()
    if (text === last) return
    let a = 0, b = 0
    while (a < last.length && last[a] === text[a]) a++
    while (b < last.length - a && b < text.length - a && last[last.length-1-b] === text[text.length-1-b]) b++
    const diff = text.length - last.length
    marks = marks.filter(mark => {
      if (mark.end <= a) return true
      if (mark.start < last.length - b) return false
      mark.start += diff
      mark.end += diff
      return true
    })
    last = text
    close()
    const q = query()
    if (!q) return
    const m = menu = { ...q, index: 0, items: [], loading: true }
    signal.Fire()
    timer = setTimeout(() => populate(m), q.q ? 100 : 1)
  })
  const accept = () => {
    if (!menu || !live(menu)) { close(); return false }
    if (menu.items.length) choose(menu, menu.items[menu.index])
    else if (!menu.loading) { close(); return false }
    return true
  }
  editor.KeyPressed.Connect((key) => {
    if (!menu || !live(menu) || key === "Escape") return close()
    if (key === "Tab" || key === "Enter") return accept()
    menu.moved = true
    const n = menu.items.length
    if (n) menu.index = (menu.index + (key === "ArrowUp" ? -1 : 1) + n) % n
    signal.Fire()
  })
  const render = (height) => {
    signal.Version()
    const m = menu
    if (!m || !live(m)) return []
    const count = Math.max(2, Math.min(6, Math.floor((height - 240) / 34)))
    const first = Math.max(0, m.index - count + 1)
    const rows = m.items.slice(first, first + count).map((item, i) =>
      ui.row({ key: "suggest-" + (i + first), role: "button", label: item.name, h: 32, w: "full",
        px: 10, gap: 8, radius: 6, align: "center", cursor: "pointer", hover: "surface-2",
        ...(first + i === m.index ? { fill: "surface-selected" } : {}), onPress: () => choose(m, item) }, [
        ui.text(m.slash ? "/" : "@", { size: 14, color: "text-interactive" }),
        ui.text(item.name, { size: 13, weight: "medium", color: "text-strong", shrink: true, truncate: true }),
        ui.box({ grow: 1 }),
        ui.text(item.detail || item.kind, { size: 12, color: "text-muted", maxW: 260, shrink: true, truncate: true }),
      ]))
    if (!rows.length) rows.push(ui.text(m.loading ? tr("Поиск…", "Searching…") : m.failed
      ? tr("Поиск недоступен", "Search unavailable") : tr("Ничего не найдено", "No matches"), { size: 13, color: "text-muted" }))
    return [ui.col({ key: "peer-suggestions", w: "full", pad: 6, gap: 2, radius: 12, fill: "surface-1", border: "border-base", borderWidth: 1 }, [
      ...rows,
      ui.row({ w: "full", px: 10, py: 4, gap: 8 }, [
        ui.text(m.slash ? tr("Команды", "Commands") : tr("Контекст", "Context"), { size: 12, color: "text-muted" }),
        ui.box({ grow: 1 }),
        ui.text((m.items.length ? (m.index + 1) + " / " + m.items.length + "   " : "") + "↑ ↓   Tab   Esc", { size: 12, color: "text-muted" }),
      ]),
    ])]
  }
  const payload = (files) => {
    const raw = editor.Text()
    const start = raw.length - raw.trimStart().length
    const spans = marks.filter(m => raw.slice(m.start, m.end) === m.token && (!raw[m.end] || /[\s,.;!?)\]}]/.test(raw[m.end])))
      .sort((a,b) => a.start - b.start)
    const cmd = spans.find(m => m.kind === "command" && m.start === start)
    let pos = cmd ? cmd.end : start
    while (pos < raw.length && /\s/.test(raw[pos])) pos++
    const body = { files: files.slice(), text: "", ...(cmd ? { name: cmd.name } : {}) }
    for (const m of spans) {
      if (m.start < pos || m.kind === "command") continue
      body.text += raw.slice(pos, m.start)
      const start = body.text.length
      body.text += m.kind === "session" ? "@session:" + m.id : m.token
      pos = m.end
      const mention = { start, end: body.text.length, text: m.token }
      if (m.kind === "file") body.files.push({ uri: m.uri, name: m.name.split(/[\\/]/).pop(), mention })
      if (m.kind === "agent") (body.agents ||= []).push({ name: m.name, mention })
      if (m.kind === "skill") (body.skills ||= []).push({ id: m.id, mention })
    }
    body.text += raw.slice(pos).trimEnd()
    return body
  }
  return { render, accept, payload, keys: () => menu && live(menu) ? ["ArrowUp", "ArrowDown", "Tab", "Escape"] : [] }
}

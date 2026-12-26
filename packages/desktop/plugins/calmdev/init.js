const plugin = require("@opencode/plugin")
const ui = require("@opencode/ui")

module.exports = plugin.defineWindow((ctx) => {
  const Sessions = ctx.GetService("Sessions")
  const Server = ctx.GetService("Server")
  const Workspace = ctx.GetService("Workspace")
  const App = ctx.GetService("App")
  const Dialog = ctx.GetService("Dialog")
  const I18n = ctx.GetService("I18n")
  const Http = ctx.GetService("Http")
  const Secrets = ctx.GetService("Secrets")
  const links = ctx.GetService("Store").Value("bindings", {})
  const tr = (ru, en) => (I18n.Locale().id === "ru" ? ru : en)
  const update = ctx.CreateSignal()
  const title = "CalmDev Bridge"
  const messages = {
    idle: tr("Нет подключения", "Not connected"),
    connecting: tr("Проверяем связь…", "Connecting…"),
    ready: tr("Подключено", "Connected"),
    missing: tr("Папка недоступна", "Folder unavailable"),
    retry: tr("Нет связи. Повторим автоматически.", "Connection lost. Retrying automatically."),
    revoked: tr("Доступ отозван. Получите новый код.", "Access revoked. Open CalmDev settings."),
    removing: tr("Отключаем…", "Disconnecting…"),
    paused: tr("Приостановлено", "Paused"),
    error: tr("Не удалось подключиться", "Could not connect"),
  }
  const statusColor = {
    ready: "status-success",
    missing: "status-warning",
    retry: "status-warning",
    paused: "status-warning",
    revoked: "status-danger",
    error: "status-danger",
  }
  let phase = "idle"
  let detail = ""
  let route = ""
  let timer = null
  let epoch = 0
  let attempt = 0
  let unlink = "idle"
  let opened = ""
  const keyOf = (s) => (s && s.directory ? JSON.stringify([s.serverId, s.directory]) : "")
  const current = () => keyOf(Sessions.Routed())
  const local = () => !!current() && Server.IsLocal() && App.Platform !== "web"
  const state = (next, message = "") => {
    phase = next
    detail = message
    update.Fire()
  }
  const cancel = () => {
    epoch++
    if (timer !== null) clearTimeout(timer)
    timer = null
  }
  const active = (n, k) => n === epoch && k === current() && local()
  const save = (k, value) => {
    const next = { ...links.Get() }
    if (value) next[k] = value
    else delete next[k]
    links.Set(next)
  }
  const post = (host, path, json, token) =>
    Http.FetchAsync({
      url: host + "/bridge/v1/" + path,
      method: "POST",
      json,
      timeout: 8,
      headers: token ? { Authorization: "Bearer " + token } : {},
    })
  const folder = async () => {
    const s = Sessions.Routed()
    if (!local() || !s) return false
    const stat = await Workspace.StatAsync(".")
    return stat.exists && stat.isDir
  }
  const send = async (entry, k, action) => {
    const raw = await Secrets.GetAsync(entry.secret)
    if (!raw) throw Error("keyring")
    const v = JSON.parse(raw)
    if (v.folder !== k || v.host !== entry.host || !/^cd_bridge_[\w-]+$/.test(v.token)) throw Error("binding")
    return post(v.host, "pulse", { state: action }, v.token)
  }
  const poll = async (n, k) => {
    const entry = links.Get()[k]
    if (!entry || entry.paused || !active(n, k)) return
    let delay = 20000
    try {
      const ok = await folder().catch(() => false)
      if (!active(n, k)) return
      const result = await send(entry, k, ok ? "ready" : "missing")
      if (!active(n, k)) return
      if (result.status === 401 || result.status === 403) {
        state("revoked")
        save(k, null)
        ctx.GetService("Toast").Error(
          "CalmDev",
          tr("Доступ к проекту отозван. Подключите папку заново в настройках CalmDev.", "Project access was revoked. Reconnect this folder in CalmDev settings."),
        )
        await Secrets.DeleteAsync(entry.secret).catch(() => false)
        return
      }
      if (!result.ok || !result.json?.ok) throw Error("offline")
      attempt = 0
      state(ok ? "ready" : "missing")
    } catch (e) {
      if (!active(n, k)) return
      delay = Math.min(60000, 3000 * Math.pow(2, Math.min(5, attempt++)))
      state(
        "retry",
        e.message === "keyring" ? tr("Проверьте системное хранилище ключей.", "Check your OS keyring.") : "",
      )
    }
    if (active(n, k)) timer = setTimeout(() => poll(n, k), delay)
  }
  const resume = () => {
    cancel()
    route = current()
    attempt = 0
    const entry = links.Get()[route]
    if (!entry || !local()) return state("idle")
    if (entry.paused) return state("paused")
    state("connecting")
    poll(epoch, route)
  }
  const change = async (action) => {
    const k = opened
    const entry = links.Get()[k]
    if (!entry || k !== current() || phase === "removing") return
    cancel()
    const n = epoch
    if (action === "resume") {
      save(k, { ...entry, paused: false })
      return resume()
    }
    state("removing")
    if (action === "pause") {
      save(k, { ...entry, paused: true })
      await send(entry, k, "offline").catch(() => null)
      if (n === epoch) state("paused")
      return
    }
    const result = await send(entry, k, "revoke").catch(() => null)
    await Secrets.DeleteAsync(entry.secret).catch(() => false)
    if (links.Get()[k]?.secret === entry.secret) save(k, null)
    if (n === epoch)
      state(
        "idle",
        result?.ok || result?.status === 401
          ? ""
          : tr("Локальная связь удалена. Отзовите доступ в CalmDev.", "Removed locally. Revoke the device in CalmDev."),
      )
  }
  const open = () => {
    opened = current()
    if (!links.Get()[opened]) return ctx.GetService("Layout").OpenSettings("calm.integrations")
    unlink = "idle"
    if (route !== opened || (phase === "idle" && links.Get()[opened])) resume()
    Dialog.Open("bridge", {})
  }
  Sessions.RoutedChanged.Connect(() => {
    if (route !== current()) {
      resume()
    }
  })
  links.Changed.Connect(() => {
    const entry = links.Get()[route]
    if (phase === "removing" || phase === "revoked") return
    if (!entry || entry.paused || phase === "paused" || phase === "idle") resume()
  })
  ctx.Disposing.Connect(cancel)
  ctx.AddCommand({
    id: "bridge",
    title,
    group: "CalmCode",
    requiresSession: true,
    slash: { name: "bridge" },
    run: open,
  })
  ctx.AddSlot({
    id: "bridge",
    at: "session.header",
    order: 6,
    render: () => {
      if (!links.Get()[current()]) return null
      const label = title + " · " + messages[phase]
      return ui.box({ key: "bridge-trigger", w: 24, h: 24, center: true }, [
        ui.iconButton({
          key: "calmdev-bridge",
          icon: "link",
          label,
          help: label,
          variant: "ghost",
          size: "small",
          onPress: open,
        }),
        phase === "ready" &&
          ui.box({ key: "connected", pin: { right: 1, bottom: 1 }, w: 6, h: 6, radius: 3, fill: "status-success" }),
      ])
    },
  })
  const text = (key, s, strong = false) =>
    ui.text(s, {
      key,
      size: strong ? 15 : 13,
      lineHeight: 20,
      weight: strong ? "semibold" : "regular",
      color: strong ? "text-strong" : "text-muted",
      wrap: true,
      w: "full",
    })
  const btn = (key, s, onPress, variant = "neutral") => ui.button({ key, text: s, onPress, variant, size: "small" })
  ctx.AddDialog({
    id: "bridge",
    title,
    size: "normal",
    render: () => {
      const k = current()
      const entry = links.Get()[k]
      const rows = [
        ui.row({ key: "heading", w: "full", align: "center", gap: 8 }, [
          ui.icon("calmdev-mark", { size: 20, color: "text-strong" }),
          ui.text(title, { size: 16, weight: "semibold", color: "text-strong", shrink: true, wrap: true }),
        ]),
        ui.row({ key: "status", w: "full", align: "center", gap: 8 }, [
          phase === "ready"
            ? ui.icon("circle-check", { size: 16, color: "status-success" })
            : ui.box({ w: 8, h: 8, mx: 4, radius: 4, fill: statusColor[phase] || "icon-weak" }),
          ui.text(messages[phase], { size: 13, weight: "semibold", color: "text-strong", wrap: true, shrink: true }),
        ]),
        ui.row({ key: "folder", w: "full", align: "center", gap: 8 }, [
          ui.icon("folder", { size: 16, color: "icon-weak" }),
          ui.text(Sessions.Routed()?.directory || "—", {
            key: "dir",
            size: 13,
            wrap: true,
            shrink: true,
            color: "text-strong",
          }),
        ]),
      ]
      if (!local() || k !== opened)
        rows.push(
          text("local", tr("Откройте Bridge в локальной сессии проекта.", "Open Bridge in a local project session.")),
        )
      else if (entry) {
        rows.push(
          text("project", entry.project + " · @" + entry.user, true),
          text("device", entry.label + " #" + entry.id + " · " + entry.host),
        )
        if (phase !== "removing" && unlink === "idle")
          rows.push(
            ui.row({ key: "actions", gap: 8, wrap: true }, [
              entry.paused
                ? btn("resume", tr("Продолжить", "Resume"), () => change("resume"))
                : btn("pause", tr("Пауза", "Pause"), () => change("pause")),
              btn(
                "disconnect",
                tr("Отключить", "Disconnect"),
                () => {
                  unlink = "confirm"
                  update.Fire()
                },
                "danger",
              ),
            ]),
          )
        if (unlink === "confirm")
          rows.push(
            ui.row({ key: "confirmation", gap: 8, wrap: true }, [
              btn(
                "confirm",
                tr("Отключить папку", "Disconnect folder"),
                () => {
                  unlink = "idle"
                  return change("remove")
                },
                "danger",
              ),
              btn(
                "cancel",
                tr("Отмена", "Cancel"),
                () => {
                  unlink = "idle"
                  update.Fire()
                },
                "ghost",
              ),
            ]),
          )
      } else {
        rows.push(
          text(
            "intro",
            tr(
              "Выберите проект в настройках CalmDev. Папка подключится автоматически.",
              "Choose a project in CalmDev settings to connect this folder automatically.",
            ),
          ),
        )
        rows.push(btn("settings", tr("Настроить", "Configure"), open, "primary"))
      }
      if (detail) rows.push(text("notice", detail))
      return ui.col({ key: "bridge", w: "full", h: "full", gap: 12, px: 16, py: 16, scrollY: true }, rows)
    },
  })
  resume()
})

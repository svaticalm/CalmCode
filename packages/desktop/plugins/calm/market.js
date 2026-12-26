const ui = require("@opencode/ui")

module.exports = ({ ctx, tr, rpc, Dialog, refresh }) => {
  let list = null
  let error = false
  let pending = ""
  let filter = "all"
  let expanded = ""
  let message = ""
  const signal = ctx.CreateSignal()
  const paint = () => { signal.Fire(); refresh() }
  const text = (value, strong = false, color) => ui.text(value, {
    color: color || (strong ? "text-strong" : "text-muted"), size: strong ? 15 : 13,
    weight: strong ? "semibold" : "regular", lineHeight: strong ? 22 : 20, wrap: true, w: "full",
  })
  const button = (key, title, action, primary = false, disabled = false) => ui.button({
    key, text: title, size: "small", variant: primary ? "primary" : "neutral", onPress: action, disabled,
  })
  const load = async (item) => {
    if (pending) return
    pending = item?.id || "refresh"
    error = false
    message = ""
    paint()
    try {
      if (!item) {
        list = await rpc("catalog")
        return
      }
      const remove = item.state === "installed"
      const verb = remove ? tr("Удалить", "Remove") : tr("Установить", "Install")
      const permission = item.kind === "skill"
        ? tr("Инструкции для агента. Доступны во всех локальных проектах.", "Agent instructions for all local projects.")
        : tr("Локальный JS-плагин. Добавляет команду для черновика чата. Проверьте код перед запуском.",
             "Local JavaScript plugin. Adds a chat draft command. Review the code before running it.")
      if (!(await Dialog.ConfirmAsync({
        title: verb + " " + item.title + "?",
        body: "svatic  ·  v" + item.version + "\n\n" + (remove
          ? tr("Удалить файлы расширения для всех локальных проектов?", "Delete extension files for all local projects?")
          : permission) + "\n\n" + item.dir,
        confirmLabel: verb,
      }))) return
      list = await rpc(remove ? "catalogRemove" : "catalogInstall", { tool: item.id, confirmed: true })
      const state = list.find((x) => x.id === item.id)?.state
      if (state !== (remove ? "available" : "installed")) throw Error("changed")
      expanded = ""
      message = item.title + (remove ? tr(" удалён. ", " removed. ") : tr(" установлен. ", " installed. ")) +
        (item.kind === "plugin" ? tr("Перезапустите CalmCode. При первом запуске проверьте запрос доверия.",
          "Restart CalmCode. Review the trust prompt on first use.") :
          tr("Откройте новую сессию. Если список не обновился, перезапустите локальный сервер.",
            "Open a new session. Restart the local server if the list has not refreshed."))
    } catch {
      error = item
        ? tr("Не удалось изменить расширение «", "Couldn’t change “") + item.title + tr("».", "”.")
        : tr("Не удалось обновить каталог", "Couldn’t refresh the catalog")
    } finally {
      pending = ""
      paint()
    }
  }
  const tile = (item) => {
    const skill = item.kind === "skill"
    const active = item.state === "installed"
    const locked = !active && item.state !== "available"
    const open = expanded === item.id
    const action = active ? tr("Удалить", "Remove") : tr("Установить", "Install")
    return ui.col({ key: "market-" + item.id, w: "full", gap: 12, pad: 16, radius: 14,
      fill: "surface-1", border: "border-base", borderWidth: 0.5 }, [
      ui.row({ align: "center", gap: 12, w: "full", wrap: true }, [
        ui.box({ w: 36, h: 36, radius: 8, fill: "surface-2", center: true }, [
          ui.icon(skill ? "folder" : "grid-plus", { size: 18, color: skill ? "text-interactive" : "status-success" }),
        ]),
        ui.col({ grow: 1, shrink: true, minW: 160, gap: 2 }, [
          text(item.title, true),
          text((skill ? tr("Скилл", "Skill") : tr("Плагин", "Plugin")) + "  ·  svatic  ·  v" + item.version +
            (active ? tr("  ·  Установлено", "  ·  Installed") : ""), false, active ? "status-success" : undefined),
        ]),
        button("more-" + item.id, open ? tr("Скрыть", "Hide") : tr("Подробнее", "Details"),
          () => { expanded = open ? "" : item.id; paint() }),
        ...(!locked ? [button("action-" + item.id, pending === item.id ? tr("Подождите…", "Working…") : action,
          () => load(item), !active, !!pending)] : []),
      ]),
      text(tr(item.ru, item.en)),
      ...(locked ? [text(item.state === "conflict" ?
        tr("Файлы отличаются от каталога. Измените их вручную.", "Files differ from the catalog. Manage them manually.") :
        tr("Папка недоступна. Проверьте права.", "Folder unavailable. Check permissions."), false, "status-warning")] : []),
      ...(open ? [ui.col({ w: "full", pad: 12, gap: 8, radius: 8, fill: "surface-2" }, [
        text(skill ? "SKILL.md" : "plugin.toml  ·  init.js", true),
        text(item.dir), text(item.preview),
        ui.row({ w: "full" }, [button("source-" + item.id, tr("Исходный код на GitHub", "Source on GitHub"),
          () => ctx.GetService("System").OpenExternal("https://github.com/svaticalm/CalmCode/blob/main/packages/core/integration/catalog.ts"))]),
      ])] : []),
    ])
  }
  return (query) => {
    signal.Version()
    if (!list && !pending && !error) {
      pending = "initial"
      setTimeout(() => { pending = ""; load() }, 1)
    }
    const q = query.trim().toLowerCase()
    const matches = (list || []).filter((x) =>
      (filter === "all" || filter === x.kind || (filter === "installed" && x.state === "installed")) &&
      [x.title, x.id, x.ru, x.en, x.kind, "svatic"].join(" ").toLowerCase().includes(q))
    const tabs = [["all", tr("Все", "All")], ["skill", tr("Скиллы", "Skills")],
      ["plugin", tr("Плагины", "Plugins")], ["installed", tr("Установленные", "Installed")]]
    return ui.col({ key: "market-body", w: "full", gap: 12 }, [
      ui.row({ w: "full", align: "center", gap: 8, wrap: true }, [
        ...tabs.map(([id, title]) => button("filter-" + id, title, () => { filter = id; expanded = ""; paint() }, filter === id)),
        ui.box({ grow: 1 }),
        button("market-refresh", pending === "refresh" ? tr("Обновляем…", "Refreshing…") : tr("Обновить", "Refresh"), () => load(), false, !!pending),
      ]),
      text(tr("Подборка svatic  ·  Установка для всех локальных проектов", "By svatic  ·  Installs for all local projects")),
      ...(error ? [ui.col({ key: "market-error", w: "full", pad: 16, gap: 4, radius: 8, fill: "surface-2" }, [
        text(error, true),
        text(tr("Проверьте подключение к CalmConnect и обновите каталог.",
          "Check your CalmConnect connection, then refresh the catalog.")),
      ])] : []),
      ...(message ? [text(message, false, "status-success")] : []),
      ...(!list && pending ? [text(tr("Проверяем расширения…", "Checking extensions…"))] : []),
      ...(list && !matches.length ? [text(q ? tr("Ничего не найдено. Измените запрос или фильтр.", "No matches. Change your search or filter.")
        : tr("Из этой подборки пока ничего не установлено.", "No extensions installed from this collection yet."))] : []),
      ...matches.map(tile),
    ])
  }
}

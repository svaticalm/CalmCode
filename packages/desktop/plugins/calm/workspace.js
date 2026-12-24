const ui = require("@opencode/ui")
const iconFor = {
  scan: "file-tree",
  audit: "checklist",
  insert: "arrow-up",
  save: "check",
  write: "check",
  side: "layout-right",
  github: "github",
  "github-live": "github",
  unity: "cube",
  "unity-live": "cube",
  notion: "file-document",
  dispatch: "branch-out",
  "run-team": "branch-out",
  "new-skill": "plus",
  "local-skills": "folder",
  "add-task": "plus",
  back: "arrow-left",
  catalog: "arrow-left",
  apply: "arrow-undo-down",
  verify: "flask",
}
const primary = new Set(["save", "write", "add-task", "new-skill", "verify", "send-side", "side", "dispatch", "run-team"])
const btn = (key, text, onPress, active, disabled = false) =>
  primary.has(key)
    ? ui.row(
        {
          key,
          role: "button",
          label: text,
          disabled,
          opacity: disabled ? 0.48 : 1,
          focusable: !disabled,
          align: "center",
          justify: "center",
          h: 30,
          px: 12,
          gap: 6,
          radius: 8,
          cursor: disabled ? "not-allowed" : "pointer",
          fill: "accent",
          hover: "accent",
          pressScale: 0.98,
          onPress: disabled ? undefined : onPress,
        },
        [
          ...(iconFor[key] ? [ui.icon(iconFor[key], { size: 14, color: "icon-on-accent" })] : []),
          ui.text(text, { size: 13, weight: "semibold", color: "text-on-accent", truncate: true, shrink: true }),
        ],
      )
    : ui.button({
        key,
        text,
        disabled,
        icon: iconFor[key],
        onPress,
        size: "small",
        variant: key === "apply" ? "danger" : active ? "neutral" : key === "clear" ? "ghost-muted" : "ghost",
      })
const heading = (key, title) =>
  ui.text(title, { key, size: 13, weight: "semibold", lineHeight: 19, color: "text-strong", wrap: true, w: "full" })
const rule = (key) => ui.divider({ key, color: "border-weak" })
const row = (key, icon, title, description, control) =>
  ui.row({ key, w: "full", gap: 10, align: "center", py: 8 }, [
    ui.icon(icon, { size: 16, color: "icon-weak" }),
    ui.col({ grow: 1, shrink: true, minW: 0, gap: 2 }, [
      heading("title", title),
      ...(description
        ? [ui.text(description, { size: 12, lineHeight: 16, color: "text-muted", wrap: true, w: "full" })]
        : []),
    ]),
    control,
  ])
const shell = ({ page, select, origin, notice, items, tr, close, narrow, dark, editing }) => {
  const folder = origin.directory.split(/[\\/]/).filter(Boolean).pop() || origin.directory
  const pages = [
    ["project", "folder", tr("Проект", "Project"), tr("Заметки проекта", "Project notes")],
    ["personal", "lock", tr("Личное", "Personal"), tr("Личные заметки", "Personal notes")],
    [
      "skills",
      "graduation-cap",
      tr("Скиллы", "Skills"),
      editing ? tr("Редактор скилла", "Skill editor") : tr("Библиотека скиллов", "Skill library"),
    ],
    ["work", "checklist", tr("План", "Plan"), tr("План проекта", "Project plan")],
    ["activity", "branch-out", tr("Агенты", "Agents"), tr("Чаты и агенты", "Chats and agents")],
    ["ops", "branch", tr("Git и проверки", "Git & checks"), tr("Git и проверки", "Git & checks")],
  ]
  const current = pages.find((p) => p[0] === page)
  const navigation = pages.map(([id, glyph, title]) => {
    const selected = page === id
    const color = selected ? "accent" : "icon-weak"
    return ui.row(
      {
        key: "calm-" + id,
        w: narrow ? undefined : "full",
        h: 36,
        px: narrow ? 7 : 10,
        gap: narrow ? 5 : 9,
        role: "tab",
        selected,
        label: title,
        help: narrow ? title : undefined,
        align: "center",
        radius: 8,
        fill: selected ? "surface-selected" : undefined,
        hover: "surface-hover",
        focusable: true,
        cursor: "pointer",
        onPress: () => select(id),
      },
      [
        ui.icon(glyph, { size: 16, color }),
        ui.text(title, {
          size: 13,
          weight: "medium",
          color: selected ? "text-strong" : "text-base",
          truncate: true,
          shrink: true,
        }),
      ],
    )
  })
  const closeBtn = ui.iconButton({
    key: "close-hub",
    icon: "close",
    size: "small",
    label: tr("Закрыть", "Close"),
    variant: "ghost-muted",
    onPress: close,
  })
  const rail = narrow
    ? null
    : ui.col(
        { key: "calm-pages", w: 184, h: "full", px: 12, pt: 21, pb: 18, gap: 4, fill: dark ? "#151518" : "#f0eff4" },
        [
          ui.row({ key: "brand", align: "center", gap: 7, px: 8, h: 26 }, [
            ui.icon("grid-plus", { size: 16, color: "accent" }),
            ui.text(tr("Рабочий центр", "Workspace"), { size: 14, weight: "semibold", color: "text-strong" }),
          ]),
          ui.box({ h: 11 }),
          ...navigation,
          ui.spacer(),
          ui.row({ px: 8, align: "center", gap: 6 }, [
            ui.icon("keyboard", { size: 15, color: "icon-weak" }),
            ui.text("Ctrl + Shift + J", { size: 12, color: "text-muted" }),
          ]),
        ],
      )
  const header = ui.col({ key: "header", w: "full", gap: 4, pt: 2, pb: 4 }, [
    ui.row({ w: "full", align: "center", gap: 8 }, [
      ui.text(current[3], {
        size: narrow ? 19 : 23,
        lineHeight: 29,
        weight: "semibold",
        grow: 1,
        shrink: true,
        truncate: true,
        color: "text-strong",
      }),
      closeBtn,
    ]),
    ui.row({ w: "full", align: "center", gap: 6 }, [
      ui.icon(page === "personal" ? "lock" : "folder", { size: 14, color: "icon-weak" }),
      ui.text(page === "personal" ? tr("На этом устройстве · все проекты", "This device · all projects") : folder, {
        size: 12,
        lineHeight: 17,
        color: "text-muted",
        truncate: true,
        shrink: true,
        help: page === "personal" ? undefined : origin.directory,
      }),
    ]),
  ])
  const body = ui.col(
    { key: "main", grow: 1, shrink: true, minW: 0, h: "full", px: narrow ? 14 : 22, pt: 19, pb: 16, gap: 14 },
    [
      header,
      rule("header-rule"),
      ...(narrow ? [ui.row({ w: "full", gap: 4, wrap: true }, navigation)] : []),
      ui.col(
        { key: "body-" + page, w: "full", grow: 1, shrink: true, minH: 0, scrollY: true, gap: 12, pr: 4, pb: 8 },
        items,
      ),
      ...(notice
        ? [ui.text(notice, { key: "notice", role: "status", size: 12, color: "text-strong", wrap: true, w: "full" })]
        : []),
    ],
  )
  return ui.row({ key: "calm-workspace", w: "full", h: "full", align: "stretch" }, [...(narrow ? [] : [rail]), body])
}
module.exports = { btn, heading, rule, row, shell }

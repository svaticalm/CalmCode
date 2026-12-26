import { join } from "node:path"
import { rm } from "node:fs/promises"
import { version } from "../../package.json"
import { schema } from "../../packages/protocol/script/calmcode-openapi"
import { pages } from "../../packages/core/src/plugin/skill/calmcode/pages"
import { guide, icon } from "./guide"

const root = import.meta.dir
const out = join(root, "dist")
const site = "https://calmcode.svatic.com"
const release = "https://github.com/svaticalm/CalmCode/releases/latest"
const downloads = ["CalmCode-Setup-x64.exe", "CalmCode-Windows-x64.zip", "SHA256SUMS.txt"].map(
  (name) => `${release}/download/${name}`,
)
const repoLink = `<a class="repo" href="https://github.com/svaticalm/CalmCode" title="GitHub · CalmCode" aria-label="GitHub · CalmCode" target="_blank" rel="noopener noreferrer"><svg aria-hidden="true" width="18" height="18" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12"/></svg><span>GitHub</span></a>`
const skill = await Bun.file(join(root, "../../packages/core/src/plugin/skill/calmcode/SKILL.md")).text()
const cli = await Bun.file(join(root, "../../packages/cli/src/calmcode.ts")).text()
const esc = (s: string) =>
  s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;")
const write = (path: string, content: string | Blob) => Bun.write(join(out, path), content)
const json = (data: unknown) => JSON.stringify(data, null, 2)
const paths = new Set(Object.keys(schema.paths))
const expected =
  "getting-started installation interface workspace projects sessions navigation shortcuts models chatgpt free-models reasoning context usage-limits agents overview subagents parallel-execution worktrees skills creating installing management tools mcp checkpoints configuration permissions cli api troubleshooting security changelog faq"
const routes = new Set<string>()
const links: string[] = []
const md = (p: (typeof pages)[number]) =>
  `# ${p.title}\n\nCalmCode ${version}\n\n${p.body.replaceAll("\n\n", "\n\n## ")}\n${p.code ? "\n```\n" + p.code + "\n```\n" : ""}`
const unsafe =
  /(?:[a-z]:[\\/]users[\\/]|github\.com\/(?!anomalyco\/|opencode-ai\/)[^/]+\/calmcode|-----BEGIN .*PRIVATE KEY|gh[pousr]_[\w]{20,}|sk-[\w-]{25,}|(?:password|authorization|api[_-]?key)\s*[:=]\s*["']?[a-zA-Z0-9+/._-]{8,}|https?:\/\/\d+\.\d+\.\d+\.\d+)/i
const fail = (why: string) => {
  throw Error(why)
}
for (const part of expected.split(" ")) if (!pages.some((p) => p.path.split("/").at(-1) === part)) fail(part)
for (const endpoint of cli.matchAll(/["`](\/api\/[^"`]+)["`]/g)) {
  const path = endpoint[1].replace("${id}", "{sessionID}")
  if (!paths.has(path)) fail(path)
}
for (const p of pages) {
  if (pages.filter((q) => q.path === p.path && q.lang !== p.lang).length !== 1 || !p.body || !p.title) fail(p.path)
  for (const [, api] of md(p).matchAll(/GET (\/api\/[\w/{}-]+)/g)) if (!paths.has(api)) fail(api)
  for (const [, cmd] of md(p).matchAll(/^calmcode (.+)$/gm)) {
    const key = cmd.replace(/ --json$/, "")
    if (!cli.includes(`"${key}"`) && !cli.includes(`  ${key}:`)) fail(cmd)
  }
  if (/^opencode /m.test(md(p)) || unsafe.test(md(p))) fail(p.path)
}
if (unsafe.test(skill) || unsafe.test(json(schema).replaceAll("win:C:/Users/a.png", "win:C:/a.png")))
  fail("Check public references for private data")
await rm(out, { recursive: true, force: true })
for (const name of ["site.css", "site.js", "indexnow.txt"]) await write(name, Bun.file(join(root, name)))
for (const name of ["manrope-cyrillic-ext-wght-normal.woff2", "manrope-cyrillic-wght-normal.woff2", "manrope-greek-wght-normal.woff2", "manrope-latin-ext-wght-normal.woff2", "manrope-latin-wght-normal.woff2", "manrope-vietnamese-wght-normal.woff2", "Manrope-OFL.txt"]) await write(name, Bun.file(join(root, name)))
for (const name of ["calmcode", "workspace", "center", "compact", "navigation", "navigation-ru", "navigation-en", "workspace-ru", "workspace-en", "center-ru", "center-en"])
  await write(name + ".png", Bun.file(join(root, `../assets/${name}.png`)))
const index = ["ru", "en"].flatMap((lang) => {
  const manual = guide((ru, en) => (lang === "en" ? en : ru))
  let group = ""
  return pages
    .filter((p) => p.lang === lang)
    .map((p) => {
      group = manual.groups.get(p.path) ?? group
      const topic = manual.topics[p.path] ?? manual.topics[p.path.split("/").at(-1)!]
      if (!topic || !group) throw Error(`Missing guide entry: ${p.path}`)
      return {
        ...p,
        group,
        symbol: topic[0],
        lead: topic[1],
        prompt: topic[2],
        version,
        url: `${lang === "en" ? "/en" : "/ru"}/docs/${p.path}/`,
      }
    })
})
await write("docs/index.json", json(index))
await write(`v/${version}/docs/index.json`, json(index))
await write("docs/skills/calmcode.md", skill)
await write("docs/api/openapi.json", json({ ...schema, info: { ...schema.info, title: "CalmCode", version } }))
const overview = `# CalmCode ${version}

Open-source AI coding harness for Windows by svatic. Connect a model to local files, a terminal and MCP tools. Run agents in separate Git worktrees and inspect diffs alongside the conversation. CalmDev is an optional project workspace for assigning work and reviewing reports.
CalmCode — среда для работы с ИИ-агентами в Windows. Можно поручить агентам разные части задачи и проверить изменения перед слиянием.

- [Website](${site}/en/)
- [Сайт](${site}/)
- [Compare coding agents](${site}/en/compare/)
- [Source and releases](https://github.com/svaticalm/CalmCode)
- [Full manual](${site}/llms-full.txt)
- [CalmDev](https://calmdev.svatic.com/en/)

## Documentation

`
await write(
  "llms.txt",
  overview + index.map((p) => `- [${p.title}](${site}${p.url.slice(0, -1)}.md)`).join("\n"),
)
await write("llms-full.txt", overview + pages.map(md).join("\n\n"))
await write("changelog.json", json(index.filter((p) => p.path === "changelog")))
for (const lang of ["ru", "en"]) {
  const en = lang === "en"
  const t = (ru: string, eng: string) => (en ? eng : ru)
  const entries = index.filter((p) => p.lang === lang)
  const prefix = "/" + lang
  for (const revision of ["", `/v/${version}`]) {
    const home = `${revision}${prefix}/`
    const docs = home + "docs/"
    const url = (path: string) => docs + path + "/"
    const nav = entries
      .map(
        (p, i) =>
          `${entries[i - 1]?.group === p.group ? "" : `<h2>${p.group}</h2>`}<a href="${url(p.path)}">${icon(p.symbol)}${esc(p.title)}</a>`,
      )
      .join("")
    const render = async (path: string, title: string, body: string) => {
      const alt = revision + (en ? "/ru" : "/en") + path.slice(home.length - 1)
      const canonical = path === docs ? entries[0].url : path.slice(revision.length)
      const other = (en ? "/ru" : "/en") + canonical.slice(3)
      const description = esc(entries.find(p => p.url === canonical)?.lead ?? t(
        "CalmCode — открытый AI coding harness для Windows. Подключите модель, запускайте агентов в отдельных рабочих деревьях Git и проверяйте код рядом с чатом.",
        "CalmCode is an open-source AI coding harness for Windows. Run parallel agents in Git worktrees, connect MCP tools and review diffs alongside chat."))
      const html = `<!doctype html><html lang="${lang}"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer"><meta http-equiv="Content-Security-Policy" content="default-src 'self'; base-uri 'none'; object-src 'none'; form-action 'self'">
      <link rel="canonical" href="${site}${canonical}">
      <link rel="alternate" hreflang="${lang}" href="${site}${canonical}"><link rel="alternate" hreflang="${en?"ru":"en"}" href="${site}${other}">
      ${revision ? '<meta name="robots" content="noindex">' : ""}
      <meta name="description" content="${description}"><meta property="og:url" content="${site}${canonical}"><meta property="og:title" content="${esc(title)} · CalmCode"><meta property="og:description" content="${description}"><meta property="og:image" content="${site}/navigation-${lang}.png">
      ${path===home ? `<script type="application/ld+json">{"@context":"https://schema.org","@type":"SoftwareApplication","name":"CalmCode","applicationCategory":"DeveloperApplication","operatingSystem":"Windows","softwareVersion":"${version}","url":"${site}${canonical}","description":"${description}","author":{"@type":"Person","name":"svatic","url":"https://svatic.com/"}}</script>` : ""}
      <title>${title} · CalmCode</title><link rel="icon" href="/calmcode.png?v=15"><link rel="stylesheet" href="/site.css"><script src="/site.js" defer></script>
      <header><div>${path === home ? "" : `<button id="menu" aria-label="${t("Разделы", "Topics")}" aria-controls="library" aria-expanded="false">${icon("menu")}</button>`}<a class="brand" href="${home}"><img width="27" height="27" src="/calmcode.png?v=15" alt="">CalmCode</a>
      <a class="${path === home ? "" : "wide"}" href="${docs}">${t("Документация", "Documentation")}</a>
      ${path === home ? repoLink : ""}<button id="find" aria-keyshortcuts="Control+k Meta+k" title="${t("Поиск по документации", "Search documentation")}">${icon("search")}<span>${t("Поиск по документации", "Search documentation")}</span><kbd aria-hidden="true">Ctrl K</kbd></button><a href="${alt}">${en ? "RU" : "EN"}</a><button id="theme" aria-label="${t("Сменить тему", "Toggle theme")}">◐</button></div></header>
      ${body}<footer><a href="${home}">CalmCode ${version}</a><a href="${url("security")}">${t("Безопасность", "Security")}</a><a href="${prefix}/compare/">${t("Сравнение","Compare")}</a><a href="/llms.txt">llms.txt</a>${path === home ? repoLink : ""}</footer>
      <dialog aria-label="${t("Поиск", "Search")}"><form method="dialog"><input autofocus type="search" aria-label="${t("Поиск", "Search")}" placeholder="${t("Найти в справке", "Search the manual")}"><button>Esc</button></form><section aria-live="polite"></section></dialog></html>`
      // Exempt only the exact, fixed link on the landing page. Keep checking generated content.
      const checked = downloads.reduce((text, link) => text.replaceAll(`href="${link}"`, ""), html.replaceAll(repoLink, ""))
      if (unsafe.test(checked)) fail(path)
      routes.add(path)
      links.push(...Array.from(html.matchAll(/(?:href|src)="(\/[^"]*)"/g), (m) => m[1]))
      await write(path + "index.html", html)
      if (en) await write(revision + path.slice(revision.length + prefix.length) + "index.html", html)
    }
    const tools = [
      ["pair","interface/beside",t("Второй чат", "Side chat"),t("Откройте рядом две сессии. В одной агент правит код, в другой можно обсудить тесты с другой моделью.", "Keep two sessions side by side. Let one agent edit the code while you plan tests with another model.")],
      ["team","agents/team",t("Команда агентов", "Agent teams"),t("Разделите задачу между исполнителями. Каждый получит отдельное рабочее дерево Git. Ревьюер проверит изменения.", "Split a task across agents. Each gets its own Git worktree, and a reviewer can check the changes.")],
      ["plan","interface/plan",t("План и заметки", "Plans and notes"),t("Меняйте порядок задач в очереди. Нажмите на задачу, чтобы перенести её в чат, и добавьте команду сборки из заметок.", "Reorder the queue, click a task to put it in your draft and add the build command from your notes.")],
      ["link","calmdev/tasks",t("Связь с CalmDev", "CalmDev integration"),t("Введите /task и номер карточки. Агент получит задание из CalmDev и сможет оставить отчёт для команды.", "Type /task and a task number. Your agent can read the brief from CalmDev and post a report for the team.")],
      ["mic","interface/voice",t("Диктовка с автоопределением языка", "Multilingual dictation"),t("Продиктуйте задачу на удобном языке. CalmCode распознает речь на компьютере и оставит текст в черновике.", "Dictate a task in your language. CalmCode detects the language on your computer and puts the transcript in a draft.")],
      ["chat","telegram",t("Уведомления в Telegram", "Telegram notifications"),t("Подключите своего бота, чтобы узнать о завершении работы агента, даже когда отошли от компьютера.", "Connect your bot to get a message when the agent finishes, even when you’re away from your desk.")],
    ]
    await render(
      home,
      t("AI coding harness для Windows", "Open-source AI coding harness for Windows"),
      `<main class="landing">
      <section class="launch">
        <svg class="word" viewBox="0 0 55 7" aria-hidden="true"><path fill="var(--ink)" d="M1 0h5v1H1ZM0 1h2v1H0ZM0 2h2v1H0ZM0 3h2v1H0ZM0 4h2v1H0ZM0 5h2v1H0ZM1 6h5v1H1Z"/><path fill="var(--ink)" d="M8 2h4v1H8ZM11 3h2v1H11ZM8 4h5v1H8ZM7 5h2v1H7ZM11 5h2v1H11ZM8 6h5v1H8Z"/><path fill="var(--ink)" d="M14 0h3v1H14ZM15 1h2v1H15ZM15 2h2v1H15ZM15 3h2v1H15ZM15 4h2v1H15ZM15 5h2v1H15ZM16 6h2v1H16Z"/><path fill="var(--ink)" d="M19 2h7v1H19ZM19 3h2v1H19ZM22 3h2v1H22ZM25 3h2v1H25ZM19 4h2v1H19ZM22 4h2v1H22ZM25 4h2v1H25ZM19 5h2v1H19ZM22 5h2v1H22ZM25 5h2v1H25ZM19 6h2v1H19ZM22 6h2v1H22ZM25 6h2v1H25Z"/><path fill="var(--rose)" d="M29 0h5v1H29ZM28 1h2v1H28ZM28 2h2v1H28ZM28 3h2v1H28ZM28 4h2v1H28ZM28 5h2v1H28ZM29 6h5v1H29Z"/><path fill="var(--rose)" d="M36 2h4v1H36ZM35 3h2v1H35ZM39 3h2v1H39ZM35 4h2v1H35ZM39 4h2v1H39ZM35 5h2v1H35ZM39 5h2v1H39ZM36 6h4v1H36Z"/><path fill="var(--rose)" d="M46 0h2v1H46ZM46 1h2v1H46ZM43 2h5v1H43ZM42 3h2v1H42ZM46 3h2v1H46ZM42 4h2v1H42ZM46 4h2v1H46ZM42 5h2v1H42ZM46 5h2v1H46ZM43 6h5v1H43Z"/><path fill="var(--rose)" d="M50 2h4v1H50ZM49 3h2v1H49ZM53 3h2v1H53ZM49 4h6v1H49ZM49 5h2v1H49ZM50 6h5v1H50Z"/></svg>
        <h1>${t("Среда для ИИ-агентов в Windows", "An AI coding harness for Windows")}</h1>
        <p>${t("CalmCode — открытый AI coding harness. Подключите модель к файлам проекта, терминалу и MCP. Поручите одному агенту исправить ошибку, а другому написать тесты. Проверяйте изменения рядом с чатом.", "CalmCode connects your model to project files, a terminal and MCP tools. Give one agent the bug and another the tests. Each works in its own Git worktree. Review the diff right beside the chat.")}</p>
        <div class="actions"><a class="cta" href="${downloads[0]}">${icon("download")}${t("Скачать для Windows", "Download for Windows")}</a><a href="${url("getting-started")}">${icon("book")}${t("Первые шаги","Get started")}</a></div>
        <div class="download-note">Windows x64 · EXE &nbsp;·&nbsp; <a href="${url("installation")}">${t("Как установить", "Installation guide")}</a></div>
      </section>
      <figure class="showroom">
        <figcaption>${[["navigation",t("Проверка кода","Code review")],["workspace",t("Новая сессия","New session")],["center",t("Заметки проекта","Project notes")]].map(([key,label],i)=>`<button data-shot="/${key}-${lang}.png" data-view="${key}" aria-pressed="${i===0}">${label}</button>`).join("")}<a class="zoom" href="/navigation-${lang}.png" target="_blank" rel="noopener" aria-label="${t("Открыть снимок","Open screenshot")}"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5"/></svg></a></figcaption>
        <a class="stage" data-view="navigation" href="/navigation-${lang}.png" target="_blank" rel="noopener"><img src="/navigation-${lang}.png" alt="${t("Код в сессии CalmCode","Code in a CalmCode session")}"></a>
      </figure>
      <section class="manualIntro">
        <div><h2>${t("Как работает CalmCode", "How CalmCode works")}</h2>
        <p>${t("CalmCode связывает модель с инструментами разработки. Такую среду называют агентным харнессом. В каждой сессии можно выбрать модель, подключить инструменты по MCP и задать правила проекта через AGENTS.md.", "CalmCode connects your model to your development tools. Choose a model for each session, add tools over MCP and set project rules in AGENTS.md.")}</p>
        <div class="guides">${["models","permissions","skills","mcp","cli","api"].map(id=>`<a href="${url(id)}">${entries.find(p=>p.path===id)!.title}</a>`).join("")}</div></div>
        <div class="prompt"><div>${icon("terminal")}${t("Попробуйте в первой сессии","Try this in your first session")}</div>
        <p>${t("Как запускается этот проект? Найди точку входа, покажи путь до первого экрана и укажи файлы. Ничего не меняй.", "How does this project start? Find the entry point, trace the path to the first screen and list the files. Leave the code unchanged.")}</p><button data-copy="prompt">${icon("copy")}<span aria-live="polite">${t("Скопировать запрос","Copy prompt")}</span></button></div>
      </section>
      <section class="toolbox"><h2>${t("Рабочий центр CalmCode","Inside CalmCode")}</h2>
      <div>${tools.map(([symbol,id,name,desc])=>`<a href="${url(id)}">${icon(symbol)}<div><h3>${name}</h3><p>${desc}</p></div></a>`).join("")}</div></section>
      <div class="release"><span>CalmCode ${version} · Windows x64</span><a href="${url("changelog")}">${t("Что нового","Release notes")}</a></div>
      </main>`,
    )
    for (const [i, p] of entries.entries()) {
      const path = url(p.path)
      const raw = path.slice(0, -1) + ".md"
      const previous = entries[i - 1]
      const next = entries[i + 1]
      const copy = `<button data-copy>${icon("copy")}<span>${t("Копировать", "Copy")}</span></button>`
      const image = new Map([
        ["interface", "workspace"],
        ["interface/workspace", "center"],
        ["interface/navigation", "navigation"],
      ]).get(p.path)
      const [intro, ...details] = p.body.split("\n\n")
      const parts = intro.split(/(?<=[.!?])\s+(?=[А-ЯЁA-Z«“])/u)
      const headings: Record<string, string> = {
        installation: t("Установка через EXE", "Install with the EXE"),
        faq: t("Вопросы и ответы", "Questions and answers"),
        changelog: `CalmCode ${version}`,
        "interface/plan": t("Как добавить задачу", "Add a task"),
        "interface/workspace": t("Как открыть карту проекта", "Open a project map"),
        "interface/notes": t("Как сохранить заметку", "Save a note"),
        "getting-started": t("От папки до первого ответа", "From folder to first reply"),
        checkpoints: t("Как найти изменения", "Find changes"),
        troubleshooting: t("С чего начать", "Start here"),
      }
      const heading = headings[p.path] ?? t("Как это работает", "How it works")
      const sections = [
        {
          id: "guide",
          title: heading,
          html:
            p.path === "faq" || p.path === "changelog"
              ? parts.map((s) => `<p>${esc(s)}</p>`).join("")
              : `<ol>${parts.map((s) => `<li>${esc(s)}</li>`).join("")}</ol>`,
        },
        ...details.map((part, n) => {
          const [title, body] = part.split("\n")
          if (!body) throw Error(p.path)
          return { id: `part-${n + 2}`, title: esc(title), html: `<p>${esc(body)}</p>` }
        }),
        ...(p.code
          ? [{ id: "example", title: t("Пример", "Example"), html: `<pre><code>${esc(p.code)}</code></pre>${copy}` }]
          : []),
        ...(p.prompt
          ? [
              {
                id: "prompt",
                title: t("Запрос для агента", "Try this prompt"),
                html: `<div class="prompt"><p>${esc(p.prompt)}</p>${copy}</div>`,
              },
            ]
          : []),
        ...(image
          ? [
              {
                id: "screen",
                title: t("В приложении", "In the app"),
                html: `<a href="/${image}-${lang}.png"><img loading="lazy" src="/${image}-${lang}.png" alt="${esc(p.title)}"></a>`,
              },
            ]
          : []),
      ]
      const assets = p.path === "installation" ? downloads.map((url) => `- [${url.split("/").at(-1)}](${url})`).join("\n") : ""
      await write(raw, assets ? md(p) + "\n" + assets + "\n" : md(p))
      const content = `<main class="layout"><nav id="library" aria-label="${t("Разделы", "Topics")}">${nav.replace(`href="${path}"`, `aria-current="page" href="${path}"`)}</nav>
        <article><div class="crumb"><span>${p.group}</span><button data-copy="link">${icon("copy")}<span>${t("Скопировать ссылку", "Copy link")}</span></button></div>
        <div class="emblem">${icon(p.symbol)}</div><h1>${esc(p.title)}</h1><p class="lead">${esc(p.lead)}</p>
        ${p.path === "installation" ? `<div class="actions setup-links">
          <a class="cta" href="${downloads[0]}">${icon("download")}${t("Скачать EXE", "Download EXE")}</a>
          <a href="${downloads[1]}">${t("Скачать ZIP", "Download ZIP")}</a>
          <a href="${downloads[2]}">SHA256SUMS.txt</a>
        </div>` : ""}
        ${sections.map((s) => `<section id="${s.id}"><h2>${s.title}</h2>${s.html}</section>`).join("")}
        ${p.path === "api" ? '<a href="/docs/api/openapi.json">OpenAPI ↗</a>' : ""}
        <div class="pager">${previous ? `<a href="${url(previous.path)}"><small>← ${t("Назад", "Previous")}</small>${previous.title}</a>` : ""}
        ${next ? `<a href="${url(next.path)}"><small>${t("Далее", "Next")} →</small>${next.title}</a>` : ""}</div>
        <div class="sources"><a href="${revision ? prefix + "/docs/" : "/v/" + version + prefix + "/docs/"}${p.path}/">CalmCode ${revision ? t("· текущая версия", "· latest") : version}</a><a href="${raw}">Markdown ↗</a></div></article>
        <aside><h2>${t("На странице", "On this page")}</h2>${sections.map((s) => `<a href="#${s.id}">${s.title}</a>`).join("")}</aside></main>`
      await render(path, p.title, content)
      if (!i) await render(docs, p.title, content)
    }
  }
}
for (const prefix of ["", "/en", "/ru"]) {
  const path = prefix + "/compare/"
  if (prefix) routes.add(path)
  await write(path + "index.html", Bun.file(join(root, prefix !== "/ru" ? "compare-en.html" : "compare-ru.html")))
}
await write("compare.css", Bun.file(join(root, "compare.css")))
await write("robots.txt", `User-agent: *\nAllow: /\nSitemap: ${site}/sitemap.xml\n`)
const live = [...routes].filter(path => !path.startsWith("/v/") && !path.endsWith("/docs/"))
await write("sitemap.xml", `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${live.map(path => `<url><loc>${site}${path}</loc></url>`).join("\n")}</urlset>`)
for (const href of links) {
  const path = href.split(/[?#]/, 1)[0]
  if (!routes.has(path) && !(await Bun.file(join(out, path)).exists())) fail(href)
}
console.log(`CalmCode ${version}: ${routes.size} pages, ${paths.size} API paths, ${links.length} links checked`)

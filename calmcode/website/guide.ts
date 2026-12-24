const symbols = {
  start: "M5 4l15 8-15 8z",
  download: "M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5",
  panel: "M3 4h18v16H3zM3 9h18M9 9v11",
  grid: "M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z",
  plan: "m3 6 2 2 4-5M12 6h9M3 16l2 2 4-5m3 3h9",
  note: "M5 3h14v12l-6 6H5zM13 21v-6h6M9 8h6M9 12h3",
  folder: "M3 6q0-2 2-2h5l2 3h7q2 0 2 2v9q0 2-2 2H5q-2 0-2-2z",
  chat: "M3 6q0-2 2-2h14q2 0 2 2v10q0 2-2 2H8l-5 3zM8 9h8m-8 4h5",
  pair: "M3 4h18v16H3zM12 4v16",
  mic: "M9 6a3 3 0 0 1 6 0v5a3 3 0 1 1-6 0zM5 11a7 7 0 0 0 14 0m-7 7v4",
  search: "M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0zm-2 5 6 6",
  bookmark: "M6 4q0-1 1-1h10q1 0 1 1v17l-6-4-6 4z",
  keys: "M2 5h20v14H2zM6 9h.1m4 0h.1m4 0h.1m4 0h.1M7 15h10",
  model: "m12 2 10 5-10 5L2 7zM2 12l10 5 10-5M2 17l10 5 10-5",
  link: "M9 14l6-6m-4-2 2-2a5 5 0 0 1 7 7l-3 3M7 10l-3 3a5 5 0 0 0 7 7l2-2",
  clock: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0zM12 7v5l4 2",
  agent: "M4 8h16v12H4zM12 8V3h-2M9 13v2m6-2v2M2 12v4m20-4v4",
  team: "M13 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0zM2 21q0-6 7-6t7 6M16 4q6 4 0 8m2 4q4 1 4 5",
  git: "M6 4v12m0 0q12 0 12-9M8 18a2 2 0 1 1-4 0 2 2 0 1 1 4 0zM20 5a2 2 0 1 1-4 0 2 2 0 1 1 4 0z",
  book: "M12 6Q8 3 2 5v14q6-2 10 1 4-3 10-1V5q-6-2-10 1v14",
  terminal: "m4 6 6 6-6 6m9 0h7",
  lock: "M5 10h14v11H5zM8 10V7a4 4 0 1 1 8 0v3m-4 5v2",
  copy: "M9 9h12v12H9zM5 15H3V3h12v2",
  menu: "M3 6h18M3 12h18M3 18h18",
}
export const icon = (name: keyof typeof symbols) =>
  `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${symbols[name]}"/></svg>`

export function guide(t: (ru: string, en: string) => string) {
  const groups = new Map([
    ["getting-started", t("Начало работы", "Getting started")],
    ["interface/workspace", t("Рабочее пространство", "Workspace")],
    ["models", t("Модели и лимиты", "Models and limits")],
    ["agents", t("Работа с агентами", "Working with agents")],
    ["skills", t("Навыки и инструменты", "Skills and tools")],
    ["calmdev", t("Интеграции", "Integrations")],
    ["checks", t("Проверки и настройки", "Checks and settings")],
    ["cli", t("Справочник", "Reference")],
  ])
  const topics: Record<string, [keyof typeof symbols, string, string?]> = {
    "getting-started": [
      "start",
      t(
        "Начните с небольшого вопроса о знакомом проекте. По ответу легко проверить, что агент видит нужные файлы.",
        "Start with a small question about a familiar project. Check the answer to make sure the agent can see the right files.",
      ),
      t(
        "Где запускается приложение? Укажи файл и строку, проследи путь до первого экрана. Ничего не меняй.",
        "Where does the app start? Cite the file and line and trace startup to the first screen. Leave files unchanged.",
      ),
    ],
    installation: [
      "download",
      t("Установите CalmCode для Windows x64 без прав администратора или запустите его из распакованного архива.", "Install CalmCode for Windows x64 without administrator access, or run the portable version."),
    ],
    interface: [
      "panel",
      t(
        "Проекты и чаты находятся слева, открытые вкладки — сверху. Подстройте окно под свой экран.",
        "Projects and chats sit on the left, open tabs at the top. Adjust the window for your display.",
      ),
    ],
    workspace: [
      "grid",
      t(
        "В рабочем центре собраны заметки, скиллы, план, агенты и проверки Git.",
        "The work center brings together notes, skills, tasks, agents and Git checks.",
      ),
    ],
    plan: [
      "plan",
      t(
        "Разбейте работу на задачи и отправляйте их в чат по одной. В плане можно отметить, что уже проверено.",
        "Break work into tasks and send them to chat one at a time. Mark the ones you have verified.",
      ),
      t(
        "Разбей задачу на три шага. Для каждого укажи затронутый файл и способ проверить результат. Дождись моего подтверждения перед правками.",
        "Split the task into three steps. Give the file and a verification method for each. Wait for approval before editing.",
      ),
    ],
    notes: [
      "note",
      t(
        "Сохраните правила проекта и выбирайте, какие из них передать агенту.",
        "Save project conventions and choose what to share with the agent.",
      ),
    ],
    projects: [
      "folder",
      t(
        "Выбор папки определяет, какие файлы и заметки доступны в чате.",
        "The selected folder determines which files and notes are available.",
      ),
    ],
    sessions: [
      "chat",
      t(
        "У каждой сессии своя история. Открытые чаты остаются во вкладках.",
        "Each session keeps its own history. Open chats stay in tabs.",
      ),
    ],
    beside: [
      "pair",
      t(
        "Держите исходный ответ перед глазами, пока обсуждаете его в другом чате.",
        "Keep an answer in view while discussing it in another chat.",
      ),
    ],
    voice: [
      "mic",
      t(
        "CalmCode сам определяет язык каждой записи. После установки модели диктовка работает без сети.",
        "CalmCode detects the language of each recording. Once the model is installed, dictation works offline.",
      ),
    ],
    search: [
      "search",
      t(
        "Найдите старое решение по словам из запроса или ответа.",
        "Find a previous solution using words from the question or reply.",
      ),
    ],
    navigation: [
      "bookmark",
      t(
        "Наведите курсор на отметку шкалы для предпросмотра. Щелчок откроет сообщение, правая кнопка переключит закладку.",
        "Hover over a timeline mark to preview a message. Click to jump or right-click to toggle a bookmark.",
      ),
    ],
    shortcuts: [
      "keys",
      t(
        "Команды для чата, рабочего центра и поиска по документации.",
        "Commands for chat, the work center and documentation search.",
      ),
    ],
    models: [
      "model",
      t("Проверьте, какая модель отвечает в текущем чате.", "Check which model is answering in this session."),
      t(
        "Назови провайдера, модель и выбранный вариант этой сессии.",
        "Report this session’s provider, model and selected variant.",
      ),
    ],
    chatgpt: [
      "link",
      t(
        "Подключите подписку через браузер и вернитесь к своему проекту.",
        "Connect your subscription through the browser and return to your project.",
      ),
    ],
    "free-models": [
      "model",
      t("Условия бесплатного доступа зависят от провайдера.", "Free access terms depend on the provider."),
    ],
    reasoning: [
      "grid",
      t("Уточните, какой вариант модели выбран для задачи.", "Identify the model variant selected for your task."),
    ],
    context: [
      "model",
      t(
        "Размер окна и порог автоматического сжатия помогают понять, когда история станет короче.",
        "The context window and compaction threshold indicate when history may be shortened.",
      ),
      t(
        "Сколько токенов осталось до сжатия и до полного окна? Покажи последнее измерение отдельно от оценки.",
        "How many tokens remain before compaction and before the full limit? Separate measurements from estimates.",
      ),
    ],
    "usage-limits": [
      "clock",
      t(
        "Проверьте расход подписки и время следующего обновления лимита.",
        "Check subscription usage and the next reset time.",
      ),
      t(
        "Покажи остаток лимита ChatGPT и время сброса с часовым поясом. Укажи, когда получены данные.",
        "Show remaining ChatGPT quota, reset time with time zone and the reading timestamp.",
      ),
    ],
    agents: [
      "agent",
      t("Следите за работой в нескольких чатах из одного окна.", "Track several active chats from one place."),
    ],
    overview: [
      "book",
      t(
        "Как инструкции и результаты инструментов влияют на ответ.",
        "How instructions and tool results shape a response.",
      ),
    ],
    subagents: [
      "team",
      t("Выделите часть задачи для отдельной сессии.", "Give a separate session one part of the task."),
    ],
    "parallel-execution": [
      "pair",
      t("Разделите независимые проверки между исполнителями.", "Assign independent checks to different agents."),
    ],
    team: [
      "team",
      t(
        "Координатор распределяет работу между ролями и собирает результаты.",
        "A coordinator assigns roles and summarizes the results.",
      ),
    ],
    worktrees: [
      "git",
      t(
        "Для одновременных правок каждой задаче нужна своя рабочая папка.",
        "Give each concurrent editing task a separate working directory.",
      ),
    ],
    skills: [
      "book",
      t("Скилл хранит инструкции для повторяющейся задачи.", "A skill stores instructions for a recurring task."),
    ],
    "skills/overview": [
      "search",
      t("Узнайте, какой навык действительно использовался в чате.", "Find out which skill was actually used in chat."),
    ],
    creating: [
      "note",
      t("Сохраните свой порядок ревью в файле SKILL.md.", "Save your review process in SKILL.md."),
      t(
        "Создай скилл review-diff для этого проекта. Перед PR проверяй правки и места вызова, указывай файл, строку и способ воспроизведения. Покажи путь к скиллу.",
        "Create a review-diff skill for this project. Before a PR, check edits and callers, cite files and lines and give reproduction steps. Show the skill path.",
      ),
    ],
    installing: ["download", t("Добавьте проверенный навык в один проект.", "Add a reviewed skill to one project.")],
    management: [
      "clock",
      t(
        "Отключите навык или восстановите предыдущий текст инструкций.",
        "Disable a skill or restore an earlier set of instructions.",
      ),
    ],
    tools: [
      "terminal",
      t(
        "Попросите агента найти код или проверить состояние CalmCode.",
        "Ask the agent to locate code or inspect CalmCode status.",
      ),
    ],
    calmdev: [
      "link",
      t(
        "Свяжите локальную папку с проектом CalmDev. По умолчанию доступно чтение.",
        "Link a local folder to a CalmDev project. Access starts in read-only mode.",
      ),
    ],
    tasks: [
      "plan",
      t("Привяжите задачу к конкретному чату по номеру или ссылке.", "Attach a task to one chat by reference or link."),
      t(
        "Прочитай привязанную задачу CalmDev. Выдели критерии приёмки и открытые вопросы. Сохрани текущий статус, ничего не публикуй.",
        "Read the linked CalmDev task. List acceptance criteria and open questions. Keep the current status and publish nothing.",
      ),
    ],
    devices: [
      "panel",
      t(
        "Проверьте, когда компьютер в последний раз передавал данные в CalmDev.",
        "Check when the computer last reported to CalmDev.",
      ),
    ],
    telegram: [
      "chat",
      t(
        "Получайте сообщения о завершении работы или ошибке агента.",
        "Get notified when an agent finishes or encounters an error.",
      ),
    ],
    mcp: [
      "link",
      t(
        "Через MCP агент получает доступ к инструментам и ресурсам подключённых сервисов.",
        "MCP gives agents access to tools and resources from connected services.",
      ),
    ],
    checks: [
      "plan",
      t(
        "Запускайте проверку проекта после того, как агент закончит работу.",
        "Run a project check when the agent finishes.",
      ),
    ],
    checkpoints: [
      "git",
      t(
        "Просмотрите обратный патч для выбранного запроса до применения. Потребуется локальный корень Git.",
        "Preview the reverse patch for a request before applying it. This requires a local Git root.",
      ),
      t(
        "Покажи изменения последнего запроса и укажи, какие файлы исчезнут при отмене. Не выполняй откат.",
        "Summarize the last request’s changes and list files that would disappear on undo. Do not revert anything.",
      ),
    ],
    configuration: [
      "grid",
      t(
        "Выберите, где будут действовать настройки: в проекте или во всём профиле.",
        "Choose between project settings and profile defaults.",
      ),
    ],
    permissions: ["lock", t("Проверьте, какие действия разрешаете агенту.", "Review what you allow the agent to do.")],
    cli: [
      "terminal",
      t("Проверьте состояние службы и сессии из PowerShell.", "Inspect the service and session from PowerShell."),
    ],
    api: [
      "terminal",
      t(
        "Используйте схему OpenAPI для своей версии локальной службы.",
        "Use the OpenAPI schema for your local service version.",
      ),
    ],
    troubleshooting: [
      "search",
      t(
        "Начните с диагностики сборки, если команда или модель недоступна.",
        "Start with build diagnostics if a command or model is unavailable.",
      ),
    ],
    security: [
      "lock",
      t(
        "Проверьте данные, которые покидают устройство при работе с агентом.",
        "Review what leaves your device when working with an agent.",
      ),
    ],
    changelog: [
      "clock",
      t(
        "Что изменилось в чатах, рабочем центре и интеграциях CalmCode.",
        "What changed in CalmCode chats, the work center and integrations.",
      ),
    ],
    manual: [
      "book",
      t(
        "В папке с CalmCode.exe есть руководство на русском и английском. Его можно читать даже без подключения к модели.",
        "A bilingual manual sits alongside CalmCode.exe. You can read it even when the model is offline.",
      ),
    ],
    faq: [
      "book",
      t(
        "Профиль CalmCode и работа с существующими проектами OpenCode.",
        "The CalmCode profile and existing OpenCode projects.",
      ),
    ],
  }
  return { groups, topics }
}

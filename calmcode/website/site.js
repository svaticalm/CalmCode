const $ = (selector) => document.querySelector(selector)
const root = document.documentElement
const en = root.lang === "en"
root.dataset.theme = localStorage.getItem("theme") || "dark"
$("#theme").onclick = () => {
  root.dataset.theme = root.dataset.theme === "light" ? "dark" : "light"
  localStorage.setItem("theme", root.dataset.theme)
}
const dialog = $("dialog")
const input = $("input")
const list = $("dialog section")
const revision = location.pathname.match(/^\/v\/[^/]+/)?.[0] || ""
const relativePath = location.pathname.slice(revision.length)
if (!/^\/(en|ru)\//.test(relativePath) && localStorage.getItem("siteLanguage") === "ru")
  location.replace(revision + "/ru" + relativePath + location.search + location.hash)
document.addEventListener("click", event => {
  if (event.target.closest("header #find + a")) localStorage.setItem("siteLanguage", en ? "ru" : "en")
})
const key = `manual:${root.lang}:${revision}:${$("footer a").textContent}`
let pages = []
const normalize = (value) => value.toLowerCase().replaceAll("ё", "е")
function results() {
  const terms = normalize(input.value).trim().split(/\s+/)
  const titleMatch = (p) => terms.every((word) => normalize(p.title).includes(word))
  const found = pages
    .filter((p) =>
      terms.every((word) => normalize([p.title, p.lead, p.body, p.code, p.prompt, p.path].join(" ")).includes(word)),
    )
    .sort((a, b) => Number(titleMatch(b)) - Number(titleMatch(a)))
  list.replaceChildren(
    ...found.map((p) => {
      const a = document.createElement("a")
      a.href = revision + p.url
      a.textContent = p.title
      const subtitle = document.createElement("small")
      subtitle.textContent = p.lead || p.group
      a.append(subtitle)
      a.onclick = () => dialog.close()
      return a
    }),
  )
  if (!found.length) list.textContent = en ? "No results" : "Ничего не найдено"
}
$("#find").onclick = async () => {
  toggle(false)
  dialog.showModal()
  input.select()
  const cache = localStorage.getItem(key)
  if (cache) {
    pages = JSON.parse(cache)
    results()
  }
  try {
    const res = await fetch(revision + "/docs/index.json", { cache: "no-cache" })
    const entries = await res.json()
    pages = entries.filter(
      (p) => p.lang === root.lang && /^\/(en|ru)\/docs\/[a-z/-]+$/.test(p.url) && key.endsWith(" " + p.version),
    )
    localStorage.setItem(key, JSON.stringify(pages))
    results()
  } catch {
    if (!cache) list.textContent = en ? "Search unavailable" : "Поиск недоступен"
  }
}
input.oninput = results
document.addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && e.code === "KeyK") {
    e.preventDefault()
    if (dialog.open) return input.select()
    if (document.activeElement === document.body) $("#find").focus()
    $("#find").click()
  }
  if (!dialog.open) {
    if (e.key === "Escape" && library?.classList.contains("open")) {
      toggle(false)
      menu.focus()
    }
    return
  }
  if (e.key === "Escape") {
    e.preventDefault()
    dialog.close()
    return
  }
  if (e.key === "Enter" && e.target === input) {
    e.preventDefault()
    list.firstElementChild?.click()
  }
  if (e.key === "ArrowDown" || e.key === "ArrowUp") {
    e.preventDefault()
    const rows = [input, ...list.querySelectorAll("a")]
    rows[(rows.indexOf(e.target) + (e.key === "ArrowDown" ? 1 : -1) + rows.length) % rows.length].focus()
  }
})
const menu = $("#menu")
const library = $("#library")
let active = $("#library [aria-current]")
function reveal() {
  if (!active || !library.clientHeight) return
  const row = active.getBoundingClientRect()
  const box = library.getBoundingClientRect()
  if (row.top < box.top) library.scrollTop += row.top - box.top - 8
  else if (row.bottom > box.bottom) library.scrollTop += row.bottom - box.bottom + 8
}
function toggle(open) {
  if (!menu) return
  menu.setAttribute("aria-expanded", String(open))
  library.classList.toggle("open", open)
  if (open) {
    reveal()
    active?.focus({ preventScroll: true })
  }
}
if (menu) {
  document.fonts.ready.then(reveal)
  menu.onclick = () => toggle(!library.classList.contains("open"))
  document.addEventListener("click", (e) => {
    if (!menu.contains(e.target) && !library.contains(e.target)) toggle(false)
  })
  document.addEventListener("focusin", (e) => {
    if (!menu.contains(e.target) && !library.contains(e.target)) toggle(false)
  })
  // Keep the manual shell mounted while switching articles within one edition.
  const prefix = revision + (en ? "/en" : "/ru") + "/docs/"
  const cache = new Map()
  let currentPath = location.pathname
  let pending = 0
  let sections = [...document.querySelectorAll("article section")]
  const loadPage = (path) => {
    if (cache.has(path)) return cache.get(path)
    const request = fetch(path).then(async response => {
      if (!response.ok || response.redirected) throw new Error("Article unavailable")
      const doc = new DOMParser().parseFromString(await response.text(), "text/html")
      if (!doc.querySelector(".layout article") || !doc.querySelector(".layout aside") ||
          !doc.querySelector("header #find + a") || doc.documentElement.lang !== root.lang)
        throw new Error("Unexpected manual layout")
      return doc
    }).catch(error => {
      cache.delete(path)
      throw error
    })
    if (cache.size >= 16) cache.delete(cache.keys().next().value)
    cache.set(path, request)
    return request
  }

  function destination(event) {
    const link = event.target.closest("a[href]")
    if (!link || link.target || link.hasAttribute("download")) return
    const url = new URL(link.href)
    if (url.origin === location.origin && url.pathname.startsWith(prefix) &&
        url.pathname.endsWith("/") && !url.search) return url
  }
  function warm(event) {
    const url = destination(event)
    if (url && url.pathname !== currentPath && !navigator.connection?.saveData)
      loadPage(url.pathname).catch(() => {})
  }
  document.addEventListener("pointerover", warm)
  document.addEventListener("focusin", warm)

  // Keep scroll positions per history entry, including entries created by anchors.
  const positions = new Map()
  let entry = 0
  let serial = 0
  history.replaceState({ entry }, "")
  history.scrollRestoration = "manual"
  async function navigate(url, back) {
    const token = ++pending
    const path = url.pathname
    try {
      const doc = currentPath === path ? null : await loadPage(path)
      if (token !== pending) return
      if (!back) {
        positions.set(entry, scrollY)
        entry = ++serial
        history.pushState({ entry }, "", url)
      }
      if (dialog.open) dialog.close()
      toggle(false)
      if (doc) {
        for (const selector of [".layout article", ".layout aside"]) {
          $(selector).replaceWith(document.importNode(doc.querySelector(selector), true))
        }
        document.title = doc.title
        $("#find + a").href = doc.querySelector("#find + a").getAttribute("href")
        active?.removeAttribute("aria-current")
        active = [...library.querySelectorAll("a")].find(a => a.pathname === path)
        active?.setAttribute("aria-current", "page")
        reveal()
        sections = [...document.querySelectorAll("article section")]
        currentPath = path
      }
      const article = $(".layout article")
      article.tabIndex = -1
      article.focus({ preventScroll: true })
      const anchor = url.hash && document.getElementById(decodeURIComponent(url.hash.slice(1)))
      if (back && positions.has(entry)) window.scrollTo(0, positions.get(entry))
      else if (anchor) anchor.scrollIntoView()
      else window.scrollTo(0, 0)
      highlight()
    } catch {
      if (token !== pending) return
      if (back) location.reload()
      else location.assign(url.href)
    }
  }
  document.addEventListener("click", event => {
    if (event.defaultPrevented || event.button || event.ctrlKey || event.metaKey ||
        event.altKey || event.shiftKey) return
    const url = destination(event)
    if (!url) return
    event.preventDefault()
    if (url.href === location.href) {
      ++pending
      toggle(false)
      if (url.hash) document.getElementById(url.hash.slice(1))?.scrollIntoView()
      else window.scrollTo(0, 0)
      return
    }
    navigate(url, false)
  })
  window.addEventListener("popstate", event => {
    positions.set(entry, scrollY)
    entry = event.state?.entry ?? ++serial
    if (event.state?.entry == null) history.replaceState({ entry }, "")
    navigate(new URL(location.href), true)
  })
  const highlight = () => {
    const target = sections.find((s) => `#${s.id}` === location.hash)
    const current =
      target && target.getBoundingClientRect().top >= 80 && target.getBoundingClientRect().top < innerHeight
        ? target
        : (sections.findLast((s) => s.getBoundingClientRect().top <= 110) ?? sections[0])
    for (const link of document.querySelectorAll("aside a")) {
      if (link.hash === "#" + current.id) link.setAttribute("aria-current", "location")
      else link.removeAttribute("aria-current")
    }
  }
  highlight()
  window.addEventListener("scroll", highlight, { passive: true })
  window.addEventListener("hashchange", highlight)
}
document.addEventListener("click", async event => {
  const button = event.target.closest("[data-copy]")
  if (!button) return
  const label = button.querySelector("span")
  const text = label.textContent
  const value = button.dataset.copy === "link" ? location.href : button.previousElementSibling.textContent
  const ok = await navigator.clipboard?.writeText(value).then(
    () => true,
    () => false,
  )
  label.textContent = ok ? (en ? "Copied" : "Скопировано") : en ? "Copy failed" : "Не удалось скопировать"
  setTimeout(() => (label.textContent = text), 1800)
})

const shots = document.querySelectorAll(".landing [data-shot]")
for (const button of shots) {
  button.onclick = () => {
    const stage = document.querySelector(".stage")
    const image = stage.querySelector("img")
    for (const shot of shots) shot.setAttribute("aria-pressed", String(button === shot))
    stage.dataset.view = button.dataset.view || button.dataset.shot.slice(1,-4)
    image.alt = "CalmCode · " + button.textContent
    image.src = stage.href = document.querySelector(".landing .zoom").href = button.dataset.shot
  }
}

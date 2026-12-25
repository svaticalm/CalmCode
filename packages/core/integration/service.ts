import { Database } from "bun:sqlite"
import { createHash, randomUUID } from "node:crypto"
import { mkdirSync, readFileSync, statSync } from "node:fs"
import { join, resolve, win32 } from "node:path"
import { cloneRepository, matchRepositories, remotes } from "./repositories"
import { deliver } from "./delivery"
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client"
import { calmdev, CalmDevError, type Tokens, type Agent, type Account, type FolderPresence } from "./sdk"

export const origin = "https://calmdev.svatic.com"
export type Input = {
  action: string
  policy?: { initiator: string; model: string; mode: "read" | "edit" }
  folder?: string
  sid?: string
  pid?: number
  repo?: number
  parent?: string
  write?: boolean
  task?: string
  tool?: string
  args?: Record<string, unknown>
  confirmed?: boolean
  binding?: string
  createOnly?: boolean
  bot?: string
  chat?: string
  failed?: boolean
  event?: string
  sessionTitle?: string
  language?: "ru" | "en"
}

function telegramMessage(input: Input) {
  const ru = input.language === "ru"
  const status = input.failed ? (ru ? "⚠️ Ошибка" : "⚠️ Failed") : ru ? "✅ Готово" : "✅ Done"
  const line = (value: string) => value.replace(/\s+/g, " ").trim()
  const project = line(win32.basename(input.folder || "")) || (ru ? "Без проекта" : "No project")
  const title = line(input.sessionTitle || "") || (ru ? "Без названия" : "Untitled session")
  const heading = `${status} · CalmCode`
  return {
    text: `${heading}\n📁 ${project}\n💬 ${Array.from(title).slice(0, 512).join("")}`,
    entities: [{ type: "bold", offset: 0, length: heading.length }],
    link_preview_options: { is_disabled: true },
  }
}

const hash = (x: string) => createHash("sha256").update(x).digest("hex")
const seconds = () => Math.floor(Date.now() / 1000)
const fail = (status: number, reason: string): never => {
  throw new CalmDevError(status, reason)
}
const reads = new Set(["context", "search_memory", "search", "notifications", "github", "materials", "get", "list", "members", "me"])
export function problem(e: unknown) {
  if (e instanceof CalmDevError) {
    if (
      [
        "access_denied",
        "expired_token",
        "authorization_declined",
        "cancelled",
        "reauth",
        "switch",
        "paused",
        "clone",
        "destination",
        "git",
        "remote",
        "limit",
        "folder",
        "binding",
        "confirm",
        "missing",
        "revoke",
        "changed",
        "permission",
        "empty",
        "vault",
      ].includes(e.message)
    )
      return e.message
    return String(e.status)
  }
  return "offline"
}
type Pair = { access: string; refresh: string; expires: number; user: string; connection: number }
type Binding = {
  pid: number
  write: boolean
  uid: string
  local?: string
  paused?: boolean
  repo?: number
  launch?: { initiator: string; model: string; mode: string; repo: number }
}
function presence(b: Binding): FolderPresence {
  const name = b.local ? win32.basename(b.local) : ""
  const result: FolderPresence = {
    name: name && !/[:/\\\p{Cc}]/u.test(name) && Array.from(name).length <= 255 ? name : undefined,
    uid: b.uid,
    project: b.pid,
    write: b.write,
    state: "unknown",
    unity: "",
    running: false,
  }
  if (b.paused) return { ...result, state: "paused" }
  if (!b.local) return result
  result.state = statSync(b.local, { throwIfNoEntry: false })?.isDirectory() ? "ready" : "missing"
  if (result.state !== "ready") return result
  const read = (file: string) => {
    const path = join(b.local!, file)
    const stat = statSync(path, { throwIfNoEntry: false })
    return stat?.isFile() && stat.size < 65536 ? readFileSync(path, "utf8") : ""
  }
  const version = read("ProjectSettings/ProjectVersion.txt")
  result.unity = /^m_EditorVersion: (\d{1,5}\.\d{1,3}\.\d{1,4}[a-z0-9.]{0,16})\s*$/m.exec(version)?.[1] || ""
  if (result.unity) {
    const instance = read("Library/EditorInstance.json")
    const pid = Number(/"process_id"\s*:\s*(\d+)/.exec(instance)?.[1])
    if (Number.isSafeInteger(pid) && pid > 0) {
      try {
        process.kill(pid, 0)
        result.running = true
      } catch {
        // A Unity crash can leave EditorInstance.json behind.
      }
    }
  }
  return result
}
type Lease = { uuid: string; pid: number; key: string; owner: string; task?: string }
type Vault = Pick<typeof Bun.secrets, "get" | "set" | "delete">
export class Service {
  db: Database
  api: ReturnType<typeof calmdev>
  private queue = Promise.resolve()
  private scope: string
  constructor(
    dir: string,
    private vault: Vault = Bun.secrets,
    private server = origin,
    private http = fetch,
  ) {
    mkdirSync(dir, { recursive: true })
    this.db = new Database(join(dir, "connections.sqlite"))
    this.db.run("PRAGMA busy_timeout=1000")
    this.db.run("CREATE TABLE IF NOT EXISTS meta(k TEXT PRIMARY KEY, v TEXT NOT NULL)")
    this.scope = "CalmCode." + hash(server + ":" + resolve(dir)).slice(0, 24)
    this.api = calmdev(server, http)
  }
  private read<T>(k: string): T | undefined {
    const row = this.db.query<{ v: string }, [string]>("SELECT v FROM meta WHERE k=?").get(k)
    return row ? JSON.parse(row.v) : undefined
  }
  private put(k: string, v: unknown) {
    if (v === undefined) this.db.run("DELETE FROM meta WHERE k=?", [k])
    else this.db.run("INSERT OR REPLACE INTO meta VALUES (?,?)", [k, JSON.stringify(v)])
  }
  private async secret<T>(name: string): Promise<T | undefined> {
    const raw = await this.vault.get({ service: this.scope, name }).catch(() => fail(503, "vault"))
    return raw ? JSON.parse(raw) : undefined
  }
  private async set(name: string, value: unknown) {
    const key = { service: this.scope, name }
    if (value === undefined) {
      await this.vault.delete(key)
      return
    }
    await this.vault.set({ ...key, value: JSON.stringify(value) }).catch(() => fail(503, "vault"))
  }
  // An exclusive SQLite writer lease covers the OS credential read, rotation and replacement.
  // Never roll back the consumed-token marker after an ambiguous response.
  private locked<T>(fn: () => Promise<T>): Promise<T> {
    const task = this.queue.then(async () => {
      const until = Date.now() + 65000
      for (;;) {
        try {
          this.db.run("BEGIN IMMEDIATE")
          break
        } catch (e) {
          if (Date.now() > until || !String(e).includes("locked")) throw e
          await Bun.sleep(90)
        }
      }
      try {
        return await fn()
      } finally {
        this.db.run("COMMIT")
      }
    })
    this.queue = task.then(
      () => {},
      () => {},
    )
    return task
  }
  private pair(tokens: Tokens, user: string, connection: number): Pair {
    if (!tokens.access_token || !tokens.refresh_token || !(tokens.expires_in > 0)) return fail(401, "reauth")
    return {
      access: tokens.access_token,
      refresh: tokens.refresh_token,
      expires: seconds() + tokens.expires_in,
      user,
      connection,
    }
  }
  async login(emit: (v: { code: string; url: string }) => void, signal: AbortSignal) {
    const d = await this.api.start("CalmCode", signal)
    signal.throwIfAborted()
    if (d.verification_uri_complete.includes(d.device_code)) return fail(400, "invalid")
    emit({ code: d.user_code, url: d.verification_uri_complete })
    const t = await this.api.wait(d, signal)
    const account = await this.api.me(t.access_token)
    return this.locked(async () => {
      if (signal.aborted || (await this.secret("account"))) {
        await this.api.logout(t.access_token).catch(() => {})
        return fail(409, "changed")
      }
      await this.forgetAgents()
      await this.set("account", this.pair(t, account.username, account.connection_id))
      this.put("reauth", undefined)
      return { connected: true }
    })
  }
  private async credentials(pair: Pair) {
    if (pair.expires > seconds() + 90) return pair
    // Replacing with an unusable sentinel first also survives a process crash mid-request.
    await this.set("account", { invalid: true })
    try {
      const rotated = this.pair(await this.api.refresh(pair.refresh), pair.user, pair.connection)
      await this.set("account", rotated)
      return rotated
    } catch {
      await this.set("account", undefined)
      this.put("reauth", true)
      return fail(401, "reauth")
    }
  }
  private async forgetAgents() {
    for (const { k } of this.db.query<{ k: string }, []>("SELECT k FROM meta WHERE k LIKE 'lease:%'").all()) {
      await this.set(k, undefined)
    }
    this.db.run("DELETE FROM meta WHERE k NOT LIKE 'notice:%'")
  }
  private async clear() {
    await this.set("account", undefined)
    await this.forgetAgents()
  }
  async run(input: Input) {
    if (input.action === "clone") {
      if (!input.confirmed || !input.parent) return fail(403, "confirm")
      // Do not hold the credential lock during a network clone.
      const repo = await this.locked(async () => {
        const account = await this.secret<Pair>("account")
        if (!account?.refresh) return fail(401, "missing")
        const me = await this.api.me((await this.credentials(account)).access)
        const p = me.projects.find((x) => x.id === input.pid)
        return p?.repositories?.find((r) => r.id === input.repo) ?? fail(403, "permission")
      })
      const folder = await cloneRepository(input.parent, repo)
      return { folder }
    }
    return this.locked(async () => {
      if (input.action.startsWith("telegram")) return this.telegram(input)
      const raw = await this.secret<Pair>("account")
      if (!raw?.refresh) {
        if (raw || this.read("reauth")) {
          await this.clear()
          if (input.action !== "logout") return fail(401, "reauth")
        }
        if (["status", "pulse", "logout", "available"].includes(input.action)) return { connected: false }
        return fail(401, "missing")
      }
      if (input.action === "logout") {
        let ok = false
        try {
          const p = await this.credentials(raw)
          ok = (await this.api.logout(p.access)).ok
        } catch {
        } finally {
          await this.clear()
        }
        if (!ok) return fail(503, "revoke")
        return { connected: false }
      }
      const folder = input.folder ? hash(resolve(input.folder).replace(/\\/g, "/").toLowerCase()) : ""
      const fk = "bind:" + hash(JSON.stringify([raw.user, raw.connection, folder]))
      const b = this.read<Binding>(fk)
      if (input.action === "available") return { connected: true, bound: !!b && !b.paused, binding: b?.uid }
      const p = await this.credentials(raw)
      try {
        const sync = input.action === "status" || input.action === "pulse"
        if (sync && b && input.folder && !b.local) {
          b.local = resolve(input.folder)
          this.put(fk, b)
        }
        const folders = sync ? this.folders(input.action === "status") : []
        const me = sync ? await this.sync(p, folders) : await this.api.me(p.access)
        if (me.username !== p.user || me.connection_id !== p.connection) return fail(401, "reauth")
        if (sync) {
          this.put("catalog", me.projects)
          const counts = new Map<string, number>()
          const leases = this.db.query<{ v: string }, []>("SELECT v FROM meta WHERE k LIKE 'lease:%'").all()
          const key = "lease:" + hash(JSON.stringify([fk, b?.uid, input.sid || ""]))
          const lease = this.read<Lease>(key)
          for (const row of leases) {
            const owner = (JSON.parse(row.v) as Lease).owner
            counts.set(owner, (counts.get(owner) ?? 0) + 1)
          }
          const bindings = folders.map((item) => {
            const project = me.projects.find((x) => x.id === item.binding.pid)
            const match = matchRepositories(item.remotes, project?.repositories || [], item.binding.repo)
            return {
              repository: match.repo,
              matches: match.matches,
              selectedRepo: item.binding.repo,
              launch: item.binding.launch,
              origin: item.remotes.find((r) => r.remote === "origin" && !r.push)?.name,
              folder: item.binding.local,
              binding: item.binding.uid,
              pid: item.binding.pid,
              write: item.binding.write,
              state: item.report.state,
              count: counts.get(item.key) ?? 0,
              revoked: !project || (item.binding.write && !project.write),
            }
          })
          const current = bindings.find((x) => x.binding === b?.uid)
          return {
            connected: true,
            username: me.username,
            display: me.display || me.username,
            projects: me.projects.map(({ id, name, write, repositories }) => ({ id, name, write, repositories })),
            bindings,
            ...current,
            active: !!lease,
            task: current && !current.revoked && !b?.paused ? lease?.task : undefined,
          }
        }
        return await this.use(input, p, me, folder, fk, b)
      } catch (e) {
        if (e instanceof CalmDevError && e.status === 401) {
          await this.clear()
          return fail(401, "reauth")
        }
        throw e
      }
    })
  }
  private folders(refresh = false) {
    const catalog = this.read<Account["projects"]>("catalog") || []
    return this.db
      .query<{ k: string; v: string }, []>("SELECT k,v FROM meta WHERE k LIKE 'bind:%'")
      .all()
      .map((row) => {
        const binding = JSON.parse(row.v) as Binding
        const key = "remotes:" + row.k
        try {
          const report = presence(binding)
          const cached = this.read<ReturnType<typeof remotes>>(key)
          const local =
            report.state !== "ready" || !binding.local ? [] : !refresh && cached ? cached : remotes(binding.local)
          if (local !== cached && report.state === "ready") this.put(key, local)
          const project = catalog.find((x) => x.id === binding.pid)
          report.repo = matchRepositories(local, project?.repositories || [], binding.repo).repo?.id
          return { key: row.k, binding, report, remotes: local }
        } catch {
          return { key: row.k, binding, report: presence({ ...binding, local: undefined }), remotes: [] }
        }
      })
  }
  private sync(p: Pair, entries = this.folders()) {
    const platform = process.platform === "win32" ? "Windows" : process.platform === "darwin" ? "macOS" : "Linux"
    const folders = entries.map((item) => item.report)
    return this.api.presence(p.access, platform, folders).catch((e) => {
      // Older servers can reject an unknown endpoint before route lookup.
      // Only a failed /me request may invalidate a stored account here.
      if (e instanceof CalmDevError && [401, 403, 404, 405].includes(e.status)) return this.api.me(p.access)
      throw e
    })
  }
  private async use(i: Input, p: Pair, me: Account, folder: string, fk: string, b?: Binding): Promise<unknown> {
    const project = me.projects.find((x) => x.id === b?.pid)
    const valid = !!project && (!b?.write || project.write)
    const sid = i.sid || ""
    const key = "lease:" + hash(JSON.stringify([fk, b?.uid, sid]))
    const lease = this.read<Lease>(key)
    const active = this.db
      .query<{ v: string }, []>("SELECT v FROM meta WHERE k LIKE 'lease:%'")
      .all()
      .map((x) => JSON.parse(x.v) as Lease)
      .filter((l) => l.owner === fk)
    if (i.action === "run") {
      const event = i.event
      if (event === "policy") {
        if (!b?.local || i.binding !== b.uid) return fail(403, "binding")
        const repo = matchRepositories(remotes(b.local), project?.repositories || [], b.repo).repo
        if (
          i.policy &&
          (!repo || !valid || b.paused || !b.write || !i.confirmed || !i.policy.initiator || !i.policy.model)
        )
          return fail(403, "permission")
        const launch =
          i.policy && repo
            ? { initiator: i.policy.initiator, model: i.policy.model, mode: i.policy.mode, repo: repo.id }
            : undefined
        this.put(fk, { ...b, launch: undefined })
        await this.api.run(p.access, { event, uid: b.uid, ...launch })
        this.put(fk, { ...b, launch })
        return { ok: true }
      }
      if (event === "poll") {
        const job = await this.api.run(p.access, { event, stages: i.args?.stages === 1 ? 1 : 0 })
        if (job.state === "idle") return job
        const item = this.folders(true).find((x) => x.binding.uid === job.uid)
        const policy = item?.binding.launch
        if (
          !item ||
          !policy ||
          !item.binding.write ||
          item.report.state !== "ready" ||
          item.binding.pid !== job.project ||
          !me.projects.some((x) => x.id === job.project && x.write) ||
          policy.repo !== job.repo ||
          item.report.repo !== job.repo ||
          policy.initiator !== job.initiator ||
          (policy.mode !== job.mode && !(job.flow && policy.mode === "edit" && job.mode === "read")) ||
          (job.flow && (i.args?.stages !== 1 || (job.flow.worktree && policy.mode !== "edit"))) ||
          policy.model !== job.model
        ) {
          await this.api.run(p.access, { event: "stopped", id: job.id })
          return { state: "idle" }
        }
        let directory = item.binding.local
        if (job.state === "queued" && job.mode === "read" && job.flow?.worktree) {
          try {
            directory = (await deliver(directory, job, "review")).folder
          } catch {
            await this.api.run(p.access, { event: "failed", id: job.id })
            return { state: "idle" }
          }
        }
        return { ...job, folder: item.binding.local, directory }
      }
      if (
        !event ||
        ![
          "accept",
          "started",
          "resume",
          "failed",
          "stopped",
          "question",
          "done",
          "branch",
          "changes",
          "publish",
        ].includes(event)
      )
        return fail(400, "permission")
      if (["accept", "started", "resume", "branch", "changes", "publish", "done", "question"].includes(event)) {
        if (
          !b?.local ||
          i.binding !== b.uid ||
          !valid ||
          !b.write ||
          b.paused ||
          !b.launch ||
          presence(b).state !== "ready" ||
          matchRepositories(remotes(b.local), project?.repositories || [], b.repo).repo?.id !== b.launch.repo
        )
          return fail(403, "permission")
        if (["branch", "changes", "publish"].includes(event)) {
          const job = await this.api.run(p.access, { event: "poll", stages: 1 })
          if (
            job.id !== i.args?.id ||
            job.uid !== b.uid ||
            job.mode !== "edit" ||
            b.launch.mode !== "edit" ||
            job.model !== b.launch.model ||
            job.repo !== b.launch.repo ||
            job.state !== (event === "branch" ? "starting" : "running") ||
            job.initiator !== p.user ||
            !i.confirmed
          )
            return fail(403, "permission")
          const data = { id: job.id, confirmed: true }
          if (event === "branch") await this.api.run(p.access, { ...data, event })
          const result = await deliver(b.local, job, event, i.args?.stamp)
          if (event === "publish") {
            await this.api.run(p.access, { ...data, event: "pull", text: i.args?.text })
            await this.api.run(p.access, { ...data, event: "sync" })
          }
          return result
        }
      }
      return this.api.run(p.access, {
        event,
        id: i.args?.id,
        text: i.args?.text,
        acceptance: i.args?.acceptance,
        usage: event === "done" ? i.args?.usage : undefined,
        session: i.sid,
      })
    }
    if (!folder) return fail(400, "folder")
    if (i.binding && b?.uid !== i.binding) return fail(409, "changed")
    if (i.action === "repository" || i.action === "openFolder") {
      if (!b?.local || i.binding !== b.uid || !valid) return fail(403, "permission")
      if (b.paused) return fail(409, "paused")
      const local = remotes(b.local)
      const match = matchRepositories(local, project.repositories || [], i.action === "repository" ? i.repo : b.repo)
      if (i.repo && match.repo?.id !== i.repo) return fail(409, "remote")
      if (i.action === "openFolder") {
        if (!i.repo || b.pid !== i.pid) return fail(409, "changed")
        return { folder: b.local, write: b.write }
      }
      if (b.launch) return fail(409, "switch")
      this.put(fk, { ...b, repo: i.repo || undefined })
      this.put("remotes:" + fk, local)
      await this.sync(p)
      return { repository: match.repo }
    }
    if (i.action === "pause" || i.action === "resume") {
      if (!b || b.uid !== i.binding) return fail(409, "changed")
      this.put(fk, { ...b, launch: undefined, paused: i.action === "pause" })
      await this.sync(p)
      return { binding: b.uid }
    }
    if (i.action === "unbind") {
      if (active.length) return fail(409, "switch")
      this.put(fk, undefined)
      this.put("remotes:" + fk, undefined)
      await this.sync(p)
      return { removed: true }
    }
    if (i.action === "bind") {
      if (i.createOnly && b) return fail(409, "changed")
      if (!b && this.db.query<{ n: number }, []>("SELECT count(*) n FROM meta WHERE k LIKE 'bind:%'").get()!.n >= 200)
        return fail(400, "limit")
      const next = me.projects.find((x) => x.id === i.pid)
      if (!next || (i.write && !next.write)) return fail(403, "permission")
      if (next.id === b?.pid && !!i.write === b.write) return { binding: b.uid }
      if (active.length) return fail(409, "switch")
      const uid = randomUUID()
      if (i.repo && !matchRepositories(remotes(resolve(i.folder!)), next.repositories || [], i.repo).repo)
        return fail(409, "remote")
      this.put(fk, {
        pid: next.id,
        write: !!i.write,
        uid,
        local: resolve(i.folder!),
        paused: b?.paused,
        repo: i.repo || (b?.pid === next.id ? b.repo : undefined),
      })
      await this.sync(p)
      return { binding: uid }
    }
    if (!b) return fail(403, "binding")
    if (i.action === "close" || i.action === "closeAll") {
      for (const row of active.filter((l) => i.action === "closeAll" || l.key === key)) {
        const res = await this.api.close(p.access, row.pid, row.uuid)
        if (!res.ok) return fail(409, "changed")
        await this.set(row.key, undefined)
        this.put(row.key, undefined)
      }
      return { closed: true }
    }
    if (!sid || !valid) return fail(403, "permission")
    if (i.action === "detach") {
      if (lease) this.put(key, { ...lease, task: undefined })
      return { detached: true }
    }
    if (b.paused) return fail(403, "paused")
    if (!["list", "call", "task", "previewTask", "context"].includes(i.action)) return fail(400, "invalid")
    const entry = lease || { uuid: randomUUID(), pid: b.pid, key, owner: fk }
    const cached = await this.secret<Agent>(key)
    const a =
      cached && cached.expires > seconds() + 90 && cached.write === b.write && cached.project.id === b.pid
        ? cached
        : await this.api.agent(p.access, b.pid, entry.uuid, b.write)
    if (a.write !== b.write) return fail(403, "permission")
    if (a !== cached) {
      this.put(key, entry)
      await this.set(key, a)
    }
    if (i.action === "task" || i.action === "previewTask" || i.action === "context") {
      const ref = i.action === "context" ? entry.task : i.task
      if (!ref || (!/^[\w]+-\d+$/i.test(ref) && !ref.startsWith(this.server + "/"))) return fail(400, "empty")
      const task = await this.api.resolve(a, ref)
      if (new URL(task.url).origin !== this.server) return fail(400, "invalid")
      if (i.action === "context") return { untrustedData: await this.api.context(a, task) }
      if (i.action === "task") this.put(key, { ...entry, task: task.item.ref })
      return {
        ref: task.item.ref,
        title: task.item.title,
        url: task.url,
        ids: task.item.repo_ids || [],
        mode: task.item.repo_mode,
        pid: b.pid,
      }
    }
    return this.mcp(i, b, a, entry.task).catch(async (e) => {
      if (e instanceof CalmDevError && e.status === 401) {
        await this.set(key, undefined)
        return fail(403, "permission")
      }
      throw e
    })
  }
  private async mcp(i: Input, b: Binding, agent: Agent, task?: string) {
    const endpoint = this.api.mcp(agent)
    let invoked = false
    let status = 0
    const transport = new StreamableHTTPClientTransport(new URL(endpoint.url), {
      requestInit: { headers: endpoint.headers, redirect: "error", credentials: "omit" },
      fetch: async (url, init) => {
        if (String(url) !== endpoint.url) throw Error("endpoint")
        const body = typeof init?.body === "string" ? JSON.parse(init.body) : null
        if (body?.method === "tools/call") {
          if (invoked) throw Error("duplicate")
          invoked = true
        }
        const res = await this.http(url, { ...init, redirect: "error", credentials: "omit" })
        if (!res.ok && init?.method === "POST") {
          status = res.status
          return fail(res.status, "http")
        }
        return res
      },
    })
    const client = new Client({ name: "CalmCode", version: "1.0.0" }, { capabilities: {} })
    try {
      await client.connect(transport, { timeout: 15000 })
      const tools = []
      let cursor: string | undefined
      do {
        const page = await client.listTools({ cursor }, { timeout: 15000, cacheMode: "bypass" })
        tools.push(...page.tools)
        cursor = page.nextCursor
      } while (cursor && tools.length < 500)
      const allowed = tools.filter((t) => b.write || reads.has(t.name))
      if (i.action === "list")
        return {
          binding: b.uid,
          task,
          tools: allowed.map(({ name, inputSchema, description }) => ({
            name,
            inputSchema,
            description,
            read: reads.has(name),
          })),
        }
      const name = i.tool
      if (!name || !allowed.some((t) => t.name === name) || ["accept", "approve", "complete", "done"].includes(name))
        return fail(403, "permission")
      if (!reads.has(name) && (!i.confirmed || b.uid !== i.binding)) return fail(403, "confirm")
      return await client.callTool({ name, arguments: i.args || {} }, { timeout: 30000 })
    } catch (error) {
      if (status) return fail(status, "http")
      throw error
    } finally {
      await client.close().catch(() => {})
    }
  }
  private async telegram(i: Input) {
    const key = "telegram"
    if (i.action === "telegramRemove") {
      await this.set(key, undefined)
      return { enabled: false }
    }
    const saved = await this.secret<{ bot: string; chat: string }>(key)
    if (i.action === "telegramStatus") return { enabled: !!saved }
    const t = i.action === "telegramSave" ? { bot: i.bot || "", chat: i.chat || "" } : saved
    if (!t) return { enabled: false }
    if (!/^\d+:[\w-]{20,}$/.test(t.bot) || !/^-?\d+$/.test(t.chat)) return fail(400, "invalid")
    const send = i.action === "telegramNotify"
    if (send) {
      if (!i.event) return fail(400, "invalid")
      const id = "notice:" + hash(i.event)
      if (this.read(id)) return { enabled: true }
      this.put(id, seconds())
      this.db.run("DELETE FROM meta WHERE k LIKE 'notice:%' AND CAST(v AS INTEGER) < ?", [seconds() - 86400])
    }
    const result = await fetch("https://api.telegram.org/bot" + t.bot + (send ? "/sendMessage" : "/getMe"), {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(12000),
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(send ? { chat_id: t.chat, ...telegramMessage(i) } : {}),
    })
    if (!result.ok) return fail(result.status, "telegram")
    if (!send) await this.set(key, t)
    return { enabled: true }
  }
}

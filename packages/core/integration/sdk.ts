/** CalmDev Integration 1. Run in the trusted CalmCode service, never in the model. */
export type Project = {
  repositories?: { id: number; name: string; base: string; description: string; prefix: string; writable: number }[]
  id: number
  name: string
  slug: string
  code: string
  role: "owner" | "admin" | "editor" | "viewer"
  write: boolean
}
export type Account = {
  username: string
  display: string
  connection_id: number
  expires: number
  projects: Project[]
}
export type FolderPresence = {
  repo?: number
  name?: string
  uid: string
  project: number
  write: boolean
  state: "ready" | "missing" | "unknown" | "paused"
  unity: string
  running: boolean
}
export type Device = {
  device_code: string
  user_code: string
  verification_uri: string
  verification_uri_complete: string
  expires_in: number
  interval: number
}
export type Tokens = {
  token_type: "Bearer"
  access_token: string
  refresh_token: string
  expires_in: number
  refresh_expires_in: number
}
export type Agent = {
  agent_id: number
  label: string
  project: Project
  token: string
  write: boolean
  expires: number
  api_url: string
  mcp_url: string
  project_url: string
}
export type Task = {
  item: {
    repo_ids?: number[]
    repo_mode?: "auto" | "none" | "manual"
    id: number
    ref: string
    version: number
    title: string
    kind: string
    status: string
  }
  url: string
  context_path: string
}
export class CalmDevError extends Error {
  readonly status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}
function numberId(n: number) {
  if (!Number.isSafeInteger(n) || n < 1) throw Error("Invalid project id")
  return n
}
export function calmdev(server: string, transport: typeof fetch = fetch) {
  const url = new URL(server)
  if (
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    url.pathname !== "/" ||
    !(
      url.protocol === "https:" ||
      (url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname))
    )
  )
    throw Error("Expected HTTPS or loopback origin")
  const base = url.origin + "/api/v1/calmcode"
  const client_id = "calmcode"
  const check = (s: string) => {
    const target = new URL(s)
    if (target.origin !== url.origin || target.username || target.password) throw Error("Unexpected origin")
    return s
  }
  async function send<T>(path: string, token?: string, data?: unknown, signal?: AbortSignal): Promise<T> {
    const res = await transport(check(path), {
      method: data === undefined ? "GET" : "POST",
      headers: {
        ...(token ? { Authorization: "Bearer " + token } : {}),
        ...(data === undefined ? {} : { "Content-Type": "application/json" }),
      },
      body: data === undefined ? undefined : JSON.stringify(data),
      credentials: "omit",
      redirect: "error",
      cache: "no-store",
      signal: signal || AbortSignal.timeout(20000),
    })
    const result = await res.json().catch(() => null)
    if (!res.ok || !result)
      throw new CalmDevError(res.status, typeof result?.error === "string" ? result.error : "Invalid response")
    return result as T
  }
  async function start(label = "CalmCode", signal?: AbortSignal) {
    const d = await send<Device>(
      base + "/device",
      undefined,
      {
        client_id,
        label,
      },
      signal ? AbortSignal.any([signal, AbortSignal.timeout(20000)]) : undefined,
    )
    check(d.verification_uri_complete)
    return d
  }
  async function wait(d: Device, signal?: AbortSignal) {
    let interval = Math.max(3, d.interval) * 1000
    const end = Date.now() + d.expires_in * 1000
    while (Date.now() + interval < end) {
      signal?.throwIfAborted()
      await new Promise<void>((ok, reject) => {
        const cancel = () => {
          clearTimeout(timer)
          reject(signal?.reason)
        }
        const timer = setTimeout(() => {
          signal?.removeEventListener("abort", cancel)
          ok()
        }, interval)
        signal?.addEventListener("abort", cancel, { once: true })
      })
      try {
        return await send<Tokens>(
          base + "/token",
          undefined,
          {
            client_id,
            grant_type: "urn:ietf:params:oauth:grant-type:device_code",
            device_code: d.device_code,
          },
          signal ? AbortSignal.any([signal, AbortSignal.timeout(20000)]) : undefined,
        )
      } catch (e) {
        if (!(e instanceof CalmDevError)) throw e
        if (e.status === 429 && Date.now() + interval + 5000 >= end) throw e
        if (e.message === "slow_down" || e.status === 429) interval += 5000
        else if (e.message !== "authorization_pending") throw e
      }
    }
    throw new CalmDevError(400, "expired_token")
  }
  const agents = (id: number) => base + "/projects/" + numberId(id) + "/agents"
  const refreshing = new Map<string, Promise<Tokens>>()
  function refresh(refresh_token: string) {
    const current = refreshing.get(refresh_token)
    if (current) return current
    const next = send<Tokens>(base + "/token", undefined, {
      client_id,
      grant_type: "refresh_token",
      refresh_token,
    }).finally(() => refreshing.delete(refresh_token))
    refreshing.set(refresh_token, next)
    return next
  }
  async function agent(access: string, id: number, session_id: string, write = false, label = "CalmCode") {
    const a = await send<Agent>(agents(id), access, {
      session_id,
      write,
      label,
    })
    if (a.project.id !== id || a.api_url !== url.origin + "/api/v1/projects/" + id || a.mcp_url !== a.api_url + "/mcp")
      throw Error("Unexpected agent endpoint")
    check(a.project_url)
    return a
  }
  return {
    start,
    wait,
    refresh,
    agent,
    me: (access: string) => send<Account>(base + "/me", access),
    run: (access: string, data: Record<string, unknown>) =>
      send<{
        state: string
        flow?: { worktree: boolean; role: string; step: number; total: number }
        id: number
        uid: string
        project: number
        repo: number
        initiator: string
        ref: string
        repository: NonNullable<Project["repositories"]>[number]
        mode: string
        model: string
      }>(base + "/run", access, data),
    presence: (access: string, platform: string, folders: FolderPresence[]) =>
      send<Account>(base + "/presence", access, { platform, folders }, AbortSignal.timeout(8000)),
    close: (access: string, id: number, session_id: string) =>
      send<{ ok: true }>(agents(id) + "/close", access, { session_id }),
    logout: (access: string) => send<{ ok: true }>(base + "/logout", access, {}),
    resolve: (a: Agent, task: string) => send<Task>(a.api_url + "/resolve?task=" + encodeURIComponent(task), a.token),
    context: (a: Agent, task: Task) =>
      send<Record<string, unknown>>(a.api_url + "/context/" + encodeURIComponent(task.item.ref), a.token),
    mcp: (a: Agent) => ({
      url: check(a.mcp_url),
      headers: { Authorization: "Bearer " + a.token },
    }),
  }
}

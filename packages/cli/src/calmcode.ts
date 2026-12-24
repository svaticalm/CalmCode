import { execFileSync } from "node:child_process"
import { OPENCODE_VERSION } from "./version"

const routes = {
  status: "/api/info",
  doctor: "/api/info",
  models: "/api/model",
  skills: "/api/skill",
  usage: "/api/experimental/usage/chatgpt",
}

function get(path: string): unknown {
  const raw = execFileSync(process.execPath, ["api", "get", path], {
    encoding: "utf8",
    windowsHide: true,
    timeout: 30000,
    maxBuffer: 64 * 1024 * 1024,
    stdio: ["ignore", "pipe", "pipe"],
  })
  const value = JSON.parse(raw)
  return value && Object.hasOwn(value, "data") ? value.data : value
}

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw Error("Invalid response")
  return Object.fromEntries(Object.entries(value))
}

function catalog(path: string) {
  const first = get(path)
  // The Location may still be loading provider and skill plugins on first use.
  return Array.isArray(first) && !first.length ? get(path) : first
}

function run(args: string[]) {
  const command = args.filter((a) => a !== "--json").join(" ")
  if (command === "session current" || command === "context") {
    const id = process.env.OPENCODE_SESSION_ID
    if (!id || !/^ses_[\w-]+$/.test(id))
      return { error: "Set OPENCODE_SESSION_ID or run inside a CalmCode agent shell." }
    if (command === "session current") {
      const session = record(get(`/api/session/${id}`))
      return { id: session.id, model: session.model, agent: session.agent }
    }
    const usage = record(get(`/api/experimental/session/${id}/context/usage`))
    const w = record(usage.window)
    return {
      ...w,
      estimatedTotal: usage.estimatedTotal,
      remaining:
        typeof w.limit === "number" && typeof w.measured === "number" && w.limit && w.measured
          ? Math.max(0, w.limit - w.measured)
          : null,
    }
  }
  if (command === "api get /api/info") return get(routes.status)
  if (command === "usage") return { chatgpt: get(routes.usage) }
  if (command === "models" || command === "skills") {
    const list = catalog(routes[command])
    if (!Array.isArray(list)) throw Error("Invalid catalog")
    return list.map((item) =>
      command === "skills"
        ? { id: item.id }
        : { id: item.id, providerID: item.providerID, limit: item.limit, capabilities: item.capabilities },
    )
  }
  if (command === "status" || command === "doctor") {
    const info = record(get(routes.status))
    const status = { app: "CalmCode", version: OPENCODE_VERSION, serviceVersion: info.version, connected: true }
    if (command === "status") return status
    const skills = catalog(routes.skills)
    const models = catalog(routes.models)
    return {
      ...status,
      versionMatch: info.version === OPENCODE_VERSION,
      models: Array.isArray(models) ? models.length : null,
      skillRegistered: Array.isArray(skills) && skills.some((s) => s.id === "calmcode"),
    }
  }
  return {
    error:
      "calmcode status | doctor | models | skills | session current | context | usage | api get /api/info [--json]",
  }
}

export function main(args: string[]) {
  try {
    const result = run(args)
    console.log(JSON.stringify(result, null, args.includes("--json") ? 0 : 2))
    return result && typeof result === "object" && "error" in result ? 2 : 0
  } catch {
    console.log(JSON.stringify({ error: "CalmCode service or session unavailable. Check the profile and session ID." }))
    return 1
  }
}

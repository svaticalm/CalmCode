import { expect, test } from "bun:test"
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Service, problem } from "./service"
import { calmdev } from "./sdk"

test("device flow rejects unsafe origins, cancels and expires without sending a poll", async () => {
  expect(() => calmdev("https://user@calmdev.svatic.com")).toThrow()
  const controller = new AbortController()
  const device = {
    device_code: "test-device",
    user_code: "example",
    interval: 4,
    expires_in: 30,
    verification_uri_complete: "",
    verification_uri: "",
  }
  const client = calmdev("http://127.0.0.1:1")
  const pending = client.wait(device, controller.signal)
  controller.abort()
  await expect(pending).rejects.toThrow()
  await expect(client.wait({ ...device, expires_in: 1 })).rejects.toThrow("expired_token")
})

test("system credentials, concurrent rotation, MCP session boundaries, permissions, revocation and logout", async () => {
  const dir = mkdtempSync(join(tmpdir(), "cc-vault-"))
  let revoked = false,
    refreshes = 0,
    writes = 0,
    logout = 0,
    conflict = false,
    lost = false
  const ids = new Map<string, string>()
  const requests: string[] = []
  let legacy = true
  let folders: Array<{ project: number; state: string; unity: string; write: boolean }> = []
  const auth: string[] = []
  const project = { id: 71, name: "Sandbox", write: true, role: "owner", slug: "sandbox", code: "SB" }
  const app = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    async fetch(req) {
      const url = new URL(req.url)
      const path = url.pathname
      const base = url.origin + "/api/v1/projects/71"
      const token = req.headers.get("authorization") || ""
      const data = req.method === "POST" ? await req.json() : {}
      requests.push(JSON.stringify([path, data]))
      const json = Response.json
      if (path.endsWith("/device"))
        return json({
          user_code: "CC123",
          device_code: "private-device",
          interval: 3,
          expires_in: 20,
          verification_uri_complete: url.origin + "/login",
        })
      if (path.endsWith("/token")) {
        const rotate = data.grant_type === "refresh_token"
        if (rotate) refreshes++
        if (rotate && lost) return json({ error: "refresh_failed" }, { status: 503 })
        return json({
          access_token: "private-access" + refreshes,
          refresh_token: "private-refresh" + refreshes,
          expires_in: rotate ? 3600 : 1,
        })
      }
      if (path.endsWith("/presence") && legacy) return json({ error: "unknown" }, { status: 401 })
      if (path.endsWith("/presence")) folders = data.folders
      if (path.endsWith("/me") || path.endsWith("/presence"))
        return json({ display: "test", username: "tester", connection_id: 1, projects: revoked ? [] : [project] })
      if (path.endsWith("/logout")) {
        logout++
        return json({ ok: true })
      }
      if (path.endsWith("/agents/close")) return json({ ok: ids.delete(data.session_id) })
      if (path.endsWith("/agents")) {
        const name = "private-agent" + crypto.randomUUID()
        ids.set(data.session_id, name)
        return json({
          project,
          write: data.write,
          token: name,
          api_url: base,
          mcp_url: base + "/mcp",
          project_url: url.origin,
          expires: Math.floor(Date.now() / 1000) + 3600,
        })
      }
      if (path.endsWith("/mcp")) {
        if (req.method !== "POST") return new Response(null, { status: 405 })
        auth.push(token)
        const reply = (result: unknown) => json({ jsonrpc: "2.0", id: data.id, result })
        if (data.method === "initialize")
          return reply({
            protocolVersion: "2025-11-25",
            capabilities: { tools: {} },
            serverInfo: { name: "local", version: "1" },
          })
        if (data.method === "tools/list")
          return reply({ tools: ["search", "claim"].map((name) => ({ name, inputSchema: { type: "object" } })) })
        if (data.method === "tools/call") {
          if (data.params.name === "claim") writes++
          if (conflict) return json({ error: "conflict" }, { status: 409 })
          return reply({ content: [{ type: "text", text: "data" }] })
        }
        return new Response(null, { status: 202 })
      }
      return new Response(null, { status: 404 })
    },
  })
  const url = app.url.origin
  const service = new Service(dir, Bun.secrets, url)
  const second = new Service(dir, Bun.secrets, url)
  const login = async () => {
    const seen: string[] = []
    await service.login((v) => seen.push(JSON.stringify(v)), new AbortController().signal)
    expect(seen.join("")).not.toContain("private-")
  }
  const scope = { folder: join(dir, "one"), sid: "chat" }
  const run = (action: string, data = {}) => service.run({ ...scope, action, ...data })
  try {
    await login()
    const worker = async () => {
      const code = [
        "import {Service} from './integration/service.ts'",
        "const s = new Service(process.argv[1], Bun.secrets, process.argv[2])",
        "await s.run({action:'status'});s.db.close()",
      ].join(";")
      const child = Bun.spawn([process.execPath, "-e", code, dir, url], { stdout: "pipe", stderr: "pipe" })
      expect(await child.exited).toBe(0)
      expect(await new Response(child.stdout).text()).toBe("")
      expect(await new Response(child.stderr).text()).not.toContain("private-")
    }
    await Promise.all([worker(), worker()])
    await Promise.all([run("status"), second.run({ action: "status" })])
    expect(refreshes).toBe(1)
    expect(await run("status")).toMatchObject({ connected: true })
    legacy = false
    mkdirSync(join(scope.folder, "ProjectSettings"), { recursive: true })
    writeFileSync(join(scope.folder, "ProjectSettings", "ProjectVersion.txt"), "m_EditorVersion: 6000.7.0f1\r\n")
    await run("bind", { pid: 71 })
    expect(folders[0]).toMatchObject({ project: 71, state: "ready", unity: "6000.7.0f1", write: false })
    await run("bind", { folder: join(dir, "missing"), pid: 71 })
    expect(folders.length).toBe(2)
    expect(folders.some((x) => x.state === "missing")).toBe(true)
    await run("unbind", { folder: join(dir, "missing") })
    expect(folders.length).toBe(1)
    expect(await run("list", { folder: join(dir, "two") }).catch(problem)).toBe("binding")
    expect(await run("bind", { pid: 72, write: true }).catch(problem)).toBe("permission")
    const [a, b] = await Promise.all([run("list"), second.run({ ...scope, action: "list", sid: "other" })])
    expect(ids.size).toBe(2)
    expect(await run("call", { tool: "search", binding: "old" }).catch(problem)).toBe("changed")
    expect([...ids.keys()].every((id) => /^[0-9a-f-]{36}$/.test(id))).toBe(true)
    expect(JSON.stringify([a, b])).not.toContain("claim")
    expect(JSON.stringify([a, b])).not.toContain("private-")
    await run("call", { tool: "search" })
    expect(ids.size).toBe(2)
    expect(await run("call", { tool: "claim", confirmed: true }).catch(problem)).toBe("permission")
    expect(await run("bind", { pid: 71, write: true }).catch(problem)).toBe("switch")
    await run("closeAll")
    const { binding } = (await run("bind", { pid: 71, write: true })) as { binding: string }
    expect(folders[0].write).toBe(true)
    expect(await run("call", { tool: "claim", binding }).catch(problem)).toBe("confirm")
    await run("call", { tool: "claim", binding, confirmed: true })
    conflict = true
    expect(await run("call", { tool: "claim", binding, confirmed: true }).catch(problem)).toBe("409")
    expect(writes).toBe(2)
    expect(auth.every((t) => t.startsWith("Bearer private-agent"))).toBe(true)
    expect(requests.join("")).not.toContain("cc-vault-")
    revoked = true
    expect(await run("list").catch(problem)).toBe("permission")
    await run("logout")
    expect(logout).toBe(1)
    expect(await run("status")).toEqual({ connected: false })
    expect(readFileSync(join(dir, "connections.sqlite")).includes("private-")).toBe(false)
    await login()
    lost = true
    expect(await run("status").catch(problem)).toBe("reauth")
    await run("status").catch(problem)
    expect(refreshes).toBe(2)
  } finally {
    await run("logout").catch(() => {})
    service.db.close()
    second.db.close()
    app.stop(true)
    rmSync(dir, { recursive: true, force: true })
  }
}, 30000)

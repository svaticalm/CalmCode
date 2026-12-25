// Only directories created by CalmCode for disposable local shell output are eligible.
import { createHash, randomUUID } from "node:crypto"
import { lstat, mkdir, readFile, readdir, rename, rm, rmdir, utimes, writeFile } from "node:fs/promises"
import path from "node:path"

export const retention = 7 * 86400_000
const marker = ".calmcode-temporary"
const active = new Map<string, string>()
const key = (session: string) => createHash("sha256").update(session).digest("hex").slice(0, 24)
const safe = async (dir: string) => {
  const stat = await lstat(dir)
  return stat.isDirectory() && !stat.isSymbolicLink()
}

async function owned(dir: string, id: string) {
  if (!(await safe(dir))) return false
  const file = path.join(dir, marker)
  const stat = await lstat(file)
  return stat.isFile() && stat.nlink === 1 && stat.size === id.length && (await readFile(file, "utf8")) === id
}

export async function prepare(data: string, session: string, command: string) {
  const root = path.join(data, "session-tmp")
  await mkdir(root, { recursive: true, mode: 0o700 })
  if (!(await safe(root))) throw Error("Invalid scratch root")
  const id = key(session)
  const dir = path.join(root, id)
  const file = path.join(dir, marker)
  try {
    await mkdir(dir, { mode: 0o700 })
    await writeFile(file, id, { flag: "wx", mode: 0o600 })
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error
  }
  if (!(await owned(dir, id))) throw Error("Unmanaged scratch directory")
  const now = new Date()
  await utimes(file, now, now)
  active.set(command, dir)
  return dir
}

export function finish(command: string) {
  const dir = active.get(command)
  active.delete(command)
  if (dir) {
    const now = new Date()
    void utimes(dir, now, now).catch(() => {})
  }
}

export async function sweep(data: string, running: string[], now = Date.now()) {
  const root = path.join(data, "session-tmp")
  if (!(await safe(root).catch(() => false))) return
  const busy = new Set(running.map(key))
  const cutoff = now - retention
  for (const entry of await readdir(root)) {
    const expired = /^expired-([a-f0-9]{24})-[a-f0-9-]{36}$/.exec(entry)
    const id = expired?.[1] ?? entry
    if (!/^[0-9a-f]{24}$/.test(id) || busy.has(id)) continue
    const dir = path.join(root, entry)
    try {
      if (!(await owned(dir, id))) continue
      if ((await lstat(dir)).mtimeMs >= cutoff || (await lstat(path.join(dir, marker))).mtimeMs >= cutoff) continue
      if ((await readdir(dir)).includes(".keep") || [...active.values()].includes(dir)) continue
      // Detach first. A resumed session can create a fresh folder while the old one drains.
      const trash = expired ? dir : path.join(root, "expired-" + id + "-" + randomUUID())
      if (!expired) await rename(dir, trash)
      if (!(await owned(trash, id))) continue
      // Keep the ownership marker until all children have gone so locked builds can be retried.
      const children = await readdir(trash)
      if (children.includes(".keep") || (await lstat(path.join(trash, marker))).mtimeMs >= cutoff) continue
      for (const child of children) {
        if (child !== marker) await rm(path.join(trash, child), { recursive: true, maxRetries: 2 })
      }
      await rm(path.join(trash, marker))
      await rmdir(trash)
    } catch {
      // A locked file or an unrecognized directory must not prevent other sessions from working.
    }
  }
}

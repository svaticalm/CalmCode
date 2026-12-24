import { mkdirSync, statSync } from "node:fs"
import { isAbsolute, join } from "node:path"
import { CalmDevError, type Project } from "./sdk"

type Repository = NonNullable<Project["repositories"]>[number]

export function remotes(folder: string) {
  if (!statSync(join(folder, ".git"), { throwIfNoEntry: false }) || !Bun.which("git")) return []
  const result = Bun.spawnSync(
    [
      "git",
      "-C",
      folder,
      "config",
      "--local",
      "--no-includes",
      "--null",
      "--get-regexp",
      "^remote\\..*\\.(url|pushurl)$",
    ],
    { windowsHide: true, timeout: 3000, stderr: "ignore" },
  )
  if (!result.success) return []
  // Only keep GitHub slugs. A remote URL can contain a credential.
  return result.stdout
    .toString()
    .split("\0")
    .flatMap((record) => {
      const parts = /^remote\.(.+)\.(url|pushurl)\n([^\r\n]+)$/.exec(record)
      if (!parts) return []
      const match =
        /^(?:git@github\.com:|ssh:\/\/git@github\.com(?::22)?\/|https:\/\/(?:[^/]*@)?github\.com(?::443)?\/)([\w-]+\/[\w.-]+?)\/?$/i.exec(
          parts[3],
        )
      return match
        ? [{ remote: parts[1], name: match[1].replace(/\.git$/i, "").toLowerCase(), push: parts[2] === "pushurl" }]
        : []
    })
}

export function matchRepositories(local: ReturnType<typeof remotes>, repositories: Repository[], selected?: number) {
  const matches = repositories.filter((r) => local.some((x) => x.name === r.name.toLowerCase()))
  const origin = local.filter((x) => x.remote === "origin")
  const preferred = origin.length ? origin : local.filter((x) => x.remote !== "upstream")
  const names = new Set(preferred.map((x) => x.name))
  const repo = selected
    ? matches.find((r) => r.id === selected)
    : names.size === 1
      ? matches.find((r) => names.has(r.name.toLowerCase()))
      : undefined
  return { matches, repo }
}

export async function cloneRepository(parent: string, repo: Repository) {
  if (!isAbsolute(parent) || !/^[\w-]+\/[\w-][\w.-]*$/.test(repo.name) || !repo.base || repo.base.startsWith("-"))
    throw new CalmDevError(400, "folder")
  if (!Bun.which("git")) throw new CalmDevError(400, "git")
  const folder = join(parent, repo.name.split("/")[1])
  // Reserve a new directory. Never clone over an existing working tree, even an empty one.
  try {
    mkdirSync(folder)
  } catch {
    throw new CalmDevError(409, "destination")
  }
  const proc = Bun.spawn(
    [
      "git",
      "-c",
      "protocol.allow=never",
      "-c",
      "protocol.https.allow=always",
      "clone",
      "--branch",
      repo.base,
      "--",
      `https://github.com/${repo.name}.git`,
      folder,
    ],
    {
      cwd: parent,
      windowsHide: true,
      stdin: "ignore",
      stdout: "ignore",
      stderr: "ignore",
      env: { ...process.env, GIT_TERMINAL_PROMPT: "0" },
      timeout: 540000,
    },
  )
  if ((await proc.exited) !== 0) throw new CalmDevError(403, "clone")
  return folder
}

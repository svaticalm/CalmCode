import { createHash } from "node:crypto"
import { existsSync } from "node:fs"
import { dirname, join, resolve } from "node:path"
import { CalmDevError } from "./sdk"

async function git(folder: string, ...args: string[]) {
  const proc = Bun.spawn(["git", "-C", folder, "--literal-pathspecs", ...args], {
    stdin: "ignore",
    stdout: "pipe",
    stderr: "ignore",
    windowsHide: true,
    timeout: 60000,
    env: { ...process.env, GIT_TERMINAL_PROMPT: "0" },
  })
  const [text, code] = await Promise.all([proc.stdout.text(), proc.exited])
  if (code) throw new CalmDevError(409, "git")
  return text.trimEnd()
}

export async function deliver(
  root: string,
  job: { ref: string; project: number; repo: number; repository: { name: string; prefix: string; base: string } },
  event: string,
  approved?: unknown,
) {
  const branch = job.repository.prefix + job.ref
  if (
    !/^[\w-]+\/[\w-][\w.-]*$/.test(job.repository.name) ||
    !/^[\w-]+-\d+$/.test(job.ref) ||
    branch === job.repository.base
  )
    throw new CalmDevError(409, "remote")
  await git(root, "check-ref-format", "--branch", branch)
  const remote = `https://github.com/${job.repository.name}.git`
  const ref = "refs/heads/" + branch
  const key = createHash("sha256")
    .update(JSON.stringify([resolve(root), job.project, job.repo, branch]))
    .digest("hex")
    .slice(0, 16)
  const dir = join(dirname(root), ".calmcode-worktrees", job.ref + "-" + key)
  const local = "calmdev/" + key
  const head = "refs/heads/" + local
  const tip = "refs/calmdev/" + key
  if (event === "branch") {
    await git(root, "fetch", "--no-tags", "--no-recurse-submodules", remote, `${ref}:${tip}`)
    if (!existsSync(dir)) {
      await git(root, "worktree", "add", "-b", local, "--", dir, tip)
    }
  }
  if (
    !existsSync(join(dir, ".git")) ||
    (await git(dir, "symbolic-ref", "HEAD")) !== head ||
    (await git(dir, "rev-parse", "--path-format=absolute", "--git-common-dir")) !==
      (await git(root, "rev-parse", "--path-format=absolute", "--git-common-dir"))
  )
    throw new CalmDevError(409, "destination")
  await git(dir, "merge-base", "--is-ancestor", tip, "HEAD")
  if (event === "branch" || event === "review") return { folder: dir }
  const files = (await git(dir, "status", "--porcelain=v1", "-z", "--untracked-files=all", "--no-renames"))
    .split("\0")
    .filter(Boolean)
  if (
    files.length > 100 ||
    files.some((x) =>
      /[\r\n]|(?:^|\/)(?:\.env(?:\..*)?|id_rsa|id_ed25519|credentials\.json)$|\.(?:pem|pfx|key)$/i.test(x.slice(3)),
    )
  )
    throw new CalmDevError(409, "permission")
  const commits = await git(dir, "log", "--oneline", tip + "..HEAD")
  const added = files.filter((x) => x.startsWith("?? ")).map((x) => x.slice(3))
  const contents = added.length ? await git(dir, "hash-object", "--", ...added) : ""
  const stamp = createHash("sha256")
    .update(JSON.stringify([await git(dir, "rev-parse", "HEAD"), files, contents, await git(dir, "diff", "--binary", "HEAD")]))
    .digest("hex")
  if (event === "changes") return { files, commits, stamp, folder: dir, branch }
  if (!approved || approved !== stamp) throw new CalmDevError(409, "changed")
  if (files.length) {
    await git(dir, "add", "-A", "--", ...files.map((x) => x.slice(3)))
    await git(dir, "commit", "-m", `feat: ${job.ref} implement task changes`)
  }
  await git(dir, "push", remote, "HEAD:" + ref)
  return { folder: dir }
}

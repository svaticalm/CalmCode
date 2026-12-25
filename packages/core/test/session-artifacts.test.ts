import { expect, test } from "bun:test"
import { access, mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises"
import path from "node:path"
import os from "node:os"
import { finish, prepare, retention, sweep } from "../src/session-artifacts"

test("only expired managed scratch disappears, no traversal or active-session deletion", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "calm-scratch-"))
  try {
    const build = await prepare(root, "../build", "a")
    const live = await prepare(root, "active", "b")
    const daemon = await prepare(root, "daemon", "c")
    const kept = await prepare(root, "keep", "d")
    const unknown = path.join(root, "session-tmp", "a".repeat(24))
    await mkdir(unknown)
    const project = path.join(root, "Project")
    await mkdir(project)
    await writeFile(path.join(project,"save.dat"),"save")
    await symlink(project,path.join(build,"target"),"junction")
    await writeFile(path.join(kept, ".keep"), "")
    for (const id of ["a","c","d"]) finish(id)
    await sweep(root, [])
    await access(build)
    await sweep(root, ["daemon"], Date.now()+retention+60000)
    expect(await access(build).then(()=>false,()=>true)).toBe(true)
    for (const dir of [live,daemon,kept,unknown,path.join(project,"save.dat")]) await access(dir)
    finish("b")
  } finally {
    await rm(root,{recursive:true,force:true})
  }
})

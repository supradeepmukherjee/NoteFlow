import { beforeEach, expect, test, vi } from "vitest"
import * as workspaces from "@/app/api/workspaces/route"
import * as workspace from "@/app/api/workspaces/[id]/route"
import * as sources from "@/app/api/workspaces/[id]/sources/route"
import * as upload from "@/app/api/workspaces/[id]/sources/upload/route"
import * as website from "@/app/api/workspaces/[id]/sources/website/route"
import * as source from "@/app/api/workspaces/[id]/sources/[sourceId]/route"
import * as retry from "@/app/api/workspaces/[id]/sources/[sourceId]/retry/route"
import * as retrieve from "@/app/api/workspaces/[id]/retrieve/route"
import * as chat from "@/app/api/workspaces/[id]/chat/route"
import * as artifacts from "@/app/api/workspaces/[id]/artifacts/route"
import * as artifact from "@/app/api/workspaces/[id]/artifacts/[artifactId]/route"

const mocks = vi.hoisted(() => ({
  session: vi.fn(), owner: vi.fn(), index: vi.fn(), scrape: vi.fn(),
  remove: vi.fn(), search: vi.fn(), reply: vi.fn(), generate: vi.fn(),
  db: {
    workspace: { findMany: vi.fn(), findFirst: vi.fn(), create: vi.fn(), update: vi.fn(), delete: vi.fn() },
    source: {
      count: vi.fn(), create: vi.fn(), findMany: vi.fn(), findFirst: vi.fn(),
      findUnique: vi.fn(), findUniqueOrThrow: vi.fn(), update: vi.fn(), delete: vi.fn(),
    },
    conversation: { upsert: vi.fn() },
    message: { findMany: vi.fn(), create: vi.fn() },
    artifact: { create: vi.fn(), findMany: vi.fn(), findFirst: vi.fn(), delete: vi.fn() },
  },
}))
vi.mock("@/modules/auth/actions", () => ({ getSessionUser: mocks.session }))
vi.mock("@/modules/workspaces/actions", () => ({ getOwnedWorkspace: mocks.owner }))
vi.mock("@/lib/db", () => ({ default: mocks.db }))
vi.mock("@/lib/ai/index-source", () => ({ indexSource: mocks.index }))
vi.mock("@/lib/sources/extract-website", () => ({ extractWebsiteSource: mocks.scrape }))
vi.mock("@/lib/ai/vector-store", () => ({ deleteSourceVectors: mocks.remove, retrieveChunks: mocks.search }))
vi.mock("@/lib/ai/chat-graph", () => ({ runChatGraphStream: mocks.reply }))
vi.mock("@/lib/ai/artifact-graph", () => ({ runArtifactGraphStream: mocks.generate }))
vi.mock("@/lib/ai/artifacts/load-context", () => ({ ArtifactContextError: class extends Error {} }))
vi.mock("pdfjs-dist/legacy/build/pdf.mjs", () => ({}))

const { db } = mocks
const context = { params: Promise.resolve({ id: "w", sourceId: "s", artifactId: "a" }) }
const ready = { id: "s", status: "READY", createdAt: new Date(0) }
const query = { question: " Why? ", sourceIds: ["s", "s"], type: "SUMMARY" }
const record = ({ data }) => ({ id: "s", createdAt: new Date(0), ...data })

beforeEach(() => {
  mocks.session.mockResolvedValue({ id: "u" })
  mocks.owner.mockResolvedValue({ id: "w" })
  db.workspace.findFirst.mockResolvedValue({ id: "w" })
  db.source.count.mockResolvedValue(0)
  db.source.create.mockImplementation(record)
  db.source.findUniqueOrThrow.mockResolvedValue(ready)
  db.source.findMany.mockResolvedValue([ready])
  db.conversation.upsert.mockResolvedValue({ id: "c" })
  db.message.findMany.mockResolvedValue([])
  db.message.create.mockImplementation(record)
  db.artifact.create.mockImplementation(record)
  vi.stubEnv("OPENAI_API_KEY", "test")
})

function call(handler, input = {}) {
  const method = handler.name
  const body = ["GET", "DELETE"].includes(method) ? undefined :
    input instanceof FormData || typeof input === "string" ? input : JSON.stringify(input)
  return handler(new Request("https://example.test", { method, body }), context)
}

for (const [name, route] of Object.entries({ workspaces, workspace, sources, upload, website, source, retry, retrieve, chat, artifacts, artifact })) {
  for (const method of ["GET", "POST", "PATCH", "DELETE"]) {
    const handler = route[method]
    if (!handler) continue
    test(method + " " + name + " requires a session", async () => {
      mocks.session.mockResolvedValue(null)
      expect((await call(handler)).status).toBe(401)
      expect(mocks.owner).not.toHaveBeenCalled()
    })
    if (route !== workspace && route !== workspaces) {
      test(method + " " + name + " denies unowned workspaces", async () => {
        mocks.owner.mockResolvedValue(null)
        expect([401, 404]).toContain((await call(handler, query)).status)
        expect(mocks.owner).toHaveBeenCalledWith("w", "u")
      })
    }
    if (route !== retry && (method === "POST" || method === "PATCH")) {
      test(method + " " + name + " rejects malformed bodies", async () => {
        expect((await call(handler, "{")).status).toBe(400)
      })
    }
  }
}

test("workspace list is scoped to the signed-in user and newest first", async () => {
  db.workspace.findMany.mockResolvedValue([{ id: "w" }])
  expect(await (await workspaces.GET()).json()).toEqual([{ id: "w" }])
  expect(db.workspace.findMany).toHaveBeenCalledWith(expect.objectContaining({
    where: { userId: "u" }, orderBy: { createdAt: "desc" },
  }))
})

for (const [handler, write, status] of [[workspaces.POST, db.workspace.create, 201], [workspace.PATCH, db.workspace.update, 200]]) {
  test(handler.name + " trims titles and ignores supplied ownership", async () => {
    write.mockImplementation(record)
    expect((await call(handler, { title: " Notes ", userId: "other" })).status).toBe(status)
    expect(write.mock.calls[0][0].data).toEqual(status === 201 ? { title: "Notes", userId: "u" } : { title: "Notes" })
  })
  test.each(["  ", "x".repeat(101), null])(handler.name + " rejects invalid title %#", async title => {
    expect((await call(handler, { title })).status).toBe(400)
    expect(write).not.toHaveBeenCalled()
  })
}
for (const handler of [workspace.PATCH, workspace.DELETE]) {
  test(handler.name + " checks ownership before modifying a workspace", async () => {
    db.workspace.findFirst.mockResolvedValue(null)
    expect((await call(handler, { title: "New" })).status).toBe(404)
    expect(db.workspace.findFirst.mock.calls[0][0].where).toEqual({ id: "w", userId: "u" })
    expect(db.workspace.update).not.toHaveBeenCalled()
    expect(db.workspace.delete).not.toHaveBeenCalled()
  })
}
test("deletes an owned workspace", async () => {
  expect((await call(workspace.DELETE)).status).toBe(200)
  expect(db.workspace.delete).toHaveBeenCalledWith({ where: { id: "w" } })
})

test("text source is trimmed, indexed and returned with its final status", async () => {
  db.source.count.mockResolvedValue(4)
  const res = await call(sources.POST, { title: " T ", text: " body " })
  expect(res.status).toBe(201)
  expect(db.source.create.mock.calls[0][0].data).toMatchObject({
    workspaceId: "w", title: "T", extractedText: "body", status: "PROCESSING",
  })
  expect(mocks.index).toHaveBeenCalledWith("s")
  expect(await res.json()).toMatchObject({ status: "READY" })
})
test.each([[5, "body"], [0, "   "]])("rejects invalid source at count %i", async (count, text) => {
  db.source.count.mockResolvedValue(count)
  expect((await call(sources.POST, { title: "T", text })).status).toBe(400)
  expect(db.source.create).not.toHaveBeenCalled()
})
test("failed scrape preserves URL for the user", async () => {
  mocks.scrape.mockRejectedValue(new Error("offline"))
  const url = "https://example.org"
  expect(await (await call(website.POST, { url })).json()).toMatchObject({
    originalUrl: url, status: "FAILED", errorMessage: "offline",
  })
  expect(mocks.index).not.toHaveBeenCalled()
})
test("batch upload skips files beyond capacity", async () => {
  db.source.count.mockResolvedValue(4)
  const form = new FormData()
  for (const name of ["one.txt", "two.txt"]) form.append("files", new File(["hello"], name))
  expect(await (await call(upload.POST, form)).json()).toMatchObject({ skippedCount: 1, sources: [{ status: "READY" }] })
  expect(mocks.index).toHaveBeenCalledTimes(1)
})
test("source deletion removes vectors before deleting the record and returns no content", async () => {
  db.source.findUnique.mockResolvedValue(ready)
  const res = await call(source.DELETE)
  expect(mocks.remove).toHaveBeenCalledWith("w", "s")
  expect(mocks.remove).toHaveBeenCalledBefore(db.source.delete)
  expect(res.status).toBe(204)
  expect(await res.text()).toBe("")
})
test.each([["READY", "body", 400], ["FAILED", "", 400], ["FAILED", "body", 200]])(
  "retry file %s with text %j", async (status, extractedText, expected) => {
    db.source.findFirst.mockResolvedValue({ id: "s", kind: "FILE", status, extractedText })
    expect((await call(retry.POST)).status).toBe(expected)
    expect(mocks.index).toHaveBeenCalledTimes(expected === 200 ? 1 : 0)
  },
)

for (const [name, route] of Object.entries({ retrieve, chat, artifacts })) {
  test.each([{ sourceIds: [] }, { sourceIds: ["missing"] }])(name + " requires available sources %#", async ({ sourceIds }) => {
    db.source.findMany.mockResolvedValue([])
    expect((await call(route.POST, { ...query, sourceIds })).status).toBe(400)
    expect(mocks.search).not.toHaveBeenCalled()
    expect(mocks.generate).not.toHaveBeenCalled()
    expect(db.message.create).not.toHaveBeenCalled()
  })
}
test("retrieval deduplicates selected sources", async () => {
  mocks.search.mockResolvedValue(["match"])
  expect(await (await call(retrieve.POST, query)).json()).toEqual({ chunks: ["match"] })
  expect(mocks.search).toHaveBeenCalledWith({ workspaceId: "w", question: "Why?", sourceIds: ["s"] })
})
test("retrieval failures hide provider details", async () => {
  mocks.search.mockRejectedValue(new Error("private details"))
  const res = await call(retrieve.POST, query)
  expect(res.status).toBe(500)
  expect(await res.text()).not.toContain("private details")
})

async function events(handler) {
  const res = await call(handler, query)
  expect(res.headers.get("content-type")).toContain("text/event-stream")
  return (await res.text()).trim().split("\n\n").map(line => JSON.parse(line.slice(6)))
}
test("chat passes chronological history, streams progress and persists the answer", async () => {
  db.message.findMany.mockResolvedValue([{ content: "new" }, { content: "old" }])
  mocks.reply.mockImplementation(async function* () {
    yield { type: "token", text: "A" }
    return { content: "Answer", citations: [] }
  })
  const stream = await events(chat.POST)
  expect(stream.map(event => event.type)).toEqual(["user", "token", "done"])
  expect(mocks.reply.mock.calls[0][0].recentMessages).toEqual([{ content: "old" }, { content: "new" }])
  expect(db.message.create.mock.calls.map(([{ data }]) => data.content)).toEqual(["Why?", "Answer"])
})
test("chat stream reports failures without storing a fake answer", async () => {
  mocks.reply.mockImplementation(() => { throw new Error("offline") })
  expect((await events(chat.POST)).at(-1)).toEqual({ type: "error", message: "Could not stream a reply" })
  expect(db.message.create).toHaveBeenCalledTimes(1)
})
test.each(["READY", "FAILED"])("artifact stream persists %s result", async status => {
  mocks.generate.mockReturnValue({ next: async () => {
    if (status === "FAILED") throw new Error("offline")
    return { done: true, value: { summary: "Notes" } }
  } })
  expect((await events(artifacts.POST)).at(-1)).toMatchObject({ type: "done", artifact: { status } })
  expect(db.artifact.create.mock.calls[0][0].data).toMatchObject({ status, sourceIds: ["s"], workspaceId: "w" })
})

for (const [name, route, table] of [["sources", sources, db.source], ["artifacts", artifacts, db.artifact]]) {
  test(name + " list only queries the current workspace and serializes dates", async () => {
    table.findMany.mockResolvedValue([ready])
    expect(await (await call(route.GET)).json()).toMatchObject([{ id: "s", createdAt: "1970-01-01T00:00:00.000Z" }])
    expect(table.findMany.mock.calls[0][0].where).toEqual({ workspaceId: "w" })
  })
}

test("chat history reads the workspace conversation in chronological order", async () => {
  expect(await (await call(chat.GET)).json()).toMatchObject({ messages: [] })
  expect(db.conversation.upsert.mock.calls[0][0].where).toEqual({ workspaceId: "w" })
  expect(db.message.findMany.mock.calls[0][0]).toMatchObject({
    where: { conversationId: "c" }, orderBy: { createdAt: "asc" },
  })
})

test("website import indexes extracted text and preserves the canonical URL", async () => {
  const originalUrl = "https://example.org/page"
  mocks.scrape.mockResolvedValue({ originalUrl, title: "Site", extractedText: "body" })
  expect((await call(website.POST, { url: originalUrl })).status).toBe(201)
  expect(db.source.create.mock.calls[0][0].data).toMatchObject({ originalUrl, kind: "WEBSITE", extractedText: "body" })
  expect(mocks.index).toHaveBeenCalledWith("s")
})

test("missing source leaves vectors intact", async () => {
  db.source.findUnique.mockResolvedValue(null)
  expect((await call(source.DELETE)).status).toBe(404)
  expect(mocks.remove).not.toHaveBeenCalled()
  expect(db.source.delete).not.toHaveBeenCalled()
})

for (const handler of [artifact.GET, artifact.DELETE]) {
  test(handler.name + " rejects missing artifacts", async () => {
    db.artifact.findFirst.mockResolvedValue(null)
    expect((await call(handler)).status).toBe(404)
    expect(db.artifact.findFirst.mock.calls[0][0].where).toEqual({ id: "a", workspaceId: "w" })
    expect(db.artifact.delete).not.toHaveBeenCalled()
  })
}

test("reads a saved artifact", async () => {
  db.artifact.findFirst.mockResolvedValue({ ...ready, id: "a", content: { summary: "Text" } })
  expect(await (await call(artifact.GET)).json()).toMatchObject({ id: "a", content: { summary: "Text" } })
})

test("deletes a saved artifact", async () => {
  db.artifact.findFirst.mockResolvedValue({ id: "a" })
  expect(await (await call(artifact.DELETE)).json()).toEqual({ ok: true })
  expect(db.artifact.delete).toHaveBeenCalledWith({ where: { id: "a" } })
})

test("missing AI configuration prevents generation", async () => {
  vi.stubEnv("OPENAI_API_KEY", undefined)
  expect((await call(artifacts.POST, query)).status).toBe(500)
  expect(mocks.generate).not.toHaveBeenCalled()
})

test("oversized uploads are rejected before parsing multipart data", async () => {
  const request = new Request("https://example.test", {
    method: "POST",
    headers: { "Content-Length": String(26 * 1024 * 1024) },
  })
  const parse = vi.spyOn(request, "formData")
  expect((await upload.POST(request, context)).status).toBe(413)
  expect(parse).not.toHaveBeenCalled()
})

import { expect, test, vi } from "vitest"
import dns from "node:dns/promises"
import { assertPublicHttpsUrl } from "@/lib/sources/url-validation"
import { extractFileSource } from "@/lib/sources/extract-file"
import { MAX_UPLOAD_BYTES } from "@/lib/limit"
import { validateQuiz } from "@/lib/ai/artifacts/validate-quiz"
import { resolveArtifactSourceId } from "@/modules/workspaces/components/artifacts/studio"

vi.mock("node:dns/promises", () => ({ default: { lookup: vi.fn() } }))
vi.mock("pdfjs-dist/legacy/build/pdf.mjs", () => ({
  getDocument: () => ({ promise: Promise.resolve({
    numPages: 2,
    getPage: async page => ({ getTextContent: async () => ({ items: [{ str: "Part   " }, { str: String(page) }] }) }),
  }) }),
}))
vi.mock("mammoth", () => ({ default: { extractRawText: async () => ({ value: " Notes " }) } }))

test.each(["TXT", "md", "Markdown"])("normalizes UTF-8 .%s files", async ext => {
  expect(await extractFileSource(new File(["  café\0 "], "a.b." + ext))).toEqual({ title: "a.b", extractedText: "café" })
})
test("retains PDF page boundaries", async () => {
  expect((await extractFileSource(new File([], "a.pdf"))).extractedText)
    .toBe("--- Page 1 ---\nPart 1\n\n--- Page 2 ---\nPart 2")
})
test("trims DOCX output", async () => {
  expect(await extractFileSource(new File([], "a.docx"))).toEqual({ title: "a", extractedText: "Notes" })
})
test.each([
  ["a.txt", " \0 ", "No selectable text"],
  ["a.txt.exe", "text", "Unsupported file type"],
  ["a.md", new Uint8Array(MAX_UPLOAD_BYTES + 1), "File exceeds"],
])("rejects invalid %s", async (name, data, error) => {
  await expect(extractFileSource(new File([data], name))).rejects.toThrow(error)
})
test("accepts the exact file size limit", async () => {
  const bytes = new Uint8Array(MAX_UPLOAD_BYTES).fill(65)
  expect((await extractFileSource(new File([bytes], "a.txt"))).extractedText).toHaveLength(MAX_UPLOAD_BYTES)
})

test.each([
  ["bad", "Invalid URL"], ["http://example.org", "HTTPS"],
  ["https://localhost", "Localhost"], ["https://a.localhost", "Localhost"],
  ["https://127.0.0.1", "Private network"], ["https://192.168.1.1", "Private network"],
])("rejects %s before DNS lookup", async (url, message) => {
  await expect(assertPublicHttpsUrl(url)).rejects.toThrow(message)
  expect(dns.lookup).not.toHaveBeenCalled()
})
test.each(["10.0.0.1", "::1", "fc00::1", "169.254.1.2", "100.64.1.2"])("rejects mixed DNS results including %s", async address => {
  dns.lookup.mockResolvedValue([{ address: "8.8.8.8" }, { address }])
  await expect(assertPublicHttpsUrl("https://example.org")).rejects.toThrow("Private network")
})
test("rejects empty DNS results", async () => {
  dns.lookup.mockResolvedValue([])
  await expect(assertPublicHttpsUrl("https://example.org")).rejects.toThrow("Could not resolve")
})
test("preserves the path of a public HTTPS URL", async () => {
  dns.lookup.mockResolvedValue([{ address: "8.8.8.8" }])
  expect((await assertPublicHttpsUrl(" https://EXAMPLE.org/path ")).href).toBe("https://example.org/path")
})

const questions = Array.from({ length: 5 }, (_, i) => ({
  question: "Question " + i, options: ["a", "b", "c", "d"], answerIndex: i % 4,
}))
test("accepts five complete questions", () => {
  expect(validateQuiz({ questions })).toEqual({ valid: true, feedback: "" })
})
test.each([
  [{ question: " " }, "text"], [{ options: ["a"] }, "exactly 4"],
  [{ options: ["a", "b", " ", "d"] }, "option 3"],
  [{ answerIndex: -1 }, "answerIndex"], [{ answerIndex: 4 }, "answerIndex"],
  [{ answerIndex: 1.5 }, "answerIndex"],
])("identifies malformed question %#", (change, reason) => {
  const result = validateQuiz({ questions: [...questions.slice(0, 4), { ...questions[4], ...change }] })
  expect(result.valid).toBe(false)
  expect(result.feedback).toContain("Question 5 " + (reason === "exactly 4" ? "must have " : "") + reason)
})
test.each([4, 6])("rejects a quiz with %i questions", count => {
  expect(validateQuiz({ questions: [...questions, questions[0]].slice(0, count) }).valid).toBe(false)
})
test.each([["S1", "a"], ["S2", "b"], ["S0", null], ["S3", null], ["1", null], ["S1x", null]])(
  "resolves source reference %s", (ref, expected) => {
    expect(resolveArtifactSourceId(["a", "b"], ref)).toBe(expected)
  },
)

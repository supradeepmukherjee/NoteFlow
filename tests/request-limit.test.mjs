import { expect, it } from "vitest"
import { checkRequestLimit } from "@/lib/request-limit"

it("limits bursts independently by user and operation and resets after a minute", () => {
  for (let i = 0; i < 30; i++) expect(checkRequestLimit("a", "chat", 100)).toBeUndefined()
  const limited = checkRequestLimit("a", "chat", 1100)
  expect(limited.status).toBe(429)
  expect(limited.headers.get("retry-after")).toBe("59")
  expect(checkRequestLimit("b", "chat", 1100)).toBeUndefined()
  expect(checkRequestLimit("a", "sources", 1100)).toBeUndefined()
  expect(checkRequestLimit("a", "chat", 60100)).toBeUndefined()
})

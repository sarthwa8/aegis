import { describe, expect, it } from "vitest";
import { InputQueue, userMessage } from "../src/session/inputQueue.js";

describe("InputQueue", () => {
  it("delivers a message buffered before iteration begins", async () => {
    const q = new InputQueue();
    q.pushText("hello");
    const it = q[Symbol.asyncIterator]();
    const r = await it.next();
    expect(r.done).toBe(false);
    expect((r.value.message as { content: string }).content).toBe("hello");
  });

  it("awaits a message pushed after next() is called", async () => {
    const q = new InputQueue();
    const it = q[Symbol.asyncIterator]();
    const pending = it.next();
    q.pushText("later");
    const r = await pending;
    expect(r.done).toBe(false);
    expect((r.value.message as { content: string }).content).toBe("later");
  });

  it("preserves FIFO order across buffered pushes", async () => {
    const q = new InputQueue();
    q.pushText("a");
    q.pushText("b");
    const it = q[Symbol.asyncIterator]();
    expect((await it.next()).value.message).toMatchObject({ content: "a" });
    expect((await it.next()).value.message).toMatchObject({ content: "b" });
  });

  it("ends the stream and resolves a pending waiter as done", async () => {
    const q = new InputQueue();
    const it = q[Symbol.asyncIterator]();
    const pending = it.next();
    q.end();
    const r = await pending;
    expect(r.done).toBe(true);
  });

  it("ignores pushes after end()", async () => {
    const q = new InputQueue();
    q.end();
    q.pushText("ignored");
    const it = q[Symbol.asyncIterator]();
    expect((await it.next()).done).toBe(true);
  });

  it("userMessage builds a well-formed SDKUserMessage", () => {
    const m = userMessage("hi");
    expect(m.type).toBe("user");
    expect(m.parent_tool_use_id).toBeNull();
    expect(m.message).toEqual({ role: "user", content: "hi" });
  });
});

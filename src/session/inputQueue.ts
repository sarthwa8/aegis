// A push-based AsyncIterable<SDKUserMessage>. The REPL pushes user turns (and
// injected budget notices) into it; the SDK's query() consumes it as its prompt
// stream, keeping one long-lived query alive for the whole session.

import type { SDKUserMessage } from "@anthropic-ai/claude-agent-sdk";

export function userMessage(text: string, uuid?: string): SDKUserMessage {
  const msg: SDKUserMessage = {
    type: "user",
    message: { role: "user", content: text },
    parent_tool_use_id: null,
  };
  if (uuid) (msg as { uuid?: string }).uuid = uuid;
  return msg;
}

export class InputQueue implements AsyncIterable<SDKUserMessage> {
  private buffer: SDKUserMessage[] = [];
  private waiter: ((v: IteratorResult<SDKUserMessage>) => void) | null = null;
  private closed = false;

  push(msg: SDKUserMessage): void {
    if (this.closed) return;
    if (this.waiter) {
      const resolve = this.waiter;
      this.waiter = null;
      resolve({ value: msg, done: false });
    } else {
      this.buffer.push(msg);
    }
  }

  pushText(text: string, uuid?: string): void {
    this.push(userMessage(text, uuid));
  }

  /** Remove and return a buffered message without waiting, if one is queued. */
  takeBuffered(): SDKUserMessage | undefined {
    return this.buffer.shift();
  }

  /** End the stream; the consuming query() will finish its current turn and stop. */
  end(): void {
    this.closed = true;
    if (this.waiter) {
      const resolve = this.waiter;
      this.waiter = null;
      resolve({ value: undefined as never, done: true });
    }
  }

  [Symbol.asyncIterator](): AsyncIterator<SDKUserMessage> {
    return {
      next: (): Promise<IteratorResult<SDKUserMessage>> => {
        if (this.buffer.length > 0) {
          return Promise.resolve({ value: this.buffer.shift()!, done: false });
        }
        if (this.closed) {
          return Promise.resolve({ value: undefined as never, done: true });
        }
        return new Promise((resolve) => {
          this.waiter = resolve;
        });
      },
    };
  }
}

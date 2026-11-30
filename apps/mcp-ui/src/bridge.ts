// Talks to the host (Claude) from inside the MCP App iframe.
//
// Uses the MCP Apps client SDK, @modelcontextprotocol/ext-apps. Its API was not
// verifiable when this was scaffolded, so everything SDK-specific lives in this
// one file: check it against the package README after `npm install` and adjust here.

import { App } from '@modelcontextprotocol/ext-apps';

type ToolResult = { structuredContent?: unknown; content?: { type: string; text?: string }[]; isError?: boolean };

const app = new App({ name: 'madplan-ui', version: '0.1.0' });

const payloadOf = (r: ToolResult): unknown => {
  if (r.structuredContent !== undefined) return r.structuredContent;
  const text = r.content?.find((c) => c.type === 'text')?.text;
  try {
    return text ? JSON.parse(text) : undefined;
  } catch {
    return text;
  }
};

/** Resolves with the result of the tool call that opened this UI, and calls back on later ones. */
export function onToolResult<T>(handler: (data: T) => void): void {
  app.ontoolresult = (result: ToolResult) => {
    if (!result.isError) handler(payloadOf(result) as T);
  };
}

export async function connect(): Promise<void> {
  await app.connect();
}

export async function callTool<T>(name: string, args: Record<string, unknown>): Promise<T> {
  const result = (await app.callServerTool({ name, arguments: args })) as ToolResult;
  if (result.isError) {
    const text = result.content?.find((c) => c.type === 'text')?.text ?? 'Tool call failed';
    throw new Error(text);
  }
  return payloadOf(result) as T;
}

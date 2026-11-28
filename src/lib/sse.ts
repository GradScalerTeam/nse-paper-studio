/** Reads a text/event-stream response and calls onEvent for each event. */
export async function readSse(
  res: Response,
  onEvent: (event: string, payload: Record<string, unknown>) => void
) {
  if (!res.body) throw new Error("Empty response from bridge");
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  const handle = (block: string) => {
    let event = "message";
    let data = "";
    for (const line of block.split("\n")) {
      if (line.startsWith("event:")) event = line.slice(6).trim();
      else if (line.startsWith("data:")) data += line.slice(5).trim();
    }
    if (!data) return;
    try {
      onEvent(event, JSON.parse(data));
    } catch {
      /* ignore malformed events */
    }
  };

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const blocks = buffer.split("\n\n");
    buffer = blocks.pop() || "";
    blocks.forEach(handle);
  }
  if (buffer.trim()) handle(buffer);
}

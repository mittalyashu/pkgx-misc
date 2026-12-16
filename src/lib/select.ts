export interface SelectOption<T> {
  label: string;
  value: T;
}

export interface MultiSelectOptions {
  message?: string;
}

const FOOTER = "(↑/↓ move, space toggle, a all, enter confirm, q cancel)";

/**
 * Show an interactive checkbox list on the terminal. Returns the selected
 * values in their original order, or `undefined` if the user cancels.
 */
export async function multiSelect<T>(
  options: readonly SelectOption<T>[],
  config: MultiSelectOptions = {},
): Promise<T[] | undefined> {
  if (options.length === 0) return [];
  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    throw new Error("interactive mode requires a TTY");
  }

  const input = process.stdin;
  const output = process.stdout;
  const wasRaw = Boolean(input.isRaw);
  const selected = new Set<number>();
  let cursor = 0;
  let offset = 0;
  let renderedLines = 0;

  return await new Promise<T[] | undefined>((resolve) => {
    let finished = false;

    const clear = () => {
      if (renderedLines > 0) {
        output.write(`\x1b[${renderedLines}A\r\x1b[J`);
        renderedLines = 0;
      }
    };

    const cleanup = () => {
      input.off("data", onData);
      input.off("end", onEnd);
      output.off("resize", render);
      clear();
      output.write("\x1b[?25h");
      input.setRawMode(wasRaw);
      input.pause();
    };

    const finish = (result: T[] | undefined) => {
      if (finished) return;
      finished = true;
      cleanup();
      resolve(result);
    };

    const onEnd = () => finish(undefined);

    const render = () => {
      const columns = output.columns || 80;
      const rows = output.rows || 24;
      const message = config.message ?? "Select packages:";
      const maxVisible = Math.max(1, Math.min(options.length, rows - 2));

      if (cursor < offset) offset = cursor;
      if (cursor >= offset + maxVisible) offset = cursor - maxVisible + 1;
      if (offset > options.length - maxVisible) {
        offset = Math.max(0, options.length - maxVisible);
      }

      const lines = [message];
      const end = Math.min(options.length, offset + maxVisible);
      for (let i = offset; i < end; i++) {
        const active = i === cursor;
        const checkbox = selected.has(i) ? "[x]" : "[ ]";
        lines.push(`${active ? ">" : " "} ${checkbox} ${options[i].label}`);
      }
      lines.push(FOOTER);

      const rendered = lines.map((line) => truncate(line, columns));
      clear();
      output.write(rendered.join("\n") + "\n");
      renderedLines = rendered.length;
    };

    const onData = (chunk: Buffer | string) => {
      const pageSize = Math.max(1, (output.rows || 24) - 2);

      for (const key of parseKeys(chunk)) {
        if (key === "up" || key === "k") {
          cursor = Math.max(0, cursor - 1);
        } else if (key === "down" || key === "j") {
          cursor = Math.min(options.length - 1, cursor + 1);
        } else if (key === "pageup") {
          cursor = Math.max(0, cursor - pageSize);
        } else if (key === "pagedown") {
          cursor = Math.min(options.length - 1, cursor + pageSize);
        } else if (key === "home") {
          cursor = 0;
        } else if (key === "end") {
          cursor = options.length - 1;
        } else if (key === "space") {
          if (selected.has(cursor)) selected.delete(cursor);
          else selected.add(cursor);
        } else if (key === "a") {
          if (selected.size === options.length) {
            selected.clear();
          } else {
            for (let i = 0; i < options.length; i++) selected.add(i);
          }
        } else if (key === "enter") {
          const values = options
            .filter((_, index) => selected.has(index))
            .map((option) => option.value);
          finish(values);
          return;
        } else if (key === "escape" || key === "q" || key === "cancel") {
          finish(undefined);
          return;
        }
      }

      render();
    };

    output.write("\x1b[?25l");
    input.setRawMode(true);
    input.resume();
    input.on("data", onData);
    input.on("end", onEnd);
    output.on("resize", render);
    render();
  });
}

function parseKeys(data: Buffer | string): string[] {
  const text = typeof data === "string" ? data : data.toString("utf8");
  const keys: string[] = [];

  for (let i = 0; i < text.length; ) {
    const char = text[i];

    if (char === "\x03") {
      keys.push("cancel");
      i++;
      continue;
    }

    if (char === "\x1b") {
      const rest = text.slice(i);
      if (rest.startsWith("\x1b[A") || rest.startsWith("\x1bOA")) {
        keys.push("up");
        i += 3;
      } else if (rest.startsWith("\x1b[B") || rest.startsWith("\x1bOB")) {
        keys.push("down");
        i += 3;
      } else if (rest.startsWith("\x1b[5~")) {
        keys.push("pageup");
        i += 4;
      } else if (rest.startsWith("\x1b[6~")) {
        keys.push("pagedown");
        i += 4;
      } else if (
        rest.startsWith("\x1b[H") ||
        rest.startsWith("\x1bOH") ||
        rest.startsWith("\x1b[1~")
      ) {
        keys.push("home");
        i += 3;
      } else if (
        rest.startsWith("\x1b[F") ||
        rest.startsWith("\x1bOF") ||
        rest.startsWith("\x1b[4~")
      ) {
        keys.push("end");
        i += 3;
      } else {
        keys.push("escape");
        i += 1;
      }
      continue;
    }

    if (char === "\r" || char === "\n") {
      keys.push("enter");
      i++;
    } else if (char === " ") {
      keys.push("space");
      i++;
    } else {
      keys.push(char);
      i++;
    }
  }

  return keys;
}

function truncate(line: string, width: number): string {
  if (width <= 0) return "";
  if (line.length <= width) return line;
  return line.slice(0, Math.max(0, width - 1)) + "…";
}

export type ParsedAssistantContent = {
  thinking: string;
  answer: string;
  isThinking: boolean;
  lastThinkingLine: string;
};

const OPEN_TAG = "<think>";
const CLOSE_TAG = "</think>";

/**
 * Strip an incomplete trailing prefix of `tag` so raw partial tags like
 * "<th" or "</thi" don't flash in the UI while streaming.
 */
function stripTrailingPartialTag(text: string, tag: string): string {
  const maxCheck = Math.min(text.length, tag.length - 1);
  for (let len = maxCheck; len > 0; len--) {
    if (text.endsWith(tag.slice(0, len))) {
      return text.slice(0, -len);
    }
  }
  return text;
}

function getLastNonEmptyLine(text: string): string {
  const lines = text.split("\n");
  for (let i = lines.length - 1; i >= 0; i--) {
    const trimmed = lines[i].trim();
    if (trimmed) return trimmed;
  }
  return "";
}

/**
 * Splits Qwen3-style `<think>...</think>` output into thinking trace and final answer.
 * Safe to call on every streamed token.
 */
export function parseThinking(
  raw: string,
  streaming = false
): ParsedAssistantContent {
  const openIdx = raw.indexOf(OPEN_TAG);

  if (openIdx === -1) {
    const clean = streaming ? stripTrailingPartialTag(raw, OPEN_TAG) : raw;
    return {
      thinking: "",
      answer: clean.trimStart(),
      isThinking: false,
      lastThinkingLine: "",
    };
  }

  const afterOpen = raw.slice(openIdx + OPEN_TAG.length);
  const closeIdx = afterOpen.indexOf(CLOSE_TAG);

  if (closeIdx === -1) {
    const thinking = (
      streaming ? stripTrailingPartialTag(afterOpen, CLOSE_TAG) : afterOpen
    ).trim();
    return {
      thinking,
      answer: "",
      isThinking: streaming,
      lastThinkingLine: getLastNonEmptyLine(thinking),
    };
  }

  const thinking = afterOpen.slice(0, closeIdx).trim();
  const answer = afterOpen.slice(closeIdx + CLOSE_TAG.length).trimStart();

  return {
    thinking,
    answer,
    isThinking: false,
    lastThinkingLine: getLastNonEmptyLine(thinking),
  };
}

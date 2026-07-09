import React from "react";
import { Box, Text } from "ink";
import type { PermissionRequest } from "../session/events.js";

export const PERMISSION_CHOICES = [
  { key: "allow-once", label: "Allow once" },
  { key: "allow-always", label: "Always allow (this project)" },
  { key: "deny", label: "Deny" },
] as const;

export interface PermissionPromptProps {
  request: PermissionRequest;
  selected: number;
}

export function PermissionPrompt(props: PermissionPromptProps): React.ReactElement {
  const { request, selected } = props;
  const title = request.title ?? `${request.toolName} wants to run`;
  const detail = summarize(request.input);

  return (
    <Box flexDirection="column" borderStyle="round" borderColor="yellow" paddingX={1}>
      <Text color="yellow" bold>
        Permission needed
      </Text>
      <Text>{title}</Text>
      {detail && <Text dimColor>{detail}</Text>}
      <Box flexDirection="column" marginTop={1}>
        {PERMISSION_CHOICES.map((choice, i) => (
          <Text key={choice.key} color={i === selected ? "cyan" : undefined}>
            {i === selected ? "❯ " : "  "}
            {choice.label}
          </Text>
        ))}
      </Box>
      <Text dimColor>↑↓ select · Enter confirm · Esc deny</Text>
    </Box>
  );
}

function summarize(input: Record<string, unknown>): string {
  if (typeof input.command === "string") return `$ ${input.command}`;
  if (typeof input.file_path === "string") return String(input.file_path);
  const keys = Object.keys(input);
  if (keys.length === 0) return "";
  return keys.map((k) => `${k}: ${truncate(String(input[k]))}`).join("  ");
}

function truncate(s: string, n = 60): string {
  return s.length > n ? s.slice(0, n) + "…" : s;
}

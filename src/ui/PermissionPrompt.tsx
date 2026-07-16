import React from "react";
import { Box, Text } from "ink";
import type { PermissionRequest } from "../session/events.js";
import { riskFlags, overallSeverity } from "../session/risk.js";
import { toolDiff, type DiffLine } from "./diff.js";

export const PERMISSION_CHOICES = [
  { key: "allow-once", label: "Allow once" },
  { key: "allow-always", label: "Always allow (this project)" },
  { key: "deny", label: "Deny" },
] as const;

export interface PermissionPromptProps {
  request: PermissionRequest;
  selected: number;
  cwd: string;
}

const MAX_DIFF_LINES = 24;

export function PermissionPrompt(props: PermissionPromptProps): React.ReactElement {
  const { request, selected, cwd } = props;
  const title = request.title ?? `${request.toolName} wants to run`;
  const detail = summarize(request.input);

  const flags = riskFlags(request.toolName, request.input, { cwd });
  const severity = overallSeverity(flags);
  const diff = toolDiff(request.toolName, request.input, MAX_DIFF_LINES);

  const borderColor = severity === "high" ? "red" : "yellow";

  return (
    <Box flexDirection="column" borderStyle="round" borderColor={borderColor} paddingX={1}>
      <Text color={borderColor} bold>
        {severity === "high" ? "Permission needed — high risk" : "Permission needed"}
      </Text>
      <Text>{title}</Text>
      {detail && <Text dimColor>{detail}</Text>}
      {request.blockedPath && <Text dimColor>path: {request.blockedPath}</Text>}

      {flags.length > 0 && (
        <Box flexDirection="column" marginTop={1}>
          {flags.map((f, i) => (
            <Text key={i} color={f.severity === "high" ? "red" : "yellow"}>
              ⚠ {f.message}
            </Text>
          ))}
        </Box>
      )}

      {diff && diff.lines.length > 0 && (
        <Box flexDirection="column" marginTop={1}>
          {diff.file && <Text dimColor>{diff.file}</Text>}
          {diff.lines.map((line, i) => (
            <DiffLineView key={i} line={line} />
          ))}
          {diff.truncated && <Text dimColor>  … (truncated)</Text>}
        </Box>
      )}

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

function DiffLineView({ line }: { line: DiffLine }): React.ReactElement {
  const color = line.sign === "+" ? "green" : line.sign === "-" ? "red" : undefined;
  const dim = line.sign === " ";
  return (
    <Text color={color} dimColor={dim}>
      {line.sign} {line.text}
    </Text>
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

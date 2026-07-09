import React from "react";
import { Box, Text } from "ink";
import type { QuestionSpec } from "../session/events.js";

export interface QuestionPromptProps {
  questions: QuestionSpec[];
  questionIndex: number;
  optionIndex: number;
  /** Selected option indices per question (for multiSelect display). */
  selections: Set<number>;
}

export function QuestionPrompt(props: QuestionPromptProps): React.ReactElement {
  const { questions, questionIndex, optionIndex, selections } = props;
  const q = questions[questionIndex];
  if (!q) return <Text />;

  return (
    <Box flexDirection="column" borderStyle="round" borderColor="cyan" paddingX={1}>
      <Text color="cyan" bold>
        {q.header} ({questionIndex + 1}/{questions.length})
      </Text>
      <Text>{q.question}</Text>
      <Box flexDirection="column" marginTop={1}>
        {q.options.map((opt, i) => {
          const active = i === optionIndex;
          const chosen = q.multiSelect && selections.has(i);
          return (
            <Text key={opt.label} color={active ? "cyan" : undefined}>
              {active ? "❯ " : "  "}
              {q.multiSelect ? (chosen ? "[x] " : "[ ] ") : ""}
              {opt.label}
              <Text dimColor> — {opt.description}</Text>
            </Text>
          );
        })}
      </Box>
      <Text dimColor>
        ↑↓ select · {q.multiSelect ? "Space toggle · Enter next" : "Enter choose"}
      </Text>
    </Box>
  );
}

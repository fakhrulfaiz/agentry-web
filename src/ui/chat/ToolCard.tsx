"use client";

import { listOf, todoCount } from '@/chat/todos'
import { ChatToolCalls } from "@astryxdesign/core/Chat";
import { CodeBlock } from "@astryxdesign/core/CodeBlock";
import { Text } from "@astryxdesign/core/Text";
import { HStack } from "@astryxdesign/core/HStack";
import { Spinner } from "@astryxdesign/core/Spinner";
import { VStack } from "@astryxdesign/core/VStack";
import { useEffect, useState } from "react";
import type { MessageView } from "@/chat/reducer";
import { ConnectCard, ConnectSettingsLink } from "./ConnectCard";
import { ToolImages } from "./ToolImages";
import { notConnectedApp } from "@/chat/not-connected";
import { browserToolTitle, pageOf, recordingCard, shortUrl } from "@/chat/browser-tools";
import { screenToolTitle, shownToolName } from "@/chat/screen-tools";
import { familyToolTitle } from "@/chat/family-tools";
import { computerToolTitle } from "@/chat/computer-tools";
import { Button } from "@astryxdesign/core/Button";
import { FilmIcon } from "@heroicons/react/24/outline";
import { usePreviewPanel } from "@/preview/store";
import "./shimmer.css";

type ToolView = Extract<MessageView, { kind: "tool" }>;

const SUMMARY_MAX = 60;
/** Longest output shown in the card; a fetched page can be far longer. */
export const OUTPUT_MAX = 20_000;

/** Pretty JSON for objects; strings that hold JSON are parsed first. */
export function formatValue(value: unknown): string {
  if (typeof value === "string") {
    try {
      return JSON.stringify(JSON.parse(value), null, 2);
    } catch {
      return value;
    }
  }
  return JSON.stringify(value, null, 2) ?? String(value);
}

/** A one-line hint of the arguments: the first string value, else the first list of strings, else compact JSON; cut to 60 characters. */
export function summarizeArgs(args: unknown): string {
  // A to-do list in words: what is being done, else how many are done.
  const todos = listOf(args)
  if (todos.length > 0) return todos.find((todo) => todo.status === 'in_progress')?.content ?? todoCount(todos) ?? ''
  let source: unknown = args;
  if (typeof args === "string") {
    try {
      source = JSON.parse(args);
    } catch {
      source = args;
    }
  }
  let text: string;
  if (source && typeof source === "object" && !Array.isArray(source)) {
    const values = Object.values(source as Record<string, unknown>);
    const first = values.find((v) => typeof v === "string");
    const list = values.find(
      (v): v is string[] =>
        Array.isArray(v) &&
        v.length > 0 &&
        v.every((x) => typeof x === "string"),
    );
    text =
      typeof first === "string"
        ? first
        : list
          ? list.join(", ")
          : JSON.stringify(source);
  } else {
    text = typeof source === "string" ? source : (JSON.stringify(source) ?? "");
  }
  text = text.replace(/\s+/g, " ").trim();
  // A call with no arguments has nothing worth showing next to its name.
  if (text === "{}" || text === "[]" || text === "null") return "";
  return text.length > SUMMARY_MAX
    ? `${text.slice(0, SUMMARY_MAX - 1)}…`
    : text;
}

/** "1m 02s" / "7s" for an elapsed duration in whole seconds. */
export function formatElapsed(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return m > 0 ? `${m}m ${String(s).padStart(2, "0")}s` : `${s}s`;
}

/** The expanded output of a call that has no result yet: a spinner and a timer counting from when the row appeared. */
function RunningOutput() {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const start = Date.now();
    const id = setInterval(
      () => setSeconds(Math.floor((Date.now() - start) / 1000)),
      1000,
    );
    return () => clearInterval(id);
  }, []);
  return (
    <HStack gap={2} vAlign="center">
      <Spinner size="sm" shade="subtle" aria-hidden="true" />
      <Text type="supporting">Running… {formatElapsed(seconds)}</Text>
    </HStack>
  );
}

const STATUS = {
  running: "running",
  done: "complete",
  failed: "error",
} as const;

/** A tool call: name, short argument summary and status; expands to the full input and output. */
export function ToolCard({ view, anchor }: { view: ToolView; /** `data-item-id` when this card is not its own row (a run of calls). */ anchor?: string }) {
  const full = view.output === undefined ? null : formatValue(view.output);
  const output =
    full !== null && full.length > OUTPUT_MAX
      ? `${full.slice(0, OUTPUT_MAX)}\n… (${full.length - OUTPUT_MAX} more characters)`
      : full;
  // Browser calls read as actions ("Opened example.com"), with the page they left the browser on.
  const recording = recordingCard(view);
  const screenTitle = screenToolTitle(view.name, view.args) ?? computerToolTitle(view.name, view.output, view.args) ?? familyToolTitle(view.name, view.args);
  const browserTitle = browserToolTitle(view.name, view.args) ?? screenTitle ?? recording?.title ?? null;
  const page = browserTitle === null || recording !== null || screenTitle !== null ? null : pageOf(view);
  const { actions } = usePreviewPanel();
  return (
    <div data-shimmer={view.status === "running" ? "row" : undefined} data-item-id={anchor}>
      <ChatToolCalls
        calls={[
          {
            key: view.id,
            name: browserTitle ?? shownToolName(view.name),
            status: STATUS[view.status],
            target:
              browserTitle === null
                ? summarizeArgs(view.args) || undefined
                : recording !== null
                  ? undefined
                : page && !browserTitle.startsWith("Opened")
                  ? shortUrl(page.url)
                  : undefined,
            ...(view.status === "failed" && output
              ? { errorMessage: output.slice(0, 200) }
              : {}),
            resultDetail: (
              <VStack gap={2}>
                {view.autoAllowed !== undefined && (
                  <Text type="supporting" size="sm" color="secondary">
                    {view.autoAllowed === "always_allow" ? "Always allowed: ran without asking." : "Ran without asking: allowed by this chat's approval level."}
                  </Text>
                )}
                <Text type="label">Input</Text>
                <CodeBlock
                  code={formatValue(view.args)}
                  language="json"
                  width="100%"
                  maxHeight={320}
                  isWrapped
                />
                <Text type="label">Output</Text>
                {output === null ? (
                  view.status === "running" ? (
                    <RunningOutput />
                  ) : (
                    <Text type="supporting">No output</Text>
                  )
                ) : (
                  <CodeBlock
                    code={output}
                    language="plaintext"
                    width="100%"
                    maxHeight={320}
                    isWrapped
                  />
                )}
                {view.images && view.images.length > 0 && (
                  <ToolImages images={view.images} />
                )}
              </VStack>
            ),
          },
        ]}
      />
      {recording?.file !== undefined && (
        <HStack gap={2} vAlign="center" paddingBlock={1}>
          <Button
            label={`Open ${recording.file.split("/").pop() ?? recording.file}`}
            variant="secondary"
            size="sm"
            icon={<FilmIcon width={16} height={16} aria-hidden />}
            onClick={() => actions.openFile(recording.file!)}
          />
        </HStack>
      )}
      {view.connect ? (
        <ConnectCard request={view.connect} />
      ) : (
        (() => {
          const app = notConnectedApp(view.name, view.args, full ?? undefined, view.status === "failed");
          return app ? <ConnectSettingsLink toolkit={app} /> : null;
        })()
      )}
    </div>
  );
}

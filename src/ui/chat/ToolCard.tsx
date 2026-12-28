"use client";

import { listOf, todoCount } from '@/chat/todos'
import { CodeBlock } from "@astryxdesign/core/CodeBlock";
import { Text } from "@astryxdesign/core/Text";
import { HStack } from "@astryxdesign/core/HStack";
import { Spinner } from "@astryxdesign/core/Spinner";
import { VStack } from "@astryxdesign/core/VStack";
import { Icon } from "@astryxdesign/core/Icon";
import { colorVars, radiusVars } from "@astryxdesign/core/theme/tokens.stylex";
import * as stylex from "@stylexjs/stylex";
import { useEffect, useId, useState, type ReactNode } from "react";
import { toolWords } from "@/chat/tool-words";
import type { MessageView } from "@/chat/reducer";
import { ConnectCard, ConnectSettingsLink } from "./ConnectCard";
import { ToolImages } from "./ToolImages";
import { notConnectedApp } from "@/chat/not-connected";
import { browserToolTitle, pageOf, recordingCard, shortUrl } from "@/chat/browser-tools";
import { screenToolTitle, shownToolName } from "@/chat/screen-tools";
import { familyToolTitle } from "@/chat/family-tools";
import { computerToolTitle } from "@/chat/computer-tools";
import { Button } from "@astryxdesign/core/Button";
import { ChevronRightIcon, FilmIcon } from "@heroicons/react/24/outline";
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

/** What a call did, in words: the agent's own description of a command, else made from its name and arguments. */
export function stepTitle(view: ToolView): { text: string; detail?: string } {
  const recording = recordingCard(view)
  const screen = screenToolTitle(view.name, view.args) ?? computerToolTitle(view.name, view.output, view.args) ?? familyToolTitle(view.name, view.args)
  const browser = browserToolTitle(view.name, view.args)
  if (browser !== null || screen !== null || recording !== null) {
    const text = browser ?? screen ?? recording!.title
    const page = screen !== null || recording !== null || text.startsWith('Opened') ? null : pageOf(view)
    return { text, ...(page ? { detail: shortUrl(page.url) } : {}) }
  }
  const described = asObject(view.args)['description']
  const words = toolWords(view.name, view.args)
  if ((words.kind === 'command' || words.kind === 'code') && typeof described === 'string' && described.trim() !== '') return { text: described.trim() }
  if (words.kind.startsWith('tool:')) {
    const detail = summarizeArgs(view.args)
    return { text: shownToolName(view.name), ...(detail ? { detail } : {}) }
  }
  const said = view.status === 'running' ? words.doing.replace(/^is /, '') : words.did
  return { text: `${said[0]!.toUpperCase()}${said.slice(1)}${words.chip === undefined ? '' : ` ${words.chip}`}` }
}

function asObject(args: unknown): Record<string, unknown> {
  let value = args
  if (typeof args === 'string') {
    try { value = JSON.parse(args) } catch { return {} }
  }
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}
}

const prefixed = (sign: string, text: string): string => text.replace(/\n$/, '').split('\n').map((line) => sign + line).join('\n')

/** What the call was given, as a person would write it: a command, a change to a file, else its arguments; nothing for a call without any. */
export function stepInput(view: ToolView): { code: string; language: string; isDiff?: boolean } | null {
  const args = asObject(view.args)
  const { kind } = toolWords(view.name, view.args)
  const command = args['command']
  if (kind === 'command' && (typeof command === 'string' || Array.isArray(command))) return { code: Array.isArray(command) ? command.join(' ') : command, language: 'bash' }
  const before = args['old_string'], after = args['new_string']
  if (kind === 'edit' && typeof before === 'string' && typeof after === 'string') {
    return { code: [before && prefixed('-', before), after && prefixed('+', after)].filter(Boolean).join('\n'), language: 'plaintext', isDiff: true }
  }
  if (view.args === undefined || view.args === null || view.args === '' || (typeof view.args !== 'string' && Object.keys(args).length === 0 && !Array.isArray(view.args))) return null
  if (typeof view.args === 'string' && /^\s*(\{\s*\}|\[\s*\])\s*$/.test(view.args)) return null
  return { code: formatValue(view.args), language: 'json' }
}

const styles = stylex.create({
  // One thin box for calls after each other, a line between them.
  box: { borderWidth: 1, borderStyle: 'solid', borderColor: colorVars['--color-border'], borderRadius: radiusVars['--radius-container'], overflow: 'hidden' },
  row: { borderBlockStartWidth: { default: 1, ':first-child': 0 }, borderBlockStartStyle: 'solid', borderBlockStartColor: colorVars['--color-border'], minInlineSize: 0 },
  line: {
    appearance: 'none', borderStyle: 'none', backgroundColor: 'transparent', margin: 0, font: 'inherit', textAlign: 'start', cursor: 'pointer',
    display: 'flex', alignItems: 'center', gap: 6, inlineSize: '100%', minBlockSize: 36, paddingBlock: 6, paddingInline: 12,
    color: { default: colorVars['--color-text-secondary'], ':hover': colorVars['--color-text-primary'] },
    transitionProperty: 'color', transitionDuration: '120ms',
    outlineStyle: { default: 'none', ':focus-visible': 'solid' }, outlineWidth: 2, outlineColor: colorVars['--color-accent'], outlineOffset: -2,
  },
  title: { minInlineSize: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  detail: { minInlineSize: 0, flexShrink: 3, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', opacity: 0.75 },
  failed: { flexShrink: 0, color: colorVars['--color-text-error'] },
  arrow: { display: 'inline-flex', flexShrink: 0, transitionProperty: 'transform', transitionDuration: { default: '150ms', '@media (prefers-reduced-motion: reduce)': '0s' } },
  arrowOpen: { transform: 'rotate(90deg)' },
  body: { paddingInline: 12, paddingBlockEnd: 12 },
  under: { paddingInline: 12, paddingBlockEnd: 8 },
})

/** The box around calls after each other; its children are `ToolCard`s. */
export function ToolRows({ children }: { children: ReactNode }) {
  return <div {...stylex.props(styles.box)}>{children}</div>
}

/** A tool call as one row in words, inside `ToolRows`; pressed, it shows what the call was given and what came back. */
export function ToolCard({ view, anchor }: { view: ToolView; /** `data-item-id` when this card is not its own row (a run of calls). */ anchor?: string }) {
  const [open, setOpen] = useState(false)
  const content = useId()
  const full = view.output === undefined ? null : formatValue(view.output)
  const output = full !== null && full.length > OUTPUT_MAX ? `${full.slice(0, OUTPUT_MAX)}\n… (${full.length - OUTPUT_MAX} more characters)` : full
  const title = stepTitle(view)
  const input = open ? stepInput(view) : null
  const recording = recordingCard(view)
  const app = view.connect ? undefined : notConnectedApp(view.name, view.args, full ?? undefined, view.status === 'failed')
  const { actions } = usePreviewPanel()
  return (
    <div data-item-id={anchor} data-testid="tool-row" {...stylex.props(styles.row)}>
      <button type="button" aria-expanded={open} aria-controls={open ? content : undefined} onClick={() => setOpen(!open)} {...stylex.props(styles.line)}>
        <span data-shimmer={view.status === 'running' ? 'text' : undefined} {...stylex.props(styles.title)}>{title.text}</span>
        {title.detail !== undefined && <span {...stylex.props(styles.detail)}>{title.detail}</span>}
        {view.status === 'failed' && <span {...stylex.props(styles.failed)}>Failed</span>}
        <span {...stylex.props(styles.arrow, open && styles.arrowOpen)}><Icon icon={ChevronRightIcon} size="xsm" color="inherit" /></span>
      </button>
      {open && (
        <VStack id={content} gap={2} xstyle={styles.body}>
          {view.autoAllowed !== undefined && (
            <Text type="supporting" size="sm" color="secondary">
              {view.autoAllowed === 'always_allow' ? 'Always allowed: ran without asking.' : "Ran without asking: allowed by this chat's approval level."}
            </Text>
          )}
          {input !== null && <CodeBlock code={input.code} language={input.language} isDiff={input.isDiff} hasLanguageLabel={false} size="sm" width="100%" maxHeight={320} isWrapped />}
          {output === null
            ? view.status === 'running' ? <RunningOutput /> : <Text type="supporting">No output</Text>
            : output.trim() === '' ? <Text type="supporting">No output</Text>
            : <CodeBlock code={output} language="plaintext" hasLanguageLabel={false} size="sm" width="100%" maxHeight={320} isWrapped />}
          {view.images && view.images.length > 0 && <ToolImages images={view.images} />}
        </VStack>
      )}
      {recording?.file !== undefined && (
        <HStack gap={2} vAlign="center" xstyle={styles.under}>
          <Button
            label={`Open ${recording.file.split('/').pop() ?? recording.file}`}
            variant="secondary"
            size="sm"
            icon={<FilmIcon width={16} height={16} aria-hidden />}
            onClick={() => actions.openFile(recording.file!)}
          />
        </HStack>
      )}
      {(view.connect || app) && <VStack xstyle={styles.under}>{view.connect ? <ConnectCard request={view.connect} /> : <ConnectSettingsLink toolkit={app!} />}</VStack>}
    </div>
  )
}

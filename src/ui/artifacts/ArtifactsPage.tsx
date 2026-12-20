"use client";

/**
 * The Artifacts page: "Make something new" tiles that open a seeded new chat,
 * then a grid of what the agent made in the user's chats (delivered files, and
 * the slides, websites and mini apps shown with `show_app`), filtered by kind.
 * A card opens its chat with the file or app beside it.
 */
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { ClickableCard } from "@astryxdesign/core/ClickableCard";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { Heading } from "@astryxdesign/core/Heading";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { Skeleton } from "@astryxdesign/core/Skeleton";
import { Text } from "@astryxdesign/core/Text";
import { Timestamp } from "@astryxdesign/core/Timestamp";
import { VStack } from "@astryxdesign/core/VStack";
import {
  ChartBarSquareIcon,
  CodeBracketIcon,
  DocumentIcon,
  DocumentTextIcon,
  PresentationChartBarIcon,
  RectangleStackIcon,
  TableCellsIcon,
  FilmIcon,
  GlobeAltIcon,
  Squares2X2Icon,
} from "@heroicons/react/24/outline";
import * as stylex from "@stylexjs/stylex";
import { useRouter } from "next/navigation";
import {
  useCallback,
  useRef,
  useEffect,
  useState,
  type ComponentType,
  type SVGProps,
} from "react";
import { usePageScope, useChatHref } from "@/ui/shared/page-scope";
import { SourcePicker } from "@/ui/shared/SourcePicker";
import { AppThumb } from "@/ui/shared/AppThumb";
import { FilterChips } from "@/ui/shared/FilterChips";
import { useInBotMode } from "@/ui/shell/section-href";
import { api, ApiError, isSignedOut } from "@/api/client";
import type { Artifact, OAIAgentSession, SessionApp, SessionAppList, SessionDeliverableList } from "@/api/types";
import { deliverableEntries, toArtifact } from "@/artifacts/artifact";
import { sessionTitle } from "@/ui/shell/group";
import {
  artifactKind,
  artifactUrl,
  previewMode,
  type ArtifactKind,
} from "@/artifacts/kind";
import { seedHref, type ArtifactSeedId } from "@/artifacts/seed";
import { displayTitle } from "@/chat/display-title";
import { createHref, draftHref, isCreateKind } from "@/artifacts/create";
import { goToLogin } from "@/chat/use-conversation";
import { useCachedState } from "@/ui/page-cache";
import { ARTIFACTS_NO_SELECTION, ARTIFACT_FILTERS, NO_PROJECT, artifactsFeed, type ArtifactFilter, type ArtifactsFeed, type ArtifactsSelection } from "@/artifacts/panel";
import { usePanelState } from "@/ui/shell/panels/panel-feed";
import { usePanelVisible } from "@/ui/shell/panels/use-panel-visible";
import { PageTitle, PAGE_PADDING } from '@/ui/shared/PageTitle'

/** Width of the page column, as on claude.ai. */
const COLUMN_WIDTH = 880;
/** Recent chats whose artifacts the page walks; Load more pulls the next page. */
const SESSIONS_PAGE = 25;
/** Per-chat requests (deliverables and apps) in flight at once; the rest wait their turn. */
const REQUEST_CONCURRENCY = 3;

type IconType = ComponentType<SVGProps<SVGSVGElement>>;

/** Accent hues; tints are mixed with transparency so they follow light and dark themes. */
const KIND_STYLE: Record<ArtifactKind, { icon: IconType; hue: string }> = {
  doc: { icon: DocumentTextIcon, hue: "#3b82f6" },
  slides: { icon: PresentationChartBarIcon, hue: "#f97316" },
  sheet: { icon: TableCellsIcon, hue: "#22a06b" },
  pdf: { icon: DocumentIcon, hue: "#e5484d" },
  code: { icon: CodeBracketIcon, hue: "#8b5cf6" },
  video: { icon: FilmIcon, hue: "#0ea5e9" },
  other: { icon: DocumentIcon, hue: "#7c8794" },
};

const tint = (hue: string, percent: number): string =>
  `color-mix(in srgb, ${hue} ${percent}%, transparent)`;

const TILES: {
  id: ArtifactSeedId | "sheets" | "deck";
  label: string;
  kind: ArtifactKind;
  /** Overrides the colour of `kind`. */
  hue?: string;
  icon: IconType;
}[] = [
  { id: "docs", label: "Docs", kind: "doc", icon: DocumentTextIcon },
  {
    id: "slides",
    label: "Slides",
    kind: "slides",
    icon: PresentationChartBarIcon,
  },
  { id: "deck", label: "Editable slides", kind: "slides", icon: PresentationChartBarIcon },
  { id: "website", label: "Website", kind: "code", icon: GlobeAltIcon },
  { id: "sheets", label: "Sheets", kind: "sheet", icon: TableCellsIcon },
  { id: "data", label: "Data", kind: "other", hue: "#14b8a6", icon: ChartBarSquareIcon },
];

type Filter = ArtifactFilter;

const FILTERS = ARTIFACT_FILTERS;

/** A card of the grid: a delivered file, or an app from a chat. */
type Item =
  | { type: "file"; updated_at: string; artifact: Artifact; projectId: string | null; chatTitle: string }
  | { type: "app"; updated_at: string; app: SessionApp; sessionId: string; sessionTitle: string; projectId: string | null };

function filterOf(item: Item): Exclude<Filter, "all"> {
  if (item.type === "app") {
    return item.app.kind === "slides" || item.app.kind === "deck" ? "slides" : item.app.kind === "page" ? "websites" : item.app.kind === "doc" ? "docs" : item.app.kind === "sheet" ? "sheets" : "other";
  }
  // Pages, Markdown and CSV are all "code" to the preview, but not to someone looking for them.
  const name = item.artifact.name.toLowerCase();
  if (/\.html?$/.test(name)) return "websites";
  if (name.endsWith(".md")) return "docs";
  if (name.endsWith(".csv")) return "sheets";
  const kind = artifactKind(item.artifact);
  if (kind === "doc" || kind === "pdf") return "docs";
  if (kind === "slides") return "slides";
  if (kind === "sheet") return "sheets";
  return "other";
}

const APP_STYLE: Record<SessionApp["kind"], { icon: IconType; hue: string }> = {
  slides: KIND_STYLE.slides,
  deck: KIND_STYLE.slides,
  doc: KIND_STYLE.doc,
  sheet: KIND_STYLE.sheet,
  page: { icon: GlobeAltIcon, hue: KIND_STYLE.code.hue },
  app: { icon: Squares2X2Icon, hue: KIND_STYLE.other.hue },
};

/** Every chat's files and apps; a request that fails (404: no workspace, or nothing there) adds nothing. */
async function loadItems(sessions: readonly OAIAgentSession[], signal: AbortSignal): Promise<Item[]> {
  const items: Item[] = [];
  const requests = sessions.flatMap((session) => [
    async () => {
      const list: SessionDeliverableList = await api.listSessionDeliverables(session.id, signal);
      for (const entry of deliverableEntries(list)) {
        const artifact = toArtifact(session, entry);
        items.push({ type: "file", updated_at: artifact.updated_at, artifact, projectId: session.project_id ?? null, chatTitle: sessionTitle(session) });
      }
    },
    async () => {
      const list: SessionAppList = await api.listSessionApps(session.id, signal);
      for (const app of list.data) {
        items.push({ type: "app", updated_at: new Date(app.updated_at * 1000).toISOString(), app, sessionId: session.id, sessionTitle: sessionTitle(session), projectId: session.project_id ?? null });
      }
    },
  ]);
  // At most REQUEST_CONCURRENCY at once, cancelled when the page unmounts: a burst of per-chat calls would otherwise
  // hold every browser connection and stall sidebar navigation behind them.
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(REQUEST_CONCURRENCY, requests.length) }, async () => {
      while (next < requests.length && !signal.aborted) {
        await requests[next++]!().catch(() => undefined);
      }
    }),
  );
  return items;
}

const newestFirst = (a: Item, b: Item): number => (a.updated_at < b.updated_at ? 1 : -1);

const styles = stylex.create({
  grid: {
    display: "grid",
    gap: 16,
    gridTemplateColumns: {
      default: "minmax(0, 1fr)",
      "@media (min-width: 640px)": "repeat(2, minmax(0, 1fr))",
      "@media (min-width: 900px)": "repeat(3, minmax(0, 1fr))",
    },
  },
  tiles: { display: "flex", gap: 16, flexWrap: "wrap" },
});

function Tile({
  tile,
  onPick,
  isSoon = false,
}: {
  tile: (typeof TILES)[number];
  onPick: () => void;
  isSoon?: boolean;
  /** Making it: the tile waits. */
}) {
  const hue = tile.hue ?? KIND_STYLE[tile.kind].hue;
  return (
    <button
      type="button"
      aria-label={tile.label}
      disabled={isSoon}
      onClick={onPick}
      style={{
        all: "unset",
        cursor: isSoon ? "default" : "pointer",
        opacity: isSoon ? 0.5 : 1,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: 8,
      }}
    >
      <span
        style={{
          width: 88,
          height: 88,
          borderRadius: 16,
          display: "grid",
          placeItems: "center",
          background: tint(hue, 18),
          color: hue,
        }}
      >
        <Icon icon={tile.icon} size="lg" />
      </span>
      <Text type="supporting" weight="medium">
        {tile.label}
      </Text>
      {isSoon && <Text type="supporting" color="secondary">Coming soon</Text>}
    </button>
  );
}

function Preview({ artifact }: { artifact: Artifact }) {
  const kind = artifactKind(artifact);
  const { icon, hue } = KIND_STYLE[kind];
  return (
    <div
      style={{
        height: 140,
        display: "grid",
        placeItems: "center",
        overflow: "hidden",
        background: tint(hue, 14),
        color: hue,
      }}
    >
      {previewMode(artifact) === "image" ? (
        // eslint-disable-next-line @next/next/no-img-element -- BFF bytes; next/image does not apply
        <img
          src={artifactUrl(artifact)}
          alt=""
          loading="lazy"
          style={{ width: "100%", height: "100%", objectFit: "cover" }}
        />
      ) : (
        <Icon icon={icon} size="lg" />
      )}
    </div>
  );
}

function ArtifactCard({
  artifact,
  onOpen,
}: {
  artifact: Artifact;
  onOpen: () => void;
}) {
  const { icon, hue } = KIND_STYLE[artifactKind(artifact)];
  return (
    <ClickableCard
      label={artifact.name}
      onClick={onOpen}
      width="100%"
      padding={0}
    >
      <VStack>
        <Preview artifact={artifact} />
        <HStack gap={2} vAlign="center" padding={3}>
          <span style={{ color: hue, display: "flex" }}>
            <Icon icon={icon} size="sm" />
          </span>
          <div style={{ minWidth: 0, flex: 1 }}>
            <Text weight="medium" maxLines={1}>
              {artifact.name}
            </Text>
            <Text type="supporting" color="secondary" maxLines={1}>
              {artifact.description ?? (
                <>
                  Updated <Timestamp value={artifact.updated_at} format="relative" />
                  {artifact.session_title ? ` · ${artifact.session_title}` : ""}
                </>
              )}
            </Text>
          </div>
        </HStack>
      </VStack>
    </ClickableCard>
  );
}

function AppCard({ item, onOpen }: { item: Extract<Item, { type: "app" }>; onOpen: () => void }) {
  const { app } = item;
  const { icon, hue } = APP_STYLE[app.kind];
  const title = displayTitle(app.kind, app.title, app.html);
  return (
    <ClickableCard label={title} onClick={onOpen} width="100%" padding={0}>
      <VStack>
        <AppThumb title={title} html={app.html} kind={app.kind} />
        <HStack gap={2} vAlign="center" padding={3}>
          <span style={{ color: hue, display: "flex" }}>
            <Icon icon={icon} size="sm" />
          </span>
          <div style={{ minWidth: 0, flex: 1 }}>
            <Text weight="medium" maxLines={1}>
              {title}
            </Text>
            <Text type="supporting" color="secondary" maxLines={1}>
              Updated <Timestamp value={item.updated_at} format="relative" />
              {item.sessionTitle ? ` · ${item.sessionTitle}` : ""}
            </Text>
          </div>
        </HStack>
      </VStack>
    </ClickableCard>
  );
}

export function ArtifactsPage() {
  const router = useRouter();
  const scope = usePageScope();
  const inBots = useInBotMode();
  const chatHref = useChatHref();
  const [from, setFrom] = useState("");
  const [items, setItems] = useCachedState<Item[]>(inBots ? "artifacts.bots" : "artifacts");
  // The section panel beside the page chooses a project or chat; the kind is chosen here and in the panel.
  const [selection, setSelection] = usePanelState<ArtifactsSelection>(inBots ? "artifacts.bots.selection" : "artifacts.selection", ARTIFACTS_NO_SELECTION);
  const [, publishFeed] = usePanelState<ArtifactsFeed | null>(inBots ? "artifacts.bots.feed" : "artifacts.feed", null);
  // Opening the page starts from everything, whatever an earlier visit chose.
  useEffect(() => { setSelection(ARTIFACTS_NO_SELECTION); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // With the section panel beside the page the kinds are listed there; the chips are for a narrow screen.
  const hasPanel = usePanelVisible() && !inBots;
  const filter = selection.kind;
  const setFilter = (kind: Filter) => setSelection((current) => ({ ...current, kind }));
  const [hasMore, setHasMore] = useState(false);
  const [cursor, setCursor] = useState<string | undefined>();
  const [error, setError] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const abortRef = useRef(new AbortController());

  const load = useCallback(async (after?: string) => {
    try {
      // In Bot mode the scope already holds the bots' recent chats (a bot chat is not in the plain list).
      const page = scope
        ? { data: scope.sessions(from), has_more: false }
        : await api.listSessions({
            limit: SESSIONS_PAGE,
            ...(after ? { after } : {}),
          });
      // The backend keeps artifacts and apps per session, so the page walks the recent sessions.
      const signal = abortRef.current.signal;
      const rows = await loadItems(page.data, signal);
      if (signal.aborted) return;
      setItems((prev) => (prev && after ? [...prev, ...rows] : rows).sort(newestFirst));
      setHasMore(page.has_more);
      setCursor(page.data.at(-1)?.id);
      setError(null);
    } catch (err) {
      if (err instanceof ApiError && isSignedOut(err)) {
        goToLogin();
        return;
      }
      setError(
        err instanceof ApiError ? err.message : "Could not load artifacts.",
      );
    }
  }, [scope, from]);

  useEffect(() => {
    abortRef.current = new AbortController();
    void load();
    return () => abortRef.current.abort();
  }, [load]);

  const more = async () => {
    setLoadingMore(true);
    await load(cursor);
    setLoadingMore(false);
  };

  const retry = () => {
    setItems(null);
    void load();
  };

  const open = (item: Item) => {
    const sessionId = item.type === "file" ? item.artifact.session_id : item.sessionId;
    if (scope) return router.push(chatHref(sessionId));
    const query = item.type === "file"
      ? `file=${encodeURIComponent(item.artifact.path)}`
      : `app=${encodeURIComponent(item.app.app_id)}`;
    router.push(`/c/${encodeURIComponent(sessionId)}?${query}`);
  };

  const chips = FILTERS.map((chip) => ({
    ...chip,
    count: (items ?? []).filter((item) => chip.id === "all" || filterOf(item) === chip.id).length,
  }));
  const chatOf = (item: Item) => (item.type === "file" ? item.artifact.session_id : item.sessionId);
  const projectMatches = (item: Item) => selection.project === null || (selection.project === NO_PROJECT ? item.projectId === null : item.projectId === selection.project);
  const shown = (items ?? []).filter((item) => (filter === "all" || filterOf(item) === filter) && projectMatches(item) && (selection.chat === null || chatOf(item) === selection.chat));

  // What the panel lists: counts by kind, project and chat over everything loaded.
  useEffect(() => {
    publishFeed(items === null ? null : artifactsFeed(items.map((item) => ({ kind: filterOf(item), projectId: item.projectId, chatId: chatOf(item), chatTitle: item.type === "file" ? item.chatTitle : item.sessionTitle }))));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items]);

  const content =
    items === null && error === null ? (
      <div {...stylex.props(styles.grid)} data-testid="artifacts-loading">
        {[0, 1, 2].map((index) => (
          <Skeleton key={index} height={200} index={index} />
        ))}
      </div>
    ) : shown.length > 0 ? (
      <VStack gap={4}>
        <div {...stylex.props(styles.grid)} data-testid="artifacts-grid">
          {shown.map((item) =>
            item.type === "file" ? (
              <ArtifactCard key={item.artifact.id} artifact={item.artifact} onOpen={() => open(item)} />
            ) : (
              <AppCard key={`${item.sessionId}:${item.app.app_id}`} item={item} onOpen={() => open(item)} />
            ),
          )}
        </div>
      </VStack>
    ) : items ? (
      <EmptyState
        icon={<Icon icon={RectangleStackIcon} size="lg" color="secondary" />}
        title={inBots ? "No files yet." : "No artifacts yet."}
      />
    ) : null;

  return (
    <div
      style={{
        width: "100%",
        maxWidth: COLUMN_WIDTH,
        margin: "0 auto",
        padding: PAGE_PADDING,
      }}
    >
      <VStack gap={4}>
        <PageTitle>
          {inBots ? "Files" : "Artifacts"}
        </PageTitle>
        <HStack gap={2} vAlign="center" wrap="wrap">
          {!hasPanel && <FilterChips<Filter> label="Kind" chips={chips} value={filter} onChange={setFilter} />}
          <SourcePicker value={from} onChange={setFrom} allLabel="all bots" />
        </HStack>
        {!inBots && <VStack gap={3}>
          <Heading level={2}>
            Make something new
          </Heading>
          <div role="group" aria-label="Make something new" {...stylex.props(styles.tiles)}>
            {TILES.map((tile) => (
              <Tile
                key={tile.id}
                tile={tile}
                isSoon={tile.id === "data"}
                onPick={() =>
                  tile.id === "docs" || tile.id === "sheets" || tile.id === "deck"
                    ? router.push(draftHref(tile.id === "docs" ? "doc" : tile.id === "deck" ? "deck" : "sheet"))
                    : router.push(isCreateKind(tile.id) ? createHref(tile.id) : seedHref(tile.id))
                }
              />
            ))}
          </div>
        </VStack>}
        {error !== null && (
          <Banner
            status="error"
            title={error}
            endContent={<Button label="Retry" size="sm" onClick={retry} />}
          />
        )}
        {content}
        {hasMore && (
          <HStack hAlign="center">
            <Button
              label="Load more"
              isLoading={loadingMore}
              onClick={() => void more()}
            />
          </HStack>
        )}
      </VStack>
    </div>
  );
}

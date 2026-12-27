"use client";

/**
 * Plugins > Connectors directory, one list for every way to connect an app: Connected first, then a short set of
 * MCP servers, then the Composio long tail (about a dozen, "Show all" for the rest). One search covers all three;
 * while a query is typed the results are one list with a source tag on each. Without a Composio key the Composio
 * section asks for it and the other sections still work. `connected` slugs come from the Composio status.
 */
import { ArrowPathIcon } from '@heroicons/react/24/outline'
import { Icon } from '@astryxdesign/core/Icon'
import { IconButton } from '@astryxdesign/core/IconButton'
import { Badge } from "@astryxdesign/core/Badge";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { Heading } from "@astryxdesign/core/Heading";
import { HStack } from "@astryxdesign/core/HStack";
import { StackItem } from "@astryxdesign/core/Layout";
import { Text } from "@astryxdesign/core/Text";
import { TextInput } from "@astryxdesign/core/TextInput";
import { VStack } from "@astryxdesign/core/VStack";
import * as stylex from "@stylexjs/stylex";
import { useMemo, useState } from "react";
import { checkedLabel, useConnectionStatus, type ConnectionStatus } from "@/connectors/status";
import { categoryLabel, connectHref, type CatalogEntry } from "@/connectors/catalog";
import { buildDirectory, searchDirectory, type DirectoryItem } from "@/connectors/directory";
import { useRegistry } from "@/connectors/use-registry";
import { AppLogo } from "@/ui/shared/AppLogo";
import { liftStyles } from "@/ui/shared/lift";
import { ConnectDialog } from "@/ui/settings/ConnectDialog";
import { ConnectedMenu } from "@/ui/settings/ConnectedMenu";

/** Composio apps shown before "Show all". */
const COMPOSIO_PREVIEW = 12;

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
  textCell: { minWidth: 0, flex: 1 },
  list: { listStyle: "none", margin: 0, padding: 0 },
});

const WAY_LABEL = { composio: "Composio", mcp: "MCP" } as const;

function ConnectorCard({
  item,
  showWays,
  onChanged,
}: {
  item: DirectoryItem;
  /** Source tags (search results) instead of the category line alone. */
  showWays: boolean;
  onChanged: () => void;
}) {
  const [dialog, setDialog] = useState(false);
  const isConnected = item.connectedVia.length > 0;
  const detail = [categoryLabel(item.category), item.summary].filter(Boolean).join(" · ");
  const composioOnly = item.ways.length === 1 && item.ways[0] === "composio";
  return (
    <li>
      <Card padding={4} xstyle={liftStyles.card}>
        <VStack gap={3}>
          <HStack gap={3} vAlign="center">
            <AppLogo slug={item.composioSlug ?? item.id} name={item.name} size={32} />
            <div {...stylex.props(styles.textCell)}>
              <Text weight="medium" maxLines={1}>
                {item.name}
              </Text>
              <Text type="supporting" color="secondary" maxLines={2}>
                {detail}
              </Text>
            </div>
            {isConnected && <ConnectedMenu item={item} onChanged={onChanged} />}
          </HStack>
          {item.problem && <Banner status="warning" title={`Needs attention: ${item.problem}`} />}
          <HStack gap={2} vAlign="center" hAlign="between" wrap="wrap">
            {isConnected ? (
              <HStack gap={2} vAlign="center" wrap="wrap">
                <Badge label="Connected" variant="success" />
                {item.connectedVia.map((w) => (
                  <Badge key={w} label={WAY_LABEL[w]} />
                ))}
              </HStack>
            ) : composioOnly ? (
              <Button href={connectHref(item.name)} label="Connect" aria-label={`Connect ${item.name}`} variant="secondary" size="sm" />
            ) : (
              <Button label="Connect" aria-label={`Connect ${item.name}`} variant="secondary" size="sm" onClick={() => setDialog(true)} />
            )}
            {!isConnected && (showWays || item.ways.length > 1) && (
              <HStack gap={1} vAlign="center">
                {item.ways.map((w) => (
                  <Badge key={w} label={WAY_LABEL[w]} />
                ))}
              </HStack>
            )}
          </HStack>
        </VStack>
      </Card>
      {dialog && <ConnectDialog item={item} onClose={() => setDialog(false)} onConnected={() => { setDialog(false); onChanged(); }} />}
    </li>
  );
}

function Grid({ items, label, showWays = false, onChanged }: { items: DirectoryItem[]; label: string; showWays?: boolean; onChanged: () => void }) {
  return (
    <ul {...stylex.props(styles.grid, styles.list)} aria-label={label}>
      {items.map((item) => (
        <ConnectorCard key={item.id} item={item} showWays={showWays} onChanged={onChanged} />
      ))}
    </ul>
  );
}

export function ConnectorDirectory({
  entries,
  featured,
  failed,
  initialStatus,
  composioConfigured = true,
}: {
  entries: CatalogEntry[];
  featured: CatalogEntry[];
  failed: boolean;
  /** The server's last known status, painted at once; checked again only when stale. */
  initialStatus?: ConnectionStatus;
  /** False when the owner has no Composio key: the Composio section asks for it. */
  composioConfigured?: boolean;
}) {
  const { status, checking, refresh } = useConnectionStatus(
    composioConfigured ? initialStatus : { connected: [], checkedAt: Date.now(), stale: false },
  );
  const registry = useRegistry();
  const connected = status?.connected ?? null;
  const [query, setQuery] = useState("");
  const [showAll, setShowAll] = useState(false);

  const directory = useMemo(() => {
    const featuredFirst = new Set(featured.map((f) => f.slug));
    const ordered = [...entries].sort((a, b) => Number(featuredFirst.has(b.slug)) - Number(featuredFirst.has(a.slug)));
    return buildDirectory({
      composio: composioConfigured ? ordered : [],
      composioConnected: connected === null ? null : new Set(connected),
      registry: registry.servers,
    });
  }, [entries, featured, connected, composioConfigured, registry.servers]);

  const searching = query.trim() !== "";
  const results = useMemo(
    () => searchDirectory([...directory.connected, ...directory.mcp, ...directory.composio], query),
    [directory, query],
  );
  const composioShown = showAll ? directory.composio : directory.composio.slice(0, COMPOSIO_PREVIEW);
  const changed = () => void registry.reload();

  const statusLine = composioConfigured && (
    <HStack gap={1} vAlign="center">
      <Text type="supporting" color="secondary" role="status">
        {checking && !status?.checkedAt
          ? "Checking your connections…"
          : status?.checkedAt
            ? checkedLabel(status.checkedAt)
            : "Connection status unknown"}
      </Text>
      <IconButton label="Refresh status" tooltip="Refresh status" icon={<Icon icon={ArrowPathIcon} size="sm" />} size="sm" variant="ghost" isLoading={checking} onClick={() => void refresh()} />
    </HStack>
  );

  return (
    <VStack gap={5}>
      {composioConfigured && failed && (
        <Banner status="warning" title="The full connector list is unavailable right now. Showing popular connectors instead." />
      )}
      {registry.failed && <Banner status="warning" title="Couldn't load your MCP servers. The catalog is still listed." endContent={<Button label="Try again" size="sm" onClick={changed} />} />}
      {composioConfigured && status?.problem === "rejected" && (
        <Banner status="error" title="Composio rejected your key, so Agentry can't see which apps are connected. Replace the key above." />
      )}
      {composioConfigured && status?.problem === "unavailable" && connected === null && (
        <Banner
          status="warning"
          title="Couldn't reach Composio to check your connections."
          endContent={<Button label="Try again" size="sm" onClick={() => void refresh()} />}
        />
      )}

      <TextInput
        label="Search connectors"
        isLabelHidden
        placeholder="Search connectors"
        type="search"
        htmlName="connector-search"
        value={query}
        onChange={(value) => {
          setQuery(value);
          setShowAll(false);
        }}
      />

      {searching ? (
        <VStack gap={3} as="section" aria-labelledby="connectors-results">
          <Heading level={2} id="connectors-results">
            Results
          </Heading>
          {results.length === 0 ? (
            <Text type="supporting" color="secondary" role="status">
              No connectors match your search.
            </Text>
          ) : (
            <Grid items={results} label="Connectors" showWays onChanged={changed} />
          )}
        </VStack>
      ) : (
        <>
          {directory.connected.length > 0 && (
            <VStack gap={3} as="section" aria-labelledby="connectors-connected">
              <HStack gap={3} vAlign="center">
                <StackItem size="fill">
                  <Heading level={2} id="connectors-connected">
                    Connected
                  </Heading>
                </StackItem>
                {statusLine}
              </HStack>
              <Grid items={directory.connected} label="Connected connectors" onChanged={changed} />
            </VStack>
          )}

          {directory.mcp.length > 0 && (
            <VStack gap={3} as="section" aria-labelledby="connectors-mcp">
              <Heading level={2} id="connectors-mcp">
                MCP servers
              </Heading>
              <Grid items={directory.mcp} label="MCP servers" onChanged={changed} />
            </VStack>
          )}

          <VStack gap={3} as="section" aria-labelledby="connectors-composio">
            <HStack gap={3} vAlign="center">
              <StackItem size="fill">
                <Heading level={2} id="connectors-composio">
                  More apps through Composio
                </Heading>
              </StackItem>
              {directory.connected.length === 0 && statusLine}
            </HStack>
            {!composioConfigured ? (
              <Text type="supporting" color="secondary" role="status">
                Add your Composio key above to list more apps.
              </Text>
            ) : (
              <>
                <Grid items={composioShown} label="Connectors" onChanged={changed} />
                {directory.composio.length > COMPOSIO_PREVIEW && !showAll && (
                  <HStack hAlign="center">
                    <Button label={`Show all ${String(directory.composio.length)}`} onClick={() => setShowAll(true)} />
                  </HStack>
                )}
              </>
            )}
          </VStack>
        </>
      )}
    </VStack>
  );
}

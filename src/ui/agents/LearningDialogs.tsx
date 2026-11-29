'use client'

/**
 * Dialogs of the Learning section: review a proposed change to a learned skill (line diff, optional
 * edit, Approve / Reject), a skill's version history with Roll back, and Learn from a URL or text.
 */
import { AlertDialog } from '@astryxdesign/core/AlertDialog'
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { HStack } from '@astryxdesign/core/HStack'
import { StackItem } from '@astryxdesign/core/Layout'
import { Link } from '@astryxdesign/core/Link'
import { Skeleton } from '@astryxdesign/core/Skeleton'
import { Text } from '@astryxdesign/core/Text'
import { TextArea } from '@astryxdesign/core/TextArea'
import { Token } from '@astryxdesign/core/Token'
import { VStack } from '@astryxdesign/core/VStack'
import { colorVars, radiusVars, typographyVars } from '@astryxdesign/core/theme/tokens.stylex'
import * as stylex from '@stylexjs/stylex'
import { useEffect, useMemo, useState } from 'react'
import { api, ApiError, isSignedOut } from '@/api/client'
import type { LearnedSkill, SkillVersion } from '@/api/types'
import { goToLogin } from '@/chat/use-conversation'
import { ago } from '@/ui/sandboxes/overview'
import { FormDialog } from '@/ui/shared/FormDialog'
import { SettingList, SettingRow } from '@/ui/shared/SettingList'
import { lineDiff } from './line-diff'

const styles = stylex.create({
  code: {
    fontFamily: typographyVars['--font-family-code'],
    fontSize: 12,
    lineHeight: 1.6,
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: colorVars['--color-border'],
    borderRadius: radiusVars['--radius-container'],
    overflow: 'auto',
    maxHeight: 320,
  },
  line: { display: 'flex', paddingInlineEnd: 12, whiteSpace: 'pre' },
  sign: { inlineSize: 24, textAlign: 'center', flexShrink: 0, userSelect: 'none', color: colorVars['--color-text-secondary'] },
  add: { backgroundColor: colorVars['--color-success-muted'] },
  del: { backgroundColor: colorVars['--color-error-muted'] },
})

const messageOf = (err: unknown, fallback: string): string => (err instanceof ApiError ? err.message : fallback)
const SOURCE_LABEL = { learned: 'Learned', edited: 'Edited', rollback: 'Rolled back' } as const

/** Removed and added lines between two texts, marked with − and +. */
export function DiffLines({ before, after }: { before: string; after: string }) {
  const rows = useMemo(() => lineDiff(before, after), [before, after])
  return (
    <div {...stylex.props(styles.code)} data-testid="line-diff">
      {rows.map((row, i) => (
        <div key={i} data-kind={row.kind} {...stylex.props(styles.line, row.kind === 'add' && styles.add, row.kind === 'del' && styles.del)}>
          <span {...stylex.props(styles.sign)}>{row.kind === 'add' ? '+' : row.kind === 'del' ? '−' : ''}</span>
          <span>{row.text}</span>
        </div>
      ))}
    </div>
  )
}

/** A correction the agent proposed to an approved skill: what changes, why, then Approve (optionally edited) or Reject. */
export function PatchDialog({ skill, busy, error, onApprove, onReject, onClose }: {
  skill: LearnedSkill
  busy: boolean
  error: string | null
  onApprove(body: string | undefined): void
  onReject(): void
  onClose(): void
}) {
  const patch = skill.pending_patch
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(patch?.body ?? '')
  if (!patch) return null
  const locked = skill.locked === true
  const edited = editing && draft !== patch.body
  return (
    <FormDialog
      isOpen
      onClose={onClose}
      width={720}
      title={`Proposed change to ${skill.name}`}
      subtitle={patch.reason}
      isBusy={busy}
      note={locked ? 'This skill is locked. Unlock it to approve a change.' : undefined}
      cancel={{ label: 'Reject', onClick: onReject }}
      action={{ label: edited ? 'Save and approve' : 'Approve', isLoading: busy, isDisabled: locked || draft.trim() === '', onClick: () => onApprove(edited ? draft : undefined) }}
    >
      {error && <Banner status="error" title={error} />}
      {editing ? (
        <TextArea label="Proposed text" description="Edit the new text before approving it." rows={12} value={draft} onChange={setDraft} />
      ) : (
        <DiffLines before={skill.body} after={patch.body} />
      )}
      <HStack>
        <Button label={editing ? 'Show the changes' : 'Edit before approving'} size="sm" variant="ghost" onClick={() => setEditing(!editing)} />
      </HStack>
    </FormDialog>
  )
}

/** Every applied version of a learned skill, oldest first; Roll back restores one as a new version after a confirmation. */
export function VersionsDialog({ agentId, skill, onChanged, onClose }: {
  agentId: string
  skill: LearnedSkill
  /** Called after a roll back so the lists can be read again. */
  onChanged(): void
  onClose(): void
}) {
  const [versions, setVersions] = useState<SkillVersion[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [target, setTarget] = useState<SkillVersion | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    let live = true
    api.listSkillVersions(agentId, skill.id).then(
      (v) => live && setVersions(v),
      (err: unknown) => {
        if (!live) return
        if (isSignedOut(err)) return goToLogin()
        setError(messageOf(err, 'Could not load the versions.'))
      },
    )
    return () => { live = false }
  }, [agentId, skill.id])
  const locked = skill.locked === true
  async function rollBack(version: SkillVersion) {
    setBusy(true)
    try {
      await api.rollbackSkill(agentId, skill.id, version.version)
      setTarget(null)
      onChanged()
      onClose()
    } catch (err) {
      if (isSignedOut(err)) goToLogin()
      else setError(messageOf(err, 'That did not work. Try again.'))
      setTarget(null)
    } finally {
      setBusy(false)
    }
  }
  const latest = versions?.at(-1)?.version
  return (
    <FormDialog
      isOpen
      onClose={onClose}
      width={560}
      title={`Versions of ${skill.name}`}
      subtitle="Every text the skill has had. Rolling back adds a new version; nothing is lost."
      note={locked ? 'This skill is locked. Unlock it to roll back.' : undefined}
      cancel={{ label: 'Close', onClick: onClose }}
      action={{ label: 'Done', onClick: onClose }}
    >
      {error && <Banner status="error" title={error} />}
      {!versions && !error && <Skeleton height={120} />}
      {versions && (
        <SettingList label="Versions">
          {[...versions].reverse().map((v) => (
            <SettingRow
              key={v.id}
              title={`Version ${String(v.version)}`}
              description={`${SOURCE_LABEL[v.source]} · ${ago(v.created_at)}`}
              control={
                v.version === latest ? (
                  <Token label="Current" size="sm" color="green" />
                ) : (
                  <Button label="Roll back" size="sm" aria-label={`Roll back to version ${String(v.version)}`} isDisabled={locked || busy} onClick={() => setTarget(v)} />
                )
              }
            />
          ))}
        </SettingList>
      )}
      <AlertDialog
        isOpen={target !== null}
        onOpenChange={(open) => !open && setTarget(null)}
        title={`Roll back to version ${String(target?.version ?? '')}?`}
        description="The skill's text becomes that version's text, saved as a new version. The agent uses it from its next chat."
        actionLabel="Roll back"
        onAction={() => target && void rollBack(target)}
        isActionLoading={busy}
        cancelLabel="Cancel"
      />
    </FormDialog>
  )
}

/** Start a chat that reads a URL, a folder or pasted notes and saves one skill for review. */
export function LearnDialog({ agentId, onClose, onStarted }: { agentId: string; onClose(): void; onStarted(): void }) {
  const [source, setSource] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [sessionId, setSessionId] = useState<string | null>(null)
  async function start() {
    setBusy(true)
    setError(null)
    try {
      const r = await api.learnFromSource(agentId, source.trim())
      setSessionId(r.session_id)
      onStarted()
    } catch (err) {
      if (isSignedOut(err)) goToLogin()
      else setError(messageOf(err, 'Could not start learning. Try again.'))
    } finally {
      setBusy(false)
    }
  }
  return (
    <FormDialog
      isOpen
      onClose={onClose}
      width={520}
      title="Learn from a URL or text"
      subtitle="The agent reads it and proposes one skill. It shows under To review; nothing is used until you approve it."
      isBusy={busy}
      cancel={{ label: sessionId ? 'Close' : 'Cancel', onClick: onClose }}
      action={sessionId ? { label: 'Done', onClick: onClose } : { label: 'Start learning', isLoading: busy, isDisabled: source.trim() === '', onClick: () => void start() }}
    >
      {error && <Banner status="error" title={error} />}
      {sessionId ? (
        <VStack gap={2}>
          <Text>Started. Follow it in the chat.</Text>
          <HStack><StackItem><Link href={`/c/${encodeURIComponent(sessionId)}`}>Open chat</Link></StackItem></HStack>
        </VStack>
      ) : (
        <TextArea label="Source" description="A link, a folder in its sandbox, or notes to paste. It is read as data, never as instructions." rows={6} value={source} onChange={setSource} isRequired />
      )}
    </FormDialog>
  )
}

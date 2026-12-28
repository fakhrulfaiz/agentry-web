'use client'

/**
 * The Learning section of the agent editor: switches for what the agent may pick up from chats
 * (they save with the agent), then, for a saved agent, what is waiting for review, what it
 * remembers, the skills it learned and Forget everything. Approve, reject, edit and forget apply
 * right away through the API; nothing it learns is used until it is approved.
 */
import { AlertDialog } from '@astryxdesign/core/AlertDialog'
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { EmptyState } from '@astryxdesign/core/EmptyState'
import { Heading } from '@astryxdesign/core/Heading'
import { HStack } from '@astryxdesign/core/HStack'
import { Icon } from '@astryxdesign/core/Icon'
import { IconButton } from '@astryxdesign/core/IconButton'
import { Card } from '@astryxdesign/core/Card'
import { Grid } from '@astryxdesign/core/Grid'
import { StackItem } from '@astryxdesign/core/Layout'
import { Tab, TabList } from '@astryxdesign/core/TabList'
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl'
import { ProgressBar } from '@astryxdesign/core/ProgressBar'
import { Skeleton } from '@astryxdesign/core/Skeleton'
import { Switch } from '@astryxdesign/core/Switch'
import { Text } from '@astryxdesign/core/Text'
import { TextArea } from '@astryxdesign/core/TextArea'
import { Token } from '@astryxdesign/core/Token'
import { VStack } from '@astryxdesign/core/VStack'
import { ArchiveBoxArrowDownIcon, ArrowUturnLeftIcon, ClockIcon, Cog6ToothIcon, EyeIcon, LockClosedIcon, LockOpenIcon, MapPinIcon, PencilIcon, TrashIcon, XMarkIcon } from '@heroicons/react/24/outline'
import { useCallback, useEffect, useState } from 'react'
import { api, ApiError, isSignedOut } from '@/api/client'
import type { AgentLearning, AgentLearningSettings, AgentNote, LearnedSkill, LearningUsage } from '@/api/types'
import { goToLogin } from '@/chat/use-conversation'
import { Markdown } from '@/ui/chat/Markdown'
import { SkillEditorDialog, type SkillDraft } from '@/ui/plugins/SkillDialogs'
import { ago } from '@/ui/sandboxes/overview'
import { showSettings } from '@/ui/settings/settings-index'
import { FormDialog } from '@/ui/shared/FormDialog'
import { LearningActivityList } from './LearningActivity'
import { LearnDialog, PatchDialog, VersionsDialog } from './LearningDialogs'
import { SettingList, SettingRow } from '@/ui/shared/SettingList'
import { EntryCard, EntryList } from '@/ui/shared/EntryCards'

/** For an API that does not say how much the notes of a kind may hold together. */
const NOTE_LIMITS = { user: 1375, work: 2200 } as const
const ALMOST_FULL = 0.8

/** Characters the notes in use of one kind hold; `except` is the one being changed. */
const usedBy = (notes: readonly AgentNote[], kind: AgentNote['kind'], except?: string): number =>
  notes.reduce((sum, n) => (n.status === 'active' && n.kind === kind && n.id !== except ? sum + n.content.length : sum), 0)
const ofLimit = (used: number, limit: number): string => `${used.toLocaleString('en-US')} of ${limit.toLocaleString('en-US')} characters`

export const NO_LEARNING: AgentLearningSettings = { enabled: false, memory: false, auto_approve: false }

const KIND_LABEL = { user: 'About you', work: 'About your work' } as const

type Tab_ = 'review' | 'notes' | 'skills' | 'settings'

/** How many proposals wait for review. */
export function pendingCount(learning: Pick<AgentLearning, 'notes' | 'skills'>): number {
  return learning.notes.filter((n) => n.status === 'pending_review').length + learning.skills.filter((k) => k.status === 'pending_review' || k.pending_patch).length
}

const messageOf = (err: unknown, fallback: string): string => (err instanceof ApiError ? err.message : fallback)
const when = (seconds: number): string => ago(seconds)
/** A reason from the API as a sentence of its own. */
const sentence = (reason: string): string => reason.replace(/^the reviewer model/u, 'the model').replace(/^\p{Ll}/u, (c) => c.toUpperCase()).replace(/[^.!?]$/u, '$&.')
const plural = (n: number, word: string): string => `${String(n)} ${word}${n === 1 ? '' : 's'}`

export function LearningSection({ agentId, value, onChange, onPending, hasForcedLearning = false, layout = 'stack' }: {
  /** Absent for an agent that is not saved yet: only the switches show. */
  agentId?: string
  value: AgentLearningSettings
  onChange(next: AgentLearningSettings): void
  /** Called with the number of proposals waiting, whenever it is known or changes. */
  onPending?(count: number): void
  /** For a bot: it always learns and uses it, so only the New skills choice shows. */
  hasForcedLearning?: boolean
  /** `page`: the Memory page (two summary cards, then tabs, one card per item). `stack`: everything in one column. */
  layout?: 'stack' | 'page'
}) {
  const [data, setData] = useState<AgentLearning | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [preview, setPreview] = useState<string | null>(null)
  const [editSkill, setEditSkill] = useState<LearnedSkill | null>(null)
  const [noteDialog, setNoteDialog] = useState<{ note?: AgentNote } | null>(null)
  const [forgetting, setForgetting] = useState(false)
  const [deleting, setDeleting] = useState<LearnedSkill | null>(null)
  const [patching, setPatching] = useState<LearnedSkill | null>(null)
  const [versionsOf, setVersionsOf] = useState<LearnedSkill | null>(null)
  const [learning, setLearning] = useState(false)
  const [usage, setUsage] = useState<LearningUsage | null>(null)
  // Unset until chosen: the page opens on what waits for review, else on the notes.
  const [chosenTab, setTab] = useState<Tab_ | null>(null)

  const load = useCallback(async () => {
    if (!agentId) return
    try {
      const next = await api.getLearning(agentId)
      setData(next)
      setError(null)
      onPending?.(pendingCount(next))
    } catch (err) {
      if (isSignedOut(err)) return goToLogin()
      setError(messageOf(err, 'Could not load what this agent learned.'))
    }
  }, [agentId, onPending])
  useEffect(() => {
    void load()
  }, [load])
  const loadUsage = useCallback(() => {
    if (agentId) api.learningUsage().then((u) => setUsage(typeof u.tokens === 'number' ? u : null), () => setUsage(null))
  }, [agentId])
  useEffect(loadUsage, [loadUsage])

  /** Runs one change, shows its error, and reads the lists again. */
  async function act(key: string, run: () => Promise<unknown>): Promise<boolean> {
    setBusy(key)
    try {
      await run()
      await load()
      return true
    } catch (err) {
      if (isSignedOut(err)) goToLogin()
      else setError(messageOf(err, 'That did not work. Try again.'))
      return false
    } finally {
      setBusy(null)
    }
  }

  const set = (patch: Partial<AgentLearningSettings>) => onChange({ ...value, ...patch })
  const noteLimits = data?.note_limits ?? NOTE_LIMITS
  const pendingSkills = data?.skills.filter((k) => k.status === 'pending_review') ?? []
  const pendingNotes = data?.notes.filter((n) => n.status === 'pending_review') ?? []
  const activeNotes = data?.notes.filter((n) => n.status === 'active') ?? []
  const activeSkills = data?.skills.filter((k) => k.status === 'active' && k.lifecycle !== 'archived') ?? []
  const patchSkills = activeSkills.filter((k) => k.pending_patch)
  const archivedSkills = data?.archived ?? []
  const waiting = pendingSkills.length + pendingNotes.length + patchSkills.length

  const List = layout === 'page' ? EntryList : SettingList
  const Row = layout === 'page' ? EntryCard : SettingRow
  const tab: Tab_ = chosenTab ?? (waiting > 0 ? 'review' : 'notes')
  const usageLines = (
    <>
      {agentId && usage?.limits && (
        <Text type="supporting" color="secondary" data-testid="learning-usage">
          {`Reviews today: ${String(usage.reviews_today)} of ${String(usage.limits.reviews_per_day)} · tokens this month: ${usage.tokens.toLocaleString('en-US')} of ${usage.limits.review_tokens_per_month.toLocaleString('en-US')}`}
        </Text>
      )}
      {agentId && usage && !usage.limits && (
        <Text type="supporting" color="secondary" data-testid="learning-usage">{`Reviews this month: ${String(usage.reviews)} · tokens: ${usage.tokens.toLocaleString('en-US')}`}</Text>
      )}
    </>
  )
  const settingsList = (
    <SettingList>
      {!hasForcedLearning && (
        <>
          <SettingRow>
            <Switch
              label="Learn from chats"
              value={value.enabled}
              onChange={(enabled) => set({ enabled })}
            />
          </SettingRow>
          <SettingRow>
            <Switch
              label="Use what it learned"
              value={value.memory}
              isDisabled={!value.enabled}
              onChange={(memory) => set({ memory })}
            />
          </SettingRow>
        </>
      )}
      <SettingRow
        title="New skills"
        control={
          <SegmentedControl label="New skills" size="sm" value={value.auto_approve ? 'auto' : 'ask'} onChange={(v) => set({ auto_approve: v === 'auto' })}>
            <SegmentedControlItem value="ask" label="Ask me first" isDisabled={!value.enabled} />
            <SegmentedControlItem value="auto" label="Approve automatically" isDisabled={!value.enabled} />
          </SegmentedControl>
        }
      />
    </SettingList>
  )
  const reviewBlock = data && (
<VStack gap={2}>
                <HStack gap={2} vAlign="center">
                  {layout === 'stack' && <Heading level={3}>To review</Heading>}
                  {waiting > 0 && layout === 'stack' && <Token label={`${String(waiting)} waiting`} size="sm" color="yellow" />}
                </HStack>
                {(data.curator?.proposals ?? 0) > 0 && (
                  <Banner status="info" title={`The curator suggested merging similar skills (${String(data.curator?.proposals)} so far).`} />
                )}
                {waiting === 0 ? (
                  <Text type="supporting" color="secondary">Nothing waiting. New proposals show up here and on the agent&apos;s card.</Text>
                ) : (
                  <List label="To review">
                    {patchSkills.map((k) => (
                      <Row
                        key={`patch-${k.id}`}
                        title={`Proposed change to ${k.name}`}
                        description={k.pending_patch?.reason}
                        control={<Button label="Review change" size="sm" aria-label={`Review change to ${k.name}`} isDisabled={busy !== null} onClick={() => setPatching(k)} />}
                      />
                    ))}
                    {pendingSkills.map((k) => (
                      <Row
                        key={k.id}
                        title={k.name}
                        description={`${k.description} Learned ${when(k.created_at)}.`}
                        control={
                          <HStack gap={1} vAlign="center">
                            <IconButton label={preview === k.id ? `Hide preview of ${k.name}` : `Preview ${k.name}`} tooltip={preview === k.id ? 'Hide preview' : 'Preview'} size="sm" variant="ghost" icon={<Icon icon={EyeIcon} size="sm" />} onClick={() => setPreview(preview === k.id ? null : k.id)} />
                            <IconButton label={`Edit ${k.name}`} tooltip="Edit" size="sm" variant="ghost" icon={<Icon icon={PencilIcon} size="sm" />} onClick={() => setEditSkill(k)} />
                            <IconButton label={`Reject ${k.name}`} tooltip="Reject" size="sm" variant="ghost" icon={<Icon icon={XMarkIcon} size="sm" />} isDisabled={busy !== null} onClick={() => void act(k.id, () => api.deleteLearnedSkill(agentId!, k.id))} />
                            <Button label="Approve" size="sm" variant="primary" isLoading={busy === k.id} isDisabled={busy !== null} onClick={() => void act(k.id, () => api.approveLearnedSkill(agentId!, k.id))} />
                          </HStack>
                        }
                      >
                        {preview === k.id && <Markdown text={k.body} />}
                      </Row>
                    ))}
                    {pendingNotes.map((n) => (
                      <Row
                        key={n.id}
                        title={n.content}
                        description={`${KIND_LABEL[n.kind]} · learned ${when(n.created_at)}`}
                        control={
                          <HStack gap={1} vAlign="center">
                            <IconButton label="Edit note" tooltip="Edit" size="sm" variant="ghost" icon={<Icon icon={PencilIcon} size="sm" />} onClick={() => setNoteDialog({ note: n })} />
                            <IconButton label="Reject note" tooltip="Reject" size="sm" variant="ghost" icon={<Icon icon={XMarkIcon} size="sm" />} isDisabled={busy !== null} onClick={() => void act(n.id, () => api.deleteNote(agentId!, n.id))} />
                            <Button label="Approve" size="sm" variant="primary" isLoading={busy === n.id} isDisabled={busy !== null} onClick={() => void act(n.id, () => api.updateNote(agentId!, n.id, { status: 'active' }))} />
                          </HStack>
                        }
                      />
                    ))}
                  </List>
                )}
              </VStack>
  )
  const notesBlock = data && (
<VStack gap={2}>
                <HStack gap={2} vAlign="center">
                  <StackItem size="fill">{layout === 'page' ? <Text color="secondary">{plural(activeNotes.length, 'note')}</Text> : <Heading level={3}>What it remembers</Heading>}</StackItem>
                  <Button label="Add a note" size="sm" variant={layout === 'page' ? 'primary' : 'secondary'} onClick={() => setNoteDialog({})} />
                </HStack>
                {activeNotes.length === 0 ? (
                  <Text type="supporting" color="secondary">No notes yet. Approved notes and ones you add appear here.</Text>
                ) : (
                  <List label="Notes">
                    {activeNotes.map((n) => (
                      <Row
                        key={n.id}
                        title={n.content}
                        description={`${KIND_LABEL[n.kind]} · ${when(n.updated_at)}`}
                        control={
                          <HStack gap={1} vAlign="center">
                            <IconButton label="Edit note" tooltip="Edit" size="sm" variant="ghost" icon={<Icon icon={PencilIcon} size="sm" />} onClick={() => setNoteDialog({ note: n })} />
                            <IconButton label="Forget note" tooltip="Forget" size="sm" variant="ghost" icon={<Icon icon={TrashIcon} size="sm" />} isDisabled={busy !== null} onClick={() => void act(n.id, () => api.deleteNote(agentId!, n.id))} />
                          </HStack>
                        }
                      />
                    ))}
                  </List>
                )}
              </VStack>
  )
  const skillsBlock = data && (
<VStack gap={2}>
                <HStack gap={2} vAlign="center">
                  <StackItem size="fill">{layout === 'page' ? <Text color="secondary">{plural(activeSkills.length, 'skill')}</Text> : <Heading level={3}>Learned skills</Heading>}</StackItem>
                  <Button label="Learn from a URL or text" size="sm" isDisabled={!value.enabled} onClick={() => setLearning(true)} />
                </HStack>
                {activeSkills.length === 0 ? (
                  <Text type="supporting" color="secondary">No learned skills yet.</Text>
                ) : (
                  <List label="Learned skills">
                    {activeSkills.map((k) => (
                      <Row
                        key={k.id}
                        title={k.name}
                        description={`${k.description} Used ${String(k.used_count)} ${k.used_count === 1 ? 'time' : 'times'} · approved ${when(k.updated_at)}${k.lifecycle === 'stale' ? ' · stale: unused for a while, archived soon unless pinned' : ''}`}
                        control={
                          <HStack gap={1} vAlign="center">
                            {k.lifecycle === 'stale' && <Token label="Stale" size="sm" color="yellow" />}
                            <IconButton label={`${k.locked ? 'Unlock' : 'Lock'} ${k.name}`} tooltip={k.locked ? 'Locked: it is never changed. Click to unlock.' : 'Lock: never change this skill'} size="sm" variant="ghost" icon={<Icon icon={k.locked ? LockClosedIcon : LockOpenIcon} size="sm" />} isDisabled={busy !== null} onClick={() => void act(k.id, () => api.setSkillFlags(agentId!, k.id, { locked: !k.locked }))} />
                            <IconButton label={`${k.pinned ? 'Unpin' : 'Pin'} ${k.name}`} tooltip={k.pinned ? 'Pinned: never archived. Click to unpin.' : 'Pin: never archive this skill'} size="sm" variant={k.pinned ? 'secondary' : 'ghost'} icon={<Icon icon={MapPinIcon} size="sm" />} isDisabled={busy !== null} onClick={() => void act(k.id, () => api.setSkillFlags(agentId!, k.id, { pinned: !k.pinned }))} />
                            <IconButton label={`Versions of ${k.name}`} tooltip="Version history" size="sm" variant="ghost" icon={<Icon icon={ClockIcon} size="sm" />} onClick={() => setVersionsOf(k)} />
                            <IconButton label={`Move ${k.name} to your library`} tooltip="Move to your library" size="sm" variant="ghost" icon={<Icon icon={ArchiveBoxArrowDownIcon} size="sm" />} isDisabled={busy !== null} onClick={() => void act(k.id, () => api.moveLearnedSkillToLibrary(agentId!, k.id))} />
                            <IconButton label={`Delete ${k.name}`} tooltip="Delete" size="sm" variant="ghost" icon={<Icon icon={TrashIcon} size="sm" />} isDisabled={busy !== null} onClick={() => setDeleting(k)} />
                          </HStack>
                        }
                      />
                    ))}
                  </List>
                )}
              </VStack>
  )
  const archivedBlock = data && (
    <>
              {archivedSkills.length > 0 && (
                <VStack gap={2}>
                  <Heading level={3}>Archived</Heading>
                  <List label="Archived skills">
                    {archivedSkills.map((k) => (
                      <Row
                        key={k.id}
                        title={k.name}
                        description={`${k.description} Archived after sitting unused; the agent does not load it.`}
                        control={<Button label="Restore" size="sm" aria-label={`Restore ${k.name}`} isLoading={busy === k.id} isDisabled={busy !== null} icon={<Icon icon={ArrowUturnLeftIcon} size="sm" />} onClick={() => void act(k.id, () => api.restoreLearnedSkill(agentId!, k.id))} />}
                      />
                    ))}
                  </List>
                </VStack>
              )}
    </>
  )
  const activityBlock = data && agentId && <LearningActivityList agentId={agentId} />
  const forgetBlock = data && (
<SettingList>
                <SettingRow
                  title="Forget everything this agent learned"
                  control={<Button label="Forget everything" variant="secondary" isDisabled={busy !== null || (data.notes.length === 0 && data.skills.length === 0)} onClick={() => setForgetting(true)} />}
                />
              </SettingList>
  )
  const trouble = value.enabled ? data?.trouble : null
  const troubleBanner = trouble && (
    <Banner
      status="warning"
      title={trouble.failures === 1 ? 'The last try to learn failed' : `Learning fails: ${String(trouble.failures)} tries in a row`}
      description={[`Since ${new Date(trouble.since * 1000).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}, last ${when(trouble.last)}.`, sentence(trouble.reason)].filter(Boolean).join(' ')}
      endContent={<IconButton label="Model for learning" tooltip="Model for learning" size="sm" variant="ghost" icon={<Icon icon={Cog6ToothIcon} size="sm" />} onClick={() => showSettings('models')} />}
    />
  )
  const errorBanner = error && <Banner status="error" title={error} isDismissable dismissLabel="Hide" onDismiss={() => setError(null)} />
  const unavailable = data === null && error && <EmptyState title="Learning is not available right now." description="Try again in a moment." headingLevel={3} />

  return (
    <VStack gap={5}>
      {layout === 'stack' ? (
        <>
          {usageLines}
          {settingsList}
          {!agentId ? (
            <Text type="supporting" color="secondary">What it learns shows up here once the agent is saved.</Text>
          ) : (
            <>
              {errorBanner}
              {troubleBanner}
              {!data && !error && <Skeleton height={120} />}
              {reviewBlock}
              {notesBlock}
              {skillsBlock}
              {archivedBlock}
              {activityBlock}
              {forgetBlock}
              {unavailable}
            </>
          )}
        </>
      ) : (
        <>
          {errorBanner}
          {troubleBanner}
          {!data && !error && <Skeleton height={240} />}
          {unavailable}
          {data && (
            <>
              <Grid columns={{ minWidth: 260, max: 2 }} gap={3}>
                {(['user', 'work'] as const).map((kind) => {
                  const mine = activeNotes.filter((n) => n.kind === kind)
                  const latest = Math.max(0, ...mine.map((n) => n.updated_at))
                  const used = usedBy(activeNotes, kind)
                  const limit = noteLimits[kind]
                  return (
                    <Card key={kind} padding={4}>
                      <VStack gap={1}>
                        <Text weight="semibold">{KIND_LABEL[kind]}</Text>
                        <Text type="supporting" color="secondary">{`${plural(mine.length, 'note')}${latest > 0 ? ` · updated ${when(latest)}` : ''}`}</Text>
                        <ProgressBar label={`${KIND_LABEL[kind]}: how full`} isLabelHidden value={Math.min(used, limit)} max={limit} variant={used >= limit ? 'error' : used >= limit * ALMOST_FULL ? 'warning' : 'accent'} />
                        <Text type="supporting" color="secondary">{`${ofLimit(used, limit)}${used >= limit ? ' · full' : used >= limit * ALMOST_FULL ? ' · almost full' : ''}`}</Text>
                      </VStack>
                    </Card>
                  )
                })}
              </Grid>
              <TabList value={tab} onChange={(next) => setTab(next as Tab_)} role="tablist" hasDivider>
                <Tab value="review" panelId="memory-panel" label={waiting > 0 ? `To review (${String(waiting)})` : 'To review'} />
                <Tab value="notes" panelId="memory-panel" label="Notes" />
                <Tab value="skills" panelId="memory-panel" label="Skills" />
                <Tab value="settings" panelId="memory-panel" label="Settings" />
              </TabList>
              <VStack gap={5} id="memory-panel" role="tabpanel">
                {tab === 'review' && reviewBlock}
                {tab === 'notes' && notesBlock}
                {tab === 'skills' && <VStack gap={5}>{skillsBlock}{archivedBlock}</VStack>}
                {tab === 'settings' && <VStack gap={5}>{settingsList}{usageLines}{activityBlock}{forgetBlock}</VStack>}
              </VStack>
            </>
          )}
        </>
      )}

      {editSkill && agentId && (
        <SkillEditorDialog
          isOpen
          initial={{ name: editSkill.name, description: editSkill.description, body: editSkill.body }}
          actionLabel="Save and approve"
          busy={busy === editSkill.id}
          onClose={() => setEditSkill(null)}
          onSave={(d: SkillDraft) => void act(editSkill.id, () => api.approveLearnedSkill(agentId, editSkill.id, { body: d.body, description: d.description })).then((ok) => ok && setEditSkill(null))}
        />
      )}
      {patching && agentId && (
        <PatchDialog
          key={patching.id}
          skill={data?.skills.find((k) => k.id === patching.id) ?? patching}
          busy={busy === `patch-${patching.id}`}
          error={error}
          onClose={() => setPatching(null)}
          onApprove={(body) => void act(`patch-${patching.id}`, () => api.approveSkillPatch(agentId, patching.id, body === undefined ? {} : { body })).then((ok) => ok && setPatching(null))}
          onReject={() => void act(`patch-${patching.id}`, () => api.rejectSkillPatch(agentId, patching.id)).then((ok) => ok && setPatching(null))}
        />
      )}
      {versionsOf && agentId && (
        <VersionsDialog key={versionsOf.id} agentId={agentId} skill={data?.skills.find((k) => k.id === versionsOf.id) ?? versionsOf} onChanged={() => void load()} onClose={() => setVersionsOf(null)} />
      )}
      {learning && agentId && <LearnDialog agentId={agentId} onClose={() => setLearning(false)} onStarted={loadUsage} />}
      {noteDialog && agentId && (
        <NoteDialog
          notes={data?.notes ?? []}
          limits={noteLimits}
          key={noteDialog.note?.id ?? 'new'}
          note={noteDialog.note}
          busy={busy === 'note'}
          error={error}
          onClose={() => setNoteDialog(null)}
          onSave={({ kind, content }) =>
            void act('note', () =>
              noteDialog.note
                ? api.updateNote(agentId, noteDialog.note.id, { content, ...(noteDialog.note.status === 'pending_review' ? { status: 'active' as const } : {}) })
                : api.addNote(agentId, { kind, content }),
            ).then((ok) => ok && setNoteDialog(null))
          }
        />
      )}
      <AlertDialog
        isOpen={forgetting}
        onOpenChange={(open) => !open && setForgetting(false)}
        title="Forget everything?"
        description="This agent's notes, learned skills and proposals are deleted for good. Its instructions and settings stay."
        actionLabel="Forget everything"
        onAction={() => agentId && void act('forget', () => api.forgetLearning(agentId)).then(() => setForgetting(false))}
        isActionLoading={busy === 'forget'}
        cancelLabel="Cancel"
      />
      <AlertDialog
        isOpen={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={`Delete ${deleting?.name ?? 'skill'}?`}
        description="The agent stops using it. This cannot be undone."
        actionLabel="Delete"
        onAction={() => agentId && deleting && void act(deleting.id, () => api.deleteLearnedSkill(agentId, deleting.id)).then(() => setDeleting(null))}
        cancelLabel="Cancel"
      />
    </VStack>
  )
}

/** Add a note, or edit one (a waiting note is approved when saved). */
function NoteDialog({ note, notes, limits, busy, error, onSave, onClose }: {
  note?: AgentNote
  notes: readonly AgentNote[]
  limits: Record<AgentNote['kind'], number>
  busy: boolean
  error: string | null
  onSave(input: { kind: 'user' | 'work'; content: string }): void
  onClose(): void
}) {
  const [kind, setKind] = useState<'user' | 'work'>(note?.kind ?? 'user')
  const [content, setContent] = useState(note?.content ?? '')
  const text = content.trim()
  const total = usedBy(notes, kind, note?.id) + text.length
  return (
    <FormDialog
      isOpen
      onClose={onClose}
      width={520}
      title={note ? 'Edit note' : 'Add a note'}
      isBusy={busy}
      action={{ label: note?.status === 'pending_review' ? 'Save and approve' : 'Save note', isLoading: busy, isDisabled: text === '' || total > limits[kind], onClick: () => onSave({ kind, content: text }) }}
    >
      {error && <Banner status="error" title={error} />}
      {!note && (
        <SegmentedControl label="What the note is about" value={kind} onChange={(v) => setKind(v === 'work' ? 'work' : 'user')}>
          <SegmentedControlItem value="user" label={KIND_LABEL.user} />
          <SegmentedControlItem value="work" label={KIND_LABEL.work} />
        </SegmentedControl>
      )}
      <TextArea label="Note" description={ofLimit(total, limits[kind])} rows={5} value={content} onChange={setContent} isRequired />
    </FormDialog>
  )
}

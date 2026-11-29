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
import { StackItem } from '@astryxdesign/core/Layout'
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl'
import { Skeleton } from '@astryxdesign/core/Skeleton'
import { Switch } from '@astryxdesign/core/Switch'
import { Text } from '@astryxdesign/core/Text'
import { TextArea } from '@astryxdesign/core/TextArea'
import { Token } from '@astryxdesign/core/Token'
import { VStack } from '@astryxdesign/core/VStack'
import { ArchiveBoxArrowDownIcon, EyeIcon, PencilIcon, TrashIcon, XMarkIcon } from '@heroicons/react/24/outline'
import { useCallback, useEffect, useState } from 'react'
import { api, ApiError, isSignedOut } from '@/api/client'
import type { AgentLearning, AgentLearningSettings, AgentNote, LearnedSkill } from '@/api/types'
import { goToLogin } from '@/chat/use-conversation'
import { Markdown } from '@/ui/chat/Markdown'
import { SkillEditorDialog, type SkillDraft } from '@/ui/plugins/SkillDialogs'
import { ago } from '@/ui/sandboxes/overview'
import { FormDialog } from '@/ui/shared/FormDialog'
import { SettingList, SettingRow } from '@/ui/shared/SettingList'

/** Longest a note may be (the API's limit). */
export const NOTE_MAX = 2200

export const NO_LEARNING: AgentLearningSettings = { enabled: false, memory: false, auto_approve: false }

const KIND_LABEL = { user: 'About you', work: 'About your work' } as const

/** How many proposals wait for review. */
export function pendingCount(learning: Pick<AgentLearning, 'notes' | 'skills'>): number {
  return learning.notes.filter((n) => n.status === 'pending_review').length + learning.skills.filter((k) => k.status === 'pending_review').length
}

const messageOf = (err: unknown, fallback: string): string => (err instanceof ApiError ? err.message : fallback)
const when = (seconds: number): string => ago(seconds)

export function LearningSection({ agentId, value, onChange, onPending }: {
  /** Absent for an agent that is not saved yet: only the switches show. */
  agentId?: string
  value: AgentLearningSettings
  onChange(next: AgentLearningSettings): void
  /** Called with the number of proposals waiting, whenever it is known or changes. */
  onPending?(count: number): void
}) {
  const [data, setData] = useState<AgentLearning | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [preview, setPreview] = useState<string | null>(null)
  const [editSkill, setEditSkill] = useState<LearnedSkill | null>(null)
  const [noteDialog, setNoteDialog] = useState<{ note?: AgentNote } | null>(null)
  const [forgetting, setForgetting] = useState(false)
  const [deleting, setDeleting] = useState<LearnedSkill | null>(null)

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
  const pendingSkills = data?.skills.filter((k) => k.status === 'pending_review') ?? []
  const pendingNotes = data?.notes.filter((n) => n.status === 'pending_review') ?? []
  const activeNotes = data?.notes.filter((n) => n.status === 'active') ?? []
  const activeSkills = data?.skills.filter((k) => k.status === 'active') ?? []
  const waiting = pendingSkills.length + pendingNotes.length

  return (
    <VStack gap={5}>
      <SettingList>
        <SettingRow>
          <Switch
            label="Learn from chats"
            description="Every few turns it reviews the chat and may propose a skill or a note."
            value={value.enabled}
            onChange={(enabled) => set({ enabled })}
          />
        </SettingRow>
        <SettingRow>
          <Switch
            label="Use what it learned"
            description="Approved notes are added to the start of every chat with this agent."
            value={value.memory}
            isDisabled={!value.enabled}
            onChange={(memory) => set({ memory })}
          />
        </SettingRow>
        <SettingRow
          title="New skills"
          description="Approving automatically skips the review below."
          control={
            <SegmentedControl label="New skills" size="sm" value={value.auto_approve ? 'auto' : 'ask'} onChange={(v) => set({ auto_approve: v === 'auto' })}>
              <SegmentedControlItem value="ask" label="Ask me first" isDisabled={!value.enabled} />
              <SegmentedControlItem value="auto" label="Approve automatically" isDisabled={!value.enabled} />
            </SegmentedControl>
          }
        />
      </SettingList>

      {!agentId ? (
        <Text type="supporting" color="secondary">What it learns shows up here once the agent is saved.</Text>
      ) : (
        <>
          {error && <Banner status="error" title={error} isDismissable dismissLabel="Hide" onDismiss={() => setError(null)} />}
          {!data && !error && <Skeleton height={120} />}
          {data && (
            <>
              <VStack gap={2}>
                <HStack gap={2} vAlign="center">
                  <Heading level={3}>To review</Heading>
                  {waiting > 0 && <Token label={`${String(waiting)} waiting`} size="sm" color="yellow" />}
                </HStack>
                {waiting === 0 ? (
                  <Text type="supporting" color="secondary">Nothing waiting. New proposals show up here and on the agent&apos;s card.</Text>
                ) : (
                  <SettingList label="To review">
                    {pendingSkills.map((k) => (
                      <SettingRow
                        key={k.id}
                        title={k.name}
                        description={`${k.description} Learned ${when(k.created_at)}.`}
                        control={
                          <HStack gap={1} vAlign="center">
                            <IconButton label={preview === k.id ? `Hide preview of ${k.name}` : `Preview ${k.name}`} tooltip={preview === k.id ? 'Hide preview' : 'Preview'} size="sm" variant="ghost" icon={<Icon icon={EyeIcon} size="sm" />} onClick={() => setPreview(preview === k.id ? null : k.id)} />
                            <IconButton label={`Edit ${k.name}`} tooltip="Edit" size="sm" variant="ghost" icon={<Icon icon={PencilIcon} size="sm" />} onClick={() => setEditSkill(k)} />
                            <IconButton label={`Reject ${k.name}`} tooltip="Reject" size="sm" variant="ghost" icon={<Icon icon={XMarkIcon} size="sm" />} isDisabled={busy !== null} onClick={() => void act(k.id, () => api.deleteLearnedSkill(agentId, k.id))} />
                            <Button label="Approve" size="sm" variant="primary" isLoading={busy === k.id} isDisabled={busy !== null} onClick={() => void act(k.id, () => api.approveLearnedSkill(agentId, k.id))} />
                          </HStack>
                        }
                      >
                        {preview === k.id && <Markdown text={k.body} />}
                      </SettingRow>
                    ))}
                    {pendingNotes.map((n) => (
                      <SettingRow
                        key={n.id}
                        title={n.content}
                        description={`${KIND_LABEL[n.kind]} · learned ${when(n.created_at)}`}
                        control={
                          <HStack gap={1} vAlign="center">
                            <IconButton label="Edit note" tooltip="Edit" size="sm" variant="ghost" icon={<Icon icon={PencilIcon} size="sm" />} onClick={() => setNoteDialog({ note: n })} />
                            <IconButton label="Reject note" tooltip="Reject" size="sm" variant="ghost" icon={<Icon icon={XMarkIcon} size="sm" />} isDisabled={busy !== null} onClick={() => void act(n.id, () => api.deleteNote(agentId, n.id))} />
                            <Button label="Approve" size="sm" variant="primary" isLoading={busy === n.id} isDisabled={busy !== null} onClick={() => void act(n.id, () => api.updateNote(agentId, n.id, { status: 'active' }))} />
                          </HStack>
                        }
                      />
                    ))}
                  </SettingList>
                )}
              </VStack>

              <VStack gap={2}>
                <HStack gap={2} vAlign="center">
                  <StackItem size="fill"><Heading level={3}>What it remembers</Heading></StackItem>
                  <Button label="Add a note" size="sm" onClick={() => setNoteDialog({})} />
                </HStack>
                {activeNotes.length === 0 ? (
                  <Text type="supporting" color="secondary">No notes yet. Approved notes and ones you add appear here.</Text>
                ) : (
                  <SettingList label="Notes">
                    {activeNotes.map((n) => (
                      <SettingRow
                        key={n.id}
                        title={n.content}
                        description={`${KIND_LABEL[n.kind]} · ${when(n.updated_at)}`}
                        control={
                          <HStack gap={1} vAlign="center">
                            <IconButton label="Edit note" tooltip="Edit" size="sm" variant="ghost" icon={<Icon icon={PencilIcon} size="sm" />} onClick={() => setNoteDialog({ note: n })} />
                            <IconButton label="Forget note" tooltip="Forget" size="sm" variant="ghost" icon={<Icon icon={TrashIcon} size="sm" />} isDisabled={busy !== null} onClick={() => void act(n.id, () => api.deleteNote(agentId, n.id))} />
                          </HStack>
                        }
                      />
                    ))}
                  </SettingList>
                )}
              </VStack>

              <VStack gap={2}>
                <Heading level={3}>Learned skills</Heading>
                {activeSkills.length === 0 ? (
                  <Text type="supporting" color="secondary">No learned skills yet.</Text>
                ) : (
                  <SettingList label="Learned skills">
                    {activeSkills.map((k) => (
                      <SettingRow
                        key={k.id}
                        title={k.name}
                        description={`${k.description} Used ${String(k.used_count)} ${k.used_count === 1 ? 'time' : 'times'} · approved ${when(k.updated_at)}`}
                        control={
                          <HStack gap={1} vAlign="center">
                            <IconButton label={`Move ${k.name} to your library`} tooltip="Move to your library" size="sm" variant="ghost" icon={<Icon icon={ArchiveBoxArrowDownIcon} size="sm" />} isDisabled={busy !== null} onClick={() => void act(k.id, () => api.moveLearnedSkillToLibrary(agentId, k.id))} />
                            <IconButton label={`Delete ${k.name}`} tooltip="Delete" size="sm" variant="ghost" icon={<Icon icon={TrashIcon} size="sm" />} isDisabled={busy !== null} onClick={() => setDeleting(k)} />
                          </HStack>
                        }
                      />
                    ))}
                  </SettingList>
                )}
              </VStack>

              <SettingList>
                <SettingRow
                  title="Forget everything this agent learned"
                  description="Deletes its notes, learned skills and proposals. Its instructions stay."
                  control={<Button label="Forget everything" variant="secondary" isDisabled={busy !== null || (data.notes.length === 0 && data.skills.length === 0)} onClick={() => setForgetting(true)} />}
                />
              </SettingList>
            </>
          )}
          {data === null && error && <EmptyState title="Learning is not available right now." description="Try again in a moment." headingLevel={3} />}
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
      {noteDialog && agentId && (
        <NoteDialog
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
function NoteDialog({ note, busy, error, onSave, onClose }: {
  note?: AgentNote
  busy: boolean
  error: string | null
  onSave(input: { kind: 'user' | 'work'; content: string }): void
  onClose(): void
}) {
  const [kind, setKind] = useState<'user' | 'work'>(note?.kind ?? 'user')
  const [content, setContent] = useState(note?.content ?? '')
  const text = content.trim()
  return (
    <FormDialog
      isOpen
      onClose={onClose}
      width={520}
      title={note ? 'Edit note' : 'Add a note'}
      subtitle="The agent reads its notes at the start of every chat."
      isBusy={busy}
      action={{ label: note?.status === 'pending_review' ? 'Save and approve' : 'Save note', isLoading: busy, isDisabled: text === '' || text.length > NOTE_MAX, onClick: () => onSave({ kind, content: text }) }}
    >
      {error && <Banner status="error" title={error} />}
      {!note && (
        <SegmentedControl label="What the note is about" value={kind} onChange={(v) => setKind(v === 'work' ? 'work' : 'user')}>
          <SegmentedControlItem value="user" label={KIND_LABEL.user} />
          <SegmentedControlItem value="work" label={KIND_LABEL.work} />
        </SegmentedControl>
      )}
      <TextArea label="Note" description={`${String(text.length)} of ${String(NOTE_MAX)} characters`} rows={5} value={content} onChange={setContent} isRequired />
    </FormDialog>
  )
}

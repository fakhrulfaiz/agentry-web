'use client'

/**
 * Import an agent: from a GitHub or gist link, or pasted text (a Claude Code / ECC agent file or
 * Agentry JSON). A folder link lists its agent files to pick one. The chosen draft opens the editor
 * prefilled; nothing is saved until the user saves it.
 */
import { List, ListItem } from '@astryxdesign/core/List'
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl'
import { Text } from '@astryxdesign/core/Text'
import { TextArea } from '@astryxdesign/core/TextArea'
import { TextInput } from '@astryxdesign/core/TextInput'
import { VStack } from '@astryxdesign/core/VStack'
import { useState, type FormEvent } from 'react'
import { api, ApiError, isSignedOut } from '@/api/client'
import { FormDialog } from '@/ui/shared/FormDialog'
import type { AgentImportResult } from '@/api/types'
import { goToLogin } from '@/chat/use-conversation'
import type { PendingDraft } from '@/agents/draft'

type Candidates = Extract<AgentImportResult, { object: 'agent.import.candidates' }>['data']

export function ImportAgentDialog({ isOpen, onClose, onDraft }: {
  isOpen: boolean
  onClose(): void
  /** A draft was read: open the editor with it. */
  onDraft(draft: PendingDraft): void
}) {
  const [mode, setMode] = useState<'link' | 'paste'>('link')
  const [url, setUrl] = useState('')
  const [text, setText] = useState('')
  const [candidates, setCandidates] = useState<Candidates | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)

  function reset() {
    setUrl('')
    setText('')
    setCandidates(null)
    setError(null)
    setPending(false)
  }

  async function read(input: { url: string } | { text: string }) {
    setPending(true)
    setError(null)
    try {
      const result = await api.importAgent(input)
      if (result.object === 'agent.import.candidates') {
        setCandidates(result.data)
        if (result.data.length === 0) setError('No agent files (Markdown with a name at the top) in that folder.')
      } else {
        reset()
        onDraft({ draft: result.draft, notes: result.notes, ...(result.source.url ? { sourceUrl: result.source.url } : {}) })
      }
    } catch (err) {
      if (isSignedOut(err)) return goToLogin()
      setError(err instanceof ApiError ? err.message : 'Could not read that agent.')
    } finally {
      setPending(false)
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void read(mode === 'link' ? { url: url.trim() } : { text })
  }

  return (
    <FormDialog
      isOpen={isOpen}
      onClose={() => { reset(); onClose() }}
      width="min(560px, 96vw)"
      title="Import an agent"
      subtitle="A Claude Code agent file or an Agentry agent, from GitHub, a gist, or pasted text."
      note="Nothing is saved until you review the agent and save it."
      onSubmit={submit}
      action={{ label: 'Read', isLoading: pending, isDisabled: mode === 'link' ? !url.trim() : !text.trim() }}
    >
      <SegmentedControl label="Import from" value={mode} layout="fill" onChange={(next) => { setMode(next as 'link' | 'paste'); setError(null); if (next === 'paste') setCandidates(null) }}>
        <SegmentedControlItem value="link" label="From a link" />
        <SegmentedControlItem value="paste" label="Paste" />
      </SegmentedControl>
      {mode === 'link' ? (
        <TextInput
          label="Link"
          type="url"
          placeholder="https://github.com/owner/repo/blob/main/agents/planner.md"
          value={url}
          onChange={(value) => { setUrl(value); setError(null); setCandidates(null) }}
          status={error ? { type: 'error', message: error } : undefined}
        />
      ) : (
        <TextArea
          label="Agent definition"
          placeholder={'---\nname: code-reviewer\ndescription: Reviews code\ntools: Read, Grep\n---\n\nYou review code…'}
          value={text}
          onChange={(value) => { setText(value); setError(null) }}
          rows={10}
          status={error ? { type: 'error', message: error } : undefined}
        />
      )}
      {candidates && candidates.length > 0 && (
        <VStack gap={1}>
          <Text type="supporting" color="secondary">{`${String(candidates.length)} agent ${candidates.length === 1 ? 'file' : 'files'} in this folder. Pick one:`}</Text>
          <List density="compact" hasDividers>
            {candidates.map((c) => (
              <ListItem key={c.url} label={c.name} description={c.description} onClick={() => void read({ url: c.url })} isDisabled={pending} />
            ))}
          </List>
        </VStack>
      )}
    </FormDialog>
  )
}

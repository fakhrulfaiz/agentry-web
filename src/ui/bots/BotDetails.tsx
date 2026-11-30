'use client'

/**
 * One bot's details, docked beside its chat: a short list of what it is, each
 * row opening its own page in the same column. Only profile data and where it
 * works are editable; the copied prompt and tools are not.
 */
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { Heading } from '@astryxdesign/core/Heading'
import { HStack } from '@astryxdesign/core/HStack'
import { Icon } from '@astryxdesign/core/Icon'
import { IconButton } from '@astryxdesign/core/IconButton'
import { StackItem } from '@astryxdesign/core/Layout'
import { List, ListItem } from '@astryxdesign/core/List'
import { Popover } from '@astryxdesign/core/Popover'
import { Selector } from '@astryxdesign/core/Selector'
import { Text } from '@astryxdesign/core/Text'
import { TextArea } from '@astryxdesign/core/TextArea'
import { TextInput } from '@astryxdesign/core/TextInput'
import { VStack } from '@astryxdesign/core/VStack'
import { ChatBubbleLeftEllipsisIcon, ChevronLeftIcon, ChevronRightIcon, ClockIcon, IdentificationIcon, LightBulbIcon, ServerStackIcon, SparklesIcon, XMarkIcon } from '@heroicons/react/24/outline'
import type { FormEvent } from 'react'
import { useEffect, useState } from 'react'
import { avatarOf, type AgentAvatar as Avatar } from '@/agents/avatar'
import { api, ApiError, isSignedOut } from '@/api/client'
import type { AgentLearning, Bot, BotPresence, SandboxEnvironment } from '@/api/types'
import { goToLogin } from '@/chat/use-conversation'
import { AgentAvatar } from '@/ui/agents/AgentAvatar'
import { AvatarPicker } from '@/ui/agents/AvatarPicker'
import { BotRoutines } from '@/ui/bots/BotRoutines'
import { canChatIn } from '@/ui/sandboxes/format'
import { SettingList, SettingRow } from '@/ui/shared/SettingList'

const handleKey = (value: string) => value.trim().replace(/^@/, '').toLowerCase()

/** The handles the bot may address, or null for the owner-wide roster. */
function scopeIds(text: string, bots: Bot[]): string[] | null {
  const handles = text.split(',').map((part) => part.trim().replace(/^@/, '')).filter(Boolean)
  if (handles.length === 0) return null
  return handles.map((handle) => {
    const found = bots.find((bot) => handleKey(bot.handle) === handleKey(handle))
    if (!found) throw new Error(`Unknown bot handle @${handle}.`)
    return found.id
  })
}

type Section = 'profile' | 'behaviour' | 'where' | 'routines' | 'memory'

const TITLES: Record<Section, string> = { profile: 'Profile', behaviour: 'Behaviour', where: 'Runs on', routines: 'Routines', memory: 'What it remembers' }

export function BotDetails({ bot, bots, model, onClose, onSaved }: {
  bot: Bot
  bots: Bot[]
  model?: string | undefined
  onClose(): void
  onSaved(next: Bot): void
}) {
  const [handle, setHandle] = useState(bot.handle)
  const [greeting, setGreeting] = useState(bot.greeting ?? '')
  const [social, setSocial] = useState(bot.social_prompt ?? '')
  const [scope, setScope] = useState((bot.contact_scope ?? []).map((id) => bots.find((b) => b.id === id)?.handle ?? id).join(', '))
  const [presence, setPresence] = useState<BotPresence>(bot.presence === 'paused' ? 'paused' : 'available')
  const [presenceTouched, setPresenceTouched] = useState(false)
  const [avatar, setAvatar] = useState<Avatar>(() => avatarOf(bot))
  const [avatarOpen, setAvatarOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [environmentId, setEnvironmentId] = useState(bot.environment_id ?? '')
  const [sandboxes, setSandboxes] = useState<SandboxEnvironment[] | null>(null)
  const [section, setSection] = useState<Section | null>(null)
  const [learning, setLearning] = useState<AgentLearning | null>(null)
  const [routines, setRoutines] = useState<number | null>(null)
  useEffect(() => {
    let alive = true
    // The row values are extras: a failed read just leaves them out.
    Promise.resolve().then(() => api.getLearning(bot.id)).then((value) => { if (alive) setLearning(value) }, () => {})
    Promise.resolve()
      .then(() => api.listSessions({ metadata: { bot_id: bot.id, schedule: 'true' }, limit: 100 }))
      .then((list) => { if (alive) setRoutines(list.data.length) }, () => {})
    return () => { alive = false }
  }, [bot.id])
  useEffect(() => {
    // A failed list leaves "This server" and the saved choice; the other fields still save.
    Promise.resolve()
      .then(() => api.listSandboxEnvironments())
      .then((list) => setSandboxes(list.data.filter((env) => env.provider === 'sandbox' && canChatIn(env))), () => setSandboxes(null))
  }, [])
  const [error, setError] = useState<string | null>(null)

  const openSection = (next: Section) => {
    setHandle(bot.handle)
    setGreeting(bot.greeting ?? '')
    setSocial(bot.social_prompt ?? '')
    setScope((bot.contact_scope ?? []).map((id) => bots.find((b) => b.id === id)?.handle ?? id).join(', '))
    setPresence(bot.presence === 'paused' ? 'paused' : 'available')
    setPresenceTouched(false)
    setAvatar(avatarOf(bot))
    setAvatarOpen(false)
    setEnvironmentId(bot.environment_id ?? '')
    setError(null)
    setSection(next)
  }

  const key = handleKey(handle)
  const handleError = !key ? 'A handle is required.' : bots.some((other) => other.id !== bot.id && handleKey(other.handle) === key) ? 'This handle is already used.' : null
  let scopeError: string | null = null
  try {
    scopeIds(scope, bots)
  } catch (err) {
    scopeError = err instanceof Error ? err.message : 'Unknown bot handle.'
  }

  const save = (event?: FormEvent<HTMLFormElement>) => {
    event?.preventDefault()
    if (handleError !== null || scopeError !== null) {
      // Handle problems already have an inline status; the footer repeats only
      // errors that have no field of their own.
      if (handleError === null) setError(scopeError)
      return
    }
    setSaving(true)
    setError(null)
    void api
      .updateBot(bot.id, {
        handle: key,
        greeting: greeting.trim() === '' ? null : greeting,
        social_prompt: social.trim() === '' ? null : social,
        contact_scope: scopeIds(scope, bots),
        // Live working/needs_you state is set by the turn engine; an untouched
        // selector must never write an "available" over it.
        ...(presenceTouched ? { presence } : {}),
        ...(environmentId !== (bot.environment_id ?? '') ? { environment_id: environmentId === '' ? null : environmentId } : {}),
        icon: avatar.icon,
        color: avatar.color,
      })
      .then((saved) => {
        onSaved(saved)
        setSection(null)
      })
      .catch((err: unknown) => {
        if (isSignedOut(err)) return goToLogin()
        setError(err instanceof ApiError ? err.message : 'Could not save the bot settings.')
      })
      .finally(() => setSaving(false))
  }

  const memory = learning === null ? undefined
    : !learning.settings.enabled ? 'Off'
      : learning.notes.length === 0 ? 'Nothing yet' : `${learning.notes.length} notes`
  const rows: { section: Section; icon: typeof ClockIcon; value?: string | undefined }[] = [
    { section: 'profile', icon: IdentificationIcon, value: `@${bot.handle}` },
    { section: 'behaviour', icon: ChatBubbleLeftEllipsisIcon, value: bot.presence === 'paused' ? 'Paused' : undefined },
    { section: 'memory', icon: LightBulbIcon, value: memory },
    { section: 'where', icon: ServerStackIcon, value: (bot.environment_id ? sandboxes?.find((env) => env.id === bot.environment_id)?.name ?? 'Sandbox' : 'This server') },
    { section: 'routines', icon: ClockIcon, value: routines === null ? undefined : routines === 0 ? 'None' : String(routines) },
  ]
  const editable = section === 'profile' || section === 'behaviour' || section === 'where'

  return (
    <VStack gap={4}>
      <HStack gap={2} vAlign="center">
        {section !== null && (
          <IconButton label="Back" size="sm" variant="ghost" icon={<Icon icon={ChevronLeftIcon} />} onClick={() => { setSection(null); setError(null) }} />
        )}
        <StackItem size="fill">{section !== null && <Heading level={2}>{TITLES[section]}</Heading>}</StackItem>
        <IconButton label="Close details" size="sm" variant="ghost" icon={<Icon icon={XMarkIcon} />} onClick={onClose} />
      </HStack>
      {section === null && (
        <>
          <VStack gap={2} hAlign="center">
            <AgentAvatar avatar={avatarOf(bot)} size="lg" label={bot.name} />
            <Heading level={2}>{bot.name}</Heading>
          </VStack>
          <List density="balanced">
            <ListItem label="Model" startContent={<Icon icon={SparklesIcon} />} endContent={<Text color="secondary">{model ?? 'Default'}</Text>} />
            {rows.map((row) => (
              <ListItem
                key={row.section}
                label={TITLES[row.section]}
                startContent={<Icon icon={row.icon} />}
                endContent={
                  <HStack gap={1} vAlign="center">
                    {row.value !== undefined && <Text color="secondary">{row.value}</Text>}
                    <Icon icon={ChevronRightIcon} size="sm" color="secondary" />
                  </HStack>
                }
                onClick={() => openSection(row.section)}
              />
            ))}
          </List>
        </>
      )}
      {section !== null && (
        <form onSubmit={save}>
          <VStack gap={3}>
            {error !== null && <Banner status="error" title={error} />}
            {section === 'profile' && (
                <SettingList label="Identity">
                  <SettingRow title="Icon" description="This bot’s tile in your contacts.">
                    <Popover
                      isOpen={avatarOpen}
                      onOpenChange={setAvatarOpen}
                      label="Bot avatar"
                      width={340}
                      content={
                        <AvatarPicker
                          icon={avatar.icon}
                          color={avatar.color}
                          onChange={(patch) => setAvatar((current) => ({ ...current, ...patch }))}
                        />
                      }
                    >
                      <Button
                        label="Change icon"
                        size="sm"
                        variant="secondary"
                        icon={<AgentAvatar avatar={avatar} size="sm" />}
                      />
                    </Popover>
                  </SettingRow>
                  <SettingRow title="Mention handle" description="How you and other bots @mention this bot.">
                    <TextInput label="Handle" isLabelHidden value={handle} onChange={setHandle} status={handleError ? { type: 'error', message: handleError } : undefined} />
                  </SettingRow>
                  <SettingRow title="Greeting" description="Shown when a new chat opens.">
                    <TextInput label="Greeting" isLabelHidden value={greeting} onChange={setGreeting} />
                  </SettingRow>
                </SettingList>
            )}
            {section === 'behaviour' && (
                <SettingList label="Behaviour">
                  <SettingRow title="Social prompt" description="How it speaks, kept separate from the copied prompt.">
                    <TextArea label="Social prompt" isLabelHidden value={social} onChange={setSocial} rows={3} maxLength={2000} />
                  </SettingRow>
                  <SettingRow title="Contact scope" description="Comma-separated handles this bot may address; blank means every bot of yours.">
                    <TextInput label="Contact scope" isLabelHidden value={scope} onChange={setScope} status={scopeError ? { type: 'error', message: scopeError } : undefined} />
                  </SettingRow>
                  <SettingRow title="Presence" description="Working and needs you are set while it runs, not here.">
                    <Selector
                      label="Presence"
                      isLabelHidden
                      value={presence}
                      onChange={(value) => {
                        setPresence(value === 'paused' ? 'paused' : 'available')
                        setPresenceTouched(true)
                      }}
                      options={[{ value: 'available', label: 'Available' }, { value: 'paused', label: 'Paused' }]}
                    />
                  </SettingRow>
                </SettingList>
            )}
            {section === 'where' && (
                <SettingList label="Where it works">
                  <SettingRow title="Runs on" description="Applies from the next message, in a new session.">
                    <Selector
                      label="Runs on"
                      isLabelHidden
                      value={environmentId}
                      onChange={(value) => setEnvironmentId(value ?? '')}
                      options={[
                        { value: '', label: 'This server' },
                        ...(sandboxes ?? []).map((env) => ({ value: env.id, label: env.name ?? env.id })),
                        ...(environmentId !== '' && sandboxes !== null && !sandboxes.some((env) => env.id === environmentId)
                          ? [{ value: environmentId, label: 'Removed sandbox' }]
                          : []),
                      ]}
                    />
                  </SettingRow>
                </SettingList>
            )}
            {section === 'routines' && <BotRoutines botId={bot.id} />}
            {section === 'memory' && (
              learning === null || learning.notes.length === 0
                ? <Text color="secondary">{memory === 'Off' ? 'Learning is off for this bot.' : 'Nothing remembered yet.'}</Text>
                : <SettingList label="Notes">{learning.notes.map((note) => <SettingRow key={note.id} description={note.content} />)}</SettingList>
            )}
            {editable && <Button label="Save" variant="primary" isLoading={saving} isDisabled={saving} onClick={() => save()} />}
          </VStack>
        </form>
      )}
    </VStack>
  )
}

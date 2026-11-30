'use client'

/**
 * A bot's contact-card settings. Only social/profile data is editable here:
 * the copied harness prompt, tools and learning settings stay untouched.
 */
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { Drawer, DrawerHeader } from '@astryxdesign/core/Drawer'
import { HStack } from '@astryxdesign/core/HStack'
import { Layout, LayoutContent, LayoutFooter } from '@astryxdesign/core/Layout'
import { Popover } from '@astryxdesign/core/Popover'
import { Selector } from '@astryxdesign/core/Selector'
import { Text } from '@astryxdesign/core/Text'
import { TextArea } from '@astryxdesign/core/TextArea'
import { TextInput } from '@astryxdesign/core/TextInput'
import { VStack } from '@astryxdesign/core/VStack'
import type { FormEvent } from 'react'
import { useEffect, useState } from 'react'
import { avatarOf, type AgentAvatar as Avatar } from '@/agents/avatar'
import { api, ApiError, isSignedOut } from '@/api/client'
import type { Bot, BotPresence, SandboxEnvironment } from '@/api/types'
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

export function BotSettings({ bot, bots, isOpen, onClose, onSaved }: {
  bot: Bot
  bots: Bot[]
  isOpen: boolean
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
  useEffect(() => {
    if (!isOpen) return
    // A failed list leaves "This server" and the saved choice; the other fields still save.
    Promise.resolve()
      .then(() => api.listSandboxEnvironments())
      .then((list) => setSandboxes(list.data.filter((env) => env.provider === 'sandbox' && canChatIn(env))), () => setSandboxes(null))
  }, [isOpen])
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!isOpen) return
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
  }, [bot, bots, isOpen])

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
        onClose()
      })
      .catch((err: unknown) => {
        if (isSignedOut(err)) return goToLogin()
        setError(err instanceof ApiError ? err.message : 'Could not save the bot settings.')
      })
      .finally(() => setSaving(false))
  }

  const close = () => onClose()
  return (
    <Drawer
      isOpen={isOpen}
      onOpenChange={(open) => { if (!open) close() }}
      label={`${bot.name} settings`}
      width={480}
      purpose="form"
    >
      <Layout
        header={
          <DrawerHeader
            title={`${bot.name} settings`}
            subtitle="How this bot appears and who it may address."
            onOpenChange={(open) => { if (!open) close() }}
          />
        }
        content={
          <LayoutContent>
            <form onSubmit={save}>
              <VStack gap={3}>
                {error !== null && <Banner status="error" title={error} />}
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
                <BotRoutines botId={bot.id} />
              </VStack>
            </form>
          </LayoutContent>
        }
        footer={
          <LayoutFooter>
            <HStack gap={2} vAlign="center" justify="between">
              <Text type="supporting" color="secondary">Its copied prompt and tools are unchanged.</Text>
              <HStack gap={2}>
                <Button label="Cancel" onClick={close} />
                <Button label="Save" variant="primary" isLoading={saving} isDisabled={saving} onClick={() => save()} />
              </HStack>
            </HStack>
          </LayoutFooter>
        }
      />
    </Drawer>
  )
}

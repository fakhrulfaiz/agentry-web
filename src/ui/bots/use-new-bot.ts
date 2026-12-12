'use client'

/** Creates a blank bot and opens its chat, where it sets itself up. */
import { useRouter } from 'next/navigation'
import { useRef, useState } from 'react'
import { api, ApiError, isSignedOut } from '@/api/client'
import { goToLogin } from '@/chat/use-conversation'
import { readModelCookie } from '@/ui/chat/model-cookie'
import { announceBotRosterChanged } from './bot-roster-events'
import { chatHref } from './room-navigation'

export function useNewBot() {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const running = useRef(false)

  const addBot = async () => {
    if (running.current) return
    running.current = true
    setBusy(true)
    setError(null)
    try {
      const bot = await api.createBot({})
      const model = readModelCookie()
      if (model) {
        try {
          await api.updateAgent(bot.id, { model })
        } catch {
          // The bot was created; open it even if the default model could not be applied.
        }
      }
      announceBotRosterChanged()
      router.push(chatHref(bot.id))
    } catch (err) {
      if (isSignedOut(err)) return goToLogin()
      setError(err instanceof ApiError ? err.message : 'Could not create a bot.')
    } finally {
      running.current = false
      setBusy(false)
    }
  }
  return { addBot, busy, error }
}

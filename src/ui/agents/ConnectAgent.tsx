'use client'

/**
 * "Connect an agent" under a brain picker: opens the Connect agents list (install, sign in, default model) over the page,
 * so an agent or bot can be given Claude Code or another one without leaving it. `onChanged` runs when the list may differ.
 */
import { Button } from '@astryxdesign/core/Button'
import { Dialog, DialogHeader } from '@astryxdesign/core/Dialog'
import { Layout, LayoutContent } from '@astryxdesign/core/Layout'
import { useEffect, useRef, useState } from 'react'
import { CodingTools } from '@/ui/settings/CodingTools'
import { HOST_AGENTS_CHANGED } from '@/ui/shared/HostAgentSetup'

export function ConnectAgent({ onChanged }: { onChanged(): void }) {
  const [isOpen, setIsOpen] = useState(false)
  const changed = useRef(onChanged)
  changed.current = onChanged
  useEffect(() => {
    const told = () => changed.current()
    window.addEventListener(HOST_AGENTS_CHANGED, told)
    return () => window.removeEventListener(HOST_AGENTS_CHANGED, told)
  }, [])
  const show = (next: boolean) => { setIsOpen(next); if (!next) changed.current() }
  return (
    <>
      <Button label="Connect an agent" variant="ghost" size="sm" onClick={() => show(true)} />
      {/* Not a FormDialog: the list has forms of its own (a sign-in code, a git name), and a form cannot hold another. */}
      <Dialog isOpen={isOpen} onOpenChange={show} purpose="form" width="min(720px, 96vw)" aria-label="Connect an agent">
        <Layout header={<DialogHeader title="Connect an agent" onOpenChange={show} />} content={<LayoutContent>{isOpen && <CodingTools />}</LayoutContent>} />
      </Dialog>
    </>
  )
}

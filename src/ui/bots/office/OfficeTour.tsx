'use client'

/** The first-visit walkthrough: four short steps, shown once (remembered in this browser). */
import { Button } from '@astryxdesign/core/Button'
import { HStack } from '@astryxdesign/core/HStack'
import { Text } from '@astryxdesign/core/Text'
import { useEffect, useState } from 'react'
import { OfficePanel } from './OfficePanel'

const KEY = 'agentry.office.tour'
const STEPS = [
  { title: 'Your bots, in one room', text: 'Working bots sit at their desks, idle ones rest in the lounge. Click a bot to chat with it.' },
  { title: 'Stations', text: 'The signs around the room open skills, schedules, the mailbox, spend, files, replays and apps.' },
  { title: 'Servers and sites', text: 'Each sandbox is a rack and each published site a stand. Click one to manage it.' },
  { title: 'Get around', text: 'Arrows turn the camera, N jumps to who needs you, the map and Find take you anywhere. Walk in office puts you in the room.' },
]

export function OfficeTour() {
  const [step, setStep] = useState<number | null>(null)
  useEffect(() => {
    try {
      if (window.localStorage.getItem(KEY) === null) setStep(0)
    } catch {
      // Storage blocked: skip the tour.
    }
  }, [])
  if (step === null) return null
  const done = () => {
    try {
      window.localStorage.setItem(KEY, 'done')
    } catch {
      // Remembering is a convenience.
    }
    setStep(null)
  }
  const current = STEPS[step]!
  return (
    <OfficePanel label="Office tour" title={current.title} onClose={done}>
      <Text>{current.text}</Text>
      <HStack gap={2} vAlign="center" hAlign="between">
        <Text type="supporting" color="secondary">{step + 1} of {STEPS.length}</Text>
        <Button label={step === STEPS.length - 1 ? 'Done' : 'Next'} onClick={() => (step === STEPS.length - 1 ? done() : setStep(step + 1))} />
      </HStack>
    </OfficePanel>
  )
}

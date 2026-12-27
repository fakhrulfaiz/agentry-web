'use client'

/** A past question or approval in a chat: one line and how it ended; a long one opens to the whole text. */
import { Collapsible } from '@astryxdesign/core/Collapsible'
import { Text } from '@astryxdesign/core/Text'
import type { ActionRecord } from '@/api/types'
import { actionRecordLine } from '@/chat/action-record'

const LINE = 80

/** The opening of a long prompt: what comes before its first ":" or sentence end, else its first words. */
function opening(prompt: string): string {
  const stop = /[:\n]|\. /u.exec(prompt)
  if (stop !== null && stop.index > 0 && stop.index <= LINE) return prompt.slice(0, stop.index)
  const cut = prompt.slice(0, LINE)
  return `${cut.slice(0, cut.lastIndexOf(' ') > 0 ? cut.lastIndexOf(' ') : LINE)}…`
}

export function ActionRecordLine({ prompt, action }: { prompt: string; action: ActionRecord | undefined }) {
  if (prompt.length <= LINE) return <>{actionRecordLine(prompt, action)}</>
  return (
    <Collapsible chevronPosition="start" defaultIsOpen={false} trigger={<Text type="supporting">{actionRecordLine(opening(prompt), action)}</Text>}>
      <Text type="supporting" color="secondary">{prompt}</Text>
    </Collapsible>
  )
}

'use client'

/**
 * "Hand over all coding" for an agent or bot: its own file-writing and command tools are removed and coding goes to a
 * signed-in coding tool. Disabled, with the reason, until delegation is on and a coding tool is signed in.
 */
import { Switch } from '@astryxdesign/core/Switch'
import { useEffect, useState } from 'react'
import { codingTools } from '@/coding/tools'
import { SettingList, SettingRow } from '@/ui/shared/SettingList'

/** The words under the switch when it cannot be turned on, or `null`. */
export function handOverBlock(delegationOn: boolean, signedIn: boolean | null): string | null {
  if (!delegationOn) return 'Turn on delegation first'
  if (signedIn === false) return 'Sign in to a connected agent first'
  return null
}

export function HandOverCoding({ value, onChange, delegationOn }: { value: boolean; onChange(next: boolean): void; delegationOn: boolean }) {
  const [signedIn, setSignedIn] = useState<boolean | null>(null)
  useEffect(() => {
    let alive = true
    codingTools.list().then(
      (list) => { if (alive) setSignedIn(Array.isArray(list?.data) ? list.data.some((t) => t.signed_in) : null) },
      () => { if (alive) setSignedIn(null) },
    )
    return () => { alive = false }
  }, [])
  const block = handOverBlock(delegationOn, signedIn)
  // A saved On stays switchable off even when the reason to block appears.
  const disabled = block !== null && !value
  return (
    <SettingList>
      <SettingRow title={block !== null && disabled ? block : undefined}>
        <Switch label="Hand over all coding" value={value} onChange={onChange} isDisabled={disabled} />
      </SettingRow>
    </SettingList>
  )
}

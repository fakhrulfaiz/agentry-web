'use client'

/** The Approvals setting of an agent or bot: the three levels and its Always allowed list with Remove. */
import { XMarkIcon } from '@heroicons/react/24/outline'
import { Icon } from '@astryxdesign/core/Icon'
import { IconButton } from '@astryxdesign/core/IconButton'
import { Button } from '@astryxdesign/core/Button'
import { HStack } from '@astryxdesign/core/HStack'
import { Text } from '@astryxdesign/core/Text'
import { VStack } from '@astryxdesign/core/VStack'
import type { ApprovalMode } from '@/api/types'
import { APPROVAL_LEVELS, describeAllowKey } from '@/approvals/levels'
import { SettingList, SettingRow } from './SettingList'

export function ApprovalsSetting({ mode, alwaysAllow, onMode, onAlwaysAllow }: {
  mode: ApprovalMode
  alwaysAllow: string[]
  onMode(mode: ApprovalMode): void
  onAlwaysAllow(keys: string[]): void
}) {
  return (
    <VStack gap={4}>
      <SettingList label="Approvals">
        {APPROVAL_LEVELS.map((level) => (
          <SettingRow key={level.value} title={level.title} description={level.description}
            control={
              <Button
                label={mode === level.value ? 'Selected' : 'Choose'}
                aria-label={`${level.title}${mode === level.value ? ' (selected)' : ''}`}
                aria-pressed={mode === level.value}
                size="sm"
                variant={mode === level.value ? 'primary' : 'secondary'}
                onClick={() => onMode(level.value)}
              />
            }
          />
        ))}
      </SettingList>
      <SettingList label="Always allowed">
        <SettingRow title="Always allowed">
          {alwaysAllow.length === 0 ? (
            <Text type="supporting" color="secondary">Nothing yet. Use Always allow on an approval card.</Text>
          ) : (
            <VStack gap={1}>
              {alwaysAllow.map((key) => (
                <HStack key={key} gap={2} vAlign="center">
                  <Text>{describeAllowKey(key)}</Text>
                  <IconButton label={`Remove ${describeAllowKey(key)}`} tooltip="Remove" icon={<Icon icon={XMarkIcon} size="sm" />} size="sm" variant="ghost" onClick={() => onAlwaysAllow(alwaysAllow.filter((k) => k !== key))} />
                </HStack>
              ))}
            </VStack>
          )}
        </SettingRow>
      </SettingList>
    </VStack>
  )
}


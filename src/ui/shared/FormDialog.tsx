'use client'

/**
 * A dialog with one anatomy: title and subtitle with a close button, the fields, then a footer with what
 * happens next on the left and Cancel plus the action on the right. Opening and closing animate (astryx).
 */
import { Button } from '@astryxdesign/core/Button'
import { Dialog, DialogHeader } from '@astryxdesign/core/Dialog'
import { HStack } from '@astryxdesign/core/HStack'
import { Layout, LayoutContent, LayoutFooter, StackItem } from '@astryxdesign/core/Layout'
import { Text } from '@astryxdesign/core/Text'
import { VStack } from '@astryxdesign/core/VStack'
import { type FormEvent, type ReactNode, useId } from 'react'

export interface FormDialogAction {
  label: string
  variant?: 'primary' | 'destructive'
  isLoading?: boolean
  isDisabled?: boolean
  /** Omit to submit the form (the dialog's `onSubmit`). */
  onClick?(): void
}

export function FormDialog({
  isOpen,
  onClose,
  title,
  subtitle,
  width = 480,
  label,
  note,
  action,
  cancel,
  hideCancel = false,
  isBusy = false,
  onSubmit,
  children,
}: {
  isOpen: boolean
  onClose(): void
  title: string
  subtitle?: string
  width?: number | string
  /** Accessible name when it should differ from the title. */
  label?: string
  note?: string
  action: FormDialogAction
  /** Replaces "Cancel" (e.g. "Discard"). */
  cancel?: { label: string; onClick(): void }
  /** A dialog with one button (the action) and no Cancel. */
  hideCancel?: boolean
  /** While true the dialog cannot be closed. */
  isBusy?: boolean
  onSubmit?(event: FormEvent<HTMLFormElement>): void
  children: ReactNode
}) {
  const formId = useId()
  const noteId = useId()
  const close = (open: boolean) => {
    if (!open && !isBusy) onClose()
  }
  return (
    <Dialog isOpen={isOpen} onOpenChange={close} purpose="form" width={width} aria-label={label}>
      <Layout
        header={<DialogHeader title={title} subtitle={subtitle} onOpenChange={close} />}
        content={
          <LayoutContent>
            <form id={formId} noValidate onSubmit={onSubmit ?? ((e) => e.preventDefault())}>
              <VStack gap={4}>{children}</VStack>
            </form>
          </LayoutContent>
        }
        footer={
          <LayoutFooter hasDivider>
            <HStack gap={2} vAlign="center" wrap="wrap">
              <StackItem size="fill">
                {note !== undefined && <Text id={noteId} type="supporting" color="secondary">{note}</Text>}
              </StackItem>
              {!hideCancel && <Button label={cancel?.label ?? 'Cancel'} variant="ghost" onClick={cancel?.onClick ?? onClose} isDisabled={isBusy} />}
              <Button
                label={action.label}
                variant={action.variant ?? 'primary'}
                isLoading={action.isLoading}
                isDisabled={action.isDisabled}
                {...(note !== undefined && action.isDisabled ? { 'aria-describedby': noteId } : {})}
                {...(action.onClick ? { onClick: action.onClick } : { type: 'submit' as const, form: formId })}
              />
            </HStack>
          </LayoutFooter>
        }
      />
    </Dialog>
  )
}

'use client'

/** Manual task creation: the shared task form, prefilled from `?template=<id>` when given. */
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { Center } from '@astryxdesign/core/Center'
import { HStack } from '@astryxdesign/core/HStack'
import { Heading } from '@astryxdesign/core/Heading'
import { Text } from '@astryxdesign/core/Text'
import { VStack } from '@astryxdesign/core/VStack'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { useSectionHref } from '@/ui/shell/section-href'
import { api, ApiError, isSignedOut } from '@/api/client'
import { describeTiming } from '@/schedule/describe'
import { goToLogin } from '@/chat/use-conversation'
import { EMPTY_FORM, ScheduleFormError, browserTimeZone, formToTiming, type ScheduleFormValues } from '@/schedule/form'
import { TEMPLATES, templateValues } from '@/schedule/templates'
import { ScheduleFields, type ScheduleFieldErrors } from '@/ui/scheduled/ScheduleFields'
import { PageTitle } from '@/ui/shared/PageTitle'

/** When the task will run, in words; null while the fields are not yet a valid time. */
function sentenceOf(values: ScheduleFormValues): string | null {
  try {
    return describeTiming(formToTiming(values), 'en-US', values.timeZone)
  } catch {
    return null
  }
}

export function NewSchedule({ templateId }: { templateId?: string }) {
  const router = useRouter()
  const href = useSectionHref()
  const [values, setValues] = useState<ScheduleFormValues>(() => {
    const template = TEMPLATES.find((one) => one.id === templateId)
    return template
      ? templateValues(template, browserTimeZone())
      : { ...EMPTY_FORM, timeZone: browserTimeZone() }
  })
  const [errors, setErrors] = useState<ScheduleFieldErrors>({})
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const sentence = sentenceOf(values)

  const create = async () => {
    const fieldErrors: ScheduleFieldErrors = {}
    if (values.title.trim() === '') fieldErrors.title = 'Enter a name.'
    if (values.prompt.trim() === '') fieldErrors.prompt = 'Enter an instruction.'
    setErrors(fieldErrors)
    setError(null)
    if (fieldErrors.title || fieldErrors.prompt) return
    setSaving(true)
    try {
      const created = await api.createSchedule({
        title: values.title.trim(),
        prompt: values.prompt,
        timing: formToTiming(values),
        ...(values.notifyOnFinish ? { notify_on_finish: true } : {}),
      })
      router.push(href(`/scheduled/${encodeURIComponent(created.id)}`))
    } catch (err) {
      if (err instanceof ApiError && isSignedOut(err)) {
        goToLogin()
        return
      }
      setError(
        err instanceof ApiError || err instanceof ScheduleFormError ? err.message : 'Could not create the task.',
      )
      setSaving(false)
    }
  }

  return (
    <Center axis="horizontal" paddingBlock={10}>
      <VStack gap={4} width="100%" maxWidth={640}>
        <PageTitle>
          New scheduled task
        </PageTitle>
        {error !== null && <Banner status="error" title={error} isDismissable onDismiss={() => setError(null)} />}
        <ScheduleFields
          values={values}
          errors={errors}
          onChange={(patch) => setValues((current) => ({ ...current, ...patch }))}
        />
        {sentence !== null && <Text type="supporting" color="secondary" role="status">{`Runs: ${sentence}`}</Text>}
        <HStack gap={2} justify="end">
          <Button label="Cancel" onClick={() => router.push(href('/scheduled'))} />
          <Button label="Create" variant="primary" isDisabled={saving} onClick={() => void create()} />
        </HStack>
      </VStack>
    </Center>
  )
}

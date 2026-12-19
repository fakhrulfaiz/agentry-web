'use client'

/**
 * Runs one tool by hand: a form made from the tool's input schema, then the answer.
 */
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { CodeBlock } from '@astryxdesign/core/CodeBlock'
import { HStack } from '@astryxdesign/core/HStack'
import { Selector } from '@astryxdesign/core/Selector'
import { Switch } from '@astryxdesign/core/Switch'
import { TextArea } from '@astryxdesign/core/TextArea'
import { TextInput } from '@astryxdesign/core/TextInput'
import { VStack } from '@astryxdesign/core/VStack'
import { type FormEvent, useState } from 'react'
import { isSignedOut } from '@/api/client'
import { goToLogin } from '@/chat/use-conversation'
import { fieldsOf, readArguments, type ToolField } from '@/plugins/tool-schema'

export type ToolRun = (args: Record<string, unknown>) => Promise<{ ok: true; result: unknown } | { ok: false; error: { message: string } }>

type Outcome = { ok: true; text: string } | { ok: false; message: string }

function Field({ field, value, onChange }: { field: ToolField; value: string; onChange(next: string): void }) {
  const common = { label: field.name, isRequired: field.required, ...(field.description ? { description: field.description } : {}) }
  if (field.kind === 'boolean') return <Switch label={field.name} value={value === 'true'} onChange={(on) => onChange(on ? 'true' : 'false')} {...(field.description ? { description: field.description } : {})} />
  if (field.kind === 'choice') return <Selector {...common} options={field.options} value={value === '' ? null : value} hasClear onChange={(next) => onChange(next ?? '')} />
  if (field.kind === 'json') return <TextArea {...common} rows={3} placeholder="JSON" value={value} onChange={onChange} />
  return <TextInput {...common} placeholder={field.kind === 'list' ? 'One, two, three' : field.kind === 'number' ? '0' : ''} value={value} onChange={onChange} />
}

export function ToolTry({ parameters, warning, run }: { parameters: Record<string, unknown> | null; warning: string; run: ToolRun }) {
  // Without a schema the arguments are typed as one JSON object.
  const fields = parameters === null ? null : fieldsOf(parameters)
  const [values, setValues] = useState<Record<string, string>>({})
  const [raw, setRaw] = useState('{}')
  const [busy, setBusy] = useState(false)
  const [outcome, setOutcome] = useState<Outcome | null>(null)

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    const args = readArguments(fields, values, raw)
    if (!args.ok) return setOutcome({ ok: false, message: args.message })
    setBusy(true)
    setOutcome(null)
    try {
      const answer = await run(args.value)
      setOutcome(answer.ok ? { ok: true, text: JSON.stringify(answer.result, null, 2) ?? 'null' } : { ok: false, message: answer.error.message })
    } catch (e) {
      if (isSignedOut(e)) return goToLogin()
      setOutcome({ ok: false, message: e instanceof Error ? e.message : 'The tool could not be run.' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} noValidate aria-label="Try it">
      <VStack gap={3}>
        {fields === null ? (
          <TextArea label="Arguments (JSON)" rows={4} value={raw} onChange={setRaw} />
        ) : (
          fields.map((field) => <Field key={field.name} field={field} value={values[field.name] ?? ''} onChange={(next) => setValues((all) => ({ ...all, [field.name]: next }))} />)
        )}
        <Banner status="warning" title={warning} />
        <HStack>
          <Button label="Run" type="submit" isLoading={busy} />
        </HStack>
        {outcome?.ok === false && <Banner status="error" title={outcome.message} />}
        {outcome?.ok === true && <CodeBlock code={outcome.text} language="json" title="Result" hasLanguageLabel={false} isWrapped maxHeight={320} width="100%" size="sm" />}
      </VStack>
    </form>
  )
}

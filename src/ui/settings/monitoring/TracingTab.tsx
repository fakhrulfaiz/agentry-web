'use client'

/**
 * Monitoring → Tracing: where traces are sent (OTLP over HTTP). Header values are never returned: saved headers are
 * sent only when the person changes them, and a change means every value is typed again (the API replaces them all).
 */
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { HStack } from '@astryxdesign/core/HStack'
import { Icon } from '@astryxdesign/core/Icon'
import { IconButton } from '@astryxdesign/core/IconButton'
import { StackItem } from '@astryxdesign/core/Layout'
import { Skeleton } from '@astryxdesign/core/Skeleton'
import { Switch } from '@astryxdesign/core/Switch'
import { Text } from '@astryxdesign/core/Text'
import { TextInput } from '@astryxdesign/core/TextInput'
import { VStack } from '@astryxdesign/core/VStack'
import { PlusIcon, XMarkIcon } from '@heroicons/react/24/outline'
import { useEffect, useRef, useState } from 'react'
import { api } from '@/api/client'
import type { TracingInput, TracingSettings, TracingTest } from '@/api/types'
import { ago } from '@/ui/sandboxes/overview'
import { failureText } from '../ops-words'

interface Row { key: number; name: string; value: string; saved: boolean }

const host = (url: string) => {
  try { return new URL(url).host } catch { return '' }
}

export function TracingTab() {
  const [saved, setSaved] = useState<TracingSettings | null>(null)
  const [enabled, setEnabled] = useState(false)
  const [url, setUrl] = useState('')
  const [includeText, setIncludeText] = useState(false)
  const [rows, setRows] = useState<Row[]>([])
  const [error, setError] = useState<string | null>(null)
  const [test, setTest] = useState<TracingTest | null>(null)
  const [busy, setBusy] = useState<'save' | 'test' | null>(null)
  const [done, setDone] = useState(false)
  const nextKey = useRef(0)

  const adopt = (next: TracingSettings) => {
    setSaved(next)
    setEnabled(next.enabled)
    setUrl(next.url)
    setIncludeText(next.include_text)
    setRows(next.header_names.map((name) => ({ key: nextKey.current++, name, value: '', saved: true })))
  }
  useEffect(() => {
    let live = true
    api.getTracing().then((next) => { if (live) adopt(next) }, (e) => { if (live) setError(failureText(e, 'Could not load tracing.')) })
    return () => { live = false }
  }, [])

  if (saved === null) return error === null ? <Skeleton height={160} /> : <Banner status="error" title={error} />

  const filled = rows.filter((row) => row.name.trim() !== '' || row.value !== '')
  const headersChanged = filled.length !== saved.header_names.length
    || filled.some((row) => row.value !== '' || !row.saved || !saved.header_names.includes(row.name))
  const dropsSaved = !headersChanged && saved.header_names.length > 0 && host(url.trim()) !== host(saved.url) && saved.url !== ''

  function input(): TracingInput | null {
    setDone(false)
    setTest(null)
    const body: TracingInput = { enabled, url: url.trim(), include_text: includeText }
    if (headersChanged) {
      const missing = filled.find((row) => row.name.trim() === '' || row.value === '')
      if (missing) {
        setError(missing.name.trim() === '' ? 'Give every header a name.' : `Type the value of ${missing.name.trim()} again, or remove it.`)
        return null
      }
      body.headers = Object.fromEntries(filled.map((row) => [row.name.trim(), row.value]))
    }
    setError(null)
    return body
  }

  async function run(kind: 'save' | 'test') {
    const body = input()
    if (!body) return
    setBusy(kind)
    try {
      if (kind === 'test') setTest(await api.testTracing(body))
      else {
        adopt(await api.saveTracing(body))
        setDone(true)
      }
    } catch (e) {
      setError(failureText(e, kind === 'test' ? 'Could not run the test.' : 'Could not save.'))
    } finally {
      setBusy(null)
    }
  }

  const change = (key: number, part: Partial<Row>) => setRows((current) => current.map((row) => (row.key === key ? { ...row, ...part } : row)))

  return (
    <VStack gap={4}>
      <Switch label="Send traces" value={enabled} onChange={setEnabled} />
      <TextInput label="Address" type="url" description="OTLP over HTTP, for example http://localhost:4318/v1/traces" value={url} onChange={setUrl} width="100%" autoComplete="off" />
      <VStack gap={2} role="group" aria-label="Headers">
        <Text weight="medium">Headers</Text>
        {rows.map((row) => {
          const what = row.name === '' ? 'header' : row.name
          return (
            <HStack key={row.key} gap={2} vAlign="center">
              <StackItem size="fill"><TextInput label={`Name of ${what}`} isLabelHidden placeholder="Name" value={row.name} onChange={(name) => change(row.key, { name, saved: false })} width="100%" autoComplete="off" /></StackItem>
              <StackItem size="fill"><TextInput label={`Value of ${what}`} isLabelHidden type="password" placeholder={row.saved ? 'Saved' : 'Value'} value={row.value} onChange={(value) => change(row.key, { value })} width="100%" autoComplete="off" /></StackItem>
              <IconButton label={`Remove ${what}`} tooltip="Remove" variant="ghost" size="sm" icon={<Icon icon={XMarkIcon} size="sm" />} onClick={() => setRows((current) => current.filter((r) => r.key !== row.key))} />
            </HStack>
          )
        })}
        <HStack><Button label="Add header" icon={<Icon icon={PlusIcon} size="sm" />} size="sm" onClick={() => setRows((current) => [...current, { key: nextKey.current++, name: '', value: '', saved: false }])} /></HStack>
        {dropsSaved && <Banner status="warning" title="The address moved to another host, so saving removes the saved headers. Type them again to keep them." />}
      </VStack>
      <Switch label="Include chat text" description="Prompts, replies and tool results are sent to that address." value={includeText} onChange={setIncludeText} />
      {error !== null && <Banner status="error" title={error} />}
      {test !== null && (test.ok
        ? <Banner status="success" title={`The address accepted the test${test.status === null ? '' : ` (${test.status})`}.`} />
        : <Banner status="error" title={`Test failed: ${test.error ?? `status ${test.status}`}`} />)}
      <HStack gap={3} vAlign="center" wrap="wrap">
        <Button label="Save" variant="primary" isLoading={busy === 'save'} isDisabled={busy !== null || (enabled && url.trim() === '')} onClick={() => void run('save')} />
        <Button label="Test" isLoading={busy === 'test'} isDisabled={busy !== null || url.trim() === ''} onClick={() => void run('test')} />
        {done && <Text type="supporting" color="secondary" role="status">Saved.</Text>}
      </HStack>
      <Text type="supporting" color="secondary">{saved.last_sent_at === null ? 'Nothing sent yet.' : `Last sent ${ago(saved.last_sent_at)}.`}</Text>
      {saved.last_error !== null && <Banner status="error" title={`Last error: ${saved.last_error}`} />}
    </VStack>
  )
}

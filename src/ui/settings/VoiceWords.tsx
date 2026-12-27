'use client'

/** Settings, Voice, Your words: names the speech model does not know, and what it writes instead. */
import { Button } from '@astryxdesign/core/Button'
import { HStack } from '@astryxdesign/core/HStack'
import { TextInput } from '@astryxdesign/core/TextInput'
import { Token } from '@astryxdesign/core/Token'
import { useToast } from '@astryxdesign/core/Toast'
import { useEffect, useState, type FormEvent } from 'react'
import { api } from '@/api/client'
import type { VoiceWord } from '@/api/types'
import { FormDialog } from '@/ui/shared/FormDialog'
import { SettingRow } from '@/ui/shared/SettingList'

export function VoiceWords() {
  const toast = useToast()
  /** `null`: not read, or an API without them. */
  const [words, setWords] = useState<VoiceWord[] | null>(null)
  /** The word being changed; an empty one is new. */
  const [edited, setEdited] = useState<VoiceWord | null>(null)
  const [word, setWord] = useState('')
  const [heard, setHeard] = useState('')
  const [isBusy, setBusy] = useState(false)
  useEffect(() => {
    let over = false
    void Promise.resolve().then(() => api.voiceWords()).then((list) => { if (!over && Array.isArray(list)) setWords(list) }, () => undefined)
    return () => { over = true }
  }, [])
  if (words === null) return null

  const open = (one: VoiceWord) => { setEdited(one); setWord(one.word); setHeard(one.heard.join(', ')) }
  const save = async (next: VoiceWord[]) => {
    setBusy(true)
    try {
      setWords(await api.setVoiceWords(next))
      setEdited(null)
    } catch (error) {
      toast({ type: 'error', body: error instanceof Error ? error.message : 'That could not be saved.' })
    } finally {
      setBusy(false)
    }
  }
  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (word.trim() === '') return
    const next = { word: word.trim(), heard: heard.split(',').map((one) => one.trim()).filter((one) => one !== '') }
    void save([...words.filter((one) => one.word !== edited?.word && one.word !== next.word), next])
  }
  return (
    <SettingRow title="Your words" control={<Button label="Add word" size="sm" variant="secondary" onClick={() => open({ word: '', heard: [] })} />}>
      {words.length > 0 && (
        <HStack gap={1} wrap="wrap">
          {words.map((one) => <Token key={one.word} label={one.word} onClick={() => open(one)} onRemove={() => void save(words.filter((other) => other !== one))} />)}
        </HStack>
      )}
      <FormDialog isOpen={edited !== null} onClose={() => setEdited(null)} title={edited?.word ? 'Change word' : 'Add word'} isBusy={isBusy} onSubmit={submit} action={{ label: 'Save', isLoading: isBusy, isDisabled: word.trim() === '' }}>
        <TextInput label="Word" value={word} onChange={setWord} placeholder="Termphin" hasAutoFocus />
        <TextInput label="Written wrong as" isOptional value={heard} onChange={setHeard} placeholder="term fin, dolphin" />
      </FormDialog>
    </SettingRow>
  )
}

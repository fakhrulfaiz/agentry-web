'use client'

/**
 * Brain and Model, side by side: who answers (Agentry, an agent, an external agent), then which of that brain's own models.
 * There is no Model picker while the default is followed or when the brain offers no choice. Another brain always starts on
 * its default model. Used by the agent form, bot details, the default brain and the composer; no bot imports.
 */
import { HStack } from '@astryxdesign/core/HStack'
import { Selector } from '@astryxdesign/core/Selector'
import { StackItem } from '@astryxdesign/core/Stack'
import * as stylex from '@stylexjs/stylex'
import { brainName, brainRows, brainValue, DEFAULT_MODEL, entryOf, isOutside, modelRows, parseBrainValue, type Brain, type PickerOption } from '@/coding/brain'
import type { Harness } from '@/coding/tools'
import { useBrainModels } from '@/coding/use-brain-models'
import { brainIcon } from './brain-options'

const FOLLOW = 'follow'
const AGENTRY = 'agentry'
const SEARCH_FROM = 8

const styles = stylex.create({
  field: { minInlineSize: 0, flexBasis: 0 },
  // A brain has a logo beside its name.
  wide: { flexGrow: 5 },
  narrow: { flexGrow: 4 },
  setting: { inlineSize: 200, maxInlineSize: '100%' },
  // In the composer names are cut on phones, where the brain is its logo only, so Send stays on screen.
  brain: { flexShrink: 0, maxInlineSize: 200 },
  model: { flexShrink: 1, minInlineSize: 0, maxInlineSize: { default: null, '@media (max-width: 640px)': '28vw' }, overflow: 'hidden' },
  modelRoomy: { maxInlineSize: { default: null, '@media (max-width: 640px)': '46vw' } },
  chosen: { display: 'inline-flex', alignItems: 'center', gap: 6, minInlineSize: 0, minBlockSize: 22 },
  name: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', display: { default: 'inline', '@media (max-width: 640px)': 'none' } },
})

export interface BrainPickersProps {
  /** Who answers: null is Agentry's own loop, `default` follows the owner's default. */
  value: Brain | null | 'default'
  /** The owner's default when it is not Agentry's own loop: offered as "Follow my default". Without one, following it is Agentry. */
  standard?: Brain | null
  harnesses: readonly Harness[]
  /** The models of Agentry's own loop; absent where they are not chosen. */
  own?: { model: string; options: PickerOption[]; isLoading?: boolean }
  /** `ownModel` is set when only the model of Agentry's own loop changed. */
  onChange?: ((brain: Brain | null | 'default', ownModel?: string) => void) | undefined
  /** `field`: labelled, in a form. `setting`: on a settings row. `composer`: bare, beside Send. */
  look?: 'field' | 'setting' | 'composer'
  /** Offer only Agentry and the external agents (a new chat). */
  only?: 'external' | undefined
  isLoading?: boolean
  isDisabled?: boolean
  disabledMessage?: string | undefined
  /** `composer`: the row has nothing else on it, so a model's name may be longer. */
  isRoomy?: boolean
}

export function BrainPickers({ value, standard = null, harnesses, own, onChange, look = 'field', only, isLoading = false, isDisabled = false, disabledMessage, isRoomy = false }: BrainPickersProps) {
  const follows = value === 'default' && standard !== null
  const brain = value === 'default' ? null : value
  const { look: answer, isLoading: isAsking } = useBrainModels(brain, harnesses)
  const withIcon = (option: PickerOption) => ({ ...option, icon: brainIcon(parseBrainValue(option.value) ?? null, option.label) })
  const { agents, external } = brainRows(harnesses, brain)
  const defaultName = standard === null ? '' : brainName(standard, harnesses)
  const first = [
    ...(standard === null ? [] : [{ value: FOLLOW, label: `Follow my default (${defaultName})`, icon: brainIcon(standard, defaultName) }]),
    { value: AGENTRY, label: 'Agentry', icon: brainIcon(null) },
    ...(only === 'external' ? [] : agents.map(withIcon)),
  ]
  const count = first.length + external.length
  const ownModels = brain === null && !follows ? own : undefined
  const rows = brain === null ? ownModels?.options ?? null : modelRows(brain, entryOf(brain, harnesses), answer) ?? (isAsking ? [{ value: DEFAULT_MODEL, label: 'Default' }] : null)
  const problem = answer?.ok === false ? answer.error : undefined
  const isOff = isLoading || isDisabled || onChange === undefined
  const shared = {
    isLabelHidden: look !== 'field',
    size: look === 'field' ? 'md' as const : 'sm' as const,
    variant: ({ field: 'input', setting: 'secondary', composer: 'ghost' } as const)[look],
    isDisabled: isOff,
    ...(isOff && disabledMessage !== undefined ? { disabledMessage } : {}),
  }

  // With nobody but Agentry to choose, only its models are a choice.
  const brainPicker = count > 1 && (
    <Selector
      {...shared}
      label="Brain"
      options={external.length === 0 ? first : [...first, { type: 'section' as const, title: 'External agents', options: external.map(withIcon) }]}
      value={follows ? FOLLOW : brain === null ? AGENTRY : brainValue(brain)}
      hasSearch={count > SEARCH_FROM}
      isLoading={isLoading}
      {...(look === 'composer' ? { renderValue: (option: { label?: string }) => <span {...stylex.props(styles.chosen)}>{brainIcon(brain, option.label)}<span data-composer-brain="" {...stylex.props(styles.name)}>{option.label}</span></span> } : {})}
      onChange={(next: string) => onChange?.(next === FOLLOW ? 'default' : parseBrainValue(next) ?? null)}
    />
  )
  const modelPicker = rows !== null && (
    <Selector
      {...shared}
      label="Model"
      options={rows}
      value={brain === null ? ownModels?.model ?? '' : brain.model ?? DEFAULT_MODEL}
      placeholder="Model"
      hasSearch={rows.length > SEARCH_FROM}
      isLoading={isLoading || (brain === null ? ownModels?.isLoading === true : isAsking)}
      {...(problem === undefined || look === 'composer' ? {} : { status: { type: 'warning' as const, message: problem } })}
      onChange={(next: string) => {
        if (brain === null) onChange?.(value === 'default' ? 'default' : null, next)
        else onChange?.({ ...brain, model: next === DEFAULT_MODEL ? null : next })
      }}
    />
  )
  if (look === 'composer') {
    return (
      <>
        {brainPicker && <StackItem xstyle={styles.brain}>{brainPicker}</StackItem>}
        {modelPicker && <StackItem xstyle={[styles.model, isRoomy && styles.modelRoomy]}>{modelPicker}</StackItem>}
      </>
    )
  }
  return (
    <HStack gap={look === 'field' ? 3 : 2} vAlign="start" wrap={look === 'field' ? 'nowrap' : 'wrap'}>
      {[brainPicker, modelPicker].map((picker, index) => picker && <StackItem key={index} {...(look === 'field' ? { size: 'fill' as const, xstyle: [styles.field, index === 0 ? styles.wide : styles.narrow] } : { xstyle: styles.setting })}>{picker}</StackItem>)}
    </HStack>
  )
}

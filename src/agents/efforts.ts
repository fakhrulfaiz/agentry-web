import type { EffortChoice } from './form'

/** The choices of a Reasoning effort picker, for agents and bots. */
export const EFFORTS: { value: EffortChoice; label: string }[] = [
  { value: 'auto', label: 'Auto' }, { value: 'low', label: 'Low' }, { value: 'medium', label: 'Medium' }, { value: 'high', label: 'High' },
]

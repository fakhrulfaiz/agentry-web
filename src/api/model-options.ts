import type { ModelOption } from './types'

/** Ids of the models that can be used now. */
export const availableIds = (models: readonly ModelOption[]): string[] => models.filter((model) => model.available).map((model) => model.id)

/**
 * Selector options for a model list: an unavailable model is disabled with its reason beneath.
 * `keep` (the model already chosen) stays in the list even when the list lacks it.
 */
export function modelSelectorOptions(
  models: readonly ModelOption[],
  keep?: string | null,
  label: (id: string) => string = (id) => id,
): Array<{ value: string; label: string; description?: string; disabled?: boolean }> {
  const all = keep && !models.some((model) => model.id === keep) ? [{ id: keep, available: true }, ...models] : models
  return all.map((model) => (model.available
    ? { value: model.id, label: label(model.id) }
    : { value: model.id, label: label(model.id), disabled: true, ...(model.reason ? { description: model.reason } : {}) }))
}

/** The list with `stored` first when it is missing (a chat keeps naming its own model). */
export function withStored(models: readonly ModelOption[], stored: string | undefined): ModelOption[] {
  return stored && !models.some((model) => model.id === stored) ? [{ id: stored, available: true }, ...models] : [...models]
}

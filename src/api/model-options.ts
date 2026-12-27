import type { ModelOption } from './types'

/** A model on a person's own computer: `<computer>/<program>/<model>`. Other ids stay as they are. */
const OWN = /^[0-9a-f]{12}\/(?:ollama|lmstudio)\/(.+)$/u
export const isOwnModel = (id: string): boolean => OWN.test(id)
export const ownModelName = (id: string): string => { const name = OWN.exec(id)?.[1]; return name === undefined ? id : `${name} (own computer)` }

/** Ids of the models that can be used now. */
export const availableIds = (models: readonly ModelOption[]): string[] => models.filter((model) => model.available).map((model) => model.id)

/**
 * Selector options for a model list: an unavailable model is disabled with its reason beneath.
 * `keep` (the model already chosen) stays in the list even when the list lacks it.
 */
export function modelSelectorOptions(
  models: readonly ModelOption[],
  keep?: string | null,
  label: (id: string) => string = ownModelName,
): Array<{ value: string; label: string; description?: string; disabled?: boolean }> {
  const all = keep && !models.some((model) => model.id === keep) ? [{ id: keep, available: true }, ...models] : models
  return all.map((model) => (model.available
    ? { value: model.id, label: model.name ?? label(model.id) }
    : { value: model.id, label: model.name ?? label(model.id), disabled: true, ...(model.reason ? { description: model.reason } : {}) }))
}

/** The list with `stored` first when it is missing (a chat keeps naming its own model). */
export function withStored(models: readonly ModelOption[], stored: string | undefined): ModelOption[] {
  return stored && !models.some((model) => model.id === stored) ? [{ id: stored, available: true }, ...models] : [...models]
}

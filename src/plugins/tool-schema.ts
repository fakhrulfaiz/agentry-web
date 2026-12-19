/** A tool's input schema (JSON Schema) as form fields, and the filled form back as arguments. */

export type ToolField = { name: string; required: boolean; description?: string } & (
  | { kind: 'text' | 'number' | 'boolean' | 'list' | 'json' }
  | { kind: 'choice'; options: string[] }
)

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)

function typed(property: Record<string, unknown>): Record<string, unknown> {
  const variants = Array.isArray(property.anyOf) ? property.anyOf.filter(isRecord).filter((v) => v.type !== 'null') : []
  return variants.length === 1 ? { ...property, ...variants[0] } : property
}

/** The schema's properties, required ones first. */
export function fieldsOf(schema: Record<string, unknown>): ToolField[] {
  const properties = isRecord(schema.properties) ? schema.properties : {}
  const required = new Set(Array.isArray(schema.required) ? schema.required : [])
  return Object.entries(properties)
    .map(([name, raw]): ToolField => {
      const property = typed(isRecord(raw) ? raw : {})
      const base = { name, required: required.has(name), ...(typeof property.description === 'string' ? { description: property.description } : {}) }
      const options = Array.isArray(property.enum) ? property.enum.filter((v): v is string => typeof v === 'string') : []
      if (options.length > 0) return { ...base, kind: 'choice', options }
      if (property.type === 'string') return { ...base, kind: 'text' }
      if (property.type === 'integer' || property.type === 'number') return { ...base, kind: 'number' }
      if (property.type === 'boolean') return { ...base, kind: 'boolean' }
      if (property.type === 'array' && isRecord(property.items) && property.items.type === 'string') return { ...base, kind: 'list' }
      return { ...base, kind: 'json' }
    })
    .sort((a, b) => Number(b.required) - Number(a.required))
}

/** What a field takes, in words. */
export function kindWords(field: ToolField): string {
  return { text: 'text', number: 'number', boolean: 'yes or no', list: 'list', json: 'JSON', choice: 'choice' }[field.kind]
}

type Read = { ok: true; value: Record<string, unknown> } | { ok: false; message: string }

/**
 * The arguments for a run. Empty optional fields are left out.
 * @param fields - the form's fields, or `null` when the arguments were typed as one JSON object in `raw`.
 */
export function readArguments(fields: ToolField[] | null, values: Record<string, string>, raw: string): Read {
  if (fields === null) {
    try {
      const parsed: unknown = JSON.parse(raw.trim() || '{}')
      return isRecord(parsed) ? { ok: true, value: parsed } : { ok: false, message: 'Arguments must be a JSON object.' }
    } catch {
      return { ok: false, message: 'Arguments must be valid JSON.' }
    }
  }
  const out: Record<string, unknown> = {}
  for (const field of fields) {
    const text = (values[field.name] ?? '').trim()
    if (text === '') {
      if (field.required && field.kind !== 'boolean') return { ok: false, message: `${field.name} is required.` }
      if (field.required) out[field.name] = false
      continue
    }
    if (field.kind === 'number') {
      const n = Number(text)
      if (!Number.isFinite(n)) return { ok: false, message: `${field.name} must be a number.` }
      out[field.name] = n
    } else if (field.kind === 'boolean') out[field.name] = text === 'true'
    else if (field.kind === 'list') out[field.name] = text.split(',').map((v) => v.trim()).filter(Boolean)
    else if (field.kind === 'json') {
      try {
        out[field.name] = JSON.parse(text)
      } catch {
        return { ok: false, message: `${field.name} must be valid JSON.` }
      }
    } else out[field.name] = text
  }
  return { ok: true, value: out }
}

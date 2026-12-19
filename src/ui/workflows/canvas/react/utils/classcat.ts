/** Stands in for the `classcat` package: joins class names, object keys counting when their value is truthy. */
type Value = string | number | boolean | null | undefined | Value[] | { [name: string]: unknown }
export default function cc(value: Value): string {
  if (typeof value === 'string' || typeof value === 'number') return String(value)
  if (Array.isArray(value)) return value.map(cc).filter(Boolean).join(' ')
  if (value && typeof value === 'object') return Object.keys(value).filter((name) => value[name]).join(' ')
  return ''
}

/** Pure helpers for the skill page: the file tree, which file to show, and the zip download. Client-safe. */
import { strToU8, zipSync } from 'fflate'
import { buildTree, type TreeNode } from '@/preview/tree'

/** The skill's files nested by `/`, folders first, nothing hidden. */
export function skillTree(files: { path: string; bytes: number }[]): TreeNode[] {
  return buildTree(files.map((f) => ({ path: f.path, size: f.bytes })), () => true)
}

export function isMarkdownFile(path: string): boolean {
  return /\.(md|markdown)$/iu.test(path)
}

/** Markdown text without its frontmatter. */
export function stripFrontmatter(text: string): string {
  return text.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/u, '')
}

/** The file to show: the wanted one if listed, else SKILL.md, else the first file. */
export function resolveFile(files: { path: string }[], wanted: string | null): string {
  if (wanted && files.some((f) => f.path === wanted)) return wanted
  if (files.some((f) => f.path === 'SKILL.md')) return 'SKILL.md'
  return files[0]?.path ?? 'SKILL.md'
}

/** A zip of the files, each under the folder `name/`, text as UTF-8. */
export function buildSkillZip(name: string, files: { path: string; content: string }[]): Uint8Array {
  const entries: Record<string, Uint8Array> = {}
  for (const f of files) entries[`${name}/${f.path}`] = strToU8(f.content)
  return zipSync(entries)
}

export function skillZipName(name: string): string {
  return `${name.replace(/[^A-Za-z0-9._-]/gu, '-')}.zip`
}

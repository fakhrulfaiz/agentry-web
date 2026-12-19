/** The document schema (Tiptap extensions) shared by the editor and `normalizeDoc`. */
import Placeholder from '@tiptap/extension-placeholder'
import { Table, TableCell, TableHeader, TableRow } from '@tiptap/extension-table'
import { Editor } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'

export const docExtensions = () => [
  StarterKit.configure({ link: { openOnClick: false, autolink: true }, heading: { levels: [1, 2, 3, 4] } }),
  Table.configure({ resizable: false }),
  TableRow,
  TableHeader,
  TableCell,
  Placeholder.configure({ placeholder: 'Start writing' }),
]

/** The HTML as the editor writes it back (attributes, whitespace and wrapping settled), so two copies can be compared. Browser only. */
export function normalizeDoc(html: string): string {
  const editor = new Editor({ extensions: docExtensions(), content: html })
  try { return editor.getHTML() } finally { editor.destroy() }
}

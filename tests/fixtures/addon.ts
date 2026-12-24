import type { Addon } from '@/api/types'

/** An add-on with chat tools and one step that leaves two ways. */
export const tracepage: Addon = {
  id: `addon_${'a'.repeat(32)}`, object: 'agent.addon', address: 'http://127.0.0.1:8765', enabled: true, servers: {}, last_check: { ok: true, error: null, at: 1 }, open_url: 'http://127.0.0.1:8765/', created_at: 1, updated_at: 1,
  manifest: {
    id: 'tracepage', name: 'Tracepage', version: '1', description: '', open: '/', servers: [{ label: 'tracepage', title: 'Knowledge', path: '/mcp' }],
    nodes: [{
      name: 'extract', title: 'Extract', description: '', outputs: [],
      fields: [{ name: 'app', label: 'App', type: 'choice', required: true, choices: [{ value: 'inv', label: 'Invoices' }] }, { name: 'file', label: 'File', type: 'file', required: true }, { name: 'limit', label: 'Limit', type: 'number', default: 5 }],
      ways: [{ name: 'ready', title: 'Ready' }, { name: 'needs_review', title: 'Needs review' }],
    }],
  },
}

/**
 * The commands of the agent that is a chat's brain (Claude Code's `/compact`, `/code-review`), as its own program lists
 * them, for the `/` menu. One list per agent. They are not run by Agentry: a message that begins with one is the agent's.
 */
import { codingTools, type BrainCommand } from '@/coding/tools'
import { createKeyedStore } from './list-store'

const store = createKeyedStore<BrainCommand>(async (tool) => (await codingTools.commands(tool!)).data, (tool) => tool !== undefined)

export const setBrainCommands = store.set
export const resetBrainCommands = store.reset

/** Empty until they are known, and without a brain. */
export function useBrainCommands(tool: string | null): BrainCommand[] {
  store.useLoader(tool ?? undefined)
  return store.useList(tool ?? undefined)
}

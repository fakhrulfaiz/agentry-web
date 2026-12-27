/** Vitest setup: in the `test:no-bots` run the feature context defaults to the mock API's answer (bots off). */
import { vi } from 'vitest'

vi.mock('@/ui/shell/features', async () =>
  (process.env.MOCK_FEATURES_DISABLE ?? '').length > 0 ? import('./features-off') : vi.importActual('@/ui/shell/features'),
)

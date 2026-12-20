// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import '../helpers/dom'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }))

import { SettingsForm } from '@/ui/settings/SettingsForm'
import { withFeatures } from '../helpers/features'

const props = { identity: { owner: 'o', roles: [], displayName: 'O' }, theme: 'system' as const }

afterEach(cleanup)

describe('Settings Features list', () => {
  it('shows bots On or Off from the features context', () => {
    render(withFeatures({ bots: true })(<SettingsForm {...props} />))
    expect(screen.getByText('On')).toBeInTheDocument()
    cleanup()
    render(withFeatures({ bots: false })(<SettingsForm {...props} />))
    expect(screen.getByText('Off')).toBeInTheDocument()
  })
})

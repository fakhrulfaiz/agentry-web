'use client'

import { createContext } from 'react'

/**
 * How a sign-in card's Take control reaches the screen: the page that can show this chat's screen provides a function
 * (a bot chat opens its Watch panel, an agent chat on a desktop opens the desktop's Screen tab). No provider, no button.
 */
export const SignInHandoffContext = createContext<(() => void) | null>(null)

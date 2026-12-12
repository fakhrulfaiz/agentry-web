import { redirect } from 'next/navigation'

/** Group rooms are retired from the web app; each bot's chat lives at `/bots/{botId}`. */
export default function RetiredRoomRoute() {
  redirect('/bots')
}

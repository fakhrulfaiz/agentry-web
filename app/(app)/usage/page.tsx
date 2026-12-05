import { redirect } from 'next/navigation'

/** Usage lives in Settings now; old links land there. */
export default function UsageRoute() {
  redirect('/overview?settings=usage')
}

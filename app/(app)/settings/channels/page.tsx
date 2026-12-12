import { redirect } from 'next/navigation'

// Settings is a dialog now; the old address opens it over the start page.
export default function Page() {
  redirect('/?settings=channels')
}

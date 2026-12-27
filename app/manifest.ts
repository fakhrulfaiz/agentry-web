import type { MetadataRoute } from 'next'

/** Lets a phone or computer keep Agentry as an app of its own (Add to Home Screen); an iPhone shows notifications only then. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: 'Agentry',
    short_name: 'Agentry',
    start_url: '/',
    display: 'standalone',
    background_color: '#050505',
    theme_color: '#19398d',
    icons: [
      { src: '/icons/192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icons/512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icons/maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  }
}

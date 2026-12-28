/**
 * An HTML file of a chat as one page that can run alone in a frame: the styles, scripts and pictures it takes from files
 * beside it are put inside, because a locked frame cannot ask for them. The page has no server and no access to this app.
 */

/** Its scripts run, but cannot call anything; pictures, styles and fonts load from the web as on any page. */
const POLICY = [
  "default-src 'none'",
  "script-src 'unsafe-inline' 'unsafe-eval' https://cdn.jsdelivr.net https://unpkg.com https://cdnjs.cloudflare.com https://cdn.tailwindcss.com",
  "style-src 'unsafe-inline' https:",
  'font-src https: data:',
  'img-src https: data: blob:',
  'media-src https: data: blob:',
  "form-action 'none'",
].join('; ')

/** In a locked frame saving throws, which stops many small apps: here it lasts as long as the frame. Links to other pages are told to us. */
const RUNTIME = `(()=>{for(const name of ['localStorage','sessionStorage'])try{window[name].length}catch{const kept=new Map();Object.defineProperty(window,name,{value:{getItem:k=>kept.has(String(k))?kept.get(String(k)):null,setItem:(k,v)=>{kept.set(String(k),String(v))},removeItem:k=>{kept.delete(String(k))},clear:()=>{kept.clear()},key:i=>[...kept.keys()][i]??null,get length(){return kept.size}}})}
document.addEventListener('click',e=>{const a=e.target instanceof Element?e.target.closest('a[href]'):null;if(!a)return;const href=a.getAttribute('href');if(href.startsWith('#')){e.preventDefault();const to=href.length>1&&document.getElementById(decodeURIComponent(href.slice(1)));to?to.scrollIntoView({behavior:'smooth'}):scrollTo({top:0,behavior:'smooth'})}else if(!/^[a-z][a-z0-9+.-]*:/i.test(href)){e.preventDefault();parent.postMessage({type:'agentry-page-link',href},'*')}})})()`

const MAX_FILES = 24
export const PAGE_FILE_MAX = 3 * 1024 * 1024

/** `href` of a page at `path` as a path in the workspace; `null` for an address on the web, or one outside. */
export function besidePath(path: string, href: string): string | null {
  if (href === '' || /^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/iu.test(href)) return null
  const clean = href.replace(/[?#].*$/u, '')
  const out = clean.startsWith('/') ? [] : path.split('/').slice(0, -1)
  for (const part of clean.split('/')) {
    if (part === '' || part === '.') continue
    if (part !== '..') { out.push(safeDecode(part)); continue }
    if (out.length === 0) return null
    out.pop()
  }
  return out.length === 0 ? null : out.join('/')
}

function safeDecode(part: string): string {
  try { return decodeURIComponent(part) } catch { return part }
}

const withRuntime = (doc: Document): string => {
  const policy = doc.createElement('meta')
  policy.httpEquiv = 'Content-Security-Policy'
  policy.content = POLICY
  const runtime = doc.createElement('script')
  runtime.textContent = RUNTIME
  doc.head.prepend(policy, runtime)
  return `${doc.compatMode === 'CSS1Compat' ? '<!doctype html>' : ''}${doc.documentElement.outerHTML}`
}

/** @param load - reads a workspace file; `undefined` when it is not there (the page then goes without it). */
export async function wholePage(html: string, path: string, load: (path: string) => Promise<Blob | undefined>): Promise<string> {
  const doc = new DOMParser().parseFromString(html, 'text/html')
  const asked = new Map<string, Promise<Blob | undefined>>()
  const get = (href: string | null): Promise<Blob | undefined> => {
    const file = besidePath(path, href ?? '')
    if (file === null) return Promise.resolve(undefined)
    if (!asked.has(file) && asked.size < MAX_FILES) asked.set(file, load(file).then((blob) => (blob !== undefined && blob.size <= PAGE_FILE_MAX ? blob : undefined), () => undefined))
    return asked.get(file) ?? Promise.resolve(undefined)
  }
  await Promise.all([
    ...[...doc.querySelectorAll('link[rel~="stylesheet" i][href]')].map(async (link) => {
      const css = await get(link.getAttribute('href'))
      if (css === undefined) return
      const style = doc.createElement('style')
      style.textContent = (await css.text()).replace(/<\/style/giu, '<\\/style')
      if (link.hasAttribute('media')) style.media = link.getAttribute('media')!
      link.replaceWith(style)
    }),
    ...[...doc.querySelectorAll('script[src]')].map(async (script) => {
      const code = await get(script.getAttribute('src'))
      if (code === undefined) return
      const text = (await code.text()).replace(/<\/script/giu, '<\\/script')
      // A script with `defer` runs after the page is read; written into the page it would run at once.
      const isLate = script.hasAttribute('defer') && script.getAttribute('type') !== 'module'
      script.removeAttribute('src')
      script.removeAttribute('defer')
      script.removeAttribute('async')
      script.textContent = text
      if (isLate) doc.body.append(script)
    }),
    ...[...doc.querySelectorAll('img[src], source[src], video[src], audio[src]')].map(async (media) => {
      const blob = await get(media.getAttribute('src'))
      if (blob !== undefined) media.setAttribute('src', await dataUrl(blob))
    }),
  ])
  return withRuntime(doc)
}

function dataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error ?? new Error('unreadable'))
    reader.readAsDataURL(blob)
  })
}

export const isPageFile = (path: string): boolean => /\.html?$/iu.test(path)

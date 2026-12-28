// What each Electron session may do.
//   - Our own sessions (one per connection, `persist:conn-<id>`) get the launch capability header added below
//     JavaScript on requests to the local web server, and a short permission allow-list.
//   - Every other session (the default one, a frame or preview someone opens) is blocked from the local web and API
//     ports, so a page the person opens cannot talk to Agentry's own servers.
import { HEADER, PLACE_HEADER } from './capability.mjs'

/** What a window may ask for; camera, location, USB, HID, serial and the rest are refused. The microphone has its own rule (`speaks`). */
export const ALLOWED_PERMISSIONS = new Set(['notifications', 'clipboard-read', 'clipboard-sanitized-write', 'fullscreen'])

/** @param {{ setPermissionRequestHandler(fn: Function): void, setPermissionCheckHandler(fn: Function): void, setDevicePermissionHandler?(fn: Function): void }} sess */
export function applyPermissions(sess, origin) {
  sess.setPermissionRequestHandler((_wc, permission, callback, details) => callback(ALLOWED_PERMISSIONS.has(permission) || speaks(origin, permission, details?.requestingUrl, details, details?.mediaTypes)))
  sess.setPermissionCheckHandler((_wc, permission, asking, details) => ALLOWED_PERMISSIONS.has(permission) || speaks(origin, permission, asking, details, [details?.mediaType]))
  sess.setDevicePermissionHandler?.(() => false)
}

const isAt = (url, origin) => { try { return new URL(url).origin === origin } catch { return false } }

/** The microphone alone, for Agentry's own page itself and no page inside it. The page asks only after a click on Speak. */
const speaks = (origin, permission, url, details, types = []) =>
  origin !== undefined && permission === 'media' && details?.isMainFrame === true && types.length === 1 && types[0] === 'audio' && isAt(url, origin)

/**
 * The Screen view's live picture (Wayland, where one-off pictures are not taken): only our own local page, only after a
 * click, never with sound. The system still asks the person which screen to share.
 */
function applyScreenShare(sess, origin, desktopCapturer) {
  const ours = (url) => isAt(url, origin)
  // Electron asks for a screen as `media` naming no media type; a camera names its type and stays refused.
  sess.setPermissionRequestHandler((_wc, permission, callback, details) =>
    callback(ALLOWED_PERMISSIONS.has(permission) || (permission === 'media' && details?.mediaTypes?.length === 0 && ours(details.requestingUrl))
      || speaks(origin, permission, details?.requestingUrl, details, details?.mediaTypes)))
  sess.setDisplayMediaRequestHandler((request, callback) => {
    // Electron throws when a refused video request is answered with nothing; a refusal is all it is.
    const answer = (value) => { try { callback(value) } catch { /* refused */ } }
    if (!ours(request.securityOrigin) || !request.userGesture || request.audioRequested) return answer({})
    desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 0, height: 0 } })
      .then(([screen]) => answer(screen ? { video: screen } : {}), () => answer({}))
  })
}

const loopbackUrls = (ports) => ports.flatMap((p) => [`http://127.0.0.1:${p}/*`, `ws://127.0.0.1:${p}/*`])

/**
 * @param {{ app: { on(event: string, fn: Function): void }, session: { fromPartition(name: string): any }, ports: number[], token: string }} deps
 * `share` (`{ partition, desktopCapturer }`) names the one session whose own page may show the screen.
 * `ports` are the local web and API ports. Call `own(partition)` for each connection's session before it is used.
 */
export function createSessionGuard({ app, session, ports, token, share }) {
  // Any session that is created gets the block first; ours replace it with the allow-and-add-header rules.
  const block = (sess) => {
    sess.webRequest.onBeforeRequest({ urls: loopbackUrls(ports) }, (_details, callback) => callback({ cancel: true }))
    applyPermissions(sess)
  }
  app.on('session-created', block)
  const webPort = ports[0]
  const places = new Map() // partition -> the address of the Agentry its window shows
  /** The headers with ours on them, whatever the page set under those names. */
  const withOurs = (headers, place) => ({
    ...Object.fromEntries(Object.entries(headers).filter(([name]) => ![HEADER, PLACE_HEADER].includes(name.toLowerCase()))),
    [HEADER]: token,
    ...(place ? { [PLACE_HEADER]: place } : {}),
  })
  return {
    /** A session that already exists (the default one) gets the same block. */
    block,
    /** The session of one connection; `place` is the address of its Agentry, remembered for later calls. */
    own(partition, place) {
      if (place) places.set(partition, place)
      const sess = session.fromPartition(partition)
      sess.webRequest.onBeforeRequest({ urls: loopbackUrls(ports) }, (_details, callback) => callback({}))
      sess.webRequest.onBeforeSendHeaders({ urls: loopbackUrls([webPort]) }, (details, callback) => callback({ requestHeaders: withOurs(details.requestHeaders, places.get(partition)) }))
      applyPermissions(sess, `http://127.0.0.1:${webPort}`)
      if (share && partition === share.partition) applyScreenShare(sess, `http://127.0.0.1:${webPort}`, share.desktopCapturer)
      return sess
    },
  }
}

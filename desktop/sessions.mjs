// What each Electron session may do.
//   - Our own sessions (one per connection, `persist:conn-<id>`) get the launch capability header added below
//     JavaScript on requests to the local web server, and a short permission allow-list.
//   - Every other session (the default one, a frame or preview someone opens) is blocked from the local web and API
//     ports, so a page the person opens cannot talk to Agentry's own servers.
import { HEADER } from './capability.mjs'

/** The only permissions a window may ask for; camera, microphone, location, USB, HID, serial and the rest are refused. */
export const ALLOWED_PERMISSIONS = new Set(['notifications', 'clipboard-read', 'clipboard-sanitized-write', 'fullscreen'])

/** @param {{ setPermissionRequestHandler(fn: Function): void, setPermissionCheckHandler(fn: Function): void, setDevicePermissionHandler?(fn: Function): void }} sess */
export function applyPermissions(sess) {
  sess.setPermissionRequestHandler((_wc, permission, callback) => callback(ALLOWED_PERMISSIONS.has(permission)))
  sess.setPermissionCheckHandler((_wc, permission) => ALLOWED_PERMISSIONS.has(permission))
  sess.setDevicePermissionHandler?.(() => false)
}

const loopbackUrls = (ports) => ports.flatMap((p) => [`http://127.0.0.1:${p}/*`, `ws://127.0.0.1:${p}/*`])

/**
 * @param {{ app: { on(event: string, fn: Function): void }, session: { fromPartition(name: string): any }, ports: number[], token: string }} deps
 * `ports` are the local web and API ports. Call `own(partition)` for each connection's session before it is used.
 */
export function createSessionGuard({ app, session, ports, token }) {
  // Any session that is created gets the block first; ours replace it with the allow-and-add-header rules.
  const block = (sess) => {
    sess.webRequest.onBeforeRequest({ urls: loopbackUrls(ports) }, (_details, callback) => callback({ cancel: true }))
    applyPermissions(sess)
  }
  app.on('session-created', block)
  const webPort = ports[0]
  return {
    /** A session that already exists (the default one) gets the same block. */
    block,
    /** The session of one connection. */
    own(partition) {
      const sess = session.fromPartition(partition)
      sess.webRequest.onBeforeRequest({ urls: loopbackUrls(ports) }, (_details, callback) => callback({}))
      sess.webRequest.onBeforeSendHeaders({ urls: loopbackUrls([webPort]) }, (details, callback) => callback({ requestHeaders: { ...details.requestHeaders, [HEADER]: token } }))
      applyPermissions(sess)
      return sess
    },
  }
}

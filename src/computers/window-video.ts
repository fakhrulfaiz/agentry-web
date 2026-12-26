/** The live video of a window that a person shares from their own computer, drawn on a canvas with WebCodecs. Browser only. */

/** `none`: that computer has no live picture to send. */
export type VideoNow = 'connecting' | 'live' | 'minimized' | 'closed' | 'unable' | 'none'

const AGAIN_MS = 1_500
/** One byte that says if it is a whole picture, and the time. */
const HEAD_BYTES = 9

type Told = { type: 'video'; codec: string } | { type: 'state'; state: 'waiting' | 'minimized' | 'closed' | 'none' }

/** WebCodecs is only there on an https address or on the same computer. */
export const canShowVideo = (): boolean => 'VideoDecoder' in globalThis

/** Draws the video on `canvas` and says how it goes; it connects again by itself. @returns how to end it. */
export function watchWindow(url: string, canvas: HTMLCanvasElement, say: (now: VideoNow) => void): () => void {
  let over = false
  let timer: ReturnType<typeof setTimeout> | undefined
  let socket: WebSocket | undefined
  let decoder: VideoDecoder | undefined
  let codec: string | undefined
  let whole = false
  const pen = canvas.getContext('2d')

  const stopDecoder = () => {
    if (decoder !== undefined && decoder.state !== 'closed') decoder.close()
    decoder = undefined
    whole = false
  }
  const setUp = (next: string) => {
    stopDecoder()
    codec = next
    let drawn = false
    const mine = new VideoDecoder({
      output: (frame) => {
        if (over || decoder !== mine) return frame.close()
        if (canvas.width !== frame.displayWidth || canvas.height !== frame.displayHeight) {
          canvas.width = frame.displayWidth
          canvas.height = frame.displayHeight
        }
        pen?.drawImage(frame, 0, 0)
        frame.close()
        drawn = true
        say('live')
      },
      // A picture that cannot be read: go on at the next whole one. When not even one could, this browser has no such video.
      error: () => {
        if (over || decoder !== mine || codec === undefined) return
        if (drawn) return setUp(codec)
        stopDecoder()
        say('unable')
      },
    })
    decoder = mine
    mine.configure({ codec: next, optimizeForLatency: true })
  }
  const connect = () => {
    const mine = socket = new WebSocket(url)
    mine.binaryType = 'arraybuffer'
    mine.onmessage = ({ data }: MessageEvent<string | ArrayBuffer>) => {
      if (over) return
      if (typeof data === 'string') {
        const told = JSON.parse(data) as Told
        if (told.type === 'video') return setUp(told.codec)
        stopDecoder()
        if (told.state === 'closed') {
          over = true
          mine.close()
        }
        return say(told.state === 'waiting' ? 'connecting' : told.state)
      }
      if (decoder === undefined) return
      const head = new DataView(data, 0, HEAD_BYTES)
      const isWhole = head.getUint8(0) === 1
      if (isWhole) whole = true
      if (!whole) return
      decoder.decode(new EncodedVideoChunk({ type: isWhole ? 'key' : 'delta', timestamp: head.getFloat64(1), data: new Uint8Array(data, HEAD_BYTES) }))
    }
    mine.onclose = () => {
      stopDecoder()
      if (over) return
      say('connecting')
      timer = setTimeout(connect, AGAIN_MS)
    }
  }
  connect()
  return () => {
    over = true
    clearTimeout(timer)
    stopDecoder()
    socket?.close()
  }
}

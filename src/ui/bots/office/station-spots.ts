/** The things in the office you can use (canvas space). Each opens a short list over the office. */
export type StationKind = 'skills' | 'schedule' | 'files' | 'inbox' | 'spend' | 'replays' | 'apps'

export interface StationSpot {
  kind: StationKind
  name: string
  x: number
  y: number
}

export const STATIONS: readonly StationSpot[] = [
  // The bookshelf in the south-west corner.
  { kind: 'skills', name: 'Skills', x: 45, y: 1080 },
  { kind: 'files', name: 'Filing cabinet', x: 470, y: 110 },
  { kind: 'schedule', name: 'Schedule', x: 470, y: 280 },
  // Along the lounge's north wall.
  { kind: 'inbox', name: 'Mailbox', x: 1490, y: 110 },
  { kind: 'spend', name: 'Spend', x: 1595, y: 110 },
  { kind: 'replays', name: 'Replay TV', x: 1700, y: 110 },
  { kind: 'apps', name: 'Apps', x: 1805, y: 110 },
]

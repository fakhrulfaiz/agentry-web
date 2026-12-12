/** The things in the office you can use (canvas space). Each opens a short list over the office. */
export type StationKind = 'skills' | 'schedule' | 'files' | 'inbox' | 'spend' | 'replays' | 'apps'

export interface StationSpot {
  kind: StationKind
  name: string
  x: number
  y: number
}

export const STATIONS: readonly StationSpot[] = [
  // The middle bookshelf on the west wall.
  { kind: 'skills', name: 'Skills', x: 45, y: 560 },
  { kind: 'files', name: 'Filing cabinet', x: 330, y: 960 },
  { kind: 'schedule', name: 'Schedule', x: 900, y: 960 },
  // The south side of the rest room, by the entrance.
  { kind: 'inbox', name: 'Mailbox', x: 1360, y: 1600 },
  { kind: 'spend', name: 'Spend', x: 1490, y: 1600 },
  { kind: 'replays', name: 'Replay TV', x: 1620, y: 1600 },
  { kind: 'apps', name: 'Apps', x: 1710, y: 1480 },
]

/** The look choices of the create form: each has swatches for its chip and a design brief the model receives. */
export interface CreateStyle {
  id: string
  name: string
  swatches: [string, string, string]
  brief: string
}

export const CREATE_STYLES: readonly CreateStyle[] = [
  { id: 'minimal', name: 'Minimal', swatches: ['#ffffff', '#e5e5e5', '#2563eb'], brief: 'White background, wide margins and lots of space, one accent colour, thin light type. Fonts: Inter for text, Inter Tight for headings.' },
  { id: 'bold', name: 'Bold', swatches: ['#111111', '#facc15', '#ffffff'], brief: 'High contrast, very large type in heavy weights, flat blocks of strong colour. Fonts: Archivo Black for headings, Inter for text.' },
  { id: 'dark', name: 'Dark', swatches: ['#0a0a0f', '#1f2937', '#22d3ee'], brief: 'Near-black background, light type, one glowing accent colour with subtle gradients. Fonts: Space Grotesk for headings, Inter for text.' },
  { id: 'warm', name: 'Warm', swatches: ['#fbf3e4', '#c2703d', '#5b4636'], brief: 'Cream background, serif headings, earthy terracotta and brown colours, soft shapes. Fonts: Fraunces for headings, Lora for text.' },
  { id: 'playful', name: 'Playful', swatches: ['#ff6b6b', '#ffd93d', '#4d96ff'], brief: 'Bright colours, rounded shapes, friendly large type, a little humour in layout. Fonts: Fredoka for headings, Nunito for text.' },
  { id: 'corporate', name: 'Corporate', swatches: ['#1e3a8a', '#e2e8f0', '#64748b'], brief: 'Clean blue and grey, a tidy grid, restrained sans type, clear hierarchy. Fonts: IBM Plex Sans for headings and text.' },
]

export const DEFAULT_STYLE_ID = 'minimal'
export const STYLE_IDS = CREATE_STYLES.map((s) => s.id)
export const styleById = (id: string): CreateStyle => CREATE_STYLES.find((s) => s.id === id) ?? CREATE_STYLES[0]

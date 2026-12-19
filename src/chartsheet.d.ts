/** `chartsheet` ships no types; only what `sheet-xlsx.ts` calls. */
declare module 'chartsheet' {
  export function addCharts(workbook: Uint8Array, specs: object[]): Promise<Uint8Array>
  export function validate(workbook: Uint8Array): Promise<{ valid: boolean; errors: string[]; warnings: string[] }>
}

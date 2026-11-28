/** Electron préfixe les erreurs IPC ; on ne montre que le message utile. */
export function cleanError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error)
  return message
    .replace(/^Error invoking remote method '[^']+':\s*/i, '')
    .replace(/^Error:\s*/i, '')
    .slice(0, 280)
}

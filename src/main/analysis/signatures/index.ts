import type { TechSignature } from '../technologies'
import { FRONTEND_SIGNATURES } from './frontend'
import { INFRASTRUCTURE_SIGNATURES } from './infrastructure'
import { SERVICE_SIGNATURES } from './services'

/**
 * Base de signatures embarquée. Pour ajouter une technologie : ajouter une
 * entrée dans le fichier correspondant, avec au moins un motif observable.
 */
export const ALL_SIGNATURES: TechSignature[] = [
  ...FRONTEND_SIGNATURES,
  ...INFRASTRUCTURE_SIGNATURES,
  ...SERVICE_SIGNATURES
]

export { FRONTEND_SIGNATURES, INFRASTRUCTURE_SIGNATURES, SERVICE_SIGNATURES }

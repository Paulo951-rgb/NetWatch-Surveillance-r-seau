import type { InternetDnaApi } from '@shared/ipc'

declare global {
  interface Window {
    internetdna: InternetDnaApi
  }
}

export {}

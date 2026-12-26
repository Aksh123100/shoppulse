// How many replies need a person. Shared by the navigation and the Replies page.
import { useSyncExternalStore } from 'react'
import { getFlaggedReplies } from './api'

let count = 0
const listeners = new Set()

export const setPendingReplies = (n) => { count = n; listeners.forEach(l => l()) }
export const refreshPendingReplies = () =>
  getFlaggedReplies().then(r => setPendingReplies(r.data.length)).catch(() => {}) // the page itself reports errors
export const usePendingReplies = () => useSyncExternalStore(
  (l) => { listeners.add(l); return () => listeners.delete(l) }, () => count)

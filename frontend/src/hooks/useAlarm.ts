import { useCallback, useRef } from 'react'

function playOscillatorBeep() {
  try {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    if (!Ctx) return
    const ctx = new Ctx()
    const o = ctx.createOscillator()
    const g = ctx.createGain()
    o.connect(g)
    g.connect(ctx.destination)
    o.frequency.value = 880
    o.type = 'square'
    g.gain.setValueAtTime(0.15, ctx.currentTime)
    g.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.4)
    o.start(ctx.currentTime)
    o.stop(ctx.currentTime + 0.4)
  } catch {
    /* tarayıcı ses engeli */
  }
}

/** Acil durumda alarm; /alarm.mp3 varsa çalar, yoksa bip sesi. */
export function useAlarm() {
  const lastPlay = useRef(0)
  return useCallback(() => {
    const now = Date.now()
    if (now - lastPlay.current < 1500) return
    lastPlay.current = now
    const a = new Audio('/alarm.mp3')
    a.volume = 0.7
    a.play().catch(() => {
      playOscillatorBeep()
    })
  }, [])
}

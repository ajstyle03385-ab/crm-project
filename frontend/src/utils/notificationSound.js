/* Audio Sound & Vibration Generator for Lead Notifications */

let audioCtx = null

function getAudioContext() {
  if (typeof window === 'undefined') return null
  if (!audioCtx) {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext
    if (AudioContextClass) {
      audioCtx = new AudioContextClass()
    }
  }
  if (audioCtx && audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {})
  }
  return audioCtx
}

// Unlock audio context on first user interaction
if (typeof window !== 'undefined') {
  const unlockAudio = () => {
    if (audioCtx && audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {})
    }
  }
  window.addEventListener('click', unlockAudio, { once: true, passive: true })
  window.addEventListener('touchstart', unlockAudio, { once: true, passive: true })
  window.addEventListener('keydown', unlockAudio, { once: true, passive: true })
}

/**
 * Plays a pleasant, modern, crisp notification chime
 * Uses Web Audio API synthesis so it works 100% offline with zero assets to download.
 */
export function playNotificationSound() {
  try {
    const ctx = getAudioContext()
    if (!ctx) return

    const now = ctx.currentTime
    // Chime frequencies (A modern 3-tone ascending chord: D5, F#5, A5, D6)
    const tones = [
      { freq: 587.33, start: 0, duration: 0.35, gain: 0.3 },
      { freq: 739.99, start: 0.08, duration: 0.4, gain: 0.28 },
      { freq: 880.00, start: 0.16, duration: 0.5, gain: 0.32 },
      { freq: 1174.66, start: 0.24, duration: 0.7, gain: 0.35 },
    ]

    tones.forEach(({ freq, start, duration, gain }) => {
      const osc = ctx.createOscillator()
      const gainNode = ctx.createGain()

      osc.type = 'sine'
      osc.frequency.setValueAtTime(freq, now + start)

      // Smooth attack and natural exponential decay
      gainNode.gain.setValueAtTime(0.0001, now + start)
      gainNode.gain.exponentialRampToValueAtTime(gain, now + start + 0.02)
      gainNode.gain.exponentialRampToValueAtTime(0.0001, now + start + duration)

      osc.connect(gainNode)
      gainNode.connect(ctx.destination)

      osc.start(now + start)
      osc.stop(now + start + duration)
    })
  } catch (err) {
    console.warn('Audio chime playback error:', err)
  }

  // Trigger mobile vibration if supported
  triggerVibration([250, 100, 250, 100, 250])
}

/**
 * Vibrates mobile device if supported
 */
export function triggerVibration(pattern = [250, 100, 250]) {
  try {
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      navigator.vibrate(pattern)
    }
  } catch {
    // Ignore devices without vibration hardware
  }
}

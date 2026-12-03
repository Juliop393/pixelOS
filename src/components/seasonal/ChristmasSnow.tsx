"use client"

import { useEffect, useRef } from "react"
import { CHRISTMAS_MODE } from "@/lib/seasonal"
import c from "./Christmas.module.css"

type Flake = { x: number; y: number; r: number; vy: number; sway: number; phase: number; alpha: number }

/**
 * Light snowfall on one fixed canvas behind the navbar. Few flakes, capped pixel
 * ratio, paused while the tab is hidden, and off for prefers-reduced-motion.
 */
export default function ChristmasSnow() {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!CHRISTMAS_MODE || !canvas) return
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return
    const ctx = canvas.getContext("2d")
    if (!ctx) return

    let width = 0
    let height = 0
    let flakes: Flake[] = []
    let frame = 0
    let last = 0

    const makeFlake = (anywhere: boolean): Flake => {
      const depth = Math.random()
      return {
        x: Math.random() * width,
        y: anywhere ? Math.random() * height : -8,
        r: 0.8 + depth * 2.2,
        vy: 12 + depth * 30,
        sway: 6 + Math.random() * 16,
        phase: Math.random() * Math.PI * 2,
        alpha: 0.22 + depth * 0.5,
      }
    }

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      const widthChanged = window.innerWidth !== width
      width = window.innerWidth
      height = window.innerHeight
      canvas.width = Math.round(width * dpr)
      canvas.height = Math.round(height * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      // Phones fire resize while the address bar moves: keep the flakes unless the width changed.
      if (!widthChanged) return
      const count = Math.round(Math.min(64, Math.max(22, width / 24)))
      flakes = Array.from({ length: count }, () => makeFlake(true))
    }

    const draw = (time: number) => {
      const dt = Math.min((time - last) / 1000, 0.05)
      last = time
      ctx.clearRect(0, 0, width, height)
      for (const flake of flakes) {
        flake.y += flake.vy * dt
        flake.phase += dt * 0.8
        const x = flake.x + Math.sin(flake.phase) * flake.sway
        if (flake.y > height + 8) Object.assign(flake, makeFlake(false))
        ctx.globalAlpha = flake.alpha
        ctx.beginPath()
        ctx.arc(x, flake.y, flake.r, 0, Math.PI * 2)
        ctx.fillStyle = "#fff8ef"
        ctx.fill()
      }
      frame = requestAnimationFrame(draw)
    }

    const start = () => {
      cancelAnimationFrame(frame)
      last = performance.now()
      frame = requestAnimationFrame(draw)
    }
    const onVisibility = () => (document.hidden ? cancelAnimationFrame(frame) : start())

    resize()
    start()
    window.addEventListener("resize", resize, { passive: true })
    document.addEventListener("visibilitychange", onVisibility)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener("resize", resize)
      document.removeEventListener("visibilitychange", onVisibility)
    }
  }, [])

  if (!CHRISTMAS_MODE) return null
  return <canvas ref={canvasRef} className={c.snow} aria-hidden="true" />
}

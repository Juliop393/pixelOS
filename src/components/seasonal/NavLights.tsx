import type { CSSProperties } from "react"
import { CHRISTMAS_MODE } from "@/lib/seasonal"
import c from "./Christmas.module.css"

const BULBS = 22
const COLORS = ["gold", "cream", "ember", "pine", "berry"] as const

// One scallop of wire per bulb: hooks on the top line, each bulb at the bottom of its curve.
const WIRE = Array.from({ length: BULBS }, (_, i) => {
  const from = (i / BULBS) * 100
  const to = ((i + 1) / BULBS) * 100
  return `${i === 0 ? `M${from} 1` : ""} Q${(from + to) / 2} 15 ${to} 1`
}).join(" ")

/** A string of warm lights hanging along the bottom edge of a navbar. */
export default function NavLights() {
  if (!CHRISTMAS_MODE) return null
  return (
    <span className={c.lights} aria-hidden="true">
      <svg viewBox="0 0 100 16" preserveAspectRatio="none">
        <path d={WIRE} />
      </svg>
      {Array.from({ length: BULBS }, (_, i) => (
        <i
          key={i}
          data-color={COLORS[i % COLORS.length]}
          style={{ "--x": `${((i + 0.5) / BULBS) * 100}%`, "--d": `${(i * 0.37) % 2.6}s`, "--t": `${2.6 + (i % 4) * 0.55}s` } as CSSProperties}
        />
      ))}
    </span>
  )
}

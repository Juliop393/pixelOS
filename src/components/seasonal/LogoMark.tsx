import { CHRISTMAS_MODE } from "@/lib/seasonal"
import c from "./Christmas.module.css"

/** The PixelFM ferret mark; in Christmas mode it wears a Santa hat. */
export default function LogoMark() {
  const mark = <img className="logoMark" src="/pixelfm-logo-mark.webp" alt="" aria-hidden="true" />
  if (!CHRISTMAS_MODE) return mark
  return (
    <span className={c.markWrap}>
      {mark}
      <svg className={c.hat} viewBox="0 0 40 34" aria-hidden="true">
        <defs>
          <linearGradient id="pfm-hat-red" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#d8333b" />
            <stop offset="1" stopColor="#8e1822" />
          </linearGradient>
        </defs>
        <path d="M5 25 C8 14 15 5 25 3 C31 2 35 6 36 12 C33 9 29 9 27 12 C30 16 32 21 33 25 Z" fill="url(#pfm-hat-red)" />
        <path d="M14 8 C19 5 24 4 28 5" stroke="rgba(255,255,255,.22)" strokeWidth="1.4" fill="none" strokeLinecap="round" />
        <rect x="2" y="23" width="34" height="8.5" rx="4.25" fill="#fbf3ea" />
        <rect x="2" y="23" width="34" height="3" rx="1.5" fill="#fff" opacity=".7" />
        <circle cx="35.5" cy="13" r="4.2" fill="#fbf3ea" />
      </svg>
    </span>
  )
}

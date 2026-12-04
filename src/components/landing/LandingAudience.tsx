import Image from "next/image"
import type { CSSProperties } from "react"
import { ArrowRight, CalendarCheck, Layers, Play, Quote, ShoppingBag } from "lucide-react"
import { CHRISTMAS_MODE } from "@/lib/seasonal"
import seasonal from "@/components/seasonal/Christmas.module.css"
import { AUDIENCES, MEDIA, TESTIMONIALS } from "./landing-data"
import a from "./LandingAudience.module.css"
import s from "./Landing.module.css"

const delay = (ms: number) => ({ "--rd": `${ms}ms` }) as CSSProperties
const ICONS = [ShoppingBag, Layers, CalendarCheck]

/** Small illustrations built from real PixelFM outputs; decorative only. */
const VISUALS = [
  <div key="photo" className={a.vizFlow}>
    <figure className={a.vizRaw}>
      <Image src={MEDIA.zapatillas.image} alt="" fill sizes="120px" style={{ objectPosition: "50% 60%", transform: "scale(1.6)" }} />
      <figcaption>Tu foto</figcaption>
    </figure>
    <ArrowRight className={a.vizArrow} />
    <figure className={a.vizAd}>
      <Image src={MEDIA.zapatillas.image} alt="" fill sizes="150px" />
      <figcaption>Anuncio</figcaption>
    </figure>
  </div>,
  <div key="variations" className={a.vizFan}>
    {(["50% 70%", "30% 45%", "75% 30%"] as const).map((position, index) => (
      <figure key={position} style={{ "--i": index } as CSSProperties}>
        <Image src={MEDIA.carro.image} alt="" fill sizes="120px" style={{ objectPosition: position }} />
        <figcaption>{["A", "B", "C"][index]}</figcaption>
      </figure>
    ))}
  </div>,
  <div key="studio" className={a.vizStudio}>
    <figure>
      <Image src={MEDIA.laptop.image} alt="" fill sizes="120px" style={{ objectPosition: "50% 62%" }} />
      <figcaption>Imagen</figcaption>
    </figure>
    <figure>
      <Image src={MEDIA.dron.image} alt="" fill sizes="120px" style={{ objectPosition: "50% 80%" }} />
      <span className={a.vizPlay}><Play /></span>
      <figcaption>Video</figcaption>
    </figure>
    <span className={a.vizChip}>1:1 · 4:5 · 9:16</span>
  </div>,
]

export default function AudienceSection() {
  return (
    <section className={s.section} aria-labelledby="audience-title">
      <header className={s.intro} data-reveal>
        <span className={s.kicker}>PARA QUIÉN ES</span>
        <h2 id="audience-title">Creado para <em>quienes venden.</em></h2>
        <p>Para negocios que necesitan anuncios constantes: tiendas online, emprendedores y equipos de marketing.</p>
      </header>

      <div className={a.cards}>
        {AUDIENCES.map(({ tag, title, text }, index) => {
          const Icon = ICONS[index]
          return (
            <article
              key={title}
              className={`${a.card} ${CHRISTMAS_MODE ? seasonal.festivePlan : ""}`}
              data-reveal
              style={delay(index * 90)}
            >
              <div className={a.visual} aria-hidden="true">{VISUALS[index]}</div>
              <span className={a.tag}><Icon aria-hidden="true" />{tag}</span>
              <h3>{title}</h3>
              <p>{text}</p>
            </article>
          )
        })}
      </div>

      {/* Real testimonials only (see TESTIMONIALS in landing-data.ts); hidden while the list is empty. */}
      {TESTIMONIALS.length > 0 && (
        <div className={a.quotes}>
          {TESTIMONIALS.map(({ quote, name, role }, index) => (
            <figure key={name} className={a.quote} data-reveal style={delay(index * 90)}>
              <Quote aria-hidden="true" />
              <blockquote>{quote}</blockquote>
              <figcaption><b>{name}</b>{role}</figcaption>
            </figure>
          ))}
        </div>
      )}
    </section>
  )
}

/**
 * WCAG 2.1 relative luminance and contrast ratio.
 *
 * Used by the theme contrast test. Kept in app code rather than in the build
 * script so the same implementation is what the test exercises.
 */

export interface Rgb {
  r: number
  g: number
  b: number
  a: number
}

export function parseHex(value: string): Rgb {
  const hex = value.trim().replace('#', '')
  const expand = (part: string) => Number.parseInt(part, 16)

  if (hex.length === 6 || hex.length === 8) {
    return {
      r: expand(hex.slice(0, 2)),
      g: expand(hex.slice(2, 4)),
      b: expand(hex.slice(4, 6)),
      a: hex.length === 8 ? expand(hex.slice(6, 8)) / 255 : 1
    }
  }
  if (hex.length === 3) {
    return {
      r: expand(hex[0]! + hex[0]!),
      g: expand(hex[1]! + hex[1]!),
      b: expand(hex[2]! + hex[2]!),
      a: 1
    }
  }
  throw new Error(`Unsupported colour: ${value}`)
}

/** Flattens a translucent colour onto an opaque one. */
export function composite(foreground: Rgb, background: Rgb): Rgb {
  const alpha = foreground.a
  return {
    r: foreground.r * alpha + background.r * (1 - alpha),
    g: foreground.g * alpha + background.g * (1 - alpha),
    b: foreground.b * alpha + background.b * (1 - alpha),
    a: 1
  }
}

export function relativeLuminance(colour: Rgb): number {
  const channel = (value: number) => {
    const normalised = value / 255
    return normalised <= 0.03928
      ? normalised / 12.92
      : ((normalised + 0.055) / 1.055) ** 2.4
  }
  return (
    0.2126 * channel(colour.r) +
    0.7152 * channel(colour.g) +
    0.0722 * channel(colour.b)
  )
}

export function contrastRatioRgb(foreground: Rgb, background: Rgb): number {
  const lighter = Math.max(relativeLuminance(foreground), relativeLuminance(background))
  const darker = Math.min(relativeLuminance(foreground), relativeLuminance(background))
  return (lighter + 0.05) / (darker + 0.05)
}

export function contrastRatio(foreground: string, background: string): number {
  const backgroundRgb = parseHex(background)
  const opaqueBackground =
    backgroundRgb.a < 1
      ? composite(backgroundRgb, { r: 255, g: 255, b: 255, a: 1 })
      : backgroundRgb
  const foregroundRgb = parseHex(foreground)
  const opaqueForeground =
    foregroundRgb.a < 1 ? composite(foregroundRgb, opaqueBackground) : foregroundRgb

  const lighter = Math.max(
    relativeLuminance(opaqueForeground),
    relativeLuminance(opaqueBackground)
  )
  const darker = Math.min(
    relativeLuminance(opaqueForeground),
    relativeLuminance(opaqueBackground)
  )
  return (lighter + 0.05) / (darker + 0.05)
}

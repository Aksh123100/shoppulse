// Flat version of the map for phones and for browsers without WebGL. Same data, same positions.
export function create2DRenderer(canvas, field) {
  const ctx = canvas.getContext('2d')
  let ratio = 1
  const css = (r, g, b, a = 1) => `rgba(${r * 255 | 0},${g * 255 | 0},${b * 255 | 0},${a})`

  return {
    kind: '2d',
    resize(width, height, dpr) {
      ratio = dpr
      canvas.width = Math.round(width * dpr)
      canvas.height = Math.round(height * dpr)
    },
    draw() {
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
      ctx.clearRect(0, 0, field.frame.width, field.frame.height)
      const order = Array.from({ length: field.count }, (_, i) => i)
      // Selected customers are drawn last, so the ones left behind never cover them
      if (field.selected) order.sort((a, b) => field.selected.has(a) - field.selected.has(b))
      for (const i of order) {
        const a = i * 3
        const [r, g, b] = [field.color[a], field.color[a + 1], field.color[a + 2]]
        const x = field.pos[a], y = field.pos[a + 1], s = Math.max(field.size[i], 0.01)
        if (field.glow[i] > 0.7) {
          ctx.fillStyle = css(r, g, b, 0.22)
          ctx.beginPath(); ctx.arc(x, y, s * 1.9, 0, 6.3); ctx.fill()
        }
        const angle = field.rot[a + 2]
        ctx.fillStyle = css(r, g, b)
        ctx.beginPath(); ctx.ellipse(x, y, s, s * 0.72, angle, 0, 6.3); ctx.fill()
        if (s > 3) {
          ctx.strokeStyle = 'rgba(26,15,8,0.6)'
          ctx.lineWidth = s * 0.17
          const dx = Math.cos(angle) * s * 0.72, dy = Math.sin(angle) * s * 0.72
          ctx.beginPath(); ctx.moveTo(x - dx, y - dy)
          ctx.quadraticCurveTo(x - dy * 0.35, y + dx * 0.35, x + dx, y + dy); ctx.stroke()
        }
      }
      field.livePulses().forEach(([x, y, , s]) => {
        ctx.fillStyle = `rgba(255,243,217,${s})`
        ctx.beginPath(); ctx.arc(x, y, 3, 0, 6.3); ctx.fill()
      })
    },
    dispose() {},
  }
}

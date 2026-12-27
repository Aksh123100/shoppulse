import {
  AdditiveBlending, BufferAttribute, BufferGeometry, Color, DirectionalLight, DynamicDrawUsage,
  HemisphereLight, InstancedBufferAttribute, InstancedMesh, MeshStandardMaterial, Object3D, PerspectiveCamera,
  Points, Scene, ShaderMaterial, SphereGeometry, SRGBColorSpace, WebGLRenderer,
} from 'three'

const MAX_PULSES = 1024

// A coffee bean: a flattened sphere with a curved crease pressed into its face.
function beanGeometry() {
  const geometry = new SphereGeometry(1, 16, 14)
  const p = geometry.attributes.position
  const shade = new Float32Array(p.count * 3)
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i)
    const fromCrease = y - 0.1 * Math.sin(x * 2.6)
    const crease = z > 0 ? Math.exp(-((fromCrease / 0.15) ** 2)) * (1 - x * x * 0.5) : 0
    p.setXYZ(i, x, y * 0.72, z * (z > 0 ? 0.46 : 0.58) - crease * 0.2)
    shade.fill(1 - crease * 0.82, i * 3, i * 3 + 3)
  }
  geometry.setAttribute('color', new BufferAttribute(shade, 3))
  geometry.computeVertexNormals()
  return geometry
}

const glowMaterial = () => new ShaderMaterial({
  transparent: true, depthWrite: false, blending: AdditiveBlending,
  uniforms: { pixels: { value: 1 }, distance: { value: 1 } },
  vertexShader: `
    attribute float size; attribute float strength; attribute vec3 tint;
    uniform float pixels; uniform float distance;
    varying vec3 vTint; varying float vStrength;
    void main() {
      vTint = tint; vStrength = strength;
      vec4 view = modelViewMatrix * vec4(position, 1.0);
      gl_Position = projectionMatrix * view;
      gl_PointSize = size * pixels * distance / -view.z;
    }`,
  fragmentShader: `
    varying vec3 vTint; varying float vStrength;
    void main() {
      float d = length(gl_PointCoord - 0.5) * 2.0;
      float a = pow(max(0.0, 1.0 - d), 2.4) * vStrength;
      gl_FragColor = vec4(vTint * a, a);
    }`,
})

function glowPoints(capacity) {
  const geometry = new BufferGeometry()
  const add = (name, width) => geometry.setAttribute(name, new BufferAttribute(new Float32Array(capacity * width), width).setUsage(DynamicDrawUsage))
  add('position', 3); add('tint', 3); add('size', 1); add('strength', 1)
  const points = new Points(geometry, glowMaterial())
  points.frustumCulled = false
  return points
}

// Throws if WebGL is unavailable; the caller then uses the 2D renderer.
export function create3DRenderer(canvas, field) {
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' })
  const scene = new Scene()
  const camera = new PerspectiveCamera(1, 1, 10, 10000)
  const world = new Object3D()
  scene.add(world)
  scene.add(new HemisphereLight('#fff1dc', '#3a1c0c', 1.5))
  const key = new DirectionalLight('#fff4e2', 2.6)
  key.position.set(-0.5, 0.9, 1)
  scene.add(key)

  let beans, glow, count = 0
  const pulses = glowPoints(MAX_PULSES)
  world.add(pulses)
  const geometry = beanGeometry()
  const material = new MeshStandardMaterial({ vertexColors: true, roughness: 0.38, metalness: 0.04 })
  // Beans give off a little of their own colour, strongest at the edges, so they read as lit from within
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', `
      #include <emissivemap_fragment>
      float rim = pow(1.0 - abs(dot(normalize(vNormal), normalize(vViewPosition))), 2.0);
      totalEmissiveRadiance += diffuseColor.rgb * (0.16 + 0.75 * rim);`)
  }
  const dummy = new Object3D()
  const tint = new Color()

  const allocate = () => {
    if (beans) { world.remove(beans, glow); beans.dispose(); glow.geometry.dispose(); glow.material.dispose() }
    count = field.count
    beans = new InstancedMesh(geometry, material, count)
    beans.instanceMatrix.setUsage(DynamicDrawUsage)
    beans.instanceColor = new InstancedBufferAttribute(new Float32Array(count * 3), 3).setUsage(DynamicDrawUsage)
    beans.frustumCulled = false
    glow = glowPoints(count)
    world.add(beans, glow)
  }

  return {
    kind: '3d',
    resize(width, height, dpr) {
      renderer.setPixelRatio(dpr)
      renderer.setSize(width, height, false)
      const distance = height * 1.6
      camera.fov = (2 * Math.atan(height / 2 / distance) * 180) / Math.PI
      camera.aspect = width / height
      camera.far = distance * 3
      camera.position.set(0, 0, distance)
      camera.updateProjectionMatrix()
      // One world unit is one CSS pixel at z = 0, with y pointing down like the page
      world.position.set(-width / 2, height / 2, 0)
    },
    draw() {
      if (count !== field.count) allocate()
      const { pos, rot, size, color, glow: strength } = field
      const g = glow.geometry.attributes
      for (let i = 0; i < count; i++) {
        const a = i * 3
        dummy.position.set(pos[a], -pos[a + 1], pos[a + 2])
        dummy.rotation.set(rot[a], rot[a + 1], rot[a + 2])
        dummy.scale.setScalar(Math.max(size[i], 0.001))
        dummy.updateMatrix()
        beans.setMatrixAt(i, dummy.matrix)
        tint.setRGB(color[a], color[a + 1], color[a + 2], SRGBColorSpace)
        beans.setColorAt(i, tint)
        g.position.setXYZ(i, pos[a], -pos[a + 1], pos[a + 2] - 12)
        g.tint.setXYZ(i, color[a], color[a + 1], color[a + 2])
        g.size.setX(i, size[i] * 7)
        g.strength.setX(i, strength[i] * 0.95)
      }
      beans.instanceMatrix.needsUpdate = beans.instanceColor.needsUpdate = true
      Object.values(g).forEach(attribute => { attribute.needsUpdate = true })

      const live = field.livePulses().slice(0, MAX_PULSES)
      const q = pulses.geometry.attributes
      live.forEach(([x, y, z, s], i) => {
        q.position.setXYZ(i, x, -y, z)
        q.tint.setXYZ(i, 1, 0.95, 0.85)
        q.size.setX(i, 26)
        q.strength.setX(i, s * 1.6)
      })
      Object.values(q).forEach(attribute => { attribute.needsUpdate = true })
      pulses.geometry.setDrawRange(0, live.length)

      const pixels = renderer.getPixelRatio()
      ;[glow, pulses].forEach(p => {
        p.material.uniforms.pixels.value = pixels
        p.material.uniforms.distance.value = field.cameraDistance
      })
      renderer.render(scene, camera)
    },
    dispose() {
      geometry.dispose(); material.dispose(); beans?.dispose()
      ;[glow, pulses].forEach(p => { p?.geometry.dispose(); p?.material.dispose() })
      renderer.dispose()
    },
  }
}

// Build with three@0.187.0 and esbuild@0.28.2 installed in the same npm project:
// esbuild atlas-aura.js --bundle --platform=browser --target=es2020 --format=esm --minify --legal-comments=eof --outfile=atlas-aura.min.js
import {
  BufferAttribute, BufferGeometry, OrthographicCamera, Points, Scene,
  ShaderMaterial, WebGLRenderer
} from 'three';

const cycleMs = 8600;
const frameMs = 1000 / 28;

export function createAtlasAura(host, canvas, context) {
  canvas.setAttribute('aria-hidden', 'true');
  Object.assign(canvas.style, {
    position: 'absolute', inset: '0', width: '100%', height: '100%',
    display: 'block', pointerEvents: 'none', visibility: 'hidden'
  });

  const renderer = new WebGLRenderer({canvas, context});
  renderer.setClearColor(0, 0);
  const scene = new Scene();
  const camera = new OrthographicCamera();
  const count = 36;
  const seeds = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    // Offset lifetimes uniformly and permute the two spatial axes independently.
    seeds[i * 3] = (i + 0.5) / count;
    seeds[i * 3 + 1] = ((i * 13) % count + 0.5) / count;
    seeds[i * 3 + 2] = ((i * 19 + 5) % count + 0.5) / count;
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(seeds, 3));
  const uniforms = {phase: {value: 0}, pixelScale: {value: 1}};
  const material = new ShaderMaterial({
    uniforms,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    vertexShader: `
      uniform float phase, pixelScale;
      varying float strength, shade, turn, stroke;

      void main() {
        float life = fract(phase + position.x);
        float wave = life * 6.2831853;
        float side = sign(position.z - .5);
        float spread = abs(position.z * 2. - 1.);
        float seed = fract(position.x * 7. + position.z * 4.);
        shade = fract(position.y * 6. + position.x * 13.);
        stroke = step(.75, seed);

        // Two loose arcs follow the blade, with room in the center for the artwork.
        float y = mix(-.78, .79, position.y);
        float x = side * mix(.15, .91, spread) * (.96 - .35 * y * y);
        x += .061 * sin(y * 5.2 + wave + position.z * 4.) + side * .11 * (life - .43);
        y += (life - .43) * (.13 + spread * .16) + .032 * cos(wave + shade * 6.2831853);
        turn = side * (.48 + .64 * y) + .24 * sin(wave + seed * 5.);
        strength = smoothstep(.06, .30, life) * (1. - smoothstep(.58, .92, life));
        strength *= mix(.64, 1., shade) * (.92 + .08 * cos(wave * 2. + seed * 8.));

        gl_Position = vec4(x, y, 0., 1.);
        float sparkSize = mix(8., 14., seed);
        float strokeSize = mix(16., 25., fract(seed * 7.));
        gl_PointSize = pixelScale * mix(sparkSize, strokeSize, stroke);
      }
    `,
    fragmentShader: `
      varying float strength, shade, turn, stroke;

      void main() {
        vec2 p = (gl_PointCoord - .5) * 2.;
        p = mat2(cos(turn), -sin(turn), sin(turn), cos(turn)) * p;

        float diamond = abs(p.x) * 1.32 + abs(p.y) * .78;
        float spark = 1. - smoothstep(.14, .43, diamond);
        float sparkHalo = exp(-4.2 * dot(p, p));

        // A tapered curve and its soft edge read as a small etched flourish.
        float lengthMask = 1. - smoothstep(.18, .86, abs(p.x));
        float curve = abs(p.y - (.39 * p.x * p.x - .10));
        float line = (1. - smoothstep(.026, .13, curve)) * lengthMask;
        float lineHalo = (1. - smoothstep(.05, .37, curve)) * lengthMask;
        float core = mix(spark, line, stroke);
        float halo = mix(sparkHalo, lineHalo, stroke);
        float edge = 1. - smoothstep(.72, 1., length(p));

        vec3 amethyst = mix(vec3(.32, .09, .65), vec3(.64, .29, .91), shade);
        vec3 lilac = vec3(.98, .81, 1.);
        vec3 ink = mix(amethyst, lilac, core * core * .60);
        gl_FragColor = vec4(ink, strength * edge * min(1., .86 * core + .34 * halo));
      }
    `
  });
  const motes = new Points(geometry, material);
  motes.frustumCulled = false;
  scene.add(motes);

  const listeners = new AbortController();
  const {signal} = listeners;
  let running = false;
  let lost = false;
  let timer = null;
  let lastDraw = null;
  let width = 0;
  let height = 0;
  let ratio = 0;

  function draw() {
    timer = null;
    const now = performance.now();
    const first = lastDraw === null;
    if (!first) uniforms.phase.value = (uniforms.phase.value + Math.min(now - lastDraw, 100) / cycleMs) % 1;
    lastDraw = now;
    try {
      renderer.render(scene, camera);
    } catch {
      dispose();
      return;
    }
    if (first) canvas.style.visibility = 'visible';
    timer = window.setTimeout(draw, Math.max(0, frameMs - (performance.now() - now)));
  }

  function pauseDrawing() {
    if (timer !== null) window.clearTimeout(timer);
    timer = null;
    lastDraw = null;
    canvas.style.visibility = 'hidden';
  }

  function fit() {
    if (!running || lost) return;
    const nextWidth = host.clientWidth;
    const nextHeight = host.clientHeight;
    const nextRatio = Math.min(window.devicePixelRatio || 1, 1.5);
    if (!nextWidth || !nextHeight) {
      pauseDrawing();
      return;
    }
    if (width !== nextWidth || height !== nextHeight || ratio !== nextRatio) {
      width = nextWidth;
      height = nextHeight;
      ratio = nextRatio;
      renderer.setDrawingBufferSize(width, height, ratio);
      const scale = Math.min(1.3, Math.max(.8, Math.min(width, height) / 360));
      uniforms.pixelScale.value = ratio * scale;
    }
    if (timer === null) timer = window.setTimeout(draw, 0);
  }

  function start() {
    if (running || signal.aborted) return;
    running = true;
    fit();
  }

  function stop() {
    running = false;
    pauseDrawing();
  }

  const resize = typeof window.ResizeObserver === 'function' ? new ResizeObserver(fit) : null;
  resize?.observe(host);
  window.addEventListener('resize', fit, {passive: true, signal});
  canvas.addEventListener('webglcontextlost', event => {
    event.preventDefault();
    lost = true;
    pauseDrawing();
  }, {signal});
  canvas.addEventListener('webglcontextrestored', () => {
    lost = false;
    fit();
  }, {signal});
  host.append(canvas);

  function dispose() {
    if (signal.aborted) return;
    stop();
    listeners.abort();
    resize?.disconnect();
    canvas.remove();
    geometry.dispose();
    material.dispose();
    renderer.dispose();
    if (!context.isContextLost()) renderer.forceContextLoss();
  }

  return {start, stop, dispose};
}

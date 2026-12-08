// Build with three@0.187.0 and esbuild as documented in the README.
import {PlaneGeometry} from 'three/src/geometries/PlaneGeometry.js';
import {projectPass, landscapeVertex, landscapeFragment} from '../pass-scene.js';
export {loadPassMaps} from '../pass-scene.js';

const clothVertex = `#version 300 es
  layout(location = 0) in vec2 uv;
  uniform vec4 flagRect;
  uniform float seconds, strength;
  out vec2 clothUv;
  out float light;
` + projectPass + `
  void main() {
    clothUv = vec2(uv.x, 1. - uv.y);
    float x = clothUv.x, y = clothUv.y;
    // The hoist, the crossbar and the loops above it are rigid. The wave
    // starts below the seam and reaches the free edge and tassels last.
    float hanging = smoothstep(.135, .32, y) * smoothstep(.13, .30, x);
    float gust = .76 + .24 * sin(.43 * seconds + .63 * sin(.62 * seconds));
    float flex = hanging * (.32 + .68 * smoothstep(.19, .97, x)) * strength * gust;
    float swell = 8.2 * x + 5.7 * y - 1.72 * seconds + .58 * sin(.51 * seconds + 2. * y);
    float fold = 20. * x + 13. * y - 2.83 * seconds + .94 * sin(swell);
    float tail = smoothstep(.72, .94, y) * sin(1.72 * seconds - 8. * x - 1.6);
    vec2 fabric = clothUv + flex * vec2(
      -.023 - .029 * sin(swell) - .009 * sin(fold) + .013 * tail,
      .014 * sin(swell) + .0045 * sin(fold) - .004 * tail
    );
    light = flex * (.15 * cos(swell) + .07 * cos(fold));
    gl_Position = projectPass(flagRect.xy + fabric * flagRect.zw, 1.65);
  }
`;

const clothFragment = `#version 300 es
  precision highp float;
  uniform sampler2D silk;
  in vec2 clothUv;
  in float light;
  out vec4 pixel;
  void main() {
    vec4 ink = texture(silk, clothUv);
    float luma = dot(ink.rgb, vec3(.213, .715, .072));
    vec3 dyed = .92 * mix(vec3(luma), ink.rgb, .94);
    pixel = vec4(min(dyed * (1. + light), vec3(ink.a)), ink.a);
  }
`;

function linkProgram(gl, vertexSource, fragmentSource, uniformNames) {
  const program = gl.createProgram();
  const vertex = gl.createShader(gl.VERTEX_SHADER);
  const fragment = gl.createShader(gl.FRAGMENT_SHADER);
  try {
    if (!program || !vertex || !fragment) throw new Error('Could not allocate the pass shaders');
    gl.shaderSource(vertex, vertexSource);
    gl.shaderSource(fragment, fragmentSource);
    gl.compileShader(vertex);
    gl.compileShader(fragment);
    gl.attachShader(program, vertex);
    gl.attachShader(program, fragment);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error(gl.getShaderInfoLog(vertex) || gl.getShaderInfoLog(fragment) || gl.getProgramInfoLog(program));
    }
    const uniforms = Object.fromEntries(uniformNames.map(name => [name, gl.getUniformLocation(program, name)]));
    return {program, uniforms};
  } catch (error) {
    gl.deleteProgram(program);
    throw error;
  } finally {
    gl.deleteShader(vertex);
    gl.deleteShader(fragment);
  }
}

export function createPassScene(field, canvas, gl, [relief, mist]) {
  const landscape = field.querySelector('.pass-print');
  const standard = field.querySelector('.night-standard');
  const print = standard.querySelector('.standard-print');
  const plane = new PlaneGeometry(1, 1, 80, 56);
  const uv = plane.getAttribute('uv').array;
  const indices = plane.index.array;
  const camera = new Float32Array(3);
  const flagRect = new Float32Array(4);
  const listeners = new AbortController();
  const {signal} = listeners;
  let terrain, cloth, uvBuffer, indexBuffer;
  let textures = [];
  let sources = [];
  let running = false;
  let frame = null;
  let lastDraw = null;
  let seconds = 0;
  let strength = 0;
  let cameraDirty = true;

  function prepare() {
    terrain = linkProgram(gl, landscapeVertex, landscapeFragment, ['camera', 'seconds', 'painting', 'relief', 'mist']);
    cloth = linkProgram(gl, clothVertex, clothFragment, ['camera', 'seconds', 'strength', 'flagRect', 'silk']);
    uvBuffer = gl.createBuffer();
    indexBuffer = gl.createBuffer();
    if (!uvBuffer || !indexBuffer) throw new Error('Could not allocate the pass mesh');
    gl.bindBuffer(gl.ARRAY_BUFFER, uvBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, uv, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indexBuffer);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);

    gl.useProgram(terrain.program);
    gl.uniform1i(terrain.uniforms.painting, 0);
    gl.uniform1i(terrain.uniforms.relief, 1);
    gl.uniform1i(terrain.uniforms.mist, 2);
    gl.useProgram(cloth.program);
    gl.uniform1i(cloth.uniforms.silk, 3);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.clearColor(.067, .098, .106, 1);
  }

  function upload(image, unit) {
    const source = image.currentSrc || image.src;
    if (sources[unit] === source) return;
    if (!textures[unit]) textures[unit] = gl.createTexture();
    if (!textures[unit]) throw new Error('Could not allocate a pass texture');
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, textures[unit]);
    const mipmaps = unit === 0 || unit === 3;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mipmaps ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
    if (mipmaps) gl.generateMipmap(gl.TEXTURE_2D);
    if (gl.getError() !== gl.NO_ERROR) throw new Error('Could not upload a pass texture');
    sources[unit] = source;
  }

  function showPrint() {
    if (frame !== null) cancelAnimationFrame(frame);
    frame = null;
    lastDraw = null;
    field.removeAttribute('data-painted');
  }

  function draw(now) {
    frame = null;
    if (!running || gl.isContextLost()) return;
    const first = lastDraw === null;
    // Follow every camera frame. In a still scene the small environmental
    // movements share a single 30 Hz draw and a single WebGL context.
    if (first || cameraDirty || now - lastDraw >= 1000 / 30 - 1) {
      const elapsed = first ? 0 : Math.min((now - lastDraw) / 1000, .1);
      seconds += elapsed;
      strength = Math.min(1, strength + elapsed);
      lastDraw = now;
      cameraDirty = false;

      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.disable(gl.BLEND);
      gl.useProgram(terrain.program);
      gl.uniform3fv(terrain.uniforms.camera, camera);
      gl.uniform1f(terrain.uniforms.seconds, seconds);
      gl.drawElements(gl.TRIANGLES, indices.length, gl.UNSIGNED_SHORT, 0);

      gl.enable(gl.BLEND);
      gl.useProgram(cloth.program);
      gl.uniform3fv(cloth.uniforms.camera, camera);
      gl.uniform4fv(cloth.uniforms.flagRect, flagRect);
      gl.uniform1f(cloth.uniforms.seconds, seconds);
      gl.uniform1f(cloth.uniforms.strength, strength);
      gl.drawElements(gl.TRIANGLES, indices.length, gl.UNSIGNED_SHORT, 0);
      if (first) {
        if (gl.isContextLost()) return;
        if (gl.getError() !== gl.NO_ERROR) {
          dispose();
          return;
        }
        field.setAttribute('data-painted', '');
      }
    }
    frame = requestAnimationFrame(draw);
  }

  function fit() {
    if (!running || gl.isContextLost()) return;
    const bounds = field.getBoundingClientRect();
    if (!bounds.width || !bounds.height || !landscape.complete || !landscape.naturalWidth ||
        !print.complete || !print.naturalWidth) {
      showPrint();
      return;
    }
    try {
      if (!terrain) prepare();
      [landscape, relief, mist, print].forEach(upload);
    } catch {
      if (gl.isContextLost()) showPrint();
      else dispose();
      return;
    }
    // Both DOM boxes inherit the same camera transform. Taking their ratio
    // recovers the original frame including fractional responsive dimensions.
    const near = standard.parentElement.getBoundingClientRect();
    const flag = standard.getBoundingClientRect();
    flagRect.set([(flag.left - near.left) / near.width, (flag.top - near.top) / near.height,
      flag.width / near.width, flag.height / near.height]);
    const ratio = Math.min(window.devicePixelRatio || 1, 1.5, 1920 / bounds.width);
    const width = Math.max(1, Math.round(bounds.width * ratio));
    const height = Math.max(1, Math.round(bounds.height * ratio));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    gl.viewport(0, 0, width, height);
    cameraDirty = true;
    if (frame === null) frame = requestAnimationFrame(draw);
  }

  function setCamera(x, y, travel) {
    camera[0] = x;
    camera[1] = y;
    camera[2] = travel;
    cameraDirty = true;
  }

  function start() {
    if (signal.aborted) return;
    running = true;
    fit();
  }

  function stop() {
    running = false;
    showPrint();
  }

  const resize = typeof ResizeObserver === 'function' ? new ResizeObserver(fit) : null;
  resize?.observe(field);
  resize?.observe(standard);
  window.addEventListener('resize', fit, {passive: true, signal});
  canvas.addEventListener('webglcontextlost', event => {
    event.preventDefault();
    showPrint();
    terrain = cloth = uvBuffer = indexBuffer = null;
    textures = [];
    sources = [];
  }, {signal});
  canvas.addEventListener('webglcontextrestored', fit, {signal});
  canvas.setAttribute('aria-hidden', 'true');
  field.append(canvas);

  function dispose() {
    if (signal.aborted) return;
    stop();
    listeners.abort();
    resize?.disconnect();
    canvas.remove();
    plane.dispose();
    if (gl.isContextLost()) return;
    gl.useProgram(null);
    if (terrain) gl.deleteProgram(terrain.program);
    if (cloth) gl.deleteProgram(cloth.program);
    gl.deleteBuffer(uvBuffer || null);
    gl.deleteBuffer(indexBuffer || null);
    for (const texture of textures) gl.deleteTexture(texture);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  }

  return {start, stop, dispose, setCamera};
}

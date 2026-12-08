// Coordinates follow the painting, from its top left to its bottom right.
// The foreground CSS uses the same projection at depth 1.65.
export const projectPass = `
  uniform vec3 camera;
  vec4 projectPass(vec2 point, float depth) {
    vec2 shift = vec2(-.018 * camera.x, -.010 * camera.y - .024 * camera.z);
    vec2 dolly = (point - vec2(.68, .47)) * (.034 * camera.z);
    vec2 position = point + depth * (shift + dolly);
    return vec4(position * vec2(2., -2.) + vec2(-1., 1.), 0., 1.);
  }
`;

export const landscapeVertex = `#version 300 es
  layout(location = 0) in vec2 uv;
  uniform sampler2D relief;
  out vec2 paintUv;
  out float terrainDepth;
` + projectPass + `
  void main() {
    paintUv = vec2(uv.x, 1. - uv.y);
    terrainDepth = textureLod(relief, paintUv, 0.).r;
    gl_Position = projectPass(paintUv, terrainDepth);
  }
`;

export const landscapeFragment = `#version 300 es
  precision highp float;
  uniform sampler2D painting, relief, mist;
  uniform float seconds;
  in vec2 paintUv;
  in float terrainDepth;
  out vec4 pixel;

  float mistBank(vec2 origin, vec2 extent) {
    vec2 p = (paintUv - origin) / extent;
    vec2 fade = smoothstep(vec2(0.), vec2(.12), p) * (1. - smoothstep(vec2(.88), vec2(1.), p));
    return texture(mist, clamp(p, 0., 1.)).a * fade.x * fade.y;
  }

  void main() {
    vec2 p = paintUv;
    // Keep the original footprint at the painted banks. Implicit mip levels
    // are undefined across fragments that take different flow branches.
    vec2 dx = dFdx(p), dy = dFdy(p);
    vec2 material = texture(relief, p).gb;
    vec3 ink = texture(painting, p).rgb;
    if (material.x > .008) {
      // Two overlapping downhill strokes keep the painted water flowing
      // through the loop. Both offsets taper to zero at the banks.
      float a = fract(seconds * .54 + p.x * 2.3);
      float b = fract(a + .5);
      vec2 stream = vec2(-.0014, .024) * material.x;
      vec3 first = textureGrad(painting, p - stream * (a - .5), dx, dy).rgb;
      vec3 second = textureGrad(painting, p - stream * (b - .5), dx, dy).rgb;
      ink = mix(first, second, abs(2. * a - 1.));
      float streak = sin(p.y * 410. - seconds * 5.2 + 2.2 * sin(p.x * 1970.));
      ink += material.x * (.48 + .52 * streak) * vec3(.025, .049, .061);
    }

    // Phase follows each pool of light. Its centre, glow and surrounding
    // brushstrokes remain registered even as the camera moves.
    if (material.y > .001) {
      float fire = .53 + .24 * sin(seconds * 2.3 + p.x * 53.)
                       + .15 * sin(seconds * 3.9 - p.y * 31.)
                       + .08 * sin(seconds * 7.1 + p.x * 66.);
      ink += material.y * fire * vec3(.115, .066, .02);
    }

    if (p.x < .59 && p.y > .29 && p.y < .74) {
      float drift = sin(seconds * .19);
      float far = mistBank(vec2(-.095 + .022 * drift, .365), vec2(.56, .125));
      float near = mistBank(vec2(-.12 + .034 * sin(.27 * seconds + 1.7), .507 + .005 * drift), vec2(.63, .155));
      float valley = 1. - smoothstep(.16, .37, terrainDepth);
      ink = mix(ink, vec3(.51, .65, .71), (.31 * far + .46 * near) * valley);
    }
    pixel = vec4(ink, 1.);
  }
`;

export function loadPassMaps() {
  return Promise.all(['/art/pass-relief.svg', '/art/night-mist.webp'].map(async url => {
    const image = new Image();
    image.decoding = 'async';
    image.src = url;
    await image.decode();
    return image;
  }));
}

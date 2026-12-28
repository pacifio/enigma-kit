/*
 * Draws pictures as cards in space. Chrome can tilt a page by itself, but it draws the letters anew for every angle,
 * where they jump from pixel to pixel, and it shrinks pictures without smoothing them first. Here a card is a texture:
 * filtered along its tilt (mipmaps, 16× anisotropic), averaged as light and not as numbers, so that thin bright text
 * on black stays bright when it gets small.
 */

export type Card = {
  picture: Picture;
  /** A CSS transform from the card's own pixels, 0/0 at the top left, to the screen */
  matrix: DOMMatrix;
  width: number;
  height: number;
  alpha: number;
  /** Corner radius and border in the card's own pixels. No border: only the picture, with its own transparency */
  radius: number;
  border: number;
  line: number;
  gain: number;
};
export type Picture = { texture: WebGLTexture; width: number; height: number };
/** How much of the background lies over the picture: at the left, at the top and bottom, and around the middle */
export type Shade = { side: number; ends: number; veil: number };

const VERTEX = `#version 300 es
in vec2 corner; uniform mat4 matrix; uniform vec2 size; uniform vec2 screen; out vec2 at;
void main() { at = corner * size; vec4 p = matrix * vec4(at, 0., 1.); gl_Position = vec4(p.x / screen.x * 2., -p.y / screen.y * 2., 0., p.w); }`;
const FRAGMENT = `#version 300 es
precision highp float;
in vec2 at; out vec4 color;
uniform sampler2D picture; uniform vec2 size, screen; uniform float alpha, radius, border, line, gain, density; uniform vec3 shade, ground;
vec3 toScreen(vec3 c) { return mix(c * 12.92, 1.055 * pow(max(c, .0031308), vec3(1. / 2.4)) - .055, step(.0031308, c)); }
float noise(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }
void main() {
  vec4 tex = texture(picture, at / size);
  vec3 c = toScreen(tex.rgb * gain);
  float a = tex.a;
  if (border > 0.) {
    vec2 q = abs(at - size / 2.) - size / 2. + radius;
    float d = length(max(q, 0.)) + min(max(q.x, q.y), 0.) - radius;
    float w = max(fwidth(d), .0001);
    a = clamp(.5 - d / w, 0., 1.);
    // Far away the border would be thinner than a pixel: it keeps one, and fades instead
    float wide = max(border, w);
    c = mix(c, vec3(line), clamp(.5 + (d + wide) / w, 0., 1.) * min(1., .45 + border / w * .55));
  }
  vec2 s = vec2(gl_FragCoord.x, density * screen.y - gl_FragCoord.y) / (density * screen);
  float side = 1. - smoothstep(.24, .54, s.x);
  float ends = 1. - smoothstep(0., .2, s.y) * smoothstep(0., .2, 1. - s.y);
  float veil = .9 * (1. - smoothstep(.25, 1.15, length((s - .5) / vec2(.5, .48))));
  float cover = 1. - (1. - side * shade.x) * (1. - ends * shade.y) * (1. - veil * shade.z);
  c = mix(c, ground, cover) + (noise(gl_FragCoord.xy) - .5) / 255.;
  color = vec4(c, a * alpha);
}`;

export function space(canvas: HTMLCanvasElement, wide: number, high: number, density: number) {
  Object.assign(canvas, { width: wide * density, height: high * density });
  const gl = canvas.getContext("webgl2", { antialias: true, alpha: false, preserveDrawingBuffer: true, powerPreference: "high-performance" })!;
  const program = gl.createProgram()!;
  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader)!);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(gl.getAttribLocation(program, "corner"));
  gl.vertexAttribPointer(gl.getAttribLocation(program, "corner"), 2, gl.FLOAT, false, 0, 0);
  const u = (name: string) => gl.getUniformLocation(program, name);
  const at = Object.fromEntries(["matrix", "size", "screen", "alpha", "radius", "border", "line", "gain", "density", "shade", "ground"].map((n) => [n, u(n)]));
  const tilt = gl.getExtension("EXT_texture_filter_anisotropic")!;
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  gl.uniform2f(at.screen, wide, high);
  gl.uniform1f(at.density, density);

  return {
    /** Loads a picture, no wider than `most` pixels */
    async load(src: string, most?: number): Promise<Picture> {
      const res = await fetch(src);
      if (!res.ok || !res.headers.get("content-type")?.startsWith("image/")) throw new Error(`${src} is missing`);
      const image = await createImageBitmap(await res.blob(), { premultiplyAlpha: "none", colorSpaceConversion: "none", ...(most ? { resizeWidth: most, resizeQuality: "high" as const } : {}) });
      const texture = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.SRGB8_ALPHA8, gl.RGBA, gl.UNSIGNED_BYTE, image);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameterf(gl.TEXTURE_2D, tilt.TEXTURE_MAX_ANISOTROPY_EXT, 16);
      const { width, height } = image;
      image.close();
      return { texture, width, height };
    },
    drop: (p: Picture) => gl.deleteTexture(p.texture),
    /** Everything on the screen, from the back to the front */
    draw(cards: Card[], shade: Shade, ground: [number, number, number]) {
      gl.clearColor(...ground, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform3f(at.shade, shade.side, shade.ends, shade.veil);
      gl.uniform3f(at.ground, ...ground);
      for (const c of cards) {
        gl.bindTexture(gl.TEXTURE_2D, c.picture.texture);
        gl.uniformMatrix4fv(at.matrix, false, c.matrix.toFloat32Array());
        gl.uniform2f(at.size, c.width, c.height);
        for (const n of ["alpha", "radius", "border", "line", "gain"] as const) gl.uniform1f(at[n], c[n]);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }
      gl.finish();
      const error = gl.getError();
      if (error) throw new Error(`WebGL error ${error}`);
    },
  };
}

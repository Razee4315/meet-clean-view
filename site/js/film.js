// The film: a paper night scene, drawn live.
//
// One WebGL canvas draws the scene for every screen on the page (the hero, the window you can try,
// the two calls side by side, the cinema). Each screen gets its own size, so nothing is stretched.
// Everything is a sheet of card: a shape, a colour, a cut edge that catches the light and a soft
// shadow on whatever lies below it. There are no pictures in it apart from the paper's grain.
//
// If WebGL is missing, window.Film.ok is false and the still picture under each canvas shows instead.
(() => {
  "use strict";

  const VERTEX = `#version 300 es
in vec2 p; void main(){ gl_Position = vec4(p, 0., 1.); }`;

  const SCENE = `#version 300 es
precision highp float;
uniform vec2 uRes, uMouse, uAt;
uniform float uTime, uNight, uWave, uRise[8];
uniform sampler2D uPaper;
out vec4 result;

#define RGB(h) (vec3(float((h >> 16) & 255), float((h >> 8) & 255), float(h & 255)) / 255.)
const float PI = 3.14159265;

vec3 col;     // the picture so far, back to front
float px;     // one pixel, in scene units

float hash(float n) { return fract(sin(n * 127.1) * 43758.5453); }
mat2 turn(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
float grain(vec2 p) { return (texture(uPaper, p * 2.7).r - .5) * 1.75; }
float card(vec2 p, vec2 half_, float r) { vec2 d = abs(p) - half_ + r; return -(length(max(d, 0.)) + min(max(d.x, d.y), 0.) - r); }

// A colour by day, at dusk and by night.
vec3 tone(int day, int dusk, int night) {
  return uNight < .5 ? mix(RGB(day), RGB(dusk), uNight * 2.) : mix(RGB(dusk), RGB(night), uNight * 2. - 1.);
}

// Lay one sheet. d is the distance to its edge, positive inside. "lift" is how far it stands off the sheet below.
void lay(float d, vec3 c, float g, float lift, float dark) {
  col *= 1. - dark * exp(min(d, 0.) / lift);
  vec3 face = c * (1. + g * .32);
  float edge = max(px, .0009);
  face += (c * .5 + .05) * smoothstep(edge * 1.5, 0., abs(d - edge)) * mix(.62, .34, uNight);
  col = mix(col, face, smoothstep(-px, px, d));
}

float star(vec2 p, float r) {
  float part = 2. * PI / 5., a = mod(atan(p.x, p.y) + part * .5, part) - part * .5;
  vec2 q = length(p) * vec2(abs(sin(a)), cos(a));
  vec2 tip = vec2(0., r), dent = r * .48 * vec2(sin(part * .5), cos(part * .5));
  vec2 side = normalize(dent - tip);
  return -dot(q - tip, vec2(-side.y, side.x));
}

float cloud(vec2 p, float s) {
  p /= s;
  float d = max(.42 - length(p - vec2(-.72, -.02)), .68 - length(p - vec2(-.1, .1)));
  d = max(d, max(.5 - length(p - vec2(.55, .04)), .32 - length(p - vec2(1.05, -.08))));
  d = max(d, card(p - vec2(.12, -.2), vec2(1.28, .2), .2));
  return min(d, p.y + .4) * s;
}

// One pine, standing at the origin. The sides step in and out like cut layers.
float pine(vec2 p, float h, float tiers) {
  float t = p.y / h;
  if (t > 1.) return -length(vec2(p.x, p.y - h));
  float tier = 1. - fract(max(t, 0.) * tiers);
  float wide = .25 * h * (1. - t) * (.60 + .52 * tier);
  float d = (wide - abs(p.x)) * .9;
  return d > -.004 ? d : min(-.004, (.25 * h * (1. - t) * .86 - abs(p.x)) * .9); // the shadow ignores the steps
}

float far(float x)   { return .475 + .072 * sin(x * 1.9 + .4) + .028 * sin(x * 4.1 + 1.3); }
float mid(float x)   { return .425 + .048 * sin(x * 2.3 + 2.4) + .024 * sin(x * 5.3); }
float blue(float x)  { return .365 + .042 * sin(x * 2. + 4.) + .018 * sin(x * 4.4 + .7); }
float grey(float x)  { return .285 + .046 * sin(x * 1.7 + 1.2) + .016 * sin(x * 5.1 + 2.); }
float slate(float x) { return .172 + .055 * sin(x * 1.45 - .5) + .014 * sin(x * 4.3 + 1.); }
float ink(float x)   { float k = x + .5; return .175 - .085 * k * k / (1. + .55 * abs(k)) + .008 * sin(x * 7.); }

// A wood along a hill: at most one pine in every cell, each a different height.
#define WOOD(H, X, Y, W, TALL, SOME, SEED, OUT) { \\
  for (int k = -1; k <= 1; k++) { \\
    float cell = floor((X) / (W)) + float(k), r = hash(cell + SEED); \\
    if (r < SOME) continue; \\
    float at = (cell + .5 + (hash(cell * 1.7 + SEED) - .5) * .5) * (W); \\
    float tall = (TALL) * (.6 + .6 * hash(cell * 2.3 + SEED)); \\
    float sway = sin(uTime * .9 + cell) * .012 * ((Y) - H(at)); \\
    OUT = max(OUT, pine(vec2((X) - at + sway, (Y) - H(at) + .006), tall, 3.4)); \\
  } }

void main() {
  vec2 uv = gl_FragCoord.xy / uRes;
  float shape = uRes.x / uRes.y;
  // A tall phone screen steps back from the scene, so it still holds the house and the moon.
  float back = clamp(pow(1.55 / shape, .55), 1., 1.7);
  float side = shape * back * .5;
  px = back / uRes.y;
  vec2 q = vec2((uv.x - .5) * shape, uv.y) * back;
  float t = uTime;

  // The wave that runs out from the key press bends the paper as it passes.
  float ring = 0.;
  if (uWave > .001 && uWave < .999) {
    vec2 from = q - vec2((uAt.x - .5) * shape, uAt.y) * back;
    float r = length(from);
    ring = exp(-pow((r - uWave * 2.3) / .16, 2.)) * (1. - uWave);
    q -= from / max(r, .001) * ring * .07;
  }

  float dusk = 4. * uNight * (1. - uNight);
  float dark = smoothstep(.35, 1., uNight);
  vec2 m = uMouse;

  // ---- sky
  float up = smoothstep(.36, 1.12, q.y);
  col = mix(tone(0xd5ddff, 0x8f97ee, 0x3a50b4), tone(0xa6b8fb, 0x4e5cc0, 0x131a3e), up);
  col *= 1. + grain(q + m * .004) * .5;

  // ---- moon, with sheets of lighter paper cut round it
  float rise = smoothstep(.34, 1., uNight);
  rise = 1. - pow(1. - rise, 2.4);
  vec2 moon = vec2(.52 * side, mix(.1, .735, rise)) + m * .010;
  float away = length(q - moon);
  if (rise > 0.) {
    for (int i = 3; i >= 1; i--) {
      float k = float(i);
      float r = (.118 + k * .082 + .006 * sin(t * .5 + k)) * rise;
      vec3 c = mix(RGB(0x7089ea), RGB(0x25337a), (k - 1.) / 2.);
      c = mix(c, col, .30 + .12 * k);
      lay(r - away, c, grain(q * (1. + k * .1)), .012, .34 * rise);
    }
    vec3 pale = RGB(0xf3f4fb) * (1. - .05 * smoothstep(.02, .1, length(q - moon - vec2(-.03, .03))));
    lay(.112 - away, pale, grain(q), .022, .4);
    // Craters are holes: darker inside, shaded along the upper left where the edge stands above them.
    vec2 c = q - moon;
    float face = smoothstep(-px, px, .108 - away);
    for (int i = 0; i < 4; i++) {
      vec3 h = i == 0 ? vec3(.038, .030, .022) : i == 1 ? vec3(-.030, -.034, .030) : i == 2 ? vec3(.040, -.046, .012) : vec3(-.046, .040, .010);
      float hole = h.z - length(c - h.xy), deep = h.z - length(c - h.xy - vec2(.0035, -.0045));
      col = mix(col, mix(RGB(0xb9c1e6), RGB(0xd9def4), smoothstep(-.004, .006, deep)), smoothstep(-px, px, hole) * face);
    }
  }

  // ---- stars, popping out one after another
  if (uNight > .4) {
    for (int i = 0; i < 18; i++) {
      float k = float(i);
      vec2 at = vec2((fract(k * .7549 + .13) * 2. - 1.) * side, .60 + (back - .64) * fract(k * .5698 + .21)) + m * .006;
      if (length(at - moon) < .24) continue;
      float pop = clamp((uNight - .46 - k * .022) / .12, 0., 1.);
      if (pop <= 0.) continue;
      pop = 1. + 2.7 * pow(pop - 1., 3.) + 1.7 * pow(pop - 1., 2.);
      float s = (.009 + .010 * hash(k + 9.)) * pop * (1. + .12 * sin(t * 1.6 + k * 2.));
      vec2 p = q - at;
      if (dot(p, p) > s * s * 9.) continue;
      lay(star(turn(.5 * sin(t * .4 + k)) * p, s), RGB(0xf5f5f6), grain(q), .006, .4);
    }
    // Now and then, one falls.
    float shot = mod(t, 9.) / .8;
    if (shot < 1.) {
      vec2 dir = normalize(vec2(-.86, -.42)), p = q - vec2(side * .5 - hash(floor(t / 9.)) * side, 1.02) - dir * shot * .75;
      float along = dot(p, -dir), off = abs(dot(p, vec2(-dir.y, dir.x)));
      col += dark * smoothstep(.0035, 0., off) * step(0., along) * exp(-along * 13.) * sin(shot * PI);
    }
  }

  // ---- sun
  vec2 sun = vec2(.64 * side, mix(.50, -.25, smoothstep(0., .62, uNight)) - uRise[0] * .9) + m * .008;
  float toSun = length(q - sun);
  col += RGB(0xffb877) * exp(-toSun * toSun * 4.) * .42 * dusk * smoothstep(1., .2, q.y);
  lay(.148 - toSun, mix(RGB(0xfafafc), RGB(0xffdfae), dusk), grain(q), .02, .22);

  // ---- clouds
  for (int i = 0; i < 3; i++) {
    float k = float(i), width = side * 2. + .7;
    float x = mod((k * .37 + hash(k + 5.) * .1 + .06) * width + t * (.008 + .003 * k), width) - width * .5;
    vec2 p = q - vec2(x, .66 + .085 * k * back + uRise[1] * .8) - m * (.014 + .006 * k);
    lay(cloud(p, .062 + .016 * hash(k + 2.)), tone(0xf3f5ff, 0xb1a9ea, 0x2b3a80), grain(q), .014, .2);
  }

  // ---- birds, by day
  if (uNight < .45) {
    for (int i = 0; i < 4; i++) {
      float k = float(i);
      float w = side * 2. + .5;
      vec2 p = q - vec2(mod(t * .032 + k * .05 + .55 * w, w) - w * .5, .585 + .022 * sin(k * 2.4) + .008 * sin(t + k) + uRise[1] * .6);
      float beat = sin(t * 5.5 + k * 1.3) * .5 + .25, x = abs(p.x);
      float wing = p.y - x * beat - x * (.016 - x) * 26. * .4;
      col = mix(col, RGB(0x15151a), smoothstep(px, -px, abs(wing) - .0019 * (1. - x / .018)) * step(x, .017) * (1. - uNight * 2.));
    }
  }

  // ---- hills, from the far ones to the near
  vec2 a = q + m * vec2(.012, .004); a.y += uRise[2];
  lay(far(a.x) - a.y, tone(0xbcc9fd, 0x7c83dd, 0x2f429c), grain(a), .03, .20);
  a = q + m * vec2(.018, .006) + vec2(.0, uRise[3]);
  lay(mid(a.x) - a.y, tone(0x9db2fd, 0x5f6bd0, 0x24347f), grain(a + .3), .03, .26);

  a = q + m * vec2(.026, .008) + vec2(.0, uRise[4]);
  // The train, on the ridge of the blue hill. Its windows light up with the dark.
  {
    float w = side * 2. + 1.6, nose = mod(t * .055 + .9, w) - w * .5 + .3;
    float lx = nose - a.x, step_ = .061, car = floor(lx / step_);
    if (car >= 0. && car < 6.) {
      float mx = nose - (car + .5) * step_;
      vec2 p = vec2(a.x - mx, a.y - blue(mx) - .0135);
      p = turn(-atan(blue(mx + .02) - blue(mx - .02), .04)) * p;
      float body = card(p, vec2(.0275, .0115), .0045);
      if (car < .5) body = min(body, .034 - p.x - max(p.y, 0.) * .9);
      lay(body, tone(0x3d4a8a, 0x2d3570, 0x10163a), grain(a), .008, .3);
      vec2 pane = vec2(mod(p.x + .0055, .011) - .0055, p.y - .002);
      float lit = smoothstep(-px, px, card(pane, vec2(.0034, .0036), .001)) * step(abs(p.x), .0225);
      col = mix(col, mix(RGB(0xd8e0ff), RGB(0xffd489), dark), lit);
      col += RGB(0xffc46b) * exp(-abs(p.y) * 60.) * .10 * dark;
    }
  }
  lay(blue(a.x) - a.y, tone(0x7c9cff, 0x4454c4, 0x1d2a6c), grain(a + .6), .032, .30);

  a = q + m * vec2(.038, .012) + vec2(.0, uRise[5]);
  float d = grey(a.x) - a.y;
  WOOD(grey, a.x, a.y, .052, .056, .72, 11., d)
  lay(d, tone(0x8d8d99, 0x575a96, 0x19214f), grain(a + .1), .034, .34);

  a = q + m * vec2(.056, .017) + vec2(.0, uRise[6]);
  d = slate(a.x) - a.y;
  WOOD(slate, a.x, a.y, .078, .088, .62, 23., d)
  lay(d, tone(0x3b3d47, 0x292b4c, 0x10142f), grain(a + .8), .036, .42);

  // ---- the house, its smoke, and somebody home
  a = q + m * vec2(.082, .024) + vec2(.0, uRise[7]);
  float hx = -.56 * side, ground = ink(hx);
  vec2 h = a - vec2(hx, ground - .004);
  for (int i = 0; i < 4; i++) {
    float f = fract(t * .11 + float(i) * .25);
    vec2 p = h - vec2(.029 + .012 * sin(f * 7. + t * .3) + f * .05, .108 + f * .17);
    col = mix(col, tone(0xffffff, 0xc9c3ee, 0x5b6bb8), smoothstep(px, -px, length(p) - .006 - .017 * f) * (1. - f) * .75);
  }
  float home = card(h - vec2(0., .03), vec2(.044, .036), .002);
  home = max(home, card(h - vec2(.028, .088), vec2(.0065, .022), .001));
  vec2 roof = h - vec2(0., .066);
  home = max(home, min(roof.y + .001, (.041 - roof.y - abs(roof.x) * .70) * .82));
  lay(home, tone(0x24252c, 0x1a1b30, 0x0d1027), grain(a), .012, .4);
  float glow = smoothstep(.40, .52, uNight) * (.94 + .06 * sin(t * 7.) * sin(t * 3.1));
  vec2 pane = h - vec2(.014, .032);
  float lit = smoothstep(-px, px, card(pane, vec2(.0112, .0118), .001));
  lit *= smoothstep(0., px, abs(pane.x) - .0009) * smoothstep(0., px, abs(pane.y) - .0009);
  col = mix(col, mix(RGB(0xf5f5f6), RGB(0xffcf7d), glow), lit);
  col += RGB(0xffab4a) * exp(-length(pane) * 17.) * .55 * glow;

  // ---- the hill you are standing on
  d = ink(a.x) - a.y;
  lay(d, tone(0x111114, 0x0e0f1a, 0x090b18), grain(a + .4) * 1.5, .03, .5);
  col += RGB(0xffab4a) * exp(-length((h - vec2(.02, -.03)) * vec2(.7, 1.6)) * 15.) * .16 * glow * step(0., d);

  col += ring * vec3(.34, .40, .62);
  col *= 1. - .34 * dark * smoothstep(.45, 1.25, length((uv - .5) * vec2(1.25, 1.1)) * 1.35);
  col += (hash(dot(gl_FragCoord.xy, vec2(.0123, .0457))) - .5) / 220.;
  result = vec4(col, 1.);
}`;

  // A strip of card peeling off, from the right end to the left, rolled round a cylinder.
  const PEEL = `#version 300 es
precision highp float;
uniform vec2 uRes, uBand;   // uBand: top and bottom of the strip, in pixels from the top
uniform float uFold, uRoll, uTilt, uScale;
uniform sampler2D uArt, uPaper;
out vec4 result;

float inside(vec2 p) { return min(min(p.y - uBand.x, uBand.y - p.y), uRes.x + uRoll * 2. - p.x); }
vec3 front(vec2 p) { return texture(uArt, vec2(p.x / uRes.x, (p.y - uBand.x) / (uBand.y - uBand.x))).rgb; }
float grain(vec2 p) { return (texture(uPaper, p / (300. * uScale)).r - .5) * 1.5; }
vec4 over(vec4 top, vec4 base) { return vec4(top.rgb * top.a + base.rgb * (1. - top.a), top.a + base.a * (1. - top.a)); }

void main() {
  vec2 p = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);
  vec2 n = vec2(cos(uTilt), sin(uTilt));
  float s = dot(p - vec2(0., .5 * (uBand.x + uBand.y)), n) - uFold, R = uRoll;
  vec4 c = vec4(0.);

  // The shadow the loose end throws on everything under it.
  vec2 off = p + vec2(-10., -26.) * uScale;
  float so = dot(off - vec2(0., .5 * (uBand.x + uBand.y)), n) - uFold;
  if (so < R) {
    float reach = so > 0. ? R * (3.14159 - asin(clamp(so / R, 0., 1.))) : 3.14159 * R - so;
    float soft = smoothstep(-46. * uScale, 34. * uScale, inside(off + n * (reach - so)));
    c = vec4(0., 0., 0., soft * .55 * smoothstep(R, R * .4, so));
  }

  // What is still stuck down, and the part just leaving the surface.
  if (s < R) {
    float curve = s > 0. ? asin(s / R) : 0.;
    vec2 at = s > 0. ? p + n * (R * curve - s) : p;
    float a = smoothstep(-.75, .75, inside(at));
    vec3 k = front(at) * (1. + grain(at) * .55) * mix(1., .35, curve / 1.5708);
    k *= 1. - c.a * .95;
    c = over(vec4(k, a), c);
  }

  // The back of the strip, rolling over the top.
  if (s < R) {
    float curve = s > 0. ? 3.14159 - asin(s / R) : 3.14159;
    vec2 at = p + n * ((s > 0. ? R * curve : 3.14159 * R - s) - s);
    float d = inside(at);
    float a = smoothstep(-.75, .75, d) * smoothstep(R, R - 1.5, s);
    float light = s > 0. ? mix(1.10, .62, pow(s / R, 2.2)) : 1.10 - .16 * smoothstep(0., -R * 3.2, s) * (1. - smoothstep(-R * 3.2, -R * 9., s));
    vec3 k = vec3(.725, .784, .996) * light * (1. + grain(at * 1.1) * .6);
    k += .16 * smoothstep(3. * uScale, 0., abs(d - 1.5 * uScale));
    c = over(vec4(k, a), c);
  }
  result = vec4(c.rgb, c.a);
}`;

  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

  // The scene takes some graphics cards seconds to compile. Asking for the result makes the whole page wait
  // for it, so where the browser can tell whether it is done, only that is asked until it is.
  async function program(gl, fragment) {
    const parallel = gl.getExtension("KHR_parallel_shader_compile"); // before linking, or it says nothing
    const built = gl.createProgram();
    const shaders = [];
    for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, fragment]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(built, shader);
      shaders.push(shader);
    }
    gl.bindAttribLocation(built, 0, "p");
    // The corners come before the link: a change to them afterwards can make the card compile again.
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.linkProgram(built);
    while (parallel && !gl.getProgramParameter(built, parallel.COMPLETION_STATUS_KHR)) await new Promise((done) => setTimeout(done, 10));
    if (!gl.getProgramParameter(built, gl.LINK_STATUS)) throw new Error(shaders.map((shader) => gl.getShaderInfoLog(shader)).join("") || gl.getProgramInfoLog(built));
    gl.useProgram(built);
    const places = {};
    return { at: (name) => (places[name] ??= gl.getUniformLocation(built, name)) };
  }

  function texture(gl, unit, source, wrap) {
    const made = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, made);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
    return made;
  }

  const picture = (src) =>
    new Promise((done, fail) => {
      const image = new Image();
      image.onload = () => done(image);
      image.onerror = fail;
      image.src = src;
    });

  /* ---------- The film ---------- */

  const MOST_PIXELS = 2.1e6; // no screen is drawn larger than this
  const LEAST = 0.55; // never softer than this
  const CALM_MS = 1000 / 31; // nothing but the scene itself is moving: half the frames are enough

  const Film = {
    ok: false,
    paused: false,
    night: 0, // 0 day, 1 night
    wave: 0, // 0 to 1 as the ring from the key press runs out
    at: { x: 0.5, y: 0.5 }, // where it starts, from the bottom left
    rise: new Array(8).fill(0), // each layer folded away (1) or standing (0)
    mouse: { x: 0, y: 0 },
    quality: 1,
  };

  const screens = new Set();
  const sight = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      const screen = entry.target.film;
      if (screen) screen.seen = entry.isIntersecting;
    }
  });

  let gl = null;
  let scene = null;
  let board = null;
  let clock = 14; // the scene starts with the train already on its way
  let last = 0;
  let drawnAt = 0;
  let busyUntil = 0;
  let pace = 16; // how long a frame takes lately, in milliseconds
  let steady = 0;
  let raises = 0;
  let running = false;
  const eased = { x: 0, y: 0 };

  // Something moved: draw every frame for a moment.
  Film.stir = (ms = 400) => (busyUntil = Math.max(busyUntil, performance.now() + ms));

  // Show the film on a canvas. "size" says how large it is now; without it, the canvas is measured.
  Film.show = (canvas, { size = null, small = 0 } = {}) => {
    const screen = { canvas, ctx: canvas.getContext("2d", { alpha: false }), size, small, seen: false, hidden: false };
    canvas.film = screen;
    screens.add(screen);
    sight.observe(canvas);
    return screen;
  };

  function draw(screen) {
    const { canvas, ctx } = screen;
    const box = screen.size ? screen.size() : { w: canvas.clientWidth, h: canvas.clientHeight };
    if (box.w < 2 || box.h < 2) return;
    const most = screen.size ? box.max : box; // the canvas keeps its full size while the picture shrinks inside it
    let scale = screen.small ? screen.small / most.w : Math.min(devicePixelRatio || 1, 1.75) * Film.quality;
    scale = Math.min(scale, Math.sqrt(MOST_PIXELS / (most.w * most.h)));
    const W = Math.round(most.w * scale);
    const H = Math.round(most.h * scale);
    if (canvas.width !== W || canvas.height !== H) {
      canvas.width = W;
      canvas.height = H;
    }
    if (board.width < W || board.height < H) {
      board.width = Math.max(board.width, W);
      board.height = Math.max(board.height, H);
    }
    const w = clamp(Math.round(box.w * scale), 2, W);
    const h = clamp(Math.round(box.h * scale), 2, H);
    gl.viewport(0, 0, w, h);
    gl.uniform2f(scene.at("uRes"), w, h);
    gl.uniform1f(scene.at("uWave"), screen.size ? Film.wave : 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    ctx.drawImage(board, 0, board.height - h, w, h, 0, 0, w, h);
  }

  // Called once per screen refresh by GSAP's ticker, after it has moved everything, so the picture
  // and the window round it never disagree.
  function frame() {
    if (!running) return;
    const now = performance.now();
    const gap = now - last;
    last = now;
    eased.x += (Film.mouse.x - eased.x) * 0.06;
    eased.y += (Film.mouse.y - eased.y) * 0.06;
    if (Math.abs(Film.mouse.x - eased.x) + Math.abs(Film.mouse.y - eased.y) > 0.004) Film.stir(80);
    const busy = now < busyUntil;
    if (!busy && (Film.paused || now - drawnAt < CALM_MS)) return;

    // A slow machine gets a softer picture, not a slower one. When it was only busy for a moment, the
    // picture sharpens again, a few times at most, so it does not keep going back and forth.
    if (busy && gap < 200) {
      pace = pace * 0.95 + gap * 0.05;
      if (pace > 26 && Film.quality > LEAST) {
        Film.quality = Math.max(LEAST, Film.quality * 0.85);
        pace = 17;
        steady = now;
      } else if (pace > 19) steady = now;
      else if (now - steady > 2500 && Film.quality < 1 && raises < 4) {
        Film.quality = Math.min(1, Film.quality * 1.15);
        raises++;
        steady = now;
      }
    }
    if (!Film.paused) clock += Math.min(now - (drawnAt || now), 100) / 1000;
    drawnAt = now;
    paint();
  }

  function light() {
    gl.uniform1f(scene.at("uTime"), clock);
    gl.uniform1f(scene.at("uNight"), Film.night);
    gl.uniform2f(scene.at("uMouse"), eased.x, eased.y);
    gl.uniform2f(scene.at("uAt"), Film.at.x, Film.at.y);
    gl.uniform1fv(scene.at("uRise"), Film.rise);
  }

  function paint() {
    light();
    for (const screen of screens) if (screen.seen && !screen.hidden) draw(screen);
  }

  Film.start = (ticker) => {
    if (!Film.ok || running) return;
    running = true;
    last = steady = performance.now();
    ticker.add(frame);
    Film.stop = () => {
      running = false;
      ticker.remove(frame);
    };
  };
  Film.stop = () => {};

  // One picture, standing still, on every screen: for people who asked for less motion.
  Film.still = () => {
    if (!Film.ok) return;
    light();
    for (const screen of screens) draw(screen);
  };

  Film.ready = (async () => {
    try {
      board = document.createElement("canvas");
      board.width = board.height = 16;
      gl = board.getContext("webgl2", { alpha: false, antialias: false, depth: false, powerPreference: "high-performance" });
      if (!gl) return false;
      const [made, paper] = await Promise.all([program(gl, SCENE), picture("assets/paper.webp")]);
      if (gl.isContextLost()) return false;
      scene = made;
      texture(gl, 0, paper, gl.REPEAT);
      gl.uniform1i(scene.at("uPaper"), 0);
      board.addEventListener("webglcontextlost", () => {
        // The graphics card gave up: back to the still pictures.
        running = Film.ok = false;
        document.documentElement.classList.remove("film-on");
      });
      Film.ok = true;
      document.documentElement.classList.add("film-on");
      return true;
    } catch (error) {
      console.warn("[Clean View] The film can't be drawn here, showing the still picture.", error);
      return false;
    }
  })();

  /* ---------- The strip that peels off ---------- */

  // art(ctx, width, height) paints the front of the strip. Returns { draw(progress), resize() } or null.
  async function Peel(canvas, art) {
    let gl;
    let strip;
    const face = document.createElement("canvas");
    try {
      gl = canvas.getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: false, depth: false });
      if (!gl) return null;
      strip = await program(gl, PEEL);
      texture(gl, 0, await picture("assets/paper.webp"), gl.REPEAT);
      gl.uniform1i(strip.at("uPaper"), 0);
      gl.uniform1i(strip.at("uArt"), 1);
    } catch (error) {
      console.warn("[Clean View] The strip can't be drawn here.", error);
      return null;
    }
    let made = null;
    let size = { w: 0, h: 0, scale: 1, top: 0, tall: 0 };
    let drawn = -1;

    const self = {
      // band: where the strip lies on the canvas, in CSS pixels.
      resize(band) {
        const scale = Math.min(devicePixelRatio || 1, 1.5);
        const w = Math.round(canvas.clientWidth * scale);
        const h = Math.round(canvas.clientHeight * scale);
        if (!w || !h) return;
        canvas.width = w;
        canvas.height = h;
        size = { w, h, scale, top: band.top * scale, tall: band.height * scale };
        face.width = w;
        face.height = Math.round(size.tall);
        const ctx = face.getContext("2d");
        ctx.scale(scale, scale);
        art(ctx, w / scale, size.tall / scale);
        if (made) gl.deleteTexture(made);
        made = texture(gl, 1, face, gl.CLAMP_TO_EDGE);
        drawn = -1;
      },
      draw(progress) {
        if (!size.w || Math.abs(progress - drawn) < 0.0002) return;
        drawn = progress;
        const tilt = -0.3;
        const roll = size.tall * 0.24;
        const lean = Math.sin(-tilt) * 0.5;
        const from = size.w * Math.cos(tilt) + lean * size.tall + roll * 3;
        const to = -lean * size.h - roll * 1.1; // until nothing of it is left in any corner
        gl.viewport(0, 0, size.w, size.h);
        gl.uniform2f(strip.at("uRes"), size.w, size.h);
        gl.uniform2f(strip.at("uBand"), size.top, size.top + size.tall);
        gl.uniform1f(strip.at("uTilt"), tilt);
        gl.uniform1f(strip.at("uRoll"), roll);
        gl.uniform1f(strip.at("uScale"), size.scale);
        gl.uniform1f(strip.at("uFold"), from + (to - from) * progress);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      },
    };
    return self;
  }

  window.Film = Film;
  window.Peel = Peel;
})();

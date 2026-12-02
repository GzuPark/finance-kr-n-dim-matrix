use std::collections::BTreeMap;

use wasm_bindgen::{JsCast, JsValue};
use web_sys::{
    HtmlCanvasElement, WebGl2RenderingContext as Gl, WebGlBuffer, WebGlProgram, WebGlShader,
    WebGlTexture, WebGlUniformLocation, WebGlVertexArrayObject,
};

use crate::appearance::Theme;
use crate::axes::{Lit, Vertex};
use crate::light::{self, Finish};
use crate::mesh::Mesh;
use crate::palette;

/// The WebGL2 context of `canvas`, or `None` when the browser gives none or
/// gives one already lost. What `getContext` throws comes back as `Err`, for
/// the caller to see as it is. `getContext("webgl2")` gives a WebGL2 context
/// or `null`, so the context is not checked with `instanceof`, which fails for
/// a canvas of another realm such as an iframe.
pub(crate) fn context(canvas: &HtmlCanvasElement) -> Result<Option<Gl>, JsValue> {
    let Some(context) = canvas.get_context("webgl2")? else {
        return Ok(None);
    };
    let gl: Gl = context.unchecked_into();
    Ok((!gl.is_context_lost()).then_some(gl))
}

const VERTEX: &str = r"#version 300 es
layout(location = 0) in vec3 position;
layout(location = 1) in vec3 normal;
layout(location = 2) in vec3 offset;
layout(location = 3) in vec4 color;
uniform mat4 view_projection;
out vec3 v_position;
out vec3 v_normal;
out vec4 v_color;
void main() {
  v_position = position + offset;
  v_normal = normal;
  v_color = color;
  gl_Position = view_projection * vec4(v_position, 1.0);
}
";

/// A point of a lit surface that carries its own colour, drawn once.
const LIT_VERTEX: &str = r"#version 300 es
layout(location = 0) in vec3 position;
layout(location = 1) in vec3 normal;
layout(location = 2) in vec4 color;
uniform mat4 view_projection;
out vec3 v_position;
out vec3 v_normal;
out vec4 v_color;
void main() {
  v_position = position;
  v_normal = normal;
  v_color = color;
  gl_Position = view_projection * vec4(position, 1.0);
}
";

/// Lights as `light::shade` does, step by step and in full precision, with
/// the view from the camera to each point. The canvas's alpha is
/// premultiplied.
const FRAGMENT: &str = r"#version 300 es
precision highp float;
in vec3 v_position;
in vec3 v_normal;
in vec4 v_color;
uniform vec3 camera;
uniform vec3 light_toward[3];
uniform vec3 light_color[3];
uniform float ambient;
uniform float environment;
uniform float exposure;
uniform float roughness;
uniform float metalness;
uniform float f0;
uniform float f90;
uniform float clearcoat;
uniform float clearcoat_roughness;
uniform vec2 dfg[16];
uniform vec2 coat_dfg[16];
uniform vec4 room_levels;
uniform vec4 coat_levels;
uniform vec4 around_levels;
uniform sampler2D room;
out vec4 out_color;
const float PI = 3.141592653589793;
vec3 to_linear(vec3 c) {
  return mix(pow((c + 0.055) / 1.055, vec3(2.4)), c / 12.92, step(c, vec3(0.04045)));
}
vec3 to_srgb(vec3 c) {
  return mix(1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, c * 12.92, step(c, vec3(0.0031308)));
}
float schlick(float r0, float r90, float vh) {
  float fresnel = exp2((-5.55473 * vh - 6.98316) * vh);
  return r0 * (1.0 - fresnel) + r90 * fresnel;
}
vec3 schlick(vec3 r0, float r90, float vh) {
  float fresnel = exp2((-5.55473 * vh - 6.98316) * vh);
  return r0 * (1.0 - fresnel) + r90 * fresnel;
}
float visibility(float alpha, float nl, float nv) {
  float a2 = alpha * alpha;
  float gv = nl * sqrt(a2 + (1.0 - a2) * nv * nv);
  float gl = nv * sqrt(a2 + (1.0 - a2) * nl * nl);
  return 0.5 / max(gv + gl, 1e-6);
}
float distribution(float alpha, float nh) {
  float a2 = alpha * alpha;
  float d = nh * nh * (a2 - 1.0) + 1.0;
  return a2 / (PI * d * d);
}
vec2 scattering(vec2 fab, float r0, float r90) {
  float single = r0 * fab.x + r90 * fab.y;
  float missed = 1.0 - fab.x - fab.y;
  float average = r0 + (1.0 - r0) * 0.047619;
  return vec2(single, single * average / (1.0 - missed * average) * missed);
}
vec2 curve(vec2 table[16], float nv) {
  float y = nv * 16.0 - 0.5;
  float low = clamp(floor(y), 0.0, 14.0);
  int i = int(low);
  return mix(table[i], table[i + 1], clamp(y - low, 0.0, 1.0));
}
vec3 reflected(vec3 n, vec3 v, float r) {
  float bend = pow(r, 4.0);
  return normalize(mix(reflect(-v, n), n, bend));
}
vec4 room_at(vec3 d) {
  d = normalize(d);
  float polar = acos(clamp(d.y, -1.0, 1.0));
  // GLSL leaves atan(0, 0) undefined; Rust's atan2 gives 0 straight up and down.
  float turn = abs(d.x) + abs(d.z) < 1e-6 ? 0.0 : atan(d.z, d.x);
  if (turn < 0.0) turn += 2.0 * PI;
  return texture(room, vec2(turn / (2.0 * PI), 1.0 - polar / PI));
}
vec3 aces(vec3 color) {
  const mat3 input_matrix = mat3(
    vec3(0.59719, 0.07600, 0.02840), vec3(0.35458, 0.90834, 0.13383), vec3(0.04823, 0.01566, 0.83777));
  const mat3 output_matrix = mat3(
    vec3(1.60475, -0.10208, -0.00327), vec3(-0.53108, 1.10813, -0.07276), vec3(-0.07367, -0.00605, 1.07602));
  color = input_matrix * (color * exposure / 0.6);
  vec3 a = color * (color + 0.0245786) - 0.000090537;
  vec3 b = color * (0.983729 * color + 0.4329510) + 0.238081;
  return clamp(output_matrix * (a / b), 0.0, 1.0);
}
void main() {
  vec3 n = normalize(v_normal);
  vec3 v = normalize(camera - v_position);
  float nv = max(dot(n, v), 0.0);
  vec2 fab = curve(dfg, nv);
  vec3 albedo = to_linear(v_color.rgb);
  vec3 diffuse = albedo * (1.0 - metalness);
  vec3 specular = f0 * (1.0 - metalness) + albedo * metalness;
  vec3 compensation = 1.0 + specular * (1.0 / (fab.x + fab.y) - 1.0);
  float a = pow(max(roughness, 0.045), 2.0);
  float coat_a = pow(max(clearcoat_roughness, 0.045), 2.0);
  vec3 lit = vec3(0.0);
  vec3 coat = vec3(0.0);
  for (int i = 0; i < 3; i++) {
    vec3 l = light_toward[i];
    float nl = dot(n, l);
    // A light behind the face adds nothing, and its half vector can be 0.
    if (nl <= 0.0) continue;
    vec3 h = normalize(l + v);
    float nh = max(dot(n, h), 0.0);
    float vh = max(dot(v, h), 0.0);
    vec3 irradiance = light_color[i] * nl;
    float lobe = visibility(a, nl, nv) * distribution(a, nh);
    lit += irradiance * (schlick(specular, f90, vh) * lobe * compensation
      + diffuse / PI * (1.0 - schlick(f0, f90, vh)));
    coat += irradiance * schlick(0.04, 1.0, vh)
      * visibility(coat_a, nl, nv) * distribution(coat_a, nh);
  }
  float around = PI * dot(room_at(n), around_levels) * environment;
  float radiance = dot(room_at(reflected(n, v, roughness)), room_levels) * environment;
  vec2 dielectric = scattering(fab, f0, f90);
  vec2 red = scattering(fab, albedo.r, f90);
  vec2 green = scattering(fab, albedo.g, f90);
  vec2 blue = scattering(fab, albedo.b, f90);
  vec3 total_single = dielectric.x * (1.0 - metalness) + vec3(red.x, green.x, blue.x) * metalness;
  vec3 total_multiple = dielectric.y * (1.0 - metalness) + vec3(red.y, green.y, blue.y) * metalness;
  vec3 unreflected = diffuse / PI * (1.0 - dielectric.x - dielectric.y);
  lit += (ambient + around) * unreflected + radiance * total_single + total_multiple * around / PI;
  vec2 coat_fab = curve(coat_dfg, nv);
  float coat_radiance = dot(room_at(reflected(n, v, clearcoat_roughness)), coat_levels) * environment
    * (0.04 * coat_fab.x + coat_fab.y);
  float fresnel = schlick(0.04, 1.0, nv);
  lit = lit * (1.0 - clearcoat * fresnel) + (coat + coat_radiance) * clearcoat;
  out_color = vec4(to_srgb(aces(lit)) * v_color.a, v_color.a);
}
";

const STROKE_VERTEX: &str = r"#version 300 es
layout(location = 0) in vec3 position;
layout(location = 1) in vec4 color;
uniform mat4 view_projection;
out vec4 v_color;
void main() {
  v_color = color;
  gl_Position = view_projection * vec4(position, 1.0);
}
";

/// The canvas's alpha is premultiplied, so the colour goes out multiplied
/// by its alpha.
const STROKE_FRAGMENT: &str = r"#version 300 es
precision mediump float;
in vec4 v_color;
out vec4 out_color;
void main() {
  out_color = vec4(v_color.rgb * v_color.a, v_color.a);
}
";

const TEXT_VERTEX: &str = r"#version 300 es
layout(location = 0) in vec3 position;
layout(location = 1) in vec2 texel;
uniform mat4 view_projection;
out vec2 v_texel;
void main() {
  v_texel = texel;
  gl_Position = view_projection * vec4(position, 1.0);
}
";

/// The letters are white on a clear canvas, ringed in black where they
/// have a rim, so the texture's alpha is how much of a pixel they cover and
/// its whiteness, once the premultiplied alpha is taken out, how much of
/// that is letter rather than rim. The letters take their colour from
/// `ink`, the rim from `halo`, and both fade by `opacity`. The canvas's
/// alpha is premultiplied.
const TEXT_FRAGMENT: &str = r"#version 300 es
precision mediump float;
in vec2 v_texel;
uniform sampler2D letters;
uniform vec3 ink;
uniform vec3 halo;
uniform float opacity;
out vec4 out_color;
void main() {
  vec4 texel = texture(letters, v_texel);
  float letter = texel.a > 0.0 ? clamp(texel.r / texel.a, 0.0, 1.0) : 1.0;
  float cover = texel.a * opacity;
  out_color = vec4(mix(halo, ink, letter) * cover, cover);
}
";

/// What `apply` hands to WebGL2 for one frame.
pub(crate) struct Frame<'a> {
    /// What the canvas is cleared to, alpha last.
    pub clear: [f32; 4],
    pub view_projection: [f32; 16],
    /// Where the camera is.
    pub camera: [f32; 3],
    /// The unit direction towards the headlight.
    pub head: [f32; 3],
    /// Per solid block, its centre, its colour and its alpha: seven floats.
    pub solid: &'a [f32],
    /// The same for each faint block, from the farthest to the nearest.
    pub faint: &'a [f32],
    /// The fade and glow of a filled background, drawn first.
    pub backdrop: Option<&'a Backdrop>,
}

/// The floats of one instance: its centre, its colour and its alpha.
pub(crate) const INSTANCE: usize = 7;

/// One mesh drawn once per instance, with what WebGL2 holds for it.
/// Dropping it frees those.
pub(crate) struct Instanced {
    gl: Gl,
    program: WebGlProgram,
    vertex_array: WebGlVertexArrayObject,
    buffers: [WebGlBuffer; 3],
    /// The room the blocks reflect, as `light::ROOM`. Without it, as when
    /// the context makes no texture, the blocks reflect a black room.
    room: Option<WebGlTexture>,
    index_count: i32,
    view_projection: Option<WebGlUniformLocation>,
    camera: Option<WebGlUniformLocation>,
    light_toward: Option<WebGlUniformLocation>,
    finish: FinishUniforms,
    /// What draws the lit pieces of the axes, in the same light.
    pieces: Pieces,
}

/// The program, vertex array and buffer that draw surfaces whose points
/// each carry their colour, lit as the blocks are.
struct Pieces {
    program: WebGlProgram,
    vertex_array: WebGlVertexArrayObject,
    buffer: WebGlBuffer,
    view_projection: Option<WebGlUniformLocation>,
    camera: Option<WebGlUniformLocation>,
    light_toward: Option<WebGlUniformLocation>,
    finish: FinishUniforms,
}

/// Where the program takes what `light::Finish::surface` gives.
struct FinishUniforms {
    roughness: Option<WebGlUniformLocation>,
    metalness: Option<WebGlUniformLocation>,
    f0: Option<WebGlUniformLocation>,
    f90: Option<WebGlUniformLocation>,
    clearcoat: Option<WebGlUniformLocation>,
    clearcoat_roughness: Option<WebGlUniformLocation>,
    dfg: Option<WebGlUniformLocation>,
    room_levels: Option<WebGlUniformLocation>,
    coat_dfg: Option<WebGlUniformLocation>,
    coat_levels: Option<WebGlUniformLocation>,
    /// What each finish gives these, worked out once.
    prepared: [(Finish, Prepared); 4],
}

/// What a finish gives the program: its surface, and its DFG curves and
/// room levels as the uniforms take them.
struct Prepared {
    surface: light::Surface,
    dfg: Vec<f32>,
    levels: [f32; 4],
    coat_dfg: Vec<f32>,
    coat_levels: [f32; 4],
}

impl Prepared {
    fn of(finish: Finish) -> Prepared {
        let surface = finish.surface();
        let coat = surface.clearcoat_roughness;
        Prepared {
            dfg: light::curve(surface.roughness).concat(),
            levels: light::levels(surface.roughness),
            coat_dfg: light::curve(coat).concat(),
            coat_levels: light::levels(coat),
            surface,
        }
    }
}

impl FinishUniforms {
    fn new(gl: &Gl, program: &WebGlProgram) -> FinishUniforms {
        let at = |name: &str| gl.get_uniform_location(program, name);
        FinishUniforms {
            roughness: at("roughness"),
            metalness: at("metalness"),
            f0: at("f0"),
            f90: at("f90"),
            clearcoat: at("clearcoat"),
            clearcoat_roughness: at("clearcoat_roughness"),
            dfg: at("dfg"),
            room_levels: at("room_levels"),
            coat_dfg: at("coat_dfg"),
            coat_levels: at("coat_levels"),
            prepared: Finish::ALL.map(|finish| (finish, Prepared::of(finish))),
        }
    }

    /// Gives the program in use what `finish` is made of.
    fn apply(&self, gl: &Gl, finish: Finish) {
        let Some((_, p)) = self.prepared.iter().find(|(each, _)| *each == finish) else {
            return;
        };
        let s = &p.surface;
        gl.uniform1f(self.roughness.as_ref(), s.roughness);
        gl.uniform1f(self.metalness.as_ref(), s.metalness);
        gl.uniform1f(self.f0.as_ref(), s.f0);
        gl.uniform1f(self.f90.as_ref(), s.f90);
        gl.uniform1f(self.clearcoat.as_ref(), s.clearcoat);
        gl.uniform1f(self.clearcoat_roughness.as_ref(), s.clearcoat_roughness);
        gl.uniform2fv_with_f32_array(self.dfg.as_ref(), &p.dfg);
        gl.uniform4fv_with_f32_array(self.room_levels.as_ref(), &p.levels);
        gl.uniform2fv_with_f32_array(self.coat_dfg.as_ref(), &p.coat_dfg);
        gl.uniform4fv_with_f32_array(self.coat_levels.as_ref(), &p.coat_levels);
    }
}

/// Gives `program` the lights and where the room is, which stay. A program
/// keeps its uniforms.
fn lights(gl: &Gl, program: &WebGlProgram) {
    let at = |name: &str| gl.get_uniform_location(program, name);
    gl.use_program(Some(program));
    let [key, rim] = light::fixed_lights();
    let colors: Vec<f32> = [key.1, rim.1, [light::HEAD; 3]].concat();
    gl.uniform3fv_with_f32_array(at("light_color").as_ref(), &colors);
    gl.uniform1f(at("ambient").as_ref(), light::AMBIENT);
    gl.uniform1f(at("environment").as_ref(), light::ENVIRONMENT);
    gl.uniform1f(at("exposure").as_ref(), light::EXPOSURE);
    gl.uniform4fv_with_f32_array(at("around_levels").as_ref(), &light::levels(1.0));
    gl.uniform1i(at("room").as_ref(), ROOM_UNIT as i32);
}

impl Pieces {
    fn new(gl: &Gl) -> Option<Pieces> {
        let made = (
            program(gl, LIT_VERTEX, FRAGMENT),
            gl.create_vertex_array(),
            gl.create_buffer(),
        );
        let (Some(program), Some(vertex_array), Some(buffer)) = made else {
            let (program, vertex_array, buffer) = made;
            gl.delete_buffer(buffer.as_ref());
            gl.delete_vertex_array(vertex_array.as_ref());
            gl.delete_program(program.as_ref());
            return None;
        };
        gl.bind_vertex_array(Some(&vertex_array));
        gl.bind_buffer(Gl::ARRAY_BUFFER, Some(&buffer));
        attribute(gl, 0, 3, 10, 0, 0);
        attribute(gl, 1, 3, 10, 3, 0);
        attribute(gl, 2, 4, 10, 6, 0);
        gl.bind_vertex_array(None);
        lights(gl, &program);
        let at = |name: &str| gl.get_uniform_location(&program, name);
        Some(Pieces {
            view_projection: at("view_projection"),
            camera: at("camera"),
            light_toward: at("light_toward"),
            finish: FinishUniforms::new(gl, &program),
            program,
            vertex_array,
            buffer,
        })
    }

    fn free(&self, gl: &Gl) {
        gl.delete_buffer(Some(&self.buffer));
        gl.delete_vertex_array(Some(&self.vertex_array));
        gl.delete_program(Some(&self.program));
    }
}

/// The texture unit of the room, apart from the one the texts use.
const ROOM_UNIT: u32 = 1;

impl Instanced {
    /// The program and buffers to draw `mesh`, or `None` when the context
    /// cannot make them, as when it is lost. On `None` it keeps nothing it
    /// made.
    pub(crate) fn new(gl: Gl, mesh: &Mesh) -> Option<Instanced> {
        let made = (
            program(&gl, VERTEX, FRAGMENT),
            gl.create_vertex_array(),
            [gl.create_buffer(), gl.create_buffer(), gl.create_buffer()],
            i32::try_from(mesh.indices.len()).ok(),
            Pieces::new(&gl),
        );
        let (
            Some(program),
            Some(vertex_array),
            [Some(vertices), Some(instances), Some(indices)],
            Some(index_count),
            Some(pieces),
        ) = made
        else {
            let (program, vertex_array, buffers, _, pieces) = made;
            if let Some(pieces) = pieces {
                pieces.free(&gl);
            }
            for buffer in &buffers {
                gl.delete_buffer(buffer.as_ref());
            }
            gl.delete_vertex_array(vertex_array.as_ref());
            gl.delete_program(program.as_ref());
            return None;
        };
        let at = |name: &str| gl.get_uniform_location(&program, name);
        let instanced = Instanced {
            view_projection: at("view_projection"),
            camera: at("camera"),
            light_toward: at("light_toward"),
            finish: FinishUniforms::new(&gl, &program),
            pieces,
            index_count,
            room: gl.create_texture(),
            buffers: [vertices, instances, indices],
            vertex_array,
            program,
            gl,
        };
        instanced.upload(mesh);
        instanced.light();
        Some(instanced)
    }

    /// Gives the program the lights, the room and the clear coat's table,
    /// which stay. A program keeps its uniforms.
    fn light(&self) {
        let gl = &self.gl;
        lights(gl, &self.program);
        let Some(room) = &self.room else {
            return;
        };
        gl.active_texture(Gl::TEXTURE0 + ROOM_UNIT);
        gl.bind_texture(Gl::TEXTURE_2D, Some(room));
        for (name, value) in [
            (Gl::TEXTURE_MIN_FILTER, Gl::LINEAR),
            (Gl::TEXTURE_MAG_FILTER, Gl::LINEAR),
            (Gl::TEXTURE_WRAP_S, Gl::REPEAT),
            (Gl::TEXTURE_WRAP_T, Gl::CLAMP_TO_EDGE),
        ] {
            gl.tex_parameteri(Gl::TEXTURE_2D, name, value as i32);
        }
        // WebGL takes half floats only as a Uint16Array.
        let (pairs, _) = light::ROOM.as_chunks::<2>();
        let halves: Vec<u16> = pairs.iter().map(|&pair| u16::from_le_bytes(pair)).collect();
        let _ = gl
            .tex_image_2d_with_i32_and_i32_and_i32_and_format_and_type_and_opt_array_buffer_view(
                Gl::TEXTURE_2D,
                0,
                Gl::RGBA16F as i32,
                light::ROOM_WIDTH as i32,
                light::ROOM_HEIGHT as i32,
                0,
                Gl::RGBA,
                Gl::HALF_FLOAT,
                Some(&js_sys::Uint16Array::from(halves.as_slice())),
            );
        gl.active_texture(Gl::TEXTURE0);
    }

    /// Gives the program what `finish` is made of.
    fn finish(&self, finish: Finish) {
        self.finish.apply(&self.gl, finish);
    }

    /// Puts `mesh` in the buffers and tells the vertex array how to read
    /// them and the instances.
    fn upload(&self, mesh: &Mesh) {
        let gl = &self.gl;
        let [vertices, instances, indices] = &self.buffers;
        gl.bind_vertex_array(Some(&self.vertex_array));

        gl.bind_buffer(Gl::ARRAY_BUFFER, Some(vertices));
        let interleaved: Vec<f32> = mesh
            .positions
            .iter()
            .zip(&mesh.normals)
            .flat_map(|(position, normal)| position.iter().chain(normal).copied())
            .collect();
        gl.buffer_data_with_u8_array(Gl::ARRAY_BUFFER, &bytes(&interleaved), Gl::STATIC_DRAW);
        attribute(gl, 0, 3, 6, 0, 0);
        attribute(gl, 1, 3, 6, 3, 0);

        gl.bind_buffer(Gl::ARRAY_BUFFER, Some(instances));
        attribute(gl, 2, 3, 7, 0, 1);
        attribute(gl, 3, 4, 7, 3, 1);

        gl.bind_buffer(Gl::ELEMENT_ARRAY_BUFFER, Some(indices));
        let index_bytes: Vec<u8> = mesh.indices.iter().flat_map(|i| i.to_le_bytes()).collect();
        gl.buffer_data_with_u8_array(Gl::ELEMENT_ARRAY_BUFFER, &index_bytes, Gl::STATIC_DRAW);
        gl.bind_vertex_array(None);
    }

    /// The canvas's width over its height. Not finite or zero when the
    /// canvas has no width or height; `camera` takes care of that.
    pub(crate) fn aspect(&self) -> f32 {
        self.gl.drawing_buffer_width() as f32 / self.gl.drawing_buffer_height() as f32
    }

    /// Clears the canvas to `frame.clear`, draws its backdrop, the solid
    /// blocks, runs `between`, then blends the faint ones over all. A faint
    /// block is hidden behind a solid one and hides nothing itself. Each
    /// kind is one call.
    pub(crate) fn draw(&self, frame: &Frame<'_>, between: impl FnOnce()) {
        let gl = &self.gl;
        gl.viewport(0, 0, gl.drawing_buffer_width(), gl.drawing_buffer_height());
        let [r, g, b, a] = frame.clear;
        gl.clear_color(r, g, b, a);
        gl.clear(Gl::COLOR_BUFFER_BIT | Gl::DEPTH_BUFFER_BIT);
        if let Some(backdrop) = frame.backdrop {
            backdrop.draw();
        }
        gl.enable(Gl::DEPTH_TEST);
        gl.enable(Gl::CULL_FACE);
        gl.use_program(Some(&self.program));
        gl.uniform_matrix4fv_with_f32_array(
            self.view_projection.as_ref(),
            false,
            &frame.view_projection,
        );
        gl.uniform3fv_with_f32_array(self.camera.as_ref(), &frame.camera);
        let [key, rim] = light::fixed_lights();
        let toward: Vec<f32> = [key.0, rim.0, frame.head].concat();
        gl.uniform3fv_with_f32_array(self.light_toward.as_ref(), &toward);
        gl.active_texture(Gl::TEXTURE0 + ROOM_UNIT);
        gl.bind_texture(Gl::TEXTURE_2D, self.room.as_ref());
        gl.active_texture(Gl::TEXTURE0);
        self.finish(Finish::Glossy);
        gl.bind_vertex_array(Some(&self.vertex_array));
        let [_, instances, _] = &self.buffers;
        gl.bind_buffer(Gl::ARRAY_BUFFER, Some(instances));
        gl.cull_face(Gl::BACK);
        self.instances(frame.solid);
        gl.bind_vertex_array(None);
        between();
        gl.viewport(0, 0, gl.drawing_buffer_width(), gl.drawing_buffer_height());
        gl.enable(Gl::DEPTH_TEST);
        gl.enable(Gl::CULL_FACE);
        gl.use_program(Some(&self.program));
        gl.bind_vertex_array(Some(&self.vertex_array));
        gl.bind_buffer(Gl::ARRAY_BUFFER, Some(instances));
        gl.enable(Gl::BLEND);
        gl.blend_func(Gl::ONE, Gl::ONE_MINUS_SRC_ALPHA);
        gl.depth_mask(false);
        self.finish(Finish::Matte);
        self.instances(frame.faint);
        gl.depth_mask(true);
        gl.disable(Gl::BLEND);
        gl.bind_vertex_array(None);
    }

    /// Draws each of `instances` in one call, with the state set already.
    fn instances(&self, instances: &[f32]) {
        let Ok(count) = i32::try_from(instances.len() / INSTANCE) else {
            return;
        };
        if count == 0 {
            return;
        }
        let gl = &self.gl;
        gl.buffer_data_with_u8_array(Gl::ARRAY_BUFFER, &bytes(instances), Gl::DYNAMIC_DRAW);
        gl.draw_elements_instanced_with_i32(
            Gl::TRIANGLES,
            self.index_count,
            Gl::UNSIGNED_INT,
            0,
            count,
        );
    }
}

impl Instanced {
    /// Blends each of `pieces` over what is drawn already, in the light
    /// of the blocks with its finish, seen through `view_projection` from
    /// `camera` with the headlight towards `head`. Each is hidden behind a
    /// block and hides nothing itself, and only its sides facing the camera
    /// show, as the TypeScript engine's see-through meshes.
    pub(crate) fn pieces(
        &self,
        view_projection: &[f32; 16],
        camera: [f32; 3],
        head: [f32; 3],
        pieces: &[(Finish, &[Lit])],
    ) {
        let gl = &self.gl;
        let p = &self.pieces;
        gl.viewport(0, 0, gl.drawing_buffer_width(), gl.drawing_buffer_height());
        gl.use_program(Some(&p.program));
        gl.uniform_matrix4fv_with_f32_array(p.view_projection.as_ref(), false, view_projection);
        gl.uniform3fv_with_f32_array(p.camera.as_ref(), &camera);
        let [key, rim] = light::fixed_lights();
        let toward: Vec<f32> = [key.0, rim.0, head].concat();
        gl.uniform3fv_with_f32_array(p.light_toward.as_ref(), &toward);
        gl.active_texture(Gl::TEXTURE0 + ROOM_UNIT);
        gl.bind_texture(Gl::TEXTURE_2D, self.room.as_ref());
        gl.active_texture(Gl::TEXTURE0);
        gl.bind_vertex_array(Some(&p.vertex_array));
        gl.bind_buffer(Gl::ARRAY_BUFFER, Some(&p.buffer));
        gl.enable(Gl::DEPTH_TEST);
        gl.enable(Gl::CULL_FACE);
        gl.cull_face(Gl::BACK);
        gl.enable(Gl::BLEND);
        gl.blend_func(Gl::ONE, Gl::ONE_MINUS_SRC_ALPHA);
        gl.depth_mask(false);
        for &(finish, points) in pieces {
            let Ok(count) = i32::try_from(points.len()) else {
                continue;
            };
            p.finish.apply(gl, finish);
            let floats: Vec<f32> = points
                .iter()
                .flat_map(|point| point.at.into_iter().chain(point.normal).chain(point.color))
                .collect();
            gl.buffer_data_with_u8_array(Gl::ARRAY_BUFFER, &bytes(&floats), Gl::DYNAMIC_DRAW);
            gl.draw_arrays(Gl::TRIANGLES, 0, count);
        }
        gl.depth_mask(true);
        gl.disable(Gl::BLEND);
        gl.bind_vertex_array(None);
    }
}

impl Drop for Instanced {
    fn drop(&mut self) {
        self.pieces.free(&self.gl);
        for buffer in &self.buffers {
            self.gl.delete_buffer(Some(buffer));
        }
        self.gl.delete_texture(self.room.as_ref());
        self.gl.delete_vertex_array(Some(&self.vertex_array));
        self.gl.delete_program(Some(&self.program));
    }
}

/// Triangles of points that each carry their colour, drawn over
/// the blocks and hidden behind them. Dropping it frees what WebGL2 holds
/// for it.
pub(crate) struct Strokes {
    gl: Gl,
    program: WebGlProgram,
    vertex_array: WebGlVertexArrayObject,
    buffer: WebGlBuffer,
    view_projection: Option<WebGlUniformLocation>,
}

impl Strokes {
    /// The program and buffer to draw strokes, or `None` when the context
    /// cannot make them. On `None` it keeps nothing it made.
    pub(crate) fn new(gl: Gl) -> Option<Strokes> {
        let made = (
            program(&gl, STROKE_VERTEX, STROKE_FRAGMENT),
            gl.create_vertex_array(),
            gl.create_buffer(),
        );
        let (Some(program), Some(vertex_array), Some(buffer)) = made else {
            let (program, vertex_array, buffer) = made;
            gl.delete_buffer(buffer.as_ref());
            gl.delete_vertex_array(vertex_array.as_ref());
            gl.delete_program(program.as_ref());
            return None;
        };
        gl.bind_vertex_array(Some(&vertex_array));
        gl.bind_buffer(Gl::ARRAY_BUFFER, Some(&buffer));
        const FLOAT: i32 = 4;
        gl.enable_vertex_attrib_array(0);
        gl.vertex_attrib_pointer_with_i32(0, 3, Gl::FLOAT, false, 7 * FLOAT, 0);
        gl.enable_vertex_attrib_array(1);
        gl.vertex_attrib_pointer_with_i32(1, 4, Gl::FLOAT, false, 7 * FLOAT, 3 * FLOAT);
        gl.bind_vertex_array(None);
        Some(Strokes {
            view_projection: gl.get_uniform_location(&program, "view_projection"),
            program,
            vertex_array,
            buffer,
            gl,
        })
    }

    /// Draws `triangles` onto what is drawn already as `blend` says, with
    /// the sides `sides` says. Behind a block they are hidden, and they hide
    /// nothing themselves. It sets every state it draws with, so it does not
    /// lean on the blocks having been drawn first.
    pub(crate) fn draw(
        &self,
        view_projection: &[f32; 16],
        triangles: &[Vertex],
        sides: Sides,
        blend: Blend,
    ) {
        self.points(view_projection, Gl::TRIANGLES, triangles, sides, blend);
    }

    /// Draws `lines`, each two points one segment, one pixel wide over what
    /// is drawn already, as the TypeScript engine's `LineSegments`. Behind
    /// a block they are hidden.
    pub(crate) fn lines(&self, view_projection: &[f32; 16], lines: &[Vertex]) {
        self.points(view_projection, Gl::LINES, lines, Sides::Both, Blend::Over);
    }

    fn points(
        &self,
        view_projection: &[f32; 16],
        mode: u32,
        points: &[Vertex],
        sides: Sides,
        blend: Blend,
    ) {
        let Ok(count) = i32::try_from(points.len()) else {
            return;
        };
        if count == 0 {
            return;
        }
        let gl = &self.gl;
        gl.viewport(0, 0, gl.drawing_buffer_width(), gl.drawing_buffer_height());
        gl.use_program(Some(&self.program));
        gl.uniform_matrix4fv_with_f32_array(self.view_projection.as_ref(), false, view_projection);
        gl.bind_vertex_array(Some(&self.vertex_array));
        gl.bind_buffer(Gl::ARRAY_BUFFER, Some(&self.buffer));
        gl.enable(Gl::DEPTH_TEST);
        match sides {
            Sides::Both => gl.disable(Gl::CULL_FACE),
            Sides::Front => {
                gl.enable(Gl::CULL_FACE);
                gl.cull_face(Gl::BACK);
            }
        }
        gl.enable(Gl::BLEND);
        match blend {
            Blend::Over => gl.blend_func(Gl::ONE, Gl::ONE_MINUS_SRC_ALPHA),
            Blend::Add => gl.blend_func(Gl::ONE, Gl::ONE),
        }
        gl.depth_mask(false);
        let floats: Vec<f32> = points
            .iter()
            .flat_map(|Vertex { at, color }| at.iter().chain(color).copied())
            .collect();
        gl.buffer_data_with_u8_array(Gl::ARRAY_BUFFER, &bytes(&floats), Gl::DYNAMIC_DRAW);
        gl.draw_arrays(mode, 0, count);
        gl.depth_mask(true);
        gl.disable(Gl::BLEND);
        gl.bind_vertex_array(None);
    }
}

/// Which sides of a triangle show: both, or only the one its points go
/// anticlockwise round.
#[derive(Debug, Clone, Copy)]
pub(crate) enum Sides {
    Both,
    Front,
}

/// How a colour goes onto the canvas: over what is there, letting it show
/// through as much as the colour is see-through, or added to it.
#[derive(Debug, Clone, Copy)]
pub(crate) enum Blend {
    Over,
    Add,
}

impl Drop for Strokes {
    fn drop(&mut self) {
        self.gl.delete_buffer(Some(&self.buffer));
        self.gl.delete_vertex_array(Some(&self.vertex_array));
        self.gl.delete_program(Some(&self.program));
    }
}

/// A square over the whole canvas, from its four corners in the order
/// left bottom, right bottom, left top, right top. The image's first row is
/// the canvas's top.
const BACKDROP_VERTEX: &str = r"#version 300 es
out vec2 v_texel;
void main() {
  vec2 corner = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1));
  v_texel = vec2(corner.x, 1.0 - corner.y);
  gl_Position = vec4(corner * 2.0 - 1.0, 0.0, 1.0);
}
";

const BACKDROP_FRAGMENT: &str = r"#version 300 es
precision mediump float;
in vec2 v_texel;
uniform sampler2D fade;
out vec4 out_color;
void main() {
  out_color = vec4(texture(fade, v_texel).rgb, 1.0);
}
";

/// How many pixels the image of a filled background has each way. It is
/// stretched over the canvas, as the TypeScript engine stretches its
/// square of the same size.
const BACKDROP_SIDE: usize = 512;

/// A filled background's fade and glow, `palette::backdrop_image` painted
/// once and drawn over the whole canvas before anything else.
pub(crate) struct Backdrop {
    gl: Gl,
    program: WebGlProgram,
    texture: WebGlTexture,
}

impl Backdrop {
    /// The program and the image of `theme`'s backdrop, or `None` when the
    /// context cannot make them or take the image. On `None` it keeps
    /// nothing it made.
    pub(crate) fn new(gl: Gl, theme: Theme) -> Option<Backdrop> {
        let made = (
            program(&gl, BACKDROP_VERTEX, BACKDROP_FRAGMENT),
            gl.create_texture(),
        );
        let (Some(program), Some(texture)) = made else {
            let (program, texture) = made;
            gl.delete_texture(texture.as_ref());
            gl.delete_program(program.as_ref());
            return None;
        };
        let pixels = palette::backdrop_image(theme, BACKDROP_SIDE);
        gl.bind_texture(Gl::TEXTURE_2D, Some(&texture));
        for (name, value) in [
            (Gl::TEXTURE_MIN_FILTER, Gl::LINEAR),
            (Gl::TEXTURE_MAG_FILTER, Gl::LINEAR),
            (Gl::TEXTURE_WRAP_S, Gl::CLAMP_TO_EDGE),
            (Gl::TEXTURE_WRAP_T, Gl::CLAMP_TO_EDGE),
        ] {
            gl.tex_parameteri(Gl::TEXTURE_2D, name, value as i32);
        }
        let side = BACKDROP_SIDE as i32;
        // Errors of earlier calls are taken first, so the one after the upload
        // is the upload's. A lost context keeps answering, so they are taken
        // a few at most.
        for _ in 0..8 {
            if gl.get_error() == Gl::NO_ERROR {
                break;
            }
        }
        let uploaded = gl
            .tex_image_2d_with_i32_and_i32_and_i32_and_format_and_type_and_opt_u8_array(
                Gl::TEXTURE_2D,
                0,
                Gl::RGBA as i32,
                side,
                side,
                0,
                Gl::RGBA,
                Gl::UNSIGNED_BYTE,
                Some(&pixels),
            );
        gl.bind_texture(Gl::TEXTURE_2D, None);
        // Without its image the texture reads black, which would cover the
        // canvas; the flat colour it was cleared to is left instead.
        if uploaded.is_err() || gl.get_error() != Gl::NO_ERROR {
            gl.delete_texture(Some(&texture));
            gl.delete_program(Some(&program));
            return None;
        }
        Some(Backdrop {
            gl,
            program,
            texture,
        })
    }

    /// Covers the whole canvas with the image. It sets every state it draws
    /// with.
    fn draw(&self) {
        let gl = &self.gl;
        gl.disable(Gl::DEPTH_TEST);
        gl.disable(Gl::CULL_FACE);
        gl.disable(Gl::BLEND);
        gl.use_program(Some(&self.program));
        gl.bind_vertex_array(None);
        gl.active_texture(Gl::TEXTURE0);
        gl.bind_texture(Gl::TEXTURE_2D, Some(&self.texture));
        gl.draw_arrays(Gl::TRIANGLE_STRIP, 0, 4);
        gl.bind_texture(Gl::TEXTURE_2D, None);
    }
}

impl Drop for Backdrop {
    fn drop(&mut self) {
        self.gl.delete_texture(Some(&self.texture));
        self.gl.delete_program(Some(&self.program));
    }
}

/// Texts, each from a canvas it was written on, drawn on squares. Dropping
/// it frees what WebGL2 holds for it.
pub(crate) struct Texts<K: Ord> {
    gl: Gl,
    sampling: Sampling,
    /// How many samples a slanted texture is read at, when the context can
    /// read more than one.
    anisotropy: Option<f32>,
    program: WebGlProgram,
    vertex_array: WebGlVertexArrayObject,
    buffer: WebGlBuffer,
    view_projection: Option<WebGlUniformLocation>,
    ink: Option<WebGlUniformLocation>,
    opacity: Option<WebGlUniformLocation>,
    /// The texture of each text, by what the text is.
    textures: BTreeMap<K, WebGlTexture>,
}

/// How a text's texture is read when it is drawn smaller or at a slant.
#[derive(Debug, Clone, Copy, PartialEq)]
pub(crate) enum Sampling {
    /// Straight from the texture, as the titles are.
    Linear,
    /// Through mipmaps, and at up to `anisotropy` samples along a slant
    /// where the context can, as the TypeScript engine's front texts are.
    Mipmapped { anisotropy: f32 },
}

/// The names `EXT_texture_filter_anisotropic` gives a texture's and the
/// context's anisotropy.
const TEXTURE_MAX_ANISOTROPY: u32 = 0x84fe;
const MAX_TEXTURE_MAX_ANISOTROPY: u32 = 0x84ff;

/// The anisotropy `sampling` asks for, as Three.js gives it: no more than
/// the context can, and none when the context has no
/// `EXT_texture_filter_anisotropic`, whose names it would not know.
fn anisotropy(gl: &Gl, sampling: Sampling) -> Option<f32> {
    let Sampling::Mipmapped { anisotropy } = sampling else {
        return None;
    };
    gl.get_extension("EXT_texture_filter_anisotropic")
        .ok()
        .flatten()?;
    let most = gl
        .get_parameter(MAX_TEXTURE_MAX_ANISOTROPY)
        .ok()?
        .as_f64()?;
    Some(anisotropy.min(most as f32))
}

/// What texts on the screen are seen through: their corners are there
/// already.
const SCREEN: [f32; 16] = [
    1.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 0.0, 1.0,
];

/// One text to draw: the texture of `texture`, on the square of `corners`
/// in the order left bottom, right bottom, left top, right top, in `ink`
/// and as opaque as `opacity`.
pub(crate) struct Text<K> {
    pub texture: K,
    pub corners: [[f32; 3]; 4],
    pub ink: [f32; 3],
    pub opacity: f32,
}

/// Where the texts are: over everything else on the screen, where the
/// corners are in clip space, or among the blocks, which hide them, and
/// seen only from the front.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum Among {
    Screen,
    Blocks,
}

impl<K: Ord> Texts<K> {
    /// The program and buffer to draw texts, or `None` when the context
    /// cannot make them. On `None` it keeps nothing it made.
    pub(crate) fn new(gl: Gl, sampling: Sampling) -> Option<Texts<K>> {
        let made = (
            program(&gl, TEXT_VERTEX, TEXT_FRAGMENT),
            gl.create_vertex_array(),
            gl.create_buffer(),
        );
        let (Some(program), Some(vertex_array), Some(buffer)) = made else {
            let (program, vertex_array, buffer) = made;
            gl.delete_buffer(buffer.as_ref());
            gl.delete_vertex_array(vertex_array.as_ref());
            gl.delete_program(program.as_ref());
            return None;
        };
        gl.bind_vertex_array(Some(&vertex_array));
        gl.bind_buffer(Gl::ARRAY_BUFFER, Some(&buffer));
        const FLOAT: i32 = 4;
        gl.enable_vertex_attrib_array(0);
        gl.vertex_attrib_pointer_with_i32(0, 3, Gl::FLOAT, false, 5 * FLOAT, 0);
        gl.enable_vertex_attrib_array(1);
        gl.vertex_attrib_pointer_with_i32(1, 2, Gl::FLOAT, false, 5 * FLOAT, 3 * FLOAT);
        gl.bind_vertex_array(None);
        let view_projection = gl.get_uniform_location(&program, "view_projection");
        // A program keeps its uniforms: texts on the screen are seen through
        // this one from now on, and texts among the blocks set theirs.
        gl.use_program(Some(&program));
        gl.uniform_matrix4fv_with_f32_array(view_projection.as_ref(), false, &SCREEN);
        let halo = gl.get_uniform_location(&program, "halo");
        gl.uniform3fv_with_f32_array(halo.as_ref(), &palette::halo());
        gl.use_program(None);
        Some(Texts {
            sampling,
            anisotropy: anisotropy(&gl, sampling),
            view_projection,
            ink: gl.get_uniform_location(&program, "ink"),
            opacity: gl.get_uniform_location(&program, "opacity"),
            program,
            vertex_array,
            buffer,
            gl,
            textures: BTreeMap::new(),
        })
    }

    /// Puts `canvas` in the texture of `key`, in place of the one before,
    /// and gives whether it could. When it cannot, `key` has no texture.
    pub(crate) fn put(&mut self, key: K, canvas: &HtmlCanvasElement) -> bool {
        let gl = &self.gl;
        if let Some(before) = self.textures.remove(&key) {
            gl.delete_texture(Some(&before));
        }
        let Some(texture) = gl.create_texture() else {
            return false;
        };
        gl.bind_texture(Gl::TEXTURE_2D, Some(&texture));
        let least = match self.sampling {
            Sampling::Linear => Gl::LINEAR,
            Sampling::Mipmapped { .. } => Gl::LINEAR_MIPMAP_LINEAR,
        };
        for (name, value) in [
            (Gl::TEXTURE_MIN_FILTER, least),
            (Gl::TEXTURE_MAG_FILTER, Gl::LINEAR),
            (Gl::TEXTURE_WRAP_S, Gl::CLAMP_TO_EDGE),
            (Gl::TEXTURE_WRAP_T, Gl::CLAMP_TO_EDGE),
        ] {
            gl.tex_parameteri(Gl::TEXTURE_2D, name, value as i32);
        }
        gl.pixel_storei(Gl::UNPACK_PREMULTIPLY_ALPHA_WEBGL, 1);
        let _ = gl.tex_image_2d_with_u32_and_u32_and_html_canvas_element(
            Gl::TEXTURE_2D,
            0,
            Gl::RGBA as i32,
            Gl::RGBA,
            Gl::UNSIGNED_BYTE,
            canvas,
        );
        gl.pixel_storei(Gl::UNPACK_PREMULTIPLY_ALPHA_WEBGL, 0);
        if let Sampling::Mipmapped { .. } = self.sampling {
            gl.generate_mipmap(Gl::TEXTURE_2D);
        }
        if let Some(anisotropy) = self.anisotropy {
            gl.tex_parameterf(Gl::TEXTURE_2D, TEXTURE_MAX_ANISOTROPY, anisotropy);
        }
        gl.bind_texture(Gl::TEXTURE_2D, None);
        self.textures.insert(key, texture);
        true
    }

    /// Frees the texture of every text `keep` does not keep.
    pub(crate) fn keep(&mut self, keep: impl Fn(&K) -> bool) {
        let gl = &self.gl;
        self.textures.retain(|key, texture| {
            let kept = keep(key);
            if !kept {
                gl.delete_texture(Some(texture));
            }
            kept
        });
    }

    /// Draws each of `texts` `among` the screen or the blocks, among the
    /// blocks seen through `view_projection`. It sets every state it draws
    /// with.
    pub(crate) fn draw(&self, view_projection: &[f32; 16], among: Among, texts: &[Text<K>]) {
        let gl = &self.gl;
        gl.viewport(0, 0, gl.drawing_buffer_width(), gl.drawing_buffer_height());
        gl.use_program(Some(&self.program));
        if among == Among::Blocks {
            gl.uniform_matrix4fv_with_f32_array(
                self.view_projection.as_ref(),
                false,
                view_projection,
            );
        }
        gl.bind_vertex_array(Some(&self.vertex_array));
        gl.bind_buffer(Gl::ARRAY_BUFFER, Some(&self.buffer));
        gl.active_texture(Gl::TEXTURE0);
        match among {
            Among::Screen => {
                gl.disable(Gl::DEPTH_TEST);
                gl.disable(Gl::CULL_FACE);
            }
            Among::Blocks => {
                gl.enable(Gl::DEPTH_TEST);
                gl.enable(Gl::CULL_FACE);
                gl.cull_face(Gl::BACK);
            }
        }
        gl.depth_mask(false);
        gl.enable(Gl::BLEND);
        gl.blend_func(Gl::ONE, Gl::ONE_MINUS_SRC_ALPHA);
        for text in texts {
            let Some(texture) = self.textures.get(&text.texture) else {
                continue;
            };
            let [lb, rb, lt, rt] = text.corners;
            // The canvas's first row is its top, and goes up as written.
            let corners: Vec<f32> = [
                (lb, [0.0, 1.0]),
                (rb, [1.0, 1.0]),
                (lt, [0.0, 0.0]),
                (rt, [1.0, 0.0]),
            ]
            .into_iter()
            .flat_map(|(at, texel)| at.into_iter().chain(texel))
            .collect();
            gl.uniform3fv_with_f32_array(self.ink.as_ref(), &text.ink);
            gl.uniform1f(self.opacity.as_ref(), text.opacity);
            gl.buffer_data_with_u8_array(Gl::ARRAY_BUFFER, &bytes(&corners), Gl::DYNAMIC_DRAW);
            gl.bind_texture(Gl::TEXTURE_2D, Some(texture));
            gl.draw_arrays(Gl::TRIANGLE_STRIP, 0, 4);
        }
        gl.bind_texture(Gl::TEXTURE_2D, None);
        gl.depth_mask(true);
        gl.disable(Gl::BLEND);
        gl.bind_vertex_array(None);
    }
}

impl<K: Ord> Drop for Texts<K> {
    fn drop(&mut self) {
        for texture in self.textures.values() {
            self.gl.delete_texture(Some(texture));
        }
        self.gl.delete_buffer(Some(&self.buffer));
        self.gl.delete_vertex_array(Some(&self.vertex_array));
        self.gl.delete_program(Some(&self.program));
    }
}

/// A float attribute of `size` at `location`, `offset` floats into each
/// record of `stride` floats, read per vertex (`divisor` 0) or per instance
/// (1).
fn attribute(gl: &Gl, location: u32, size: i32, stride: i32, offset: i32, divisor: u32) {
    const FLOAT: i32 = 4;
    gl.enable_vertex_attrib_array(location);
    gl.vertex_attrib_pointer_with_i32(
        location,
        size,
        Gl::FLOAT,
        false,
        stride * FLOAT,
        offset * FLOAT,
    );
    gl.vertex_attrib_divisor(location, divisor);
}

/// The bytes WebGL2 reads `values` from. Wasm is little-endian.
fn bytes(values: &[f32]) -> Vec<u8> {
    values
        .iter()
        .flat_map(|value| value.to_le_bytes())
        .collect()
}

/// The linked program, or `None` keeping nothing it made.
fn program(gl: &Gl, vertex: &str, fragment: &str) -> Option<WebGlProgram> {
    let vertex = shader(gl, Gl::VERTEX_SHADER, vertex);
    let fragment = shader(gl, Gl::FRAGMENT_SHADER, fragment);
    let program = gl.create_program();
    let linked = match (&vertex, &fragment, &program) {
        (Some(vertex), Some(fragment), Some(program)) => {
            gl.attach_shader(program, vertex);
            gl.attach_shader(program, fragment);
            gl.link_program(program);
            gl.get_program_parameter(program, Gl::LINK_STATUS)
                .as_bool()
                .unwrap_or(false)
        }
        _ => false,
    };
    gl.delete_shader(vertex.as_ref());
    gl.delete_shader(fragment.as_ref());
    if linked {
        program
    } else {
        gl.delete_program(program.as_ref());
        None
    }
}

/// The compiled shader, or `None` keeping nothing it made.
fn shader(gl: &Gl, kind: u32, source: &str) -> Option<WebGlShader> {
    let shader = gl.create_shader(kind)?;
    gl.shader_source(&shader, source);
    gl.compile_shader(&shader);
    if gl
        .get_shader_parameter(&shader, Gl::COMPILE_STATUS)
        .as_bool()
        .unwrap_or(false)
    {
        Some(shader)
    } else {
        gl.delete_shader(Some(&shader));
        None
    }
}

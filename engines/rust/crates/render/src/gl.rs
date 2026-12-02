use std::collections::BTreeMap;

use wasm_bindgen::{JsCast, JsValue};
use web_sys::{
    HtmlCanvasElement, WebGl2RenderingContext as Gl, WebGlBuffer, WebGlProgram, WebGlShader,
    WebGlTexture, WebGlUniformLocation, WebGlVertexArrayObject,
};

use crate::axes::{Strokes as Drawn, Vertex};
use crate::light::Light;
use crate::mesh::Mesh;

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
uniform float grow;
out vec3 v_normal;
out vec4 v_color;
void main() {
  v_normal = normal;
  v_color = color;
  gl_Position = view_projection * vec4(position * grow + offset, 1.0);
}
";

/// Lights as `Light::lit` does, or fills with `flat_color` when its
/// alpha is not 0. The canvas's alpha is premultiplied.
const FRAGMENT: &str = r"#version 300 es
precision mediump float;
in vec3 v_normal;
in vec4 v_color;
uniform vec3 light;
uniform vec3 eye;
uniform float key;
uniform float head;
uniform float ambient;
uniform float shine;
uniform float gloss;
uniform vec4 flat_color;
out vec4 out_color;
vec3 to_linear(vec3 c) {
  return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c));
}
vec3 to_srgb(vec3 c) {
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}
void main() {
  if (flat_color.a > 0.0) {
    out_color = vec4(flat_color.rgb * flat_color.a, flat_color.a);
    return;
  }
  vec3 n = normalize(v_normal);
  float fixed_light = max(dot(light, n), 0.0);
  float head_light = max(dot(eye, n), 0.0);
  float diffuse = ambient + key * fixed_light + head * head_light;
  float highlight = 0.0;
  if (fixed_light > 0.0 && head_light > 0.0) {
    highlight = shine * pow(max(dot(normalize(light + eye), n), 0.0), gloss);
  }
  vec3 lit = to_srgb(min(to_linear(v_color.rgb) * diffuse + highlight, 1.0));
  out_color = vec4(lit * v_color.a, v_color.a);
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

/// The letters are white on a clear canvas, so the texture's alpha is how
/// much of a pixel they cover; they take their colour from `ink` and fade
/// by `opacity`. The canvas's alpha is premultiplied.
const TEXT_FRAGMENT: &str = r"#version 300 es
precision mediump float;
in vec2 v_texel;
uniform sampler2D letters;
uniform vec3 ink;
uniform float opacity;
out vec4 out_color;
void main() {
  float cover = texture(letters, v_texel).a * opacity;
  out_color = vec4(ink * cover, cover);
}
";

/// What `apply` hands to WebGL2 for one frame.
pub(crate) struct Frame<'a> {
    /// What the canvas is cleared to, alpha last.
    pub clear: [f32; 4],
    pub view_projection: [f32; 16],
    pub light: Light,
    /// The unit direction towards the camera.
    pub eye: [f32; 3],
    /// Per solid block, its centre, its colour and its alpha: seven floats.
    pub solid: &'a [f32],
    /// The same for each faint block, from the farthest to the nearest.
    pub faint: &'a [f32],
    /// The outlines to draw, the outermost first.
    pub outlines: &'a [Outline],
}

/// An outline around a block: the block's back faces drawn `grow` times
/// as big in one colour, so they show past its edges as a rim.
pub(crate) struct Outline {
    pub at: [f32; 3],
    pub grow: f32,
    pub color: [f32; 3],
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
    index_count: i32,
    view_projection: Option<WebGlUniformLocation>,
    light: Option<WebGlUniformLocation>,
    eye: Option<WebGlUniformLocation>,
    key: Option<WebGlUniformLocation>,
    head: Option<WebGlUniformLocation>,
    ambient: Option<WebGlUniformLocation>,
    shine: Option<WebGlUniformLocation>,
    gloss: Option<WebGlUniformLocation>,
    grow: Option<WebGlUniformLocation>,
    flat_color: Option<WebGlUniformLocation>,
}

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
        );
        let (
            Some(program),
            Some(vertex_array),
            [Some(vertices), Some(instances), Some(indices)],
            Some(index_count),
        ) = made
        else {
            let (program, vertex_array, buffers, _) = made;
            for buffer in &buffers {
                gl.delete_buffer(buffer.as_ref());
            }
            gl.delete_vertex_array(vertex_array.as_ref());
            gl.delete_program(program.as_ref());
            return None;
        };
        let instanced = Instanced {
            view_projection: gl.get_uniform_location(&program, "view_projection"),
            light: gl.get_uniform_location(&program, "light"),
            eye: gl.get_uniform_location(&program, "eye"),
            key: gl.get_uniform_location(&program, "key"),
            head: gl.get_uniform_location(&program, "head"),
            ambient: gl.get_uniform_location(&program, "ambient"),
            shine: gl.get_uniform_location(&program, "shine"),
            gloss: gl.get_uniform_location(&program, "gloss"),
            grow: gl.get_uniform_location(&program, "grow"),
            flat_color: gl.get_uniform_location(&program, "flat_color"),
            index_count,
            buffers: [vertices, instances, indices],
            vertex_array,
            program,
            gl,
        };
        instanced.upload(mesh);
        Some(instanced)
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

    /// Clears the canvas to `frame.clear`, draws the outlines of `frame`,
    /// the solid blocks, runs `between`, then blends the faint ones over
    /// all. A faint block is hidden behind a solid one and hides nothing
    /// itself. Each kind is one call, and each outline one more.
    pub(crate) fn draw(&self, frame: &Frame<'_>, between: impl FnOnce()) {
        let gl = &self.gl;
        gl.viewport(0, 0, gl.drawing_buffer_width(), gl.drawing_buffer_height());
        let [r, g, b, a] = frame.clear;
        gl.clear_color(r, g, b, a);
        gl.clear(Gl::COLOR_BUFFER_BIT | Gl::DEPTH_BUFFER_BIT);
        gl.enable(Gl::DEPTH_TEST);
        gl.enable(Gl::CULL_FACE);
        gl.use_program(Some(&self.program));
        gl.uniform_matrix4fv_with_f32_array(
            self.view_projection.as_ref(),
            false,
            &frame.view_projection,
        );
        gl.uniform3fv_with_f32_array(self.light.as_ref(), &frame.light.toward);
        gl.uniform3fv_with_f32_array(self.eye.as_ref(), &frame.eye);
        gl.uniform1f(self.key.as_ref(), frame.light.key);
        gl.uniform1f(self.head.as_ref(), frame.light.head);
        gl.uniform1f(self.ambient.as_ref(), frame.light.ambient);
        gl.uniform1f(self.shine.as_ref(), frame.light.shine);
        gl.uniform1f(self.gloss.as_ref(), frame.light.gloss);
        gl.bind_vertex_array(Some(&self.vertex_array));
        let [_, instances, _] = &self.buffers;
        gl.bind_buffer(Gl::ARRAY_BUFFER, Some(instances));
        gl.cull_face(Gl::FRONT);
        for &Outline {
            at,
            grow,
            color: [r, g, b],
        } in frame.outlines
        {
            gl.uniform1f(self.grow.as_ref(), grow);
            gl.uniform4f(self.flat_color.as_ref(), r, g, b, 1.0);
            let instance: Vec<f32> = at.into_iter().chain([r, g, b, 1.0]).collect();
            self.instances(&instance);
        }
        gl.cull_face(Gl::BACK);
        gl.uniform1f(self.grow.as_ref(), 1.0);
        gl.uniform4f(self.flat_color.as_ref(), 0.0, 0.0, 0.0, 0.0);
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
        // A faint block is matte, as the TypeScript engine's faint material.
        gl.uniform1f(self.shine.as_ref(), 0.0);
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

impl Drop for Instanced {
    fn drop(&mut self) {
        for buffer in &self.buffers {
            self.gl.delete_buffer(Some(buffer));
        }
        self.gl.delete_vertex_array(Some(&self.vertex_array));
        self.gl.delete_program(Some(&self.program));
    }
}

/// Lines and triangles of points that each carry their colour, drawn over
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

    /// Draws `drawn` blended over what is drawn already: the frame as
    /// lines, the bars as triangles. Behind a block they are hidden, and
    /// they hide nothing themselves. It sets every state it draws with, so
    /// it does not lean on the blocks having been drawn first.
    pub(crate) fn draw(&self, view_projection: &[f32; 16], drawn: &Drawn) {
        let gl = &self.gl;
        gl.viewport(0, 0, gl.drawing_buffer_width(), gl.drawing_buffer_height());
        gl.use_program(Some(&self.program));
        gl.uniform_matrix4fv_with_f32_array(self.view_projection.as_ref(), false, view_projection);
        gl.bind_vertex_array(Some(&self.vertex_array));
        gl.bind_buffer(Gl::ARRAY_BUFFER, Some(&self.buffer));
        gl.enable(Gl::DEPTH_TEST);
        gl.disable(Gl::CULL_FACE);
        gl.enable(Gl::BLEND);
        gl.blend_func(Gl::ONE, Gl::ONE_MINUS_SRC_ALPHA);
        gl.depth_mask(false);
        for (mode, vertices) in [(Gl::LINES, &drawn.frame), (Gl::TRIANGLES, &drawn.bars)] {
            let Ok(count) = i32::try_from(vertices.len()) else {
                continue;
            };
            let floats: Vec<f32> = vertices
                .iter()
                .flat_map(|Vertex { at, color }| at.iter().chain(color).copied())
                .collect();
            gl.buffer_data_with_u8_array(Gl::ARRAY_BUFFER, &bytes(&floats), Gl::DYNAMIC_DRAW);
            gl.draw_arrays(mode, 0, count);
        }
        gl.depth_mask(true);
        gl.disable(Gl::BLEND);
        gl.bind_vertex_array(None);
    }
}

impl Drop for Strokes {
    fn drop(&mut self) {
        self.gl.delete_buffer(Some(&self.buffer));
        self.gl.delete_vertex_array(Some(&self.vertex_array));
        self.gl.delete_program(Some(&self.program));
    }
}

/// Texts, each from a canvas it was written on, drawn on squares. Dropping
/// it frees what WebGL2 holds for it.
pub(crate) struct Texts<K: Ord> {
    gl: Gl,
    program: WebGlProgram,
    vertex_array: WebGlVertexArrayObject,
    buffer: WebGlBuffer,
    view_projection: Option<WebGlUniformLocation>,
    ink: Option<WebGlUniformLocation>,
    opacity: Option<WebGlUniformLocation>,
    /// The texture of each text, by what the text is.
    textures: BTreeMap<K, WebGlTexture>,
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
    pub(crate) fn new(gl: Gl) -> Option<Texts<K>> {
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
        gl.use_program(None);
        Some(Texts {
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
        for (name, value) in [
            (Gl::TEXTURE_MIN_FILTER, Gl::LINEAR),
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

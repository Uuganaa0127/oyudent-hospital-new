"use strict";

// Share the study buffers between the main, comparison and patient views.
// The destination 2D canvases retain landmarks and the software fallback.
const JawGPU = (() => {
  const canvas = document.createElement("canvas");
  let renderer, failed = false;
  canvas.addEventListener("webglcontextlost", event => {
    event.preventDefault();
    renderer = null;
    drawScene();
  });
  canvas.addEventListener("webglcontextrestored", () => {
    failed = false;
    drawScene();
  });

  const vertex = `#version 300 es
    layout(location=0) in vec3 position;
    layout(location=1) in vec3 normal;
    layout(location=2) in float label;
    uniform mat4 pose[3];
    uniform mat3 camera;
    uniform vec3 origin;
    uniform vec2 scale;
    uniform float size, diameter;
    uniform int arch;
    uniform bool pointLayer;
    out float depth, brightness;
    flat out int region;
    void main() {
      region = arch == 0 ? int(label) : arch;
      mat4 model = pose[region];
      vec3 p = camera * ((model * vec4(position, 1.)).xyz - origin);
      depth = p.z;
      gl_Position = vec4(p.xy * scale, p.z / (size * 8.), 1.);
      gl_PointSize = diameter;
      if (pointLayer) {
        brightness = .89 - p.z * .45 / size;
      } else {
        vec3 n = camera * mat3(model) * normal;
        float d = max(0., dot(n, vec3(-.32, .47, -.825)));
        brightness = max(.14, .26 + .68*d + .16*pow(d, 12.) - p.z*.29/size);
      }
    }`;
  const fragment = `#version 300 es
    precision highp float;
    precision highp int;
    in float depth, brightness;
    flat in int region;
    uniform float cut, bias;
    uniform vec4 material;
    uniform int isolate, arch;
    uniform bool pointLayer;
    out vec4 color;
    void main() {
      if (depth < cut || (isolate != 0 && region != isolate)) discard;
      vec3 rgb;
      if (arch != 0) {
        if (pointLayer && distance(gl_PointCoord, vec2(.5)) > .5) discard;
        rgb = arch == 1 ? vec3(255,153,125) : vec3(148,199,255);
      } else {
        rgb = region == 0 ? vec3(242,226,202) :
             (region == 1 ? vec3(109,226,203) : vec3(210,181,255));
      }
      gl_FragDepth = gl_FragCoord.z - (pointLayer ? bias : 0.);
      color = material.a < 0. ? vec4(rgb * brightness / 255., 1.) :
        vec4(material.rgb * brightness * material.a, material.a);
    }`;
  const screen = `#version 300 es
    void main() {
      vec2 corner = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
      gl_Position = vec4(corner * 2. - 1., 0., 1.);
    }`;
  const composite = `#version 300 es
    precision highp float;
    uniform highp sampler2DArray colors, depths;
    uniform vec3 opacity;
    out vec4 result;
    struct Layer { float z; vec4 pixel; };
    Layer sampleLayer(int id) {
      ivec3 p = ivec3(gl_FragCoord.xy, id);
      vec4 rgba = texelFetch(colors, p, 0);
      return Layer(texelFetch(depths, p, 0).r, rgba * opacity[id]);
    }
    void sortPair(inout Layer a, inout Layer b) {
      if (a.z < b.z) { Layer temp = a; a = b; b = temp; }
    }
    void main() {
      Layer a = sampleLayer(0), b = sampleLayer(1), c = sampleLayer(2);
      sortPair(a,b);
      sortPair(b,c);
      sortPair(a,b);
      vec4 back = b.pixel + a.pixel * (1. - b.pixel.a);
      result = c.pixel + back * (1. - c.pixel.a);
    }`;

  function program(gl, vs, fs) {
    const handle = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(handle, shader);
      gl.deleteShader(shader);
    }
    gl.linkProgram(handle);
    if (!gl.getProgramParameter(handle, gl.LINK_STATUS)) {
      throw new Error(gl.getProgramInfoLog(handle));
    }
    const uniforms = {};
    for (let i = 0; i < gl.getProgramParameter(handle, gl.ACTIVE_UNIFORMS); i++) {
      const name = gl.getActiveUniform(handle, i).name;
      uniforms[name.split("[")[0]] = gl.getUniformLocation(handle, name);
    }
    return {handle, uniforms};
  }

  function poseMatrix(pose) {
    const axes = [[1,0,0], [0,1,0], [0,0,1]];
    const shift = pose ? pose.transform([0,0,0]) : [0,0,0];
    return [...axes.flatMap(axis => [...(pose ? pose.rotate(axis) : axis), 0]), ...shift, 1];
  }

  function create(gl) {
    const surface = program(gl, vertex, fragment);
    const blend = program(gl, screen, composite);
    const framebuffer = gl.createFramebuffer();
    const positions = gl.createBuffer(), normals = gl.createBuffer(), labels = gl.createBuffer();
    // Each arch can switch between an aligned surface and a candidate point
    // preview. Keep their uploads separate from the CBCT and mask caches.
    const archBuffers = () => ({
      positions: gl.createBuffer(), normals: gl.createBuffer(), indices: gl.createBuffer(),
      source: null
    });
    const oral = [null, archBuffers(), archBuffers()];
    const indices = new Map();
    let current, maskVersion, colors, depths;

    function texture(unit, format, old) {
      if (old) gl.deleteTexture(old);
      const target = gl.TEXTURE_2D_ARRAY;
      const value = gl.createTexture();
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(target, value);
      gl.texStorage3D(target, 1, format, canvas.width, canvas.height, 3);
      gl.texParameteri(target, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(target, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      return value;
    }
    function attribute(buffer, index, dimensions, type, data) {
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      if (data) gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(index);
      gl.vertexAttribPointer(index, dimensions, type, false, 0, 0);
    }
    function drawMesh(mesh, poses) {
      const changed = current !== mesh;
      const relabeled = changed || maskVersion !== mesh.maskVersion;
      attribute(positions, 0, 3, gl.FLOAT, changed && mesh.vertices);
      attribute(normals, 1, 3, gl.FLOAT, changed && mesh.normals);
      attribute(labels, 2, 1, gl.UNSIGNED_BYTE, relabeled && mesh.moving);
      if (relabeled) {
        for (const entry of indices.values()) gl.deleteBuffer(entry.buffer);
        indices.clear();
        current = mesh;
        maskVersion = mesh.maskVersion;
      }
      const key = Number(!!poses[1]) + 2 * Number(!!poses[2]);
      if (!indices.has(key)) {
        const {triangles, moving} = mesh;
        const order = new Uint32Array(triangles.length);
        let count = 0;
        const offsets = [];
        let section = 0;
        for (let i = 0; i < triangles.length; i += 3) {
          if (mesh.sections && i === mesh.sections[section]?.start) {
            offsets.push(count);
            section++;
          }
          const a = triangles[i], b = triangles[i+1], c = triangles[i+2];
          // Omit split faces and keep the original first label as the flat color.
          if (poses[moving[a]] !== poses[moving[b]] || poses[moving[b]] !== poses[moving[c]]) continue;
          order[count++] = b;
          order[count++] = c;
          order[count++] = a;
        }
        const buffer = gl.createBuffer();
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, buffer);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, order.subarray(0,count), gl.STATIC_DRAW);
        offsets.push(count);
        indices.set(key, {buffer, count, offsets});
      }
      const entry = indices.get(key);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, entry.buffer);
      if (!mesh.sections) return gl.drawElements(gl.TRIANGLES, entry.count, gl.UNSIGNED_INT, 0);
      // Render the nearest surface of each translucent structure once.
      const u = surface.uniforms.material;
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      const order = mesh.sections.map((s,i)=>({s,i})).filter(({s})=>s.visible && s.alpha>0);
      order.sort((a,b)=>Number(b.s.alpha===1)-Number(a.s.alpha===1) || b.s.id-a.s.id);
      for(const {s,i} of order) {
        const draw=()=>gl.drawElements(gl.TRIANGLES,entry.offsets[i+1]-entry.offsets[i],gl.UNSIGNED_INT,entry.offsets[i]*4);
        gl.uniform4f(u,...s.rgb,s.alpha);
        if(s.alpha===1){draw();continue;}
        gl.colorMask(false,false,false,false);
        draw();
        gl.colorMask(true,true,true,true);
        gl.depthFunc(gl.EQUAL);
        gl.enable(gl.BLEND);
        draw();
        gl.disable(gl.BLEND);
        gl.depthFunc(gl.LESS);
      }
      gl.uniform4f(u,0,0,0,-1);
    }

    return function render(options) {
      const {mesh, poses, scans, opacity, w, h, scale, origin, size, cut, isolate, camera} = options;
      let uploaded = current !== mesh || maskVersion !== mesh.maskVersion;
      const resize = !colors || canvas.width !== w || canvas.height !== h;
      if (resize) {
        canvas.width = w;
        canvas.height = h;
        colors = texture(0, gl.RGBA8, colors);
        depths = texture(1, gl.DEPTH_COMPONENT24, depths);
      }
      gl.viewport(0, 0, w, h);
      gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
      gl.enable(gl.DEPTH_TEST);
      gl.useProgram(surface.handle);
      const u = surface.uniforms;
      gl.uniformMatrix4fv(u.pose, false, poses.flatMap(poseMatrix));
      gl.uniformMatrix3fv(u.camera, false, camera);
      gl.uniform3fv(u.origin, origin);
      gl.uniform2f(u.scale, 2 * scale / w, 2 * scale / h);
      gl.uniform1f(u.size, size);
      gl.uniform1f(u.bias, .35 / (16 * size));
      gl.uniform1f(u.cut, Number.isFinite(cut) ? cut : -1e20);
      gl.uniform1i(u.isolate, isolate);
      gl.uniform1i(u.pointLayer, 0);
      gl.uniform4f(u.material,0,0,0,-1);
      for (let id = 0; id < 3; id++) {
        gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, colors, 0, id);
        gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, depths, 0, id);
        if (resize && gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
          throw new Error("Incomplete GPU framebuffer");
        }
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        gl.uniform1i(u.arch, id);
        if (!id) {
          gl.uniform1f(u.diameter, 1);
          drawMesh(mesh, poses);
          continue;
        }
        const scan = scans[id] ?? {}, slot = oral[id];
        const solid = scan.mesh?.triangles?.length ? scan.mesh : null;
        const source = solid || (scan.points?.length ? scan.points : null);
        const upload = slot.source !== source;
        if (upload) slot.source = null;
        if (!source || !opacity[id] || (isolate && isolate !== id)) continue;
        if (upload) uploaded = true;
        slot.source = source;
        // The arch uniform assigns the entire surface its jaw pose. Vertices
        // and normals are already registered in the CBCT world frame.
        gl.disableVertexAttribArray(2);
        gl.uniform1i(u.pointLayer, solid ? 0 : 1);
        if (solid) {
          attribute(slot.positions, 0, 3, gl.FLOAT, upload && solid.vertices);
          attribute(slot.normals, 1, 3, gl.FLOAT, upload && solid.normals);
          gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, slot.indices);
          if (upload) gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, solid.triangles, gl.STATIC_DRAW);
          gl.drawElements(gl.TRIANGLES, solid.triangles.length, gl.UNSIGNED_INT, 0);
        } else {
          gl.disableVertexAttribArray(1);
          attribute(slot.positions, 0, 3, gl.FLOAT, upload && Float32Array.from(scan.points.flat()));
          gl.uniform1f(u.diameter, 2 * scan.radius + 1);
          gl.drawArrays(gl.POINTS, 0, scan.points.length);
        }
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.disable(gl.DEPTH_TEST);
      gl.useProgram(blend.handle);
      gl.uniform1i(blend.uniforms.colors, 0);
      gl.uniform1i(blend.uniforms.depths, 1);
      gl.uniform3fv(blend.uniforms.opacity, opacity);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (gl.isContextLost() || ((resize || uploaded) && gl.getError() !== gl.NO_ERROR)) {
        throw new Error("GPU rendering unavailable");
      }
      return canvas;
    };
  }
  return function draw(options) {
    if (failed) return null;
    try {
      if (!renderer) {
        const gl = canvas.getContext("webgl2", {antialias:false, depth:false});
        if (!gl) { failed = true; return null; }
        if (gl.isContextLost()) return null;
        renderer = create(gl);
      }
      return renderer(options);
    } catch (error) {
      console.warn("Using software 3D rendering", error);
      failed = true;
      return null;
    }
  };
})();

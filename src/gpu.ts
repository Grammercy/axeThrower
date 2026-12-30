import type { Camera, Engine } from './engine'
import { materialIndex, rgb, type Geometry, type Object3D, type Model } from './geometry'

const transforms = `
uniform mat4 pose;
uniform highp int material;
uniform highp sampler2D joints;
uniform highp int skinRow;
vec3 vertex(vec3 local) {
  if (material != 2) return local;
  int idx = int(local.x);
  return texelFetch(joints, ivec2(idx % 256, skinRow + idx / 256), 0).xyz;
}`

// Faces write depth only. Every visible fragment comes from a mesh edge.
const depthVertex = `#version 300 es
${transforms}
layout(location=0) in vec3 p;
void main(){
  gl_Position = pose * vec4(vertex(p),1.);
}`

const depthFragment = `#version 300 es
precision highp float;
void main(){}`

const wireVertex = `#version 300 es
${transforms}
layout(location=0) in vec3 from;
layout(location=1) in vec3 to;
layout(location=2) in vec3 c;
layout(location=3) in vec3 d;
layout(location=4) in vec4 color;
layout(location=5) in float weight;
uniform vec2 size;
uniform float pen;
uniform float opacity;
uniform vec3 tint;
out vec4 ink;
out float side;
flat out float thickness;
flat out float glow;
float cross2(vec2 a,vec2 b){ return a.x*b.y-a.y*b.x; }
void main() {
  vec4 start=pose*vec4(vertex(from),1.), end=pose*vec4(vertex(to),1.);
  if(start.w<.026 && end.w<.026) {
    gl_Position=vec4(0.,0.,2.,1.);
    return;
  }
  if(start.w<.026) start=mix(start,end,(.026-start.w)/(end.w-start.w));
  if(end.w<.026) end=mix(end,start,(.026-end.w)/(start.w-end.w));
  vec2 origin=start.xy/start.w;
  vec2 dir=(end.xy/end.w-origin)*size;
  bool body=material==2;
  bool rim=false;
  if(material==1 || body){
    vec4 m=pose*vec4(vertex(c),1.), n=pose*vec4(vertex(d),1.);
    rim=cross2(dir,(m.xy/m.w-origin)*size)*cross2(dir,(n.xy/n.w-origin)*size)>.0001;
  }
  float stroke=(rim?max(body?1.13:1.32,weight):weight)*pen;
  thickness=stroke;
  vec2 u=dir/max(length(dir),.001);
  vec2 v=vec2(-u.y,u.x);
  float across=(gl_VertexID%2==0?-1.:1.);
  bool atEnd=gl_VertexID%4>1;
  vec4 p=atEnd?end:start;
  glow=rim && !body?1.:0.;
  side=across*(stroke*.5+.65+glow*4.);
  p.xy+=p.w*(v*side*2.+u*(atEnd?.5:-.5)*stroke)/size;
  p.z-=p.w*.000013;
  gl_Position=p;
  float a=opacity*clamp(1.63-p.w*.57,.46,1.);
  vec3 edge=body?mix(tint,vec3(1.),.12):vec3(1.,.936,.68);
  ink=rim?vec4(edge,a):color*vec4(tint,a);
}`

const wireFragment = `#version 300 es
precision highp float;
in vec4 ink;
in float side;
flat in float thickness;
flat in float glow;
uniform float feather;
out vec4 pixel;
void main() {
  float r=thickness*.5;
  float a=clamp((r-abs(side))/feather+.5,0.,1.)*min(thickness/feather,1.);
  float bloom=glow*.17*exp(-max(0.,abs(side)-r)*.82);
  pixel=vec4(ink.rgb,ink.a*max(a,bloom));
}`

type GL = WebGL2RenderingContext

function program(gl: GL, vertex: string, fragment: string) {
  const p = gl.createProgram()
  if (!p) throw new Error('Could not allocate a WebGL program.')
  for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
    const shader = gl.createShader(type)
    if (!shader) throw new Error('Could not allocate a shader.')
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) || 'Invalid shader.')
    gl.attachShader(p, shader)
    gl.deleteShader(shader)
  }
  gl.linkProgram(p)
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || 'WebGL linking failed.')
  return p
}

function buffer(gl: GL, fields: number[], wire: boolean) {
  const vao = gl.createVertexArray()
  const data = gl.createBuffer()
  const indices = wire ? gl.createBuffer() : null
  let capacity = 0
  gl.bindVertexArray(vao)
  gl.bindBuffer(gl.ARRAY_BUFFER, data)
  const stride = fields.reduce((a, b) => a + b, 0)
  let offset = 0
  fields.forEach((size, index) => {
    gl.enableVertexAttribArray(index)
    gl.vertexAttribPointer(index, size, gl.FLOAT, false, stride * 4, offset * 4)
    offset += size
  })
  return {
    vao, count: 0,
    put(values: number[]) {
      this.count = values.length / stride
      gl.bindBuffer(gl.ARRAY_BUFFER, data)
      if (!wire) {
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(values), gl.DYNAMIC_DRAW)
        return
      }
      if (this.count > capacity) {
        capacity = Math.ceil(this.count/256)*256
        const order = new Uint32Array(capacity*6)
        for (let i=0;i<capacity;i++) {
          const k = i*4
          order.set([k,k+1,k+2,k+2,k+1,k+3],i*6)
        }
        gl.bindVertexArray(vao)
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indices)
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, order, gl.STATIC_DRAW)
      }
      const vertices = new Float32Array(values.length*4)
      for (let i=0; i<values.length; i+=stride) {
        for (let j=0; j<stride; j++) {
          const k=i*4+j
          vertices[k]=vertices[k+stride]=vertices[k+2*stride]=vertices[k+3*stride]=values[i+j]
        }
      }
      gl.bufferData(gl.ARRAY_BUFFER,vertices,gl.DYNAMIC_DRAW)
    },
  }
}

function drawable(gl: GL) {
  return {
    depth: buffer(gl, [3], false),
    strokes: buffer(gl, [3, 3, 3, 3, 4, 1], true),
    geometry: undefined as Geometry | undefined,
  }
}

export function renderer(gl: GL, engine: Engine) {
  const buffers = new WeakMap<Model, ReturnType<typeof drawable>>()
  function binding({model}: Object3D) {
    let state = buffers.get(model)
    if (!state) {
      state = drawable(gl)
      buffers.set(model,state)
    }
    const geo = model.geometry
    if (state.geometry !== geo) {
      state.depth.put(geo.depth)
      state.strokes.put(geo.strokes)
      state.geometry = geo
    }
    return state
  }

  const depth = program(gl, depthVertex, depthFragment)
  const wire = program(gl, wireVertex, wireFragment)
  const location = (p: WebGLProgram, name: string) => gl.getUniformLocation(p, name)
  const depthPose = location(depth, 'pose'), wirePose = location(wire, 'pose')
  const size = location(wire, 'size'), pen = location(wire, 'pen')
  const opacity = location(wire, 'opacity'), feather = location(wire, 'feather')
  const tint = location(wire,'tint')
  const depthMaterial = location(depth,'material'), wireMaterial = location(wire,'material')
  const depthRow = location(depth,'skinRow'), wireRow = location(wire,'skinRow')
  const positions = gl.createTexture()
  gl.bindTexture(gl.TEXTURE_2D, positions)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, 1, 1, 0, gl.RGBA, gl.FLOAT, null)
  gl.enable(gl.DEPTH_TEST)
  gl.depthFunc(gl.LEQUAL)
  gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
  gl.clearColor(0, 0, 0, 0)

  let skinRows = 0
  function render(view: Camera, width: number, height: number, objects: Object3D[]) {
    const matrices = objects.map(o => engine.matrix(view, width, height, o.pose))
    const batches = objects.map(binding)
    const rows = objects.reduce((total,o) => total+(o.skin?.length ?? 0)/1024,0)
    if (skinRows < rows) {
      skinRows = rows
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA32F,256,rows,0,gl.RGBA,gl.FLOAT,null)
    }
    let row = 0
    const offsets = objects.map(({skin}) => {
      const offset = row
      if (skin) {
        gl.texSubImage2D(gl.TEXTURE_2D,0,0,row,256,skin.length/1024,gl.RGBA,gl.FLOAT,skin)
        row += skin.length/1024
      }
      return offset
    })
    gl.viewport(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight)
    gl.depthMask(true)
    gl.disable(gl.BLEND)
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
    gl.colorMask(false,false,false,false)
    gl.enable(gl.POLYGON_OFFSET_FILL)
    gl.polygonOffset(1,2)
    gl.useProgram(depth)
    for (const [i,obj] of objects.entries()) {
      const surface = batches[i].depth
      if (obj.ghost || !surface.count) continue
      gl.bindVertexArray(surface.vao)
      gl.uniform1i(depthMaterial,materialIndex[obj.model.geometry.material])
      if (obj.skin) gl.uniform1i(depthRow,offsets[i])
      gl.uniformMatrix4fv(depthPose,false,matrices[i])
      gl.drawArrays(gl.TRIANGLES,0,surface.count)
    }
    gl.colorMask(true,true,true,true)
    gl.disable(gl.POLYGON_OFFSET_FILL)
    gl.enable(gl.BLEND)
    gl.depthMask(false)
    gl.useProgram(wire)
    gl.uniform2f(size, width, height)
    gl.uniform1f(feather, Math.max(.5, width / gl.drawingBufferWidth))
    for (const [i, obj] of objects.entries()) {
      const { strokes } = batches[i]
      if (!strokes.count) continue
      gl.bindVertexArray(strokes.vao)
      gl.uniform1i(wireMaterial, materialIndex[obj.model.geometry.material])
      if (obj.skin) gl.uniform1i(wireRow,offsets[i])
      gl.uniformMatrix4fv(wirePose, false, matrices[i])
      gl.uniform3f(tint,...rgb(obj.tint ?? 0xffffff))
      gl.uniform1f(opacity, obj.opacity ?? 1)
      gl.uniform1f(pen, obj.pen ?? 1)
      gl.drawElements(gl.TRIANGLES, strokes.count*6, gl.UNSIGNED_INT, 0)
    }
    gl.bindVertexArray(null)
  }
  return render
}

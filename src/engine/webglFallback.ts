/**
 * STOLITH v6.2 Tier 1: Optimized WebGL2 SDF renderer with bounding-sphere early-out,
 * shared critically damped spring kinematics, 30-FPS passive orbit throttle,
 * analytic Nyquist anti-moiré horizon grid, and auto-degradation to Tier-2 Canvas2D 3D.
 */
import {
  createSpring,
  ORBIT_RAD_PER_SEC,
  PASSIVE_ORBIT_INTERVAL_MS,
  SPRING_EPSILON,
  stepSpring,
  type SpringChannel,
} from './springMath';

export type MonumentGeometryId = 0 | 1 | 2 | 3;

export interface WebGLFallbackController {
  setState: (next: {
    yaw?: number;
    pitch?: number;
    sliceY?: number;
    renderMode?: 0 | 1 | 2;
    geometryId?: MonumentGeometryId;
    sliceCount?: number;
    autoOrbit?: boolean;
    zoom?: number;
    offsetX?: number;
    offsetY?: number;
    stageMode?: 0 | 1;
  }) => void;
  setPaused: (paused: boolean) => void;
  resize: (width: number, height: number, dpr: number) => void;
  destroy: () => void;
}

export interface WebGLFallbackCallbacks {
  onTelemetry?: (fps: number, idle: boolean) => void;
  onDegrade?: (reason: string) => void;
}

const VERT_SRC = `#version 300 es
precision highp float;
const vec2 P[3]=vec2[3](vec2(-1.),vec2(3.,-1.),vec2(-1.,3.));
void main(){gl_Position=vec4(P[gl_VertexID],0.,1.);}`;

// Compacted GLSL keeping all required SDF symbols & bounding-sphere early-out
const FRAG_SRC = `#version 300 es
precision highp float;
uniform vec2 u_res;uniform float u_sliceY,u_yaw,u_pitch,u_zoom;uniform int u_mode,u_geom,u_stageMode;uniform vec2 u_offset;
out vec4 outColor;
const vec3 V=vec3(.0196),S=vec3(1.),C=vec3(1.,0.,0.);
mat2 r2(float a){float c=cos(a),s=sin(a);return mat2(c,-s,s,c);}
float h21(vec2 p){vec2 q=fract(p*vec2(123.34,456.21));q+=dot(q,q+45.32);return fract(q.x*q.y);}
vec2 iB(vec3 ro,vec3 rd,float r){float b=dot(ro,rd),c=dot(ro,ro)-r*r,h=b*b-c;if(h<0.)return vec2(-1.);float s=sqrt(h);return vec2(max(0.,-b-s),-b+s);}
float sB(vec3 p,vec3 b){vec3 q=abs(p)-b;return length(max(q,0.))+min(max(q.x,max(q.y,q.z)),0.);}
float sCY(vec3 p,float r,float h){vec2 d=abs(vec2(length(p.xz),p.y))-vec2(r,h);return min(max(d.x,d.y),0.)+length(max(d,0.));}
float sCZ(vec3 p,float r,float h){vec2 d=abs(vec2(length(p.xy),p.z))-vec2(r,h);return min(max(d.x,d.y),0.)+length(max(d,0.));}
float sT(vec3 p,vec2 t){return length(vec2(length(p.xz)-t.x,p.y))-t.y;}
float sO(vec3 p,float s){vec3 a=abs(p);return(a.x+a.y+a.z-s)*.57735027;}
float sdfDemiarchPalace(vec3 p,bool dt){
float f=max(sB(p-vec3(0.,-.84,0.),vec3(1.08,.09,.88)),-sB(p-vec3(0.,-.78,0.),vec3(.24,.08,.72)));
float w=sB(p-vec3(0.,-.82-(dt?.012*step(.5,fract(p.z*8.)):0.),0.),vec3(.22,.02,.68));
float cz=clamp(floor(p.z/.52+.5),-1.,1.)*.52;vec3 cP=vec3(abs(p.x)-.86,p.y,p.z-cz);
float fl=dt?.012*step(.5,fract(atan(cP.z,cP.x)*1.90986)):0.;
float co=min(sCY(cP-vec3(0.,-.04,0.),.072-fl,.72),min(sB(cP-vec3(0.,-.72,0.),vec3(.11,.05,.11)),sB(cP-vec3(0.,.66,0.),vec3(.12,.05,.12))));
float bm=sB(vec3(abs(p.x)-.86,p.y-.76,p.z),vec3(.11,.07,.74));
float pt=max(sB(p-vec3(0.,.04,-.68),vec3(.76,.82,.08)),-sB(p-vec3(0.,-.08,-.68),vec3(.36,.56,.24)));
vec3 mp=vec3(abs(p.x)-.44,p.y-.02,p.z-.14);mp.xz=r2(.3)*mp.xz;
float mn=min(max(sB(mp,vec3(.3,.21,.032)),-sB(mp-vec3(0.,-.01,.026),vec3(.25,.15,.022))),sB(mp-vec3(0.,.16,.032),vec3(.25,.02,.01)));
return min(min(min(f,w),min(co,min(bm,pt))),min(mn,sO(p-vec3(0.,.62,-.1),.17)));}
float sdfErudiaSchwarzschild(vec3 p,bool dt){
float hz=length(p)-.34,pr=sT(p.xzy,vec2(.52,.02));
vec3 dp=vec3(p.x,.961055*p.y-.276356*p.z,.276356*p.y+.961055*p.z);
float ac=max(sCY(dp,.98+(dt?.014*step(.62,fract(length(dp.xz)*7.5)):0.),.018),-sCY(dp,.5,.12));
float c1=sT(p,vec2(.76,.022)),c2=sT(vec3(p.x,.5*p.y-.866025*p.z,.866025*p.y+.5*p.z),vec2(.76,.022)),c3=sT(vec3(p.x,.5*p.y+.866025*p.z,-.866025*p.y+.5*p.z),vec2(.76,.022));
float c4=sT(vec3(.707107*(p.x-p.y),.707107*(p.x+p.y),p.z),vec2(.76,.022)),c5=sT(vec3(.707107*(p.x+p.y),.707107*(-p.x+p.y),p.z),vec2(.76,.022));
float st=max(abs(sO(p,.92))-.022,-min(sB(p,vec3(1.1,.42,.42)),min(sB(p,vec3(.42,1.1,.42)),sB(p,vec3(.42,.42,1.1)))));
return min(min(hz,pr),min(ac,min(min(min(c1,c2),min(c3,min(c4,c5))),min(st,sCY(p,.018,1.02)))));}
float sdfAgonSentinel(vec3 p,bool dt){
float sec=.8975979,a=atan(p.z,p.x),fl=a-sec*floor(a/sec+.5),rd=length(p.xz);
vec3 fp=vec3(cos(fl)*rd,p.y,sin(fl)*rd);
float dm=min(max(sB(fp-vec3(.82,0.,0.),vec3(.1,.78,.095)),-sB(fp-vec3(.88,.04,0.),vec3(.07,.46,.026))),sB(fp-vec3(.82,.8,0.),vec3(.13,.04,.12)));
float cY=abs(p.y)-.54,th=dt?.026*step(.5,fract(a*3.34225)):0.;
float cl=max(sCY(vec3(p.x,cY,p.z),.94+th,.07),-sCY(vec3(p.x,cY,p.z),.68,.14));
float pl=sCY(p-vec3(0.,-.84,0.),.98,.07);
float eh=max(sB(p,vec3(.48,.36,.24)),-sB(p,vec3(.4,.2,.3)));
float bl=min(sB(p-vec3(0.,.19,.18),vec3(.42,.07,.06)),sB(p-vec3(0.,-.19,.18),vec3(.42,.07,.06)));
return min(min(dm,cl),min(pl,min(eh,min(bl,min(sT(p.xzy,vec2(.18,.032)),sO(p,.13))))));}
float sdfKithordGuitar(vec3 p,bool dt){
float nk=sB(p-vec3(0.,.16,0.),vec3(.17,.8,.085+(dt?.012*step(.84,fract((p.y+.18)*6.5)):0.)));
float hd=sB(p-vec3(0.,.96,-.02),vec3(.22,.16,.06));
float pY=clamp(floor((p.y-.96)/.085+.5),-1.,1.)*.085;
float pg=sCZ(vec3(abs(p.x)-.27,p.y-(.96+pY),p.z+.02),.026,.05);
float bd=max(max(min(sCZ(p-vec3(0.,-.56,-.02),.5,.14),sCZ(p-vec3(0.,-.18,-.02),.36,.13)),sB(p-vec3(0.,-.44,-.02),vec3(.62,.52,.15))),-sCZ(vec3(abs(p.x)-.42,p.y+.04,p.z),.18,.28));
vec3 hp=p-vec3(0.,-.44,0.);float cv=max(bd,-sCZ(hp-vec3(0.,0.,.09),.22,.16));
float bf=sT(vec3(hp.x,hp.z+.05,hp.y),vec2(.16,.02)),br=sB(p-vec3(0.,-.78,.14),vec3(.26,.04,.04));
vec3 sp=p-vec3(0.,.06,.135);float sI=clamp(floor(sp.x/.052)+.5,-2.5,2.5);
float sr=sCY(vec3(sp.x-sI*.052,sp.y,sp.z),.0085,.86);
vec3 cp=p-vec3(0.,.9,0.);float cn=dt?.015*step(.55,fract(atan(cp.y,cp.x)*1.90986)):0.;
return min(min(min(nk,hd),pg),min(cv,min(min(bf,br),min(sr,sT(cp.xzy,vec2(.36,.024+cn))))));}
vec2 mapScene(vec3 p,bool dt){
float d=u_geom==1?sdfErudiaSchwarzschild(p,dt):u_geom==2?sdfAgonSentinel(p,dt):u_geom==3?sdfKithordGuitar(p,dt):sdfDemiarchPalace(p,dt);
if(u_sliceY<.995){float dC=p.y-mix(-.98,1.15,clamp(u_sliceY,0.,1.));if(dC>d)return vec2(dC,2.);}
return vec2(d,1.);}
vec3 calcNormal(vec3 p){vec2 e=vec2(.0022,-.0022);return normalize(e.xyy*mapScene(p+e.xyy,true).x+e.yyx*mapScene(p+e.yyx,true).x+e.yxy*mapScene(p+e.yxy,true).x+e.xxx*mapScene(p+e.xxx,true).x);}
float calcAO(vec3 p,vec3 n){float o=0.,sc=1.;for(int i=0;i<2;i++){float h=.06+.14*float(i);o+=(h-mapScene(p+n*h,false).x)*sc;sc*=.62;}return clamp(1.-2.6*o,0.,1.);}
float calcShadow(vec3 ro,vec3 rd){float t=.045;for(int i=0;i<8;i++){float h=mapScene(ro+rd*t,false).x;if(h<.003)return .22;t+=clamp(h,.05,.35);if(t>2.8)break;}return 1.;}
float b4(ivec2 p){int i=(p.y&3)*4+(p.x&3);return float(i==0?0:i==1?8:i==2?2:i==3?10:i==4?12:i==5?4:i==6?14:i==7?6:i==8?3:i==9?11:i==10?1:i==11?9:i==12?15:i==13?7:i==14?13:5)/16.;}
vec3 bgAtm(vec3 ro,vec3 rd,ivec2 px){
if(u_stageMode==0)return V;
if(rd.y<-.025){float tg=(-1.04-ro.y)/rd.y;if(tg>0.&&tg<26.){vec3 gp=ro+rd*tg;float mD=max(min(u_res.x,u_res.y),1.);float fp=clamp((tg*1.15*2.1)/(mD*max(abs(rd.y),.04)),.004,.5);float hw=max(.012,fp*.55);float dx=abs(fract(gp.x*1.15+.5)-.5),dz=abs(fract(gp.z*1.15+.5)-.5);float lx=1.-smoothstep(0.,hw,dx),lz=1.-smoothstep(0.,hw,dz);float nf=1.-smoothstep(.16,.44,fp),df=clamp(1.-tg/22.,0.,1.);if(max(lx,lz)*df*nf*.68>b4(px))return S;}}
return h21(floor(vec2(atan(rd.x,rd.z)*210.,rd.y*230.)))>.9965?S:V;}
void main(){
float mD=max(min(u_res.x,u_res.y),1.);vec2 uv=(gl_FragCoord.xy-.5*u_res)/mD;uv=vec2(uv.x-u_offset.x,uv.y+u_offset.y);
vec3 ro=vec3(0.,.06,clamp(u_zoom,2.2,6.)),rd=normalize(vec3(uv,-1.95));
mat2 rx=r2(u_pitch),ry=r2(u_yaw);ro.yz=rx*ro.yz;rd.yz=rx*rd.yz;ro.xz=ry*ro.xz;rd.xz=ry*rd.xz;rd=normalize(rd);
vec2 bd=iB(ro,rd,1.56);float t=bd.x,mt=0.;bool hit=false;
if(bd.y>0.){for(int i=0;i<48;i++){vec2 r=mapScene(ro+rd*t,false);if(r.x<.0025){hit=true;mt=r.y;break;}t+=r.x;if(t>bd.y)break;}}
if(!hit){outColor=vec4(bgAtm(ro,rd,ivec2(gl_FragCoord.xy)),1.);return;}
vec3 p=ro+rd*t;
if(mt>1.5){if(abs(mapScene(p-vec3(0.,.015,0.),false).x)<.032){outColor=vec4(C,1.);return;}vec2 g=abs(fract(p.xz*8.)-.5);outColor=vec4(step(.45,max(g.x,g.y))>.5?S:V,1.);return;}
vec3 n=calcNormal(p),kd=normalize(vec3(.62,.84,.52));float ao=calcAO(p,n),sh=calcShadow(p+n*.008,kd);
float lm=clamp((.06+clamp(dot(n,kd),0.,1.)*sh*.84)*ao+pow(clamp(1.-abs(dot(n,-rd)),0.,1.),2.8)*.34,0.,1.);
if(u_mode==1){outColor=vec4((1.-abs(dot(n,-rd))>.6||1.-ao>.56)?S:V,1.);return;}
if(u_mode==2){vec2 lv=fract(gl_FragCoord.xy/6.);outColor=vec4((abs(lv.x-.5)<lm*.48&&abs(lv.y-.5)<lm*.48)?S:V,1.);return;}
outColor=vec4(lm>b4(ivec2(gl_FragCoord.xy))?S:V,1.);}`;

const SCALE_STEPS = [1.0, 0.72, 0.5, 0.36] as const;

function compile(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader | null {
  const s = gl.createShader(type);
  if (!s) return null;
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    gl.deleteShader(s);
    return null;
  }
  return s;
}

export function initWebGL2Fallback(
  canvas: HTMLCanvasElement,
  _sliceCount: number,
  initialGeom: MonumentGeometryId = 0,
  initialStageMode: 0 | 1 = 0,
  callbacks: WebGLFallbackCallbacks = {},
): WebGLFallbackController | null {
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'low-power' });
  if (!gl) return null;

  const vs = compile(gl, gl.VERTEX_SHADER, VERT_SRC);
  const fs = compile(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
  if (!vs || !fs) return null;

  const prog = gl.createProgram();
  if (!prog) return null;
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    gl.deleteProgram(prog);
    return null;
  }

  const uRes = gl.getUniformLocation(prog, 'u_res');
  const uSliceY = gl.getUniformLocation(prog, 'u_sliceY');
  const uYaw = gl.getUniformLocation(prog, 'u_yaw');
  const uPitch = gl.getUniformLocation(prog, 'u_pitch');
  const uMode = gl.getUniformLocation(prog, 'u_mode');
  const uGeom = gl.getUniformLocation(prog, 'u_geom');
  const uZoom = gl.getUniformLocation(prog, 'u_zoom');
  const uOffset = gl.getUniformLocation(prog, 'u_offset');
  const uStageMode = gl.getUniformLocation(prog, 'u_stageMode');

  let cssW = Math.max(120, Math.floor(canvas.clientWidth || canvas.width || 640));
  let cssH = Math.max(90, Math.floor(canvas.clientHeight || canvas.height || 360));
  let scaleIdx = cssW < 600 ? 1 : 0;

  const yaw: SpringChannel = createSpring(0.68);
  const pitch: SpringChannel = createSpring(0.28);
  const sliceY: SpringChannel = createSpring(1.0);
  const zoom: SpringChannel = createSpring(3.65);
  const offsetX: SpringChannel = createSpring(0.0);
  const offsetY: SpringChannel = createSpring(0.0);
  let renderMode = 0;
  let geometryId: MonumentGeometryId = initialGeom;
  let autoOrbit = false;
  let paused = false;
  let seeded = false;
  let stageMode: 0 | 1 = initialStageMode;
  let rafId: number | null = null;
  let lastDrawTs = 0;
  let slowFrames = 0;
  let lastTelTs = 0;
  let destroyed = false;

  const isPending = (s: SpringChannel): boolean =>
    Math.abs(s.val - s.target) >= SPRING_EPSILON || Math.abs(s.vel) >= SPRING_EPSILON;

  const anyPending = (): boolean =>
    isPending(yaw) ||
    isPending(pitch) ||
    isPending(sliceY) ||
    isPending(zoom) ||
    isPending(offsetX) ||
    isPending(offsetY);

  const applyScale = (): void => {
    const sc = SCALE_STEPS[scaleIdx] ?? 0.5;
    const w = Math.max(120, Math.floor(cssW * sc));
    const h = Math.max(90, Math.floor(cssH * sc));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    canvas.style.imageRendering = sc < 1 ? 'pixelated' : '';
  };

  const draw = (): void => {
    if (destroyed) return;
    applyScale();
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.useProgram(prog);
    gl.uniform2f(uRes, canvas.width, canvas.height);
    gl.uniform1f(uSliceY, sliceY.val);
    gl.uniform1f(uYaw, yaw.val);
    gl.uniform1f(uPitch, pitch.val);
    gl.uniform1i(uMode, renderMode);
    gl.uniform1i(uGeom, geometryId);
    gl.uniform1f(uZoom, zoom.val);
    gl.uniform2f(uOffset, offsetX.val, offsetY.val);
    gl.uniform1i(uStageMode, stageMode);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };

  const destroy = (): void => {
    if (destroyed) return;
    destroyed = true;
    autoOrbit = false;
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    canvas.style.imageRendering = '';
    gl.deleteProgram(prog);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
  };

  const tick = (now: number): void => {
    rafId = null;
    if (destroyed || paused) return;

    const passiveOrbitOnly = autoOrbit && !anyPending();
    if (passiveOrbitOnly && now - lastDrawTs < PASSIVE_ORBIT_INTERVAL_MS) {
      rafId = requestAnimationFrame(tick);
      return;
    }

    const dtMs = Math.max(1, now - lastDrawTs);
    lastDrawTs = now;
    const dt = Math.min(passiveOrbitOnly ? 0.1 : 0.05, dtMs / 1000);

    // Dynamic resolution scaling + auto-degrade to Tier-2 Canvas2D 3D if software-slow
    if (!passiveOrbitOnly) {
      if (dtMs > 30) {
        slowFrames += dtMs >= 100 ? 3 : 1;
        if (slowFrames >= 6) {
          slowFrames = 0;
          if (scaleIdx < SCALE_STEPS.length - 1) {
            scaleIdx += 1;
          } else if (callbacks.onDegrade) {
            const reason = 'WEBGL2_FRAME_TIME_BREACH';
            destroy();
            callbacks.onDegrade(reason);
            return;
          }
        }
      } else {
        slowFrames = Math.max(0, slowFrames - 1);
      }
    }

    let movingYaw = false;
    if (passiveOrbitOnly) {
      yaw.val += ORBIT_RAD_PER_SEC * dt;
      yaw.target = yaw.val;
      yaw.vel = 0;
    } else {
      if (autoOrbit) yaw.target += ORBIT_RAD_PER_SEC * dt;
      movingYaw = stepSpring(yaw, dt, 140);
    }

    const moving =
      autoOrbit ||
      movingYaw ||
      stepSpring(pitch, dt, 140) ||
      stepSpring(sliceY, dt, 180) ||
      stepSpring(zoom, dt, 64) ||
      stepSpring(offsetX, dt, 58) ||
      stepSpring(offsetY, dt, 58);

    draw();

    if (!moving) {
      callbacks.onTelemetry?.(0, true);
      return;
    }

    if (callbacks.onTelemetry && now - lastTelTs > 200) {
      lastTelTs = now;
      callbacks.onTelemetry(Math.min(240, Math.max(1, Math.round(1000 / dtMs))), false);
    }
    rafId = requestAnimationFrame(tick);
  };

  const syncLoop = (): void => {
    if (destroyed) return;
    const shouldRun = (autoOrbit || anyPending()) && !paused;
    if (shouldRun && rafId === null) {
      if (lastDrawTs === 0) lastDrawTs = performance.now();
      rafId = requestAnimationFrame(tick);
    } else if (!shouldRun && rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
      callbacks.onTelemetry?.(0, true);
    }
  };

  // Probe single draw latency immediately so SwiftShader / ultra-weak GPUs degrade fast
  const tProbe = performance.now();
  draw();
  const probeMs = performance.now() - tProbe;
  if (probeMs > 45 && scaleIdx < SCALE_STEPS.length - 1) {
    scaleIdx = Math.min(SCALE_STEPS.length - 1, scaleIdx + 1);
  }

  return {
    setState: (next) => {
      if (destroyed) return;
      const snap = !seeded;
      seeded = true;
      if (next.yaw !== undefined) {
        yaw.target = next.yaw;
        if (snap) { yaw.val = next.yaw; yaw.vel = 0; }
      }
      if (next.pitch !== undefined) {
        pitch.target = next.pitch;
        if (snap) { pitch.val = next.pitch; pitch.vel = 0; }
      }
      if (next.sliceY !== undefined) {
        sliceY.target = next.sliceY;
        if (snap) { sliceY.val = next.sliceY; sliceY.vel = 0; }
      }
      if (next.renderMode !== undefined) renderMode = next.renderMode;
      if (next.geometryId !== undefined) geometryId = next.geometryId;
      if (next.autoOrbit !== undefined) autoOrbit = next.autoOrbit;
      if (next.zoom !== undefined) {
        zoom.target = next.zoom;
        if (snap) { zoom.val = next.zoom; zoom.vel = 0; }
      }
      if (next.offsetX !== undefined) {
        offsetX.target = next.offsetX;
        if (snap) { offsetX.val = next.offsetX; offsetX.vel = 0; }
      }
      if (next.offsetY !== undefined) {
        offsetY.target = next.offsetY;
        if (snap) { offsetY.val = next.offsetY; offsetY.vel = 0; }
      }
      if (next.stageMode !== undefined) stageMode = next.stageMode;
      if (snap || !anyPending()) draw();
      syncLoop();
    },
    setPaused: (nextPaused) => {
      paused = nextPaused;
      if (paused && rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
        callbacks.onTelemetry?.(0, true);
      } else {
        syncLoop();
      }
    },
    resize: (width, height) => {
      cssW = Math.max(120, Math.floor(width));
      cssH = Math.max(90, Math.floor(height));
      draw();
    },
    destroy,
  };
}

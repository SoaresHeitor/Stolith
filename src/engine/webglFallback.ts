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
  setScrolling: (scrolling: boolean) => void;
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
uniform vec2 u_res;uniform float u_sliceY,u_yaw,u_pitch,u_zoom;uniform int u_mode,u_geom,u_stageMode;uniform vec2 u_offset;uniform vec4 u_trig;
out vec4 outColor;
const vec3 V=vec3(.0196),S=vec3(1.),C=vec3(1.,0.,0.);
float h21(vec2 p){vec2 q=fract(p*vec2(123.34,456.21));q+=dot(q,q+45.32);return fract(q.x*q.y);}
vec2 iB(vec3 ro,vec3 rd,vec3 mn,vec3 mx){vec3 inv=1./mix(rd,vec3(1e-5),lessThan(abs(rd),vec3(1e-5)));vec3 t0=(mn-ro)*inv,t1=(mx-ro)*inv,ts=min(t0,t1),tb=max(t0,t1);float tn=max(max(ts.x,ts.y),max(ts.z,0.)),tf=min(min(tb.x,tb.y),tb.z);return(tn>tf||tf<=0.)?vec2(-1.):vec2(tn,tf);}
float sB(vec3 p,vec3 b){vec3 q=abs(p)-b;return length(max(q,0.))+min(max(q.x,max(q.y,q.z)),0.);}
float sCY(vec3 p,float r,float h){vec2 d=abs(vec2(length(p.xz),p.y))-vec2(r,h);return min(max(d.x,d.y),0.)+length(max(d,0.));}
float sCZ(vec3 p,float r,float h){vec2 d=abs(vec2(length(p.xy),p.z))-vec2(r,h);return min(max(d.x,d.y),0.)+length(max(d,0.));}
float sT(vec3 p,vec2 t){return length(vec2(length(p.xz)-t.x,p.y))-t.y;}
float sO(vec3 p,float s){vec3 a=abs(p);return(a.x+a.y+a.z-s)*.57735027;}
float sdfDemiarchPalace(vec3 p,bool dt){
float f=max(sB(p-vec3(0.,-.84,0.),vec3(1.08,.09,.88)),-sB(p-vec3(0.,-.78,0.),vec3(.24,.08,.72)));
float rp=0.;if(dt)rp=.012*step(.5,fract(p.z*8.));
float w=sB(p-vec3(0.,-.82-rp,0.),vec3(.22,.02,.68));
float cz=clamp(floor(p.z*1.923077+.5),-1.,1.)*.52;vec3 cP=vec3(abs(p.x)-.86,p.y,p.z-cz);
float fl=0.;if(dt)fl=.012*step(.5,fract(atan(cP.z,cP.x)*1.90986));
float co=min(sCY(cP-vec3(0.,-.04,0.),.072-fl,.72),min(sB(cP-vec3(0.,-.72,0.),vec3(.11,.05,.11)),sB(cP-vec3(0.,.66,0.),vec3(.12,.05,.12))));
float bm=sB(vec3(abs(p.x)-.86,p.y-.76,p.z),vec3(.11,.07,.74));
float pt=max(sB(p-vec3(0.,.04,-.68),vec3(.76,.82,.08)),-sB(p-vec3(0.,-.08,-.68),vec3(.36,.56,.24)));
float mx=abs(p.x)-.44,mz=p.z-.14;vec3 mp=vec3(.955336*mx-.29552*mz,p.y-.02,.29552*mx+.955336*mz);
float mn=min(max(sB(mp,vec3(.3,.21,.032)),-sB(mp-vec3(0.,-.01,.026),vec3(.25,.15,.022))),sB(mp-vec3(0.,.16,.032),vec3(.25,.02,.01)));
return min(min(min(f,w),min(co,min(bm,pt))),min(mn,sO(p-vec3(0.,.62,-.1),.17)));}
float sdfErudiaSchwarzschild(vec3 p,bool dt){
float hz=length(p)-.34,pr=sT(p.xzy,vec2(.52,.02));
vec3 dp=vec3(p.x,.961055*p.y-.276356*p.z,.276356*p.y+.961055*p.z);
float wv=0.;if(dt)wv=.014*step(.62,fract(length(dp.xz)*7.5));
float ac=max(sCY(dp,.98+wv,.018),-sCY(dp,.5,.12));
float c1=sT(p,vec2(.76,.022)),c2=sT(vec3(p.x,.5*p.y-.866025*p.z,.866025*p.y+.5*p.z),vec2(.76,.022)),c3=sT(vec3(p.x,.5*p.y+.866025*p.z,-.866025*p.y+.5*p.z),vec2(.76,.022));
float c4=sT(vec3(.707107*(p.x-p.y),.707107*(p.x+p.y),p.z),vec2(.76,.022)),c5=sT(vec3(.707107*(p.x+p.y),.707107*(-p.x+p.y),p.z),vec2(.76,.022));
float st=max(abs(sO(p,.92))-.022,-min(sB(p,vec3(1.1,.42,.42)),min(sB(p,vec3(.42,1.1,.42)),sB(p,vec3(.42,.42,1.1)))));
return min(min(hz,pr),min(ac,min(min(min(c1,c2),min(c3,min(c4,c5))),min(st,sCY(p,.018,1.02)))));}
float sdfAgonSentinel(vec3 p,bool dt){
float sec=.8975979,a=atan(p.z,p.x),fl=a-sec*floor(a*1.114085+.5),rd=length(p.xz);
vec3 fp=vec3(cos(fl)*rd,p.y,sin(fl)*rd);
float dm=min(max(sB(fp-vec3(.82,0.,0.),vec3(.1,.78,.095)),-sB(fp-vec3(.88,.04,0.),vec3(.07,.46,.026))),sB(fp-vec3(.82,.8,0.),vec3(.13,.04,.12)));
float cY=abs(p.y)-.54,th=0.;if(dt)th=.026*step(.5,fract(a*3.34225));
float cl=max(sCY(vec3(p.x,cY,p.z),.94+th,.07),-sCY(vec3(p.x,cY,p.z),.68,.14));
float pl=sCY(p-vec3(0.,-.84,0.),.98,.07);
float eh=max(sB(p,vec3(.48,.36,.24)),-sB(p,vec3(.4,.2,.3)));
float bl=min(sB(p-vec3(0.,.19,.18),vec3(.42,.07,.06)),sB(p-vec3(0.,-.19,.18),vec3(.42,.07,.06)));
return min(min(dm,cl),min(pl,min(eh,min(bl,min(sT(p.xzy,vec2(.18,.032)),sO(p,.13))))));}
float sdfKithordGuitar(vec3 p,bool dt){
float fr=0.;if(dt)fr=.012*step(.84,fract((p.y+.18)*6.5));
float nk=sB(p-vec3(0.,.16,0.),vec3(.17,.8,.085+fr));
float hd=sB(p-vec3(0.,.96,-.02),vec3(.22,.16,.06));
float pY=clamp(floor((p.y-.96)*11.7647+.5),-1.,1.)*.085;
float pg=sCZ(vec3(abs(p.x)-.27,p.y-(.96+pY),p.z+.02),.026,.05);
float bd=max(max(min(sCZ(p-vec3(0.,-.56,-.02),.5,.14),sCZ(p-vec3(0.,-.18,-.02),.36,.13)),sB(p-vec3(0.,-.44,-.02),vec3(.62,.52,.15))),-sCZ(vec3(abs(p.x)-.42,p.y+.04,p.z),.18,.28));
vec3 hp=p-vec3(0.,-.44,0.);float cv=max(bd,-sCZ(hp-vec3(0.,0.,.09),.22,.16));
float bf=sT(vec3(hp.x,hp.z+.05,hp.y),vec2(.16,.02)),br=sB(p-vec3(0.,-.78,.14),vec3(.26,.04,.04));
vec3 sp=p-vec3(0.,.06,.135);float sI=clamp(floor(sp.x*19.23077)+.5,-2.5,2.5);
float sr=sCY(vec3(sp.x-sI*.052,sp.y,sp.z),.0085,.86);
vec3 cp=p-vec3(0.,.9,0.);float cn=0.;if(dt)cn=.015*step(.55,fract(atan(cp.y,cp.x)*1.90986));
return min(min(min(nk,hd),pg),min(cv,min(min(bf,br),min(sr,sT(cp.xzy,vec2(.36,.024+cn))))));}
vec2 mapScene(vec3 p,bool dt){
float d=u_geom==1?sdfErudiaSchwarzschild(p,dt):u_geom==2?sdfAgonSentinel(p,dt):u_geom==3?sdfKithordGuitar(p,dt):sdfDemiarchPalace(p,dt);
if(u_sliceY<.995){float dC=p.y-mix(-.98,1.15,clamp(u_sliceY,0.,1.));if(dC>d)return vec2(dC,2.);}
return vec2(d,1.);}
vec3 calcNormal(vec3 p){vec2 e=vec2(.0024,-.0024);return normalize(e.xyy*mapScene(p+e.xyy,true).x+e.yyx*mapScene(p+e.yyx,true).x+e.yxy*mapScene(p+e.yxy,true).x+e.xxx*mapScene(p+e.xxx,true).x);}
float calcAO(vec3 p,vec3 n){return clamp(1.-2.6*((.06-mapScene(p+n*.06,false).x)+(.2-mapScene(p+n*.2,false).x)*.62),0.,1.);}
float calcShadow(vec3 ro,vec3 rd){float t=.05;for(int i=0;i<6;i++){float h=mapScene(ro+rd*t,false).x;if(h<.0035)return .22;t+=clamp(h,.06,.4);if(t>2.6)break;}return 1.;}
float b4(ivec2 p){int x=p.x&3,y=p.y&3;return float((((x^y)&1)<<3)|((y&1)<<2)|((((x^y)>>1)&1)<<1)|((y>>1)&1))*.0625;}
vec3 bgAtm(vec3 ro,vec3 rd,ivec2 px){
if(u_stageMode==0)return V;
if(rd.y<-.025){float tg=(-1.04-ro.y)/rd.y;if(tg>0.&&tg<24.){vec3 gp=ro+rd*tg;float mD=max(min(u_res.x,u_res.y),1.);float fp=clamp((tg*2.415)/(mD*max(abs(rd.y),.04)),.004,.5);float hw=max(.012,fp*.55);float dx=abs(fract(gp.x*1.15+.5)-.5),dz=abs(fract(gp.z*1.15+.5)-.5);float lx=1.-smoothstep(0.,hw,dx),lz=1.-smoothstep(0.,hw,dz);float nf=1.-smoothstep(.16,.44,fp),df=clamp(1.-tg*.04545,0.,1.);if(max(lx,lz)*df*nf*.68>b4(px))return S;}}
return h21(floor(vec2(rd.x*190.+rd.z*67.,rd.y*210.-rd.z*53.)))>.9968?S:V;}
void main(){
float mD=max(min(u_res.x,u_res.y),1.);vec2 uv=(gl_FragCoord.xy-.5*u_res)/mD;uv=vec2(uv.x-u_offset.x,uv.y+u_offset.y);
vec3 ro=vec3(0.,.06,clamp(u_zoom,2.2,6.)),rd=normalize(vec3(uv,-1.95));
float cy=u_trig.x,sy=u_trig.y,cp=u_trig.z,sp=u_trig.w;
ro=vec3(ro.x,cp*ro.y-sp*ro.z,sp*ro.y+cp*ro.z);rd=vec3(rd.x,cp*rd.y-sp*rd.z,sp*rd.y+cp*rd.z);
ro=vec3(cy*ro.x-sy*ro.z,ro.y,sy*ro.x+cy*ro.z);rd=normalize(vec3(cy*rd.x-sy*rd.z,rd.y,sy*rd.x+cy*rd.z));
vec3 bMn=u_geom==1?vec3(-1.04,-1.06,-1.04):u_geom==2?vec3(-1.02,-.94,-1.02):u_geom==3?vec3(-.66,-1.1,-.42):vec3(-1.12,-.96,-.92);
vec3 bMx=u_geom==1?vec3(1.04,1.06,1.04):u_geom==2?vec3(1.02,.88,1.02):u_geom==3?vec3(.66,1.3,.42):vec3(1.12,.88,.92);
if(u_sliceY<.995)bMx.y=min(bMx.y,mix(-.98,1.15,clamp(u_sliceY,0.,1.))+.025);
vec2 bd=iB(ro,rd,bMn,bMx);float t=bd.x,mt=0.;bool hit=false;
if(bd.y>0.){float om=1.38,pr=0.,sl=0.;for(int i=0;i<26;i++){vec2 r=mapScene(ro+rd*t,false);bool sf=om>1.&&(r.x+pr)<sl;if(sf){sl-=om*sl;om=1.;}else sl=r.x*om;pr=r.x;if(!sf&&r.x<.003+t*.0008){hit=true;mt=r.y;break;}t+=sl;if(t>bd.y)break;}}
if(!hit){outColor=vec4(bgAtm(ro,rd,ivec2(gl_FragCoord.xy)),1.);return;}
vec3 p=ro+rd*t;
if(mt>1.5){if(abs(mapScene(p-vec3(0.,.015,0.),false).x)<.032){outColor=vec4(C,1.);return;}vec2 g=abs(fract(p.xz*8.)-.5);outColor=vec4(step(.45,max(g.x,g.y))>.5?S:V,1.);return;}
vec3 n=calcNormal(p),kd=vec3(.5313,.7198,.4456);float ao=calcAO(p,n),sh=calcShadow(p+n*.008,kd);
float nv=clamp(1.-abs(dot(n,-rd)),0.,1.),lm=clamp((.06+clamp(dot(n,kd),0.,1.)*sh*.84)*ao+nv*nv*nv*.34,0.,1.);
if(u_mode==1){outColor=vec4((nv>.6||1.-ao>.56)?S:V,1.);return;}
if(u_mode==2){vec2 lv=fract(gl_FragCoord.xy/6.);outColor=vec4((abs(lv.x-.5)<lm*.48&&abs(lv.y-.5)<lm*.48)?S:V,1.);return;}
outColor=vec4(lm>b4(ivec2(gl_FragCoord.xy))?S:V,1.);}`;

const SCALE_STEPS = [0.78, 0.60, 0.46, 0.34] as const;
const MAX_GL_PIXELS = 380_000;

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
  const uTrig = gl.getUniformLocation(prog, 'u_trig');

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
  let scrolling = false;
  let seeded = false;
  let stageMode: 0 | 1 = initialStageMode;
  let rafId: number | null = null;
  let sleepTimer: number | null = null;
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
    const stepSc = SCALE_STEPS[scaleIdx] ?? 0.46;
    const capSc = Math.sqrt(MAX_GL_PIXELS / Math.max(1, cssW * cssH));
    const sc = Math.min(stepSc, capSc);
    const w = Math.max(120, Math.floor(cssW * sc));
    const h = Math.max(90, Math.floor(cssH * sc));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    canvas.style.imageRendering = 'pixelated';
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
    gl.uniform4f(uTrig, Math.cos(yaw.val), Math.sin(yaw.val), Math.cos(pitch.val), Math.sin(pitch.val));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };

  const cancelLoop = (): void => {
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    if (sleepTimer !== null) {
      window.clearTimeout(sleepTimer);
      sleepTimer = null;
    }
  };

  const scheduleNext = (delayMs = 0): void => {
    if (destroyed || paused) return;
    if (delayMs > 6) {
      if (sleepTimer === null && rafId === null) {
        sleepTimer = window.setTimeout(() => {
          sleepTimer = null;
          if (!destroyed && !paused && rafId === null) rafId = requestAnimationFrame(tick);
        }, delayMs);
      }
      return;
    }
    if (sleepTimer !== null) {
      window.clearTimeout(sleepTimer);
      sleepTimer = null;
    }
    if (rafId === null) rafId = requestAnimationFrame(tick);
  };

  const destroy = (): void => {
    if (destroyed) return;
    destroyed = true;
    autoOrbit = false;
    cancelLoop();
    canvas.style.imageRendering = '';
    gl.deleteProgram(prog);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
  };

  const tick = (now: number): void => {
    rafId = null;
    if (destroyed || paused) return;

    const passiveOrbitOnly = autoOrbit && !anyPending();
    const throttled = passiveOrbitOnly || scrolling;
    if (throttled) {
      const elapsed = now - lastDrawTs;
      if (elapsed < PASSIVE_ORBIT_INTERVAL_MS - 1.5) {
        scheduleNext(Math.max(0, PASSIVE_ORBIT_INTERVAL_MS - elapsed - 4));
        return;
      }
    }

    const dtMs = Math.max(1, now - lastDrawTs);
    lastDrawTs = now;
    const dt = Math.min(throttled ? 0.1 : 0.05, dtMs / 1000);

    // Dynamic resolution scaling (monitors BOTH active AND passive/scroll budgets)
    const budgetMs = throttled ? PASSIVE_ORBIT_INTERVAL_MS + 14 : 24;
    if (dtMs > budgetMs) {
      slowFrames += dtMs >= 90 ? 3 : 1;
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

    let movingYaw = false;
    if (passiveOrbitOnly) {
      yaw.val += ORBIT_RAD_PER_SEC * dt;
      yaw.target = yaw.val;
      yaw.vel = 0;
    } else {
      if (autoOrbit) {
        const orbitStep = ORBIT_RAD_PER_SEC * dt;
        yaw.val += orbitStep;
        yaw.target += orbitStep;
      }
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

    if (callbacks.onTelemetry && now - lastTelTs > 260) {
      lastTelTs = now;
      callbacks.onTelemetry(Math.min(240, Math.max(1, Math.round(1000 / dtMs))), false);
    }
    scheduleNext((autoOrbit && !anyPending()) || scrolling ? PASSIVE_ORBIT_INTERVAL_MS - 6 : 0);
  };

  const syncLoop = (): void => {
    if (destroyed) return;
    const shouldRun = (autoOrbit || anyPending()) && !paused;
    if (shouldRun) {
      if (lastDrawTs === 0) lastDrawTs = performance.now();
      scheduleNext(0);
    } else {
      cancelLoop();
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
      if (paused) {
        cancelLoop();
        callbacks.onTelemetry?.(0, true);
      } else {
        lastDrawTs = performance.now();
        syncLoop();
      }
    },
    setScrolling: (nextScrolling) => {
      scrolling = nextScrolling;
    },
    resize: (width, height) => {
      cssW = Math.max(120, Math.floor(width));
      cssH = Math.max(90, Math.floor(height));
      draw();
    },
    destroy,
  };
}

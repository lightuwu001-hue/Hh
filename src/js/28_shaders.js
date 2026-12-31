/* ============================================================================
 * 28_shaders.js — GLSL ES 3.00 programs. Pure module (parseable in Node).
 * Every visual is computed here or by geometry: no textures are loaded.
 * ==========================================================================*/
'use strict';

const GLSL_HEAD = `#version 300 es
precision highp float;
precision highp int;
`;

const COMMON_NOISE = `
float hash21(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p,p+45.32); return fract(p.x*p.y); }
float noise2(vec2 p){
  vec2 i = floor(p), f = fract(p);
  vec2 u = f*f*(3.0-2.0*f);
  return mix(mix(hash21(i),hash21(i+vec2(1,0)),u.x),
             mix(hash21(i+vec2(0,1)),hash21(i+vec2(1,1)),u.x),u.y);
}
float fbm2(vec2 p){
  float s=0.0, a=0.5;
  for(int i=0;i<4;i++){ s+=a*noise2(p); p*=2.03; a*=0.5; }
  return s;
}
float fbm3(vec2 p){
  float s=0.0, a=0.5, n=0.0;
  for(int i=0;i<3;i++){ s+=a*noise2(p); n+=a; p*=2.07; a*=0.5; }
  return s/n;
}
`;

const FOG_UTIL = `
// Exponential-squared distance fog with a warm sun in-scattering lobe.
vec3 applyFog(vec3 col, float dist, vec3 fogCol, float density){
  float f = 1.0 - exp(-pow(dist*density, 2.0));
  return mix(col, fogCol, clamp(f,0.0,0.94));
}
// Full ACES filmic RRT + ODT fit (Stephen Hill / ACEScg colour matrices).
vec3 acesInputMat(vec3 v){
  mat3 m = mat3(0.59719,0.07600,0.02840, 0.35458,0.90834,0.13383, 0.04823,0.01566,0.83777);
  return m*v;
}
vec3 acesOutputMat(vec3 v){
  mat3 m = mat3(1.60475,-0.10208,-0.00327, -0.53108,1.10813,-0.07276, -0.07367,-0.00605,1.07602);
  return m*v;
}
vec3 rrtOdtFit(vec3 v){
  vec3 a = v*(v+0.0245786)-0.000090537;
  vec3 b = v*(0.983729*v+0.4329510)+0.238081;
  return a/b;
}
vec3 acesFilmic(vec3 x){
  x = acesInputMat(x)*0.6;
  x = rrtOdtFit(x);
  x = acesOutputMat(x);
  return clamp(x,0.0,1.0);
}
`;

const SUN_UNIFORMS = `
uniform vec3 uSunDir;
uniform vec3 uSunCol;
uniform vec3 uAmbient;
uniform vec3 uFogCol;
uniform float uFogDensity;
uniform float uTime;
uniform vec3 uCamPos;
uniform mat4 uVP;
uniform mat4 uLightVP;
uniform sampler2D uShadowMap;
`;

const SHADOW_FN = `
float shadowAt(vec3 wp, vec3 n){
  vec4 lp = uLightVP * vec4(wp,1.0);
  vec3 q = lp.xyz/lp.w*0.5+0.5;
  if(q.x<0.0||q.x>1.0||q.y<0.0||q.y>1.0||q.z>1.0) return 1.0;
  float bias = max(0.0016*(1.0-dot(n,uSunDir)), 0.0006);
  float s = 0.0;
  for(int i=0;i<4;i++){
    vec2 o = vec2(float(i%2),float(i/2))*0.0018 - 0.0009;
    float d = texture(uShadowMap, q.xy+o).r;
    s += (q.z-bias > d) ? 0.0 : 0.25;
  }
  return s;
}
`;

const SHADERS = {
  /* ---------------------------------------------------------- main ---- */
  main: {
    vert: GLSL_HEAD + `
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNormal;
layout(location=2) in vec3 aCol;
layout(location=3) in vec2 aUV;
layout(location=4) in vec4 iM0;
layout(location=5) in vec4 iM1;
layout(location=6) in vec4 iM2;
layout(location=7) in vec4 iM3;
layout(location=8) in vec3 iCol;
layout(location=9) in vec3 iParams;
uniform mat4 uVP;
uniform mat4 uLightVP;
uniform float uTime;
out vec3 vWorld;
out vec3 vNormal;
out vec3 vCol;
out vec2 vUV;
out vec3 vParams;
out vec4 vLight;
void main(){
  mat4 M = mat4(iM0,iM1,iM2,iM3);
  vec4 wp = M*vec4(aPos,1.0);
  mat3 nm = mat3(M);
  vNormal = normalize(nm*aNormal);
  vWorld = wp.xyz;
  vCol = aCol*iCol;
  vUV = aUV;
  vParams = iParams;
  vLight = uLightVP*wp;
  gl_Position = uVP*wp;
}`,
    frag: GLSL_HEAD + COMMON_NOISE + FOG_UTIL + SUN_UNIFORMS + SHADOW_FN + `
in vec3 vWorld;
in vec3 vNormal;
in vec3 vCol;
in vec2 vUV;
in vec3 vParams;
in vec4 vLight;
uniform float uNearFade;
uniform float uDetail;
uniform float uSSS;
uniform sampler2D uBarkTex;
uniform sampler2D uStoneTex;
uniform sampler2D uPBRTex;   // RGB = tangent normal, A = roughness (PBR atlas)
out vec4 outColor;
// Fractal relief: the derivative of 3-octave FBM bends the normal, so ground
// and rock never read as smooth plastic.
vec3 fractalBump(vec3 n, vec3 wp, float amount){
  vec2 p = wp.xz*0.62 + vec2(wp.y*0.21, wp.y*0.17);
  float e = 0.055;
  float hx = fbm3(p+vec2(e,0.0))-fbm3(p-vec2(e,0.0));
  float hz = fbm3(p+vec2(0.0,e))-fbm3(p-vec2(0.0,e));
  return normalize(n + vec3(-hx, 0.0, -hz)*amount);
}
vec3 triplanar(sampler2D t, vec3 wp, vec3 n, float sc){
  vec3 w = pow(abs(n), vec3(4.0)); w /= max(w.x+w.y+w.z, 0.001);
  return texture(t, wp.zy*sc).rgb*w.x + texture(t, wp.xz*sc).rgb*w.y + texture(t, wp.xy*sc).rgb*w.z;
}
vec4 triplanarPBR(sampler2D t, vec3 wp, vec3 n, float sc){
  vec3 w = pow(abs(n), vec3(4.0)); w /= max(w.x+w.y+w.z, 0.001);
  return texture(t, wp.zy*sc)*w.x + texture(t, wp.xz*sc)*w.y + texture(t, wp.xy*sc)*w.z;
}
// GGX-ish specular using the packed normal + roughness maps (PBR textures).
float pbrSpec(vec3 n, vec4 pbr, vec3 wp){
  vec3 V = normalize(uCamPos-wp);
  vec3 nn = normalize(n + (pbr.rgb*2.0-1.0)*0.42);
  vec3 H = normalize(uSunDir+V);
  float rough = clamp(0.18 + pbr.a*0.72, 0.18, 0.95);
  return pow(max(dot(nn,H),0.0), mix(90.0, 7.0, rough)) * (1.0-rough) * 0.95;
}
void main(){
  vec3 n = normalize(vNormal);
  n = fractalBump(n, vWorld, uDetail*(0.55+0.65*(1.0-n.y)));
  float mat = vParams.z;
  float vert = 1.0 - abs(n.y);
  float ndl = max(dot(n,uSunDir),0.0);
  float sh = shadowAt(vWorld,n);
  vec3 lit = vCol*(uAmbient + uSunCol*ndl*sh);
  // Code-grown PBR detail maps (MapSynth preset pine_bark + FBM stone ground).
  if(mat > 0.5 && mat < 1.5){
    vec2 buv = vec2(atan(n.z,n.x)*0.15915 + vWorld.x*0.013, vWorld.y*0.46);
    vec3 bark = pow(texture(uBarkTex, buv).rgb, vec3(1.7));
    lit *= mix(1.0, 0.52 + 1.30*bark, vert*0.88);
    lit += uSunCol*pbrSpec(n, texture(uPBRTex, buv), vWorld)*sh;
  } else if(mat > 1.5 && mat < 2.5){
    vec3 stone = triplanar(uStoneTex, vWorld, n, 0.11);
    lit *= 0.62 + 1.05*stone;
    lit += uSunCol*pbrSpec(n, triplanarPBR(uPBRTex, vWorld, n, 0.16), vWorld)*sh*0.8;
  }
  // Subsurface scattering: light through leaves, petals and character hair.
  float sss = 0.0;
  if(mat > 0.5 && mat < 1.5) sss = (1.0-vert)*0.62;      // tree canopy
  if(mat > 2.5 && mat < 3.5) sss = 1.0;                  // grass / petals
  if(mat > 3.5 && mat < 4.5) sss = 0.72;                 // hair / fur
  if(uSSS > 0.5 && sss > 0.0){
    vec3 V = normalize(uCamPos-vWorld);
    float wrap = clamp((dot(n,uSunDir)+0.55)/1.55, 0.0, 1.0);
    float back = pow(max(dot(V,-uSunDir),0.0), 2.6);
    vec3 trans = uSunCol*(wrap*0.42 + back*0.80)*(0.35+0.65*sh);
    lit = mix(lit, vCol*(uAmbient + trans) + lit*0.38, sss*0.72);
    lit += vCol*vec3(0.34,0.55,0.22)*back*sss*0.16;
  }
  // Hemisphere bounce + rim light for an ink-wash silhouette.
  lit += vCol*vec3(0.05,0.07,0.09)*max(-n.y,0.0);
  vec3 V = normalize(uCamPos-vWorld);
  float rim = pow(1.0-max(dot(n,V),0.0),3.0);
  lit += uSunCol*rim*0.09;
  // Procedural material grain (no textures).
  float grain = noise2(vWorld.xz*3.7 + vWorld.y*1.3)*0.06 - 0.03;
  lit *= 1.0+grain;
  // Emissive: lanterns, qi glows, petals.
  lit += vCol*vParams.x*1.9;   // emissive surfaces burn into the bloom pass
  float dist = length(uCamPos-vWorld);
  lit = applyFog(lit,dist,uFogCol,uFogDensity);
  float fade = clamp((dist-uNearFade)*0.35,0.0,1.0);
  outColor = vec4(lit, vParams.y*fade);
}`,
    uniforms: ['uVP','uLightVP','uTime','uSunDir','uSunCol','uAmbient','uFogCol','uFogDensity','uCamPos','uShadowMap','uNearFade','uDetail','uSSS','uBarkTex','uStoneTex','uPBRTex'],
  },

  /* ------------------------------------------------------- terrain ---- */
  terrain: {
    vert: GLSL_HEAD + `
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNormal;
layout(location=2) in vec3 aCol;
layout(location=3) in vec2 aUV;
uniform mat4 uVP;
out vec3 vWorld;
out vec3 vNormal;
out vec3 vCol;
out vec2 vUV;
void main(){
  vWorld = aPos; vNormal = aNormal; vCol = aCol; vUV = aUV;
  gl_Position = uVP*vec4(aPos,1.0);
}`,
    frag: GLSL_HEAD + COMMON_NOISE + FOG_UTIL + SUN_UNIFORMS + SHADOW_FN + `
in vec3 vWorld;
in vec3 vNormal;
in vec3 vCol;
in vec2 vUV;
uniform float uDetail;
uniform sampler2D uStoneTex;
uniform sampler2D uPBRTex;
out vec4 outColor;
vec3 triStone(){
  vec3 w = pow(abs(normalize(vNormal)), vec3(4.0)); w /= max(w.x+w.y+w.z,0.001);
  return texture(uStoneTex, vWorld.zy*0.10).rgb*w.x
       + texture(uStoneTex, vWorld.xz*0.10).rgb*w.y
       + texture(uStoneTex, vWorld.xy*0.10).rgb*w.z;
}
void main(){
  vec3 n = normalize(vNormal);
  vec2 tp = vWorld.xz*0.62;
  float e = 0.055;
  float hx = fbm3(tp+vec2(e,0.0))-fbm3(tp-vec2(e,0.0));
  float hz = fbm3(tp+vec2(0.0,e))-fbm3(tp-vec2(0.0,e));
  n = normalize(n + vec3(-hx,0.0,-hz)*uDetail*1.15);
  float ndl = max(dot(n,uSunDir),0.0);
  float sh = shadowAt(vWorld,n);
  // Fine-scale ink texture, stronger on slopes.
  float fine = fbm2(vWorld.xz*0.55)*0.16 + noise2(vWorld.xz*2.6)*0.07;
  float slope = 1.0-n.y;
  vec3 detail = triStone();
  vec3 base = vCol*(0.90+fine)*(1.0+slope*0.18)*(0.72+0.62*detail);
  float speck = step(0.982, hash21(floor(vWorld.xz*7.0)))*0.10;
  base += speck*vec3(0.9,0.85,0.7);
  vec3 lit = base*(uAmbient + uSunCol*ndl*sh);
  vec3 V = normalize(uCamPos-vWorld);
  lit += uSunCol*pow(1.0-max(dot(n,V),0.0),4.0)*0.045;
  // PBR normal + roughness atlas drives a sun glint on the ground.
  vec4 pbrG = texture(uPBRTex, vWorld.xz*0.055);
  vec3 nG = normalize(n + (pbrG.rgb*2.0-1.0)*0.30);
  vec3 H = normalize(uSunDir+V);
  float roughG = clamp(0.30 + pbrG.a*0.65, 0.25, 0.95);
  lit += uSunCol*pow(max(dot(nG,H),0.0), mix(60.0,6.0,roughG))*(1.0-roughG)*0.48*sh;
  float dist = length(uCamPos-vWorld);
  lit = applyFog(lit,dist,uFogCol,uFogDensity*1.06);
  // Distance haze toward blue-grey, like washed ink.
  lit = mix(lit, uFogCol, clamp(dist/900.0,0.0,0.72));
  outColor = vec4(lit,1.0);
}`,
    uniforms: ['uVP','uTime','uSunDir','uSunCol','uAmbient','uFogCol','uFogDensity','uCamPos','uLightVP','uShadowMap','uDetail','uStoneTex','uPBRTex'],
  },

  /* --------------------------------------------------------- water ---- */
  water: {
    vert: GLSL_HEAD + `
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNormal;
layout(location=2) in vec3 aCol;
layout(location=3) in vec2 aUV;
uniform mat4 uVP;
uniform float uTime;
uniform float uWaveAmp;
out vec3 vWorld;
out vec2 vUV;
out vec3 vCol;
out vec3 vWaveN;
out float vCrest;
// Four directional Gerstner-ish waves; analytic derivatives give the normal.
void main(){
  vec3 p = aPos;
  vec2 q = p.xz;
  float t = uTime;
  float h = 0.0;
  vec2 d = vec2(0.0);
  float amp[4]; float freq[4]; float spd[4];
  amp[0]=0.26; amp[1]=0.15; amp[2]=0.085; amp[3]=0.045;
  freq[0]=0.115; freq[1]=0.235; freq[2]=0.51; freq[3]=1.07;
  spd[0]=1.05; spd[1]=1.55; spd[2]=2.4; spd[3]=3.3;
  vec2 dir[4];
  dir[0]=normalize(vec2(0.86,0.51)); dir[1]=normalize(vec2(-0.36,0.93));
  dir[2]=normalize(vec2(0.62,-0.78)); dir[3]=normalize(vec2(-0.91,-0.41));
  for(int i=0;i<4;i++){
    float ph = dot(dir[i],q)*freq[i] + t*spd[i];
    float a = amp[i]*uWaveAmp;
    h += sin(ph)*a;
    d += dir[i]*cos(ph)*a*freq[i];
    p.xz += dir[i]*cos(ph)*a*0.32;
  }
  p.y += h;
  vWaveN = normalize(vec3(-d.x,1.0,-d.y));
  vCrest = clamp(h*1.15+0.5,0.0,1.0);
  vWorld = p; vUV = aUV; vCol = aCol;
  gl_Position = uVP*vec4(p,1.0);
}`,
    frag: GLSL_HEAD + COMMON_NOISE + FOG_UTIL + SUN_UNIFORMS + `
in vec3 vWorld;
in vec2 vUV;
in vec3 vCol;
in vec3 vWaveN;
in float vCrest;
uniform sampler2D uSceneTex;   // opaque scene copied before the water pass
uniform sampler2D uReflectTex; // planar mirror pass (geometry reflected about y=WATER_LEVEL)
uniform vec2 uResolution;
uniform float uWaveAmp;
out vec4 outColor;
void main(){
  vec2 uv = gl_FragCoord.xy/uResolution;
  vec3 n = normalize(vWaveN);
  // Fine capillary ripples on top of the Gerstner normal (FBM derivatives).
  vec2 rp = vWorld.xz*0.42 + vec2(uTime*0.24,-uTime*0.17);
  float e = 0.06;
  float rx = fbm3(rp+vec2(e,0.0))-fbm3(rp-vec2(e,0.0));
  float rz = fbm3(rp+vec2(0.0,e))-fbm3(rp-vec2(0.0,e));
  n = normalize(n + vec3(-rx*1.7,0.0,-rz*1.7));
  vec3 V = normalize(uCamPos-vWorld);
  float fres = pow(1.0-max(dot(n,V),0.0), 3.4);
  fres = clamp(0.035 + 0.965*fres, 0.0, 1.0);
  // --- Refraction: bend the screen-space lookup with the wave normal. -----
  vec2 off = n.xz*0.026*(0.6+0.4*uWaveAmp);
  vec3 refr = texture(uSceneTex, clamp(uv+off,0.001,0.999)).rgb;
  vec2 tuv = clamp(uv+off*1.6,0.001,0.999);
  float caust = pow(max(0.0, fbm2(vWorld.xz*0.28+uTime*0.09)), 2.2);
  vec3 deep = vCol*1.55 + vec3(0.02,0.07,0.08);
  vec3 waterBody = mix(refr*0.72 + deep*0.55, deep, 0.34);
  waterBody += uSunCol*caust*0.13*max(uSunDir.y,0.0);
  // --- Reflection: mirrored screen copy + procedural sky. ----------------
  vec2 ruv = vec2(uv.x + n.x*0.055, 1.0-uv.y + n.z*0.045);
  vec3 sceneRefl = texture(uSceneTex, clamp(ruv,0.001,0.999)).rgb;
  vec3 skyRefl = mix(uFogCol, uSunCol*0.9+vec3(0.16,0.20,0.24), 0.45);
  // True planar reflection: mirrored scene rendered from the reflected camera.
  vec2 puv = clamp(uv + n.xz*0.038, 0.001, 0.999);
  vec3 planar = texture(uReflectTex, puv).rgb;
  vec3 refl = mix(mix(sceneRefl, skyRefl, 0.58), mix(planar, skyRefl, 0.12), 0.90);
  vec3 H = normalize(uSunDir+V);
  float spec = pow(max(dot(n,H),0.0), 210.0)*1.7;
  float glint = pow(max(dot(reflect(-uSunDir,n),V),0.0), 64.0)*0.7;
  vec3 col = mix(waterBody, refl, fres*0.86);
  col += uSunCol*(spec+glint)*max(uSunDir.y,0.0);
  // Foam at crests and near the shore (where the copied scene is dark).
  float foam = smoothstep(0.82,0.99,vCrest)*0.12 + step(0.86,caust)*0.05;
  col += vec3(0.82,0.88,0.86)*foam;
  float dist = length(uCamPos-vWorld);
  col = applyFog(col,dist,uFogCol,uFogDensity*0.85);
  outColor = vec4(col, 0.93);
}`,
    uniforms: ['uVP','uTime','uSunDir','uSunCol','uAmbient','uFogCol','uFogDensity','uCamPos','uLightVP','uShadowMap','uSceneTex','uReflectTex','uResolution','uWaveAmp'],
  },

  /* ----------------------------------------------------------- sky ---- */
  sky: {
    vert: GLSL_HEAD + `
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNormal;
layout(location=2) in vec3 aCol;
layout(location=3) in vec2 aUV;
uniform mat4 uVP;
uniform vec3 uCamPos;
out vec3 vDir;
out vec2 vUV;
void main(){
  vec3 p = aPos*1400.0 + vec3(uCamPos.x,0.0,uCamPos.z);
  vDir = normalize(aPos); vUV = aUV;
  gl_Position = uVP*vec4(p,1.0);
}`,
    frag: GLSL_HEAD + COMMON_NOISE + SUN_UNIFORMS + `
in vec3 vDir;
in vec2 vUV;
uniform vec3 uSkyTop;
uniform vec3 uSkyHorizon;
uniform float uCloud;
out vec4 outColor;
void main(){
  vec3 d = normalize(vDir);
  float h = clamp(d.y,0.0,1.0);
  vec3 col = mix(uSkyHorizon,uSkyTop,pow(h,0.62));
  float sun = max(dot(d,normalize(uSunDir)),0.0);
  // ดวงอาทิตย์: ขอบ smoothstep ทนต่อ dome ที่มีsegment หยาบ + ฮาโล 3 ชั้น
  float disc = smoothstep(0.99935, 0.99980, sun);
  col += uSunCol*disc*5.0*clamp(uSunDir.y*2.2,0.0,1.0);
  col += uSunCol*pow(sun, 420.0)*0.95;
  col += uSunCol*pow(sun, 34.0)*0.26;
  col += uSunCol*pow(sun, 5.0)*0.075;
  // Layered procedural clouds (ink smears).
  vec2 cp = d.xz/(max(d.y,0.07)+0.28)*1.15;
  float c = fbm2(cp*0.55+vec2(uTime*0.004,0.0));
  c = smoothstep(0.50,0.78,c)*smoothstep(0.02,0.24,d.y);
  col = mix(col, mix(uFogCol,vec3(1.0),0.62+uSunCol.r*0.2), c*uCloud*0.46);
  // Stars at night.
  float night = clamp(1.0-uSunCol.r*1.2,0.0,1.0);
  float star = step(0.9988, hash21(floor(d.xz*760.0+d.y*330.0)))*smoothstep(0.05,0.5,d.y);
  col += vec3(0.8,0.86,1.0)*star*night*0.55;
  outColor = vec4(col,1.0);
}`,
    uniforms: ['uVP','uCamPos','uTime','uSunDir','uSunCol','uAmbient','uFogCol','uFogDensity','uLightVP','uShadowMap','uSkyTop','uSkyHorizon','uCloud'],
  },

  /* ----------------------------------------------------------- far ---- */
  far: {
    vert: GLSL_HEAD + `
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNormal;
layout(location=2) in vec3 aCol;
layout(location=3) in vec2 aUV;
uniform mat4 uVP;
out vec3 vCol;
out vec3 vWorld;
void main(){ vCol=aCol; vWorld=aPos; gl_Position=uVP*vec4(aPos,1.0); }`,
    frag: GLSL_HEAD + SUN_UNIFORMS + `
in vec3 vCol;
in vec3 vWorld;
out vec4 outColor;
void main(){
  float h = clamp(vWorld.y/150.0,0.0,1.0);
  vec3 col = mix(vCol*0.82,uFogCol,0.62-h*0.18);
  col += uSunCol*h*0.035;
  outColor = vec4(col,1.0);
}`,
    uniforms: ['uVP','uTime','uSunDir','uSunCol','uAmbient','uFogCol','uFogDensity','uCamPos','uLightVP','uShadowMap'],
  },

  /* ----------------------------------------------------- particles ---- */
  part: {
    vert: GLSL_HEAD + `
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNormal;
layout(location=2) in vec3 aCol;
layout(location=3) in vec2 aUV;
layout(location=4) in vec3 iPos;
layout(location=5) in float iSize;
layout(location=6) in float iRot;
layout(location=7) in float iAlpha;
layout(location=8) in float iMode;
layout(location=9) in vec3 iCol;
uniform mat4 uVP;
uniform vec3 uCamRight;
uniform vec3 uCamUp;
uniform float uTime;
out vec2 vUV;
out vec3 vCol;
out float vAlpha;
out float vMode;
void main(){
  float c=cos(iRot), s=sin(iRot);
  vec2 p = vec2(aPos.x*c-aPos.y*s, aPos.x*s+aPos.y*c)*iSize;
  vec3 wp = iPos + uCamRight*p.x + uCamUp*p.y;
  vUV = aUV; vCol = iCol; vAlpha = iAlpha; vMode = iMode;
  gl_Position = uVP*vec4(wp,1.0);
}`,
    frag: GLSL_HEAD + `
in vec2 vUV;
in vec3 vCol;
in float vAlpha;
in float vMode;
out vec4 outColor;
void main(){
  vec2 p = vUV*2.0-1.0;
  float r = dot(p,p);
  float mask;
  // 0 = soft disc, 1 = streak, 2 = petal/leaf, 3 = hard square spark
  if(vMode < 0.5) mask = smoothstep(1.0,0.05,r);
  else if(vMode < 1.5) mask = smoothstep(1.0,0.15,abs(p.x)*3.0+abs(p.y)*0.55);
  else if(vMode < 2.5) mask = smoothstep(1.0,0.35, (p.x*p.x*0.75+p.y*p.y*1.5));
  else mask = step(max(abs(p.x),abs(p.y)),0.75)*smoothstep(1.0,0.1,r);
  if(mask<=0.001) discard;
  float glow = vMode>2.5 ? 1.0 : 0.72;
  outColor = vec4(vCol*(1.10+glow*0.95), mask*vAlpha);  // emissive particles feed bloom
}`,
    uniforms: ['uVP','uCamRight','uCamUp','uTime'],
  },

  /* -------------------------------------------------------- shadow ---- */
  shadow: {
    vert: GLSL_HEAD + `
layout(location=0) in vec3 aPos;
layout(location=4) in vec4 iM0;
layout(location=5) in vec4 iM1;
layout(location=6) in vec4 iM2;
layout(location=7) in vec4 iM3;
uniform mat4 uLightVP;
void main(){
  mat4 M=mat4(iM0,iM1,iM2,iM3);
  gl_Position = uLightVP*M*vec4(aPos,1.0);
}`,
    frag: GLSL_HEAD + `
out vec4 outColor;
void main(){ outColor = vec4(1.0); }`,
    uniforms: ['uLightVP'],
  },

  /* ---------------------------------------------------------- blur ---- */
  blur: {
    vert: GLSL_HEAD + `
layout(location=0) in vec3 aPos;
layout(location=3) in vec2 aUV;
out vec2 vUV;
void main(){ vUV=aUV; gl_Position=vec4(aPos.xy,0.0,1.0); }`,
    frag: GLSL_HEAD + `
in vec2 vUV;
uniform sampler2D uTex;
uniform vec2 uDir;
uniform float uThreshold;
out vec4 outColor;
void main(){
  vec3 sum = vec3(0.0);
  float w[5];
  w[0]=0.227027; w[1]=0.194594; w[2]=0.121621; w[3]=0.054054; w[4]=0.016216;
  for(int i=1;i<5;i++){
    vec2 o = uDir*float(i)*1.35;
    vec3 a = texture(uTex,vUV+o).rgb;
    vec3 b = texture(uTex,vUV-o).rgb;
    if(uThreshold>0.0){ a=max(a-vec3(uThreshold),0.0); b=max(b-vec3(uThreshold),0.0); }
    sum += (a+b)*w[i];
  }
  vec3 c = texture(uTex,vUV).rgb;
  if(uThreshold>0.0) c=max(c-vec3(uThreshold),0.0);
  sum += c*w[0];
  outColor = vec4(sum,1.0);
}`,
    uniforms: ['uTex','uDir','uThreshold'],
  },

  /* ----------------------------------------------------- composite ---- */
  composite: {
    vert: GLSL_HEAD + `
layout(location=0) in vec3 aPos;
layout(location=3) in vec2 aUV;
out vec2 vUV;
void main(){ vUV=aUV; gl_Position=vec4(aPos.xy,0.0,1.0); }`,
    frag: GLSL_HEAD + COMMON_NOISE + FOG_UTIL + `
in vec2 vUV;
uniform sampler2D uScene;
uniform sampler2D uBloom;
uniform float uExposure;
uniform float uBloomAmt;
uniform float uVignette;
uniform float uTime;
uniform vec3 uTint;
out vec4 outColor;
vec3 acesTone(vec3 x){ return acesFilmic(x); }
void main(){
  vec3 c = texture(uScene,vUV).rgb + texture(uBloom,vUV).rgb*uBloomAmt;
  c *= uExposure;
  c = acesTone(c);
  // ACES ให้ค่า linear display-referred: ต้องผ่าน sRGB OETF ก่อนส่งจอ
  // (เดิมไม่มีขั้นตอนนี้ → สีที่แต่งไว้ถูกบีบให้มืด/เทาทั้งเกม)
  c = pow(max(c,vec3(0.0)), vec3(1.0/2.2));
  c *= uTint;
  // เพิ่มความอิ่มตัวเล็กน้อยให้แสงแดดกลางวัน ไม่ใช่ภาพหมึกซีด
  float lum = dot(c,vec3(0.299,0.587,0.114));
  c = mix(vec3(lum),c,1.06);
  c = pow(c, vec3(0.98,1.0,1.02));
  vec2 q = vUV-0.5;
  float vig = 1.0-dot(q,q)*uVignette;
  c *= clamp(vig,0.0,1.0);
  float grain = (hash21(vUV*vec2(1024.0,768.0)+fract(uTime)*13.0)-0.5)*0.016;
  c += grain;
  outColor = vec4(clamp(c,0.0,1.0),1.0);
}`,
    uniforms: ['uScene','uBloom','uExposure','uBloomAmt','uVignette','uTime','uTint'],
  },
};

const SHADER_ORDER = ['main','terrain','water','sky','far','part','shadow','blur','composite'];

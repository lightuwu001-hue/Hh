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
`;

const FOG_UTIL = `
vec3 applyFog(vec3 col, float dist, vec3 fogCol, float density){
  float f = 1.0 - exp(-pow(dist*density, 2.0));
  return mix(col, fogCol, clamp(f,0.0,0.94));
}
vec3 aces(vec3 x){
  const float a=2.51,b=0.03,c=2.43,d=0.59,e=0.14;
  return clamp((x*(a*x+b))/(x*(c*x+d)+e),0.0,1.0);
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
out vec4 outColor;
void main(){
  vec3 n = normalize(vNormal);
  float ndl = max(dot(n,uSunDir),0.0);
  float sh = shadowAt(vWorld,n);
  vec3 lit = vCol*(uAmbient + uSunCol*ndl*sh);
  // Hemisphere bounce + rim light for an ink-wash silhouette.
  lit += vCol*vec3(0.05,0.07,0.09)*max(-n.y,0.0);
  vec3 V = normalize(uCamPos-vWorld);
  float rim = pow(1.0-max(dot(n,V),0.0),3.0);
  lit += uSunCol*rim*0.09;
  // Procedural material grain (no textures).
  float grain = noise2(vWorld.xz*3.7 + vWorld.y*1.3)*0.06 - 0.03;
  lit *= 1.0+grain;
  // Emissive: lanterns, qi glows, petals.
  lit += vCol*vParams.x;
  float dist = length(uCamPos-vWorld);
  lit = applyFog(lit,dist,uFogCol,uFogDensity);
  float fade = clamp((dist-uNearFade)*0.35,0.0,1.0);
  outColor = vec4(lit, vParams.y*fade);
}`,
    uniforms: ['uVP','uLightVP','uTime','uSunDir','uSunCol','uAmbient','uFogCol','uFogDensity','uCamPos','uShadowMap','uNearFade'],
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
out vec4 outColor;
void main(){
  vec3 n = normalize(vNormal);
  float ndl = max(dot(n,uSunDir),0.0);
  float sh = shadowAt(vWorld,n);
  // Fine-scale ink texture, stronger on slopes.
  float fine = fbm2(vWorld.xz*0.55)*0.16 + noise2(vWorld.xz*2.6)*0.07;
  float slope = 1.0-n.y;
  vec3 base = vCol*(0.90+fine)*(1.0+slope*0.18);
  float speck = step(0.982, hash21(floor(vWorld.xz*7.0)))*0.10;
  base += speck*vec3(0.9,0.85,0.7);
  vec3 lit = base*(uAmbient + uSunCol*ndl*sh);
  vec3 V = normalize(uCamPos-vWorld);
  lit += uSunCol*pow(1.0-max(dot(n,V),0.0),4.0)*0.045;
  float dist = length(uCamPos-vWorld);
  lit = applyFog(lit,dist,uFogCol,uFogDensity*1.06);
  // Distance haze toward blue-grey, like washed ink.
  lit = mix(lit, uFogCol, clamp(dist/900.0,0.0,0.72));
  outColor = vec4(lit,1.0);
}`,
    uniforms: ['uVP','uTime','uSunDir','uSunCol','uAmbient','uFogCol','uFogDensity','uCamPos','uLightVP','uShadowMap'],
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
out vec3 vWorld;
out vec2 vUV;
out vec3 vCol;
void main(){
  vec3 p = aPos;
  p.y += sin(p.x*0.19+uTime*1.6)*0.075 + sin(p.z*0.27-uTime*1.1)*0.06;
  vWorld = p; vUV = aUV; vCol = aCol;
  gl_Position = uVP*vec4(p,1.0);
}`,
    frag: GLSL_HEAD + COMMON_NOISE + FOG_UTIL + SUN_UNIFORMS + `
in vec3 vWorld;
in vec2 vUV;
in vec3 vCol;
out vec4 outColor;
void main(){
  vec2 q = vWorld.xz;
  float w1 = sin(q.x*0.55+uTime*1.7+sin(q.y*0.31))*0.5+0.5;
  float w2 = sin(q.y*0.72-uTime*1.3+sin(q.x*0.23))*0.5+0.5;
  float rip = fbm2(q*0.16+vec2(uTime*0.09,-uTime*0.06));
  vec3 V = normalize(uCamPos-vWorld);
  vec3 n = normalize(vec3((w1-0.5)*0.20, 1.0, (w2-0.5)*0.20));
  float fres = pow(1.0-max(dot(n,V),0.0),2.6);
  vec3 skyRef = mix(uFogCol, uSunCol*0.9+vec3(0.16,0.20,0.24), fres);
  vec3 col = mix(vCol*1.4, skyRef, clamp(fres*0.85+0.10,0.0,0.85));
  col += uSunCol*pow(max(dot(reflect(-uSunDir,n),V),0.0),48.0)*0.65;
  col += vec3(0.10,0.16,0.17)*rip*0.55;
  float foam = smoothstep(0.80,0.98,rip)*0.16;
  col += foam;
  float dist = length(uCamPos-vWorld);
  col = applyFog(col,dist,uFogCol,uFogDensity*0.8);
  outColor = vec4(col, 0.86);
}`,
    uniforms: ['uVP','uTime','uSunDir','uSunCol','uAmbient','uFogCol','uFogDensity','uCamPos','uLightVP','uShadowMap'],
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
  col += uSunCol*pow(sun,900.0)*1.9;
  col += uSunCol*pow(sun,26.0)*0.24;
  col += uSunCol*pow(sun,4.0)*0.055;
  // Layered procedural clouds (ink smears).
  vec2 cp = d.xz/(max(d.y,0.07)+0.28)*1.15;
  float c = fbm2(cp*0.55+vec2(uTime*0.004,0.0));
  c = smoothstep(0.50,0.78,c)*smoothstep(0.02,0.24,d.y);
  col = mix(col, mix(uFogCol,vec3(1.0),0.55+uSunCol.r*0.2), c*uCloud*0.62);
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
  outColor = vec4(vCol*(0.85+glow*0.5), mask*vAlpha);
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
    frag: GLSL_HEAD + COMMON_NOISE + `
in vec2 vUV;
uniform sampler2D uScene;
uniform sampler2D uBloom;
uniform float uExposure;
uniform float uBloomAmt;
uniform float uVignette;
uniform float uTime;
uniform vec3 uTint;
out vec4 outColor;
vec3 acesTone(vec3 x){
  const float a=2.51,b=0.03,c=2.43,d=0.59,e=0.14;
  return clamp((x*(a*x+b))/(x*(c*x+d)+e),0.0,1.0);
}
void main(){
  vec3 c = texture(uScene,vUV).rgb + texture(uBloom,vUV).rgb*uBloomAmt;
  c *= uExposure;
  c = acesTone(c);
  c *= uTint;
  // Subtle ink-paper grading + desaturated shadows.
  float lum = dot(c,vec3(0.299,0.587,0.114));
  c = mix(vec3(lum),c,0.88);
  c = pow(c, vec3(0.96,0.985,1.02));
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

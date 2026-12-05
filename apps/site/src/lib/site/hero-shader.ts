/**
 * The hero ground's fragment shader (ADR 0044). It is markup data, not program JavaScript: the
 * component renders it into an inert `<template>`, the script reads it once, and the GPU compiles it.
 * That keeps the page's script budget for the code that runs. The maths is written out in the ADR,
 * including the portrait framing its 2026-12-03 amendment adds: on a phone the sweep is anchored to
 * the top viewport band, so a tall hero shows the ember in the first screen. The portrait branch is
 * gated on the canvas's width as well as its aspect (`r.x < 640`), so a tablet or a laptop whose
 * stage is taller than it is wide keeps the landscape sweep, and it fades back to that sweep below
 * the band, so a tall hero never shows a stretched band. The click swirl is applied once, in the
 * isotropic stage space both branches share, so a click swirls where it landed.
 */
export const HERO_FRAGMENT = `precision mediump float;uniform vec2 r;uniform float t;uniform vec2 c;uniform float k;uniform float f;
vec3 ramp(float x){vec3 m=mix(vec3(.039),vec3(.11,.051,.027),smoothstep(0.,1.,x*4.));m=mix(m,vec3(.486,.176,.071),smoothstep(1.,2.,x*4.));m=mix(m,vec3(.918,.345,.047),smoothstep(2.,3.,x*4.));m=mix(m,vec3(.992,.729,.455),smoothstep(3.,4.,x*4.));return m;}
void main(){vec2 p=gl_FragCoord.xy/r;float a=r.x/r.y;
float pm=(1.-smoothstep(.75,1.,a))*(1.-smoothstep(560.,640.,r.x));
vec2 q=vec2(p.x*a,p.y);vec2 d=q-vec2(c.x*a,c.y);float s=max(0.,1.-k/2.4);float g=2.6*s*s*exp(-dot(d,d)*7.);float co=cos(g);float si=sin(g);d=mat2(co,si,-si,co)*d;q=vec2(c.x*a,c.y)+d;vec2 ps=vec2(q.x/a,q.y);
q+=.256*vec2(sin(q.y*1.7+t*.21),cos(q.x*1.3-t*.17));q+=.049*sin(q.yx*3.1+t*.29);vec2 u=vec2(sin(.96),cos(.96));float e=a*abs(u.x)+abs(u.y);float x=clamp(dot(q-vec2(.5*a,.5),u)/e+.5,0.,1.);
float h=min(r.y,r.x*1.6);float vy=1.-(1.-ps.y)*r.y/h;float pme=pm*smoothstep(-.4,.15,vy);float ae=mix(a,max(a,1.15),pme);
vec2 qp=vec2(ps.x*ae,vy);qp+=.256*vec2(sin(qp.y*1.7+t*.21),cos(qp.x*1.3-t*.17));qp+=.049*sin(qp.yx*3.1+t*.29);
float dg=clamp(((qp.x-.5*ae)*.78-(qp.y-.48)*.42)/(ae*.78+.42)+.54,0.,1.);float eg=length(vec2(p.x-.5,(vy-.5)*1.05))*.55;float xp=pow(clamp(dg*.78+eg*.48,0.,1.),1.18);
vec3 m=ramp(mix(pow(x,1.35),xp,pme));float n=fract(sin(dot(floor(gl_FragCoord.xy/1.2)+f*7.13,vec2(12.9898,78.233)))*43758.5453)-.5;gl_FragColor=vec4(m+n*.08,1.);}`

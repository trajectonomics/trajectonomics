/**
 * The hero ground's fragment shader (ADR 0044). It is markup data, not program JavaScript: the
 * component renders it into an inert `<template>`, the script reads it once, and the GPU compiles it.
 * That keeps the page's script budget for the code that runs. The maths is written out in the ADR.
 */
export const HERO_FRAGMENT = `precision mediump float;uniform vec2 r;uniform float t;uniform vec2 c;uniform float k;uniform float f;
vec3 ramp(float x){vec3 m=mix(vec3(.039),vec3(.11,.051,.027),smoothstep(0.,1.,x*4.));m=mix(m,vec3(.486,.176,.071),smoothstep(1.,2.,x*4.));m=mix(m,vec3(.918,.345,.047),smoothstep(2.,3.,x*4.));m=mix(m,vec3(.992,.729,.455),smoothstep(3.,4.,x*4.));return m;}
void main(){vec2 p=gl_FragCoord.xy/r;float a=r.x/r.y;vec2 q=vec2(p.x*a,p.y);vec2 d=q-vec2(c.x*a,c.y);float s=max(0.,1.-k/2.4);float g=2.6*s*s*exp(-dot(d,d)*7.);float co=cos(g);float si=sin(g);d=mat2(co,si,-si,co)*d;q=vec2(c.x*a,c.y)+d;q+=.256*vec2(sin(q.y*1.7+t*.21),cos(q.x*1.3-t*.17));q+=.049*sin(q.yx*3.1+t*.29);vec2 u=vec2(sin(.96),cos(.96));float e=a*abs(u.x)+abs(u.y);float x=clamp(dot(q-vec2(.5*a,.5),u)/e+.5,0.,1.);vec3 m=ramp(pow(x,1.35));float n=fract(sin(dot(floor(gl_FragCoord.xy/1.2)+f*7.13,vec2(12.9898,78.233)))*43758.5453)-.5;gl_FragColor=vec4(m+n*.08,1.);}`

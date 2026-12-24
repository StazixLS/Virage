// Moteur WebGL2. Un seul shader lit la photo d'origine et applique tout : l'aperçu et l'export
// (par tuiles) passent donc par exactement le même calcul.
import { half, luma, toGamma, mul, frameToSrc, frameToCrop, cropSize, oriented, curveLut, wbGains, toLinear, toLab } from './math.js';
import { artCode } from './arts.js';
import { grid, merge } from './heal.js';
import { shape, get as getMask } from './masks.js';
import { NIBS, dab, print, finish } from './nibs.js';

const VS = `#version 300 es
void main(){ gl_Position = vec4(gl_VertexID==1?3.:-1., gl_VertexID==2?3.:-1., 0., 1.); }`;

const HEAD = `#version 300 es
precision highp float; precision highp int; precision highp sampler3D;
const vec3 W = vec3(.2126,.7152,.0722);
// Luminance en log2 ramenée à 0..1 (8 diaphs).
float L(vec3 c){ return (log2(max(dot(c,W),0.)+1./256.)+8.)/8.; }
`;

// Filtre guidé : sépare les grandes masses du détail sans halo. Calculé une fois par photo, en petit.
const PREP = HEAD + `
uniform sampler2D uSrc, uPatch; uniform bool uPatchOn; uniform vec2 uSize; uniform float uLod; out vec4 o;
vec3 P(vec2 uv){ vec3 c = textureLod(uSrc,uv,uLod).rgb; if(uPatchOn){ vec4 t = texture(uPatch,uv); c = mix(c,t.rgb,t.a); } return c; }
void main(){
  vec2 uv = gl_FragCoord.xy/uSize; float l = L(P(uv)), d = 1.;
  for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){
    vec3 c = P(uv+vec2(i,j)*2./uSize); d = min(d,min(c.r,min(c.g,c.b)));
  }
  o = vec4(l,l*l,d,l*d);
}`;
const BLUR = HEAD + `
uniform sampler2D uTex; uniform vec2 uSize, uDir; out vec4 o;
void main(){
  vec4 s = vec4(0.); float w = 0.;
  for(int i=-24;i<=24;i++){ float k = exp(-float(i*i)/200.); s += k*textureLod(uTex,(gl_FragCoord.xy+uDir*float(i))/uSize,0.); w += k; }
  o = s/w;
}`;
const COEF = HEAD + `
uniform sampler2D uTex; uniform vec2 uSize; out vec4 o;
void main(){
  vec4 m = textureLod(uTex,gl_FragCoord.xy/uSize,0.);
  float v = max(m.y-m.x*m.x,0.)+.005, a = 1.-.005/v, d = (m.w-m.x*m.z)/v;
  o = vec4(a, m.x-a*m.x, d, m.z-d*m.x);
}`;

// RAW : recopie dans une texture filtrable, tournée dans le bon sens, avec l'exposition de base de l'appareil.
const COPY = HEAD + `
uniform sampler2D uSrc; uniform int uOri; uniform float uGain; out vec4 o;
void main(){
  ivec2 p = ivec2(gl_FragCoord.xy), s = textureSize(uSrc,0); if(uOri>4) p = p.yx;
  if(uOri==2||uOri==3||uOri==7||uOri==8) p.x = s.x-1-p.x;
  if(uOri==3||uOri==4||uOri==6||uOri==7) p.y = s.y-1-p.y;
  o = vec4(max(texelFetch(uSrc,p,0).rgb*uGain,0.),1.);
}`;

// Effets d'artiste : une dernière passe sur la photo déjà réglée. À part, et préparée au premier usage, pour ne pas alourdir le lancement.
// uAll : le cadre entier, en plusieurs finesses ; uHere : ce morceau, en pleine finesse. Tout se mesure en pixels du cadre : même rendu à l'écran et à l'export.
const ART = HEAD + `
uniform sampler2D uAll, uHere, uWho; uniform mat3 uToCrop; uniform vec2 uOrigin, uCropPx, uK; uniform float uFlip, uLod, uFine; uniform int uArt, uZone; uniform float uCheck; out vec4 o;
vec2 fold(vec2 q){ return 1.-abs(mod(q,2.)-1.); } // sortir du cadre y fait revenir, en miroir
vec4 A4(vec2 q, float r){ return textureLod(uAll,fold(q/uCropPx),max(uLod,log2(max(r*uFine,1.)))); }
vec3 A(vec2 q, float r){ return A4(q,r).rgb; }
float Y(vec2 q, float r){ return dot(A(q,r),W); }
float hash(vec2 q){ uvec2 k = uvec2(ivec2(floor(q)))*uvec2(1597334673u,3812015801u); return float((k.x^k.y)*1597334673u)/4294967295.; }
float noise(vec2 q){ vec2 i = floor(q), f = q-i; f = f*f*(3.-2.*f); return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y)-.5; }
// Aplats : on arrondit la lumière, jamais rouge, vert et bleu séparément (un fond sombre virait au vert ou au bordeaux). Pas plus serrés dans les ombres, bords un peu fondus.
float flat_(float v, float n){ float q = sqrt(v)*n; q = (floor(q)+smoothstep(.4,.6,fract(q)))/n; return q*q; }
float edges(vec2 q, float r){ float t = r*.7; return length(vec2(Y(q-r,t)-Y(q+r,t),Y(q+vec2(r,-r),t)-Y(q+vec2(-r,r),t))); }
void main(){
  vec4 here = texelFetch(uHere,ivec2(gl_FragCoord.xy),0); vec2 p = gl_FragCoord.xy; if(uFlip>0.) p.y = uFlip-p.y; vec2 cuv = (uToCrop*vec3(p+uOrigin,1.)).xy; o = here;
  if(min(cuv.x,cuv.y)>=0. && max(cuv.x,cuv.y)<=1.){
    float side = min(uCropPx.x,uCropPx.y), size = uK.y, cell = side*mix(.006,.07,size*size), k = uK.x; vec2 cp = cuv*uCropPx; vec3 a = here.rgb; vec4 t = here; float y = dot(a,W);
    if(uZone>0){ float m = textureLod(uWho,cuv,0.).a; k *= uZone==1 ? m : 1.-m; }
    if(uArt==1){ t = A4((floor(cp/cell)+.5)*cell,cell*.7); a = t.rgb; }
    if(uArt==2){ float C = cell*1.8, d1 = 9., d2 = 9.; vec2 g = floor(cp/C), f = cp/C-g, best = f; for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){ vec2 n = vec2(i,j), q = n+.5+(vec2(hash(g+n+500.),hash(g+n+900.))-.5)*.85; float d = distance(q,f); if(d<d1){ d2 = d1; d1 = d; best = q; } else if(d<d2) d2 = d; } t = A4((g+best)*C,C*.6); a = t.rgb*(1.-.85*(1.-smoothstep(.03,.1,d2-d1))); }
    if(uArt==3){ vec2 q = cp-uCropPx*.5; float n = 3.14159/floor(3.+size*9.), g = atan(q.y,q.x)+1.5708; g = abs(mod(g,2.*n)-n)-1.5708; t = A4(vec2(cos(g),sin(g))*length(q)+uCropPx*.5,1.); a = t.rgb; }
    if(uArt==4){ float h = floor(cp.y/(cell*1.6)); vec2 q = cp; if(hash(vec2(h,1.))>.62 && hash(vec2(floor(cp.y/(cell*7.)),3.))>.45) q.x += (hash(vec2(h,7.))-.5)*.22*uCropPx.x; float d = side*(.004+.02*size); t = A4(q,1.); a = vec3(A(q+vec2(d,0),1.).r,t.g,A(q-vec2(d,0),1.).b); }
    if(uArt==5){ vec2 q = cp; q.x += (sin(cp.y/side*9.)*.0015+noise(vec2(cp.y/side*260.,3.))*.05*smoothstep(.85,1.,cuv.y))*uCropPx.x; float d = side*.005; t = A4(q,d*.4); a = vec3(A(q+vec2(d,0),d*.6).r,t.g,A(q-vec2(d,0),d*.6).b); y = dot(a,W); a = mix(vec3(y),a,1.2)*(.92+.08*sin(cp.y/side*1400.))+vec3(.03,.01,.04)+(hash(cp/side*700.)-.5)*.07; }
    if(uArt==6||uArt==7){ float C = cell*.55, w = length(uToCrop[0].xy*uCropPx)/C*.7+.03; vec2 g = mat2(.7071,.7071,-.7071,.7071)*cp/C; float d = length(fract(g)-.5);
      if(uArt==6){ vec3 q = A(cp,side*.0012); float v = max(max(q.r,q.g),max(q.b,.004)); q *= flat_(v,5.)/v; q = clamp(mix(vec3(dot(q,W)),q,1.6),0.,1.); float r = sqrt(clamp(1.-y*1.15,0.,1.))*.62; a = mix(mix(q,vec3(1.),.3*smoothstep(.55,.95,y)),q*.45,1.-smoothstep(r-w,r+w,d)); a = mix(a,vec3(.05),smoothstep(.12,.3,edges(cp,max(side*.0018,1.)))); }
      else { float r = sqrt(clamp(1.-y,0.,1.))*.76; a = mix(vec3(.95,.93,.87),vec3(.1,.1,.11),1.-smoothstep(r-w,r+w,d)); } }
    if(uArt==8){ vec3 q = A(cp,side*.0025); float n = floor(mix(7.,2.,size)), l = dot(q,W), s = mix(.02,.96,flat_(l,n)); a = clamp(mix(vec3(s),q*s/max(l,.02),1.35),0.,1.); }
    if(uArt==9){ float r = max(side*mix(.0008,.0035,size),1.), e = smoothstep(.05,.3,edges(cp,r)+.7*edges(cp,r*2.2)), h = sin((cp.x+cp.y)/side*520.)*.5+.5, h2 = sin((cp.x-cp.y)/side*520.)*.5+.5; float ink = max(e,max(smoothstep(.5,.15,y)*h*.55,smoothstep(.28,.05,y)*h2*.6)); a = vec3(.97,.96,.93)*(1.-ink*.88)+noise(cp/side*900.)*.1*ink; }
    if(uArt==10){ float r = max(side*mix(.001,.005,size),1.); vec3 q = A(cp,r); q /= max(max(q.r,max(q.g,q.b)),.08); q = mix(vec3(dot(q,W)),q,1.9); a = clamp(q*(smoothstep(.05,.35,edges(cp,r))+.45*smoothstep(.05,.5,edges(cp,r*3.)))+a*.06,0.,1.); }
    if(uArt==11){ float s = clamp(y*1.08-.02,0.,1.)*4.; a = s<1. ? mix(vec3(.03,.0,.2),vec3(.35,.0,.6),s) : s<2. ? mix(vec3(.35,.0,.6),vec3(.93,.2,.3),s-1.) : s<3. ? mix(vec3(.93,.2,.3),vec3(1.,.72,.1),s-2.) : mix(vec3(1.,.72,.1),vec3(1.,1.,.88),s-3.); }
    if(uArt==12){ // peinture : dans chaque quart du disque, la moyenne du plus uni l'emporte
      float r = max(side*mix(.003,.016,size),1.5)/3., low = 1e9; for(int c=0;c<4;c++){ vec2 s = vec2((c&1)*2-1,(c>>1)*2-1)*r; vec3 m = vec3(0.), v = vec3(0.); for(int n=0;n<16;n++){ vec3 q = A(cp+s*vec2(n&3,n>>2),r); m += q; v += q*q; } m /= 16.; float w = dot(abs(v/16.-m*m),vec3(1.)); if(w<low){ low = w; a = m; } } }
    if(uArt==13||uArt==14){ vec3 s = vec3(0.); float j = hash(gl_FragCoord.xy); // flou de maquette, ou de vitesse
      float r = side*.03*smoothstep(.06+.2*(1.-size),.5,abs(cuv.y-.55)); vec2 d = (cp-uCropPx*.5)*(.04+.3*size); for(int n=0;n<20;n++){ float i = float(n)+.5, g = (i+j)*2.39996; vec3 q = uArt==13 ? A(cp+vec2(cos(g),sin(g))*sqrt(i/20.)*r,r*.35) : A(cp-d*(i+j-.5)/20.,length(d)/20.); s += q*q; }
      s = sqrt(s/20.); if(uArt==13){ a = mix(a,s,smoothstep(.0005,.003,r/side)); a = clamp(mix(vec3(dot(a,W)),a,1.35),0.,1.); } else a = mix(a,s,smoothstep(.05,.42,length(cp-uCropPx*.5)/max(uCropPx.x,uCropPx.y))); }
    o = mix(here,vec4(clamp(a,0.,1.),t.a),k);
  }
  if(uCheck>0. && o.a<1. && (here.a>0. || (min(cuv.x,cuv.y)>=0. && max(cuv.x,cuv.y)<=1.))){ vec2 k = floor(gl_FragCoord.xy/uCheck); o = vec4(mix(vec3(mod(k.x+k.y,2.)>0. ? .62 : .8),o.rgb,o.a),1.); }
}`;

const MAIN = HEAD + `
uniform sampler2D uSrc, uLoc, uLut, uTone, uTint, uMask[6];
uniform mat3 uToSrc, uToCrop;
uniform vec2 uOrigin, uSrcSize, uCropPx, uNr;
uniform float uFlip, uLod, uEv, uCon, uHi, uSh, uWh, uBl, uVib, uSat, uTex, uCla, uDeh, uSha, uVig, uVigMid, uVigFea, uGrain, uGrainSize, uBal, uFade, uPatchLod;
uniform vec4 uZa[6]; uniform vec3 uZb[6]; // zones peintes : exposition, ombres, saturation, clarté ; hautes lumières, contraste, température
uniform vec4 uZr[6]; uniform vec3 uZd[6]; // portée d'une zone : sans les sombres, sans les clairs, inversée, limitée à une couleur ; cette couleur
uniform vec2 uZe[6]; // flou, transparence
uniform sampler2D uPatch; uniform bool uPatchOn; uniform float uCheck; uniform int uMatte;
uniform vec2 uPers, uCa; uniform float uDist, uLutMix; uniform sampler3D uLut3;
uniform vec2 uDye; uniform bool uUnder; uniform int uZones, uShowZone;
uniform vec3 uWb, uAir, uGrade[4], uHsl[8];
uniform int uPts; uniform vec4 uPa[8]; uniform vec3 uPb[8]; // couleurs précises : couleur visée (OKLab) et étendue ; teinte, saturation, luminosité
uniform int uBound; uniform bool uCurveOn, uColorOn, uShowClip, uRaw;
out vec4 o;

vec3 enc(vec3 c){ c = max(c,0.); return mix(c*12.92, 1.055*pow(c,vec3(1./2.4))-.055, step(.0031308,c)); }
vec3 dec(vec3 c){ return mix(c/12.92, pow((c+.055)/1.055,vec3(2.4)), step(.04045,c)); }
vec3 lab(vec3 c){
  vec3 m = pow(max(vec3(dot(c,vec3(.4122214708,.5363325363,.0514459929)),dot(c,vec3(.2119034982,.6806995451,.1073969566)),dot(c,vec3(.0883024619,.2817188376,.6299787005))),0.),vec3(1./3.));
  return vec3(dot(m,vec3(.2104542553,.7936177850,-.0040720468)),dot(m,vec3(1.9779984951,-2.4285922050,.4505937099)),dot(m,vec3(.0259040371,.7827717662,-.8086757660)));
}
vec3 unlab(vec3 c){
  vec3 m = vec3(c.x+.3963377774*c.y+.2158037573*c.z, c.x-.1055613458*c.y-.0638541728*c.z, c.x-.0894841775*c.y-1.2914855480*c.z); m = m*m*m;
  return vec3(dot(m,vec3(4.0767416621,-3.3077115913,.2309699292)),dot(m,vec3(-1.2684380046,2.6097574011,-.3413193965)),dot(m,vec3(-.0041960863,-.7034186147,1.7076147010)));
}
// Objets effacés : la carte dit où aller chercher le remplaçant. On mélange les quatre points voisins pour ne pas voir de raccord.
uniform sampler2D uHeal; uniform bool uHealOn, uCubic;
vec2 jump(vec2 uv){ if(!uHealOn) return vec2(0.); ivec2 z = textureSize(uHeal,0); return texelFetch(uHeal,clamp(ivec2(uv*vec2(z)),ivec2(0),z-1),0).xy/vec2(z); }
// Morceaux repeints par l'IA : une seule image posée sur la photo, avec son opacité.
// Couleur peinte : x = intensité, y = opacité (0 garde les reliefs de la photo, 1 recouvre). uUnder : posée avant les réglages (calques), sinon après.
vec3 dyed(vec3 c, vec4 t){ // c linéaire, t prémultipliée
  if(t.a<=.004) return c;
  vec3 q = lab(c), k = lab(dec(clamp(t.rgb/t.a,0.,1.))), d = vec3(q.x*mix(1.,clamp(k.x/.72,.35,1.25),.6),k.yz*smoothstep(0.,.3,q.x));
  return unlab(mix(d,k,uDye.y));
}
vec4 P(vec2 uv, float lod){ vec4 s = textureLod(uSrc,uv,lod); if(uPatchOn){ vec4 t = textureLod(uPatch,uv,max(0.,lod-uPatchLod)); s.rgb = mix(s.rgb,t.rgb,t.a); } if(uUnder){ vec4 t = texture(uTint,uv); s.rgb = max(mix(s.rgb,dyed(s.rgb,t),t.a*uDye.x),0.); } return s; }
vec4 S(vec2 uv, float lod){
  if(!uHealOn) return P(uv,lod);
  ivec2 z = textureSize(uHeal,0); vec2 q = uv*vec2(z)-.5; ivec2 i = ivec2(floor(q)); vec2 f = fract(q); vec4 s = vec4(0.);
  for(int n=0;n<4;n++){ ivec2 k = ivec2(n&1,n>>1); vec2 d = texelFetch(uHeal,clamp(i+k,ivec2(0),z-1),0).xy, w = mix(1.-f,f,vec2(k)); s += w.x*w.y*P(uv+d/vec2(z),lod); }
  return s;
}
// Agrandissement : interpolation bicubique (Catmull-Rom), plus nette que le mélange de deux pixels.
vec4 cubic(vec2 uv){
  vec2 p = uv*uSrcSize-.5, i = floor(p), f = p-i; vec4 s = vec4(0.);
  vec2 w[4]; w[0] = f*(-.5+f*(1.-.5*f)); w[1] = 1.+f*f*(-2.5+1.5*f); w[2] = f*(.5+f*(2.-1.5*f)); w[3] = f*f*(-.5+.5*f);
  for(int y=0;y<4;y++) for(int x=0;x<4;x++) s += w[x].x*w[y].y*S((i+vec2(x,y)-.5)/uSrcSize,0.);
  return vec4(max(s.rgb,0.),clamp(s.a,0.,1.));
}
// Perspective et distorsion, voir warp() dans math.js.
vec2 warp(vec2 uv){
  vec2 q = uv-.5; q *= (1.-(abs(uPers.x)+abs(uPers.y))*.5)/(1.+dot(uPers,q)); vec2 r = q*uSrcSize*2./length(uSrcSize);
  return q*(1.+uDist*dot(r,r))/(1.+max(uDist,0.))+.5;
}
float reach(int i, float m, float y, vec3 q){
  vec4 z = uZr[i]; if(z.z>0.) m = 1.-m; if(z.x>0.) m *= smoothstep(z.x-.1,z.x+.1,y); if(z.y>0.) m *= 1.-smoothstep(.9-z.y,1.1-z.y,y);
  if(z.w>0.){ vec2 k = lab(uZd[i]).yz; m *= smoothstep(.72,.92,dot(normalize(q.yz+1e-6),normalize(k+1e-6)))*smoothstep(.012,.045,length(q.yz)); }
  return m;
}
float rnd(ivec2 p){ uint n = uint(p.x)*1597334677u ^ uint(p.y)*3812015801u; n = (n^(n>>15u))*2246822519u; n = (n^(n>>13u))*3266489917u; return float(n>>8u)/16777215.-.5; }
// Rendu de base d'un RAW : courbe photo appliquée au max et au min, le canal du milieu garde sa place (teinte préservée).
float tone(float x){ return texture(uTone,vec2(sqrt(clamp(x,0.,1.))*(1023./1024.)+.5/1024.,.5)).r; }
vec3 develop(vec3 c){
  float a = max(c.r,max(c.g,c.b)), b = min(c.r,min(c.g,c.b)), A = tone(a), B = tone(b);
  return a-b<1e-6 ? vec3(A) : B+(c-b)*(A-B)/(a-b);
}
float noise(vec2 p){ ivec2 i = ivec2(floor(p)); vec2 f = fract(p); f = f*f*(3.-2.*f);
  return mix(mix(rnd(i),rnd(i+ivec2(1,0)),f.x),mix(rnd(i+ivec2(0,1)),rnd(i+ivec2(1,1)),f.x),f.y); }
// Luminance moyenne sur un anneau de rayon r (pixels source).
float ring(vec2 uv, float r){
  float s = 0., q = max(uLod,log2(max(r,1.))-1.);
  for(int i=0;i<8;i++){ float a = float(i)*.785398; s += L(S(uv+vec2(cos(a),sin(a))*r/uSrcSize,q).rgb); }
  return s/8.;
}
// Force du flou en un point : la plus forte des zones qui le couvrent.
float blurAt(vec2 uv){ float b = 0.;
#define BL(i) if(uZones>i && uZe[i].x>0.){ float m = texture(uMask[i],uv).r; b = max(b,(uZr[i].z>0. ? 1.-m : m)*uZe[i].x); }
  BL(0) BL(1) BL(2) BL(3) BL(4) BL(5) return b; }
const float HUE[9] = float[9](29.,55.,105.,142.,195.,264.,300.,335.,389.);

void main(){
  vec2 p = gl_FragCoord.xy; if(uFlip>0.) p.y = uFlip-p.y; p += uOrigin;
  vec2 uv = (uToSrc*vec3(p,1.)).xy, cuv = (uToCrop*vec3(p,1.)).xy, b = uBound==2 ? cuv : uv;
  if(uBound>0 && (min(b.x,b.y)<0. || max(b.x,b.y)>1.)){ o = vec4(0.); return; }
  uv = warp(uv);
  if(uMatte>=0){ float m = 0.;
#define MT(i) if(uMatte==i) m = texture(uMask[i],uv).r;
    MT(0) MT(1) MT(2) MT(3) MT(4) MT(5) o = vec4(0.,0.,0.,m); return; }
  vec4 src = uCubic ? cubic(uv) : S(uv,uLod); vec3 c = src.rgb;
  if(uCa.x!=0.) c.r = S((uv-.5)*(1.+uCa.x)+.5,uLod).r; if(uCa.y!=0.) c.b = S((uv-.5)*(1.+uCa.y)+.5,uLod).b;
  float big = max(uSrcSize.x,uSrcSize.y);

  if(uNr.x>0. || uNr.y>0.){
    vec3 g0 = sqrt(c), cs = vec3(0.); float y0 = dot(g0,W), ys = 0., yw = 0., cw = 0.;
    float s1 = .01+.09*uNr.x, s2 = .02+.12*uNr.y; vec2 st = max(exp2(uLod),big/4500.)/uSrcSize;
    for(int j=-3;j<=3;j++) for(int i=-3;i<=3;i++){
      vec3 g = sqrt(S(uv+vec2(i,j)*st,uLod).rgb); float y = dot(g,W); vec3 d = (g-y)-(g0-y0);
      float sp = exp(-float(i*i+j*j)/6.), a = sp*exp(-(y-y0)*(y-y0)/(2.*s1*s1)), k = sp*exp(-dot(d,d)/(2.*s2*s2));
      ys += a*y; yw += a; cs += k*(g-y); cw += k;
    }
    g0 = max(mix(y0,ys/yw,min(uNr.x*2.,1.)) + mix(g0-y0,cs/cw,min(uNr.y*2.,1.)),0.); c = g0*g0;
  }

  // Flou de zone : disque de points, sans prendre ceux du sujet net, sinon il bave autour de lui.
  float bk = blurAt(uv);
  if(bk>.004){
    float r = bk*bk*.05*big+bk*2., q = max(uLod,log2(max(r*.3,1.))), sw = 0.; vec3 s = vec3(0.);
    for(int i=0;i<48;i++){ float a = float(i)*2.39996; vec2 u = uv+vec2(cos(a),sin(a))*sqrt((float(i)+.5)/48.)*r/uSrcSize; float k = smoothstep(bk*.3,bk*.95,blurAt(u))+.0005; s += k*S(u,q).rgb; sw += k; }
    c = mix(c,s/sw,smoothstep(.004,.06,bk));
  }
  float crisp = 1.-smoothstep(.004,.06,bk);
  vec2 ze = vec2(0.); vec4 za = vec4(0.); vec3 zb = vec3(0.); float seen = 0., zy = pow(clamp(dot(c,W),0.,1.),.4545); vec3 zq = uZones>0 ? lab(c) : vec3(0.);
#define ZONE(i) if(uZones>i){ float m = reach(i,texture(uMask[i],uv).r,zy,zq); za += m*uZa[i]; zb += m*uZb[i]; ze += m*uZe[i]; if(uShowZone==i) seen = m; }
  ZONE(0) ZONE(1) ZONE(2) ZONE(3) ZONE(4) ZONE(5)
  float light = uEv+za.x, clarity = uCla+za.w, con = uCon+zb.y;
  float l = L(c); vec4 k = textureLod(uLoc,uv+jump(uv),0.);
  float base = k.x*l+k.y, haze = clamp((k.z*l+k.w)/max(min(uAir.r,min(uAir.g,uAir.b)),.05),0.,1.);
  float ev = 0., solid = smoothstep(0.,.3,exp2((l*8.-8.)*.4545));
  if(clarity!=0.){ float m = 2.*exp2((base*8.-8.)*.4545)-1.; ev += clarity*1.3*(l-base)*8.*(1.-m*m*.7)*solid; }
  if(uTex!=0.) ev += uTex*crisp*1.1*clamp((l-ring(uv,big*.002))*8.,-1.,1.)*solid;
  if(uSha>0.){ float h = (l-ring(uv,max(big/4000.,1.)))*8.; ev += uSha*crisp*1.6*clamp(h,-.6,.6)*smoothstep(.01,.12,abs(h))*solid; }

  if(uDeh>0.) c = max((c-uAir)/max(1.-uDeh*.85*haze,.12)+uAir,0.);
  else if(uDeh<0.) c = mix(c,uAir,-uDeh*(.25+.5*haze));
  vec3 warm = vec3(exp2(zb.z*.5),1.,exp2(-zb.z*.5)); c *= uWb*warm/dot(warm,W);
  float g = exp2(((base+L(c)-l)*8.-8.+light)*.4545);
  ev += (uSh+za.y)*1.6*(1.-smoothstep(0.,.55,g)) + (uHi+zb.x)*(uRaw?1.6:1.2)*smoothstep(.35,1.,g);
  c *= exp2(ev);
  // L'exposition positive s'arrondit vers le blanc au lieu d'écrêter.
  float e = exp2(light); c = light>0. ? c*e/sqrt(1.+(e*e-1.)*c*c) : c*e;
  if(uRaw) c = develop(c);
  if(uVig!=0.){
    vec2 q = abs(cuv-.5)*2.; float d = length(q)/1.41421, f = .05+uVigFea*.6;
    c *= exp2(uVig*2.5*smoothstep(uVigMid-f*.5,uVigMid+f,d));
  }

  vec3 v = enc(c);
  float bp = -uBl*.12, wp = 1.-uWh*.2; v = (v-bp)/(wp-bp);
  if(con>0.){ vec3 t = clamp(v,0.,1.); v = mix(v,t*t*(3.-2.*t),min(con,1.2)*.8); } else v = .5+(v-.5)*(1.+max(con,-1.5)*.55);
  if(uCurveOn){ v = clamp(v,0.,1.)*(1023./1024.)+.5/1024.; v = vec3(texture(uLut,vec2(v.r,.5)).r,texture(uLut,vec2(v.g,.5)).g,texture(uLut,vec2(v.b,.5)).b); }

  if(uColorOn){
    vec3 q = lab(dec(clamp(v,0.,1.))); float C = length(q.yz), h = degrees(atan(q.z,q.y)); if(h<29.) h += 360.;
    vec3 adj = vec3(0.);
    for(int i=0;i<8;i++) if(h>=HUE[i] && h<=HUE[i+1]) adj = mix(uHsl[i],uHsl[(i+1)%8],smoothstep(0.,1.,(h-HUE[i])/(HUE[i+1]-HUE[i])));
    float own = smoothstep(.01,.06,C); vec3 pt = vec3(0.);
    for(int i=0;i<uPts;i++) pt += uPb[i]*(1.-smoothstep(uPa[i].w*.4,uPa[i].w,length((q-uPa[i].xyz)*vec3(.5,1.,1.))));
    h += adj.x*30.*own+pt.x*60.; C *= (1.+adj.y*own)*max(0.,1.+pt.y); q.x *= (1.+adj.z*.35*own)*max(0.,1.+pt.z*.4);
    float skin = 1.-.5*exp(-pow((h-55.)/25.,2.));
    C *= 1.+uVib*(uVib>0. ? skin*(1.-smoothstep(.02,.24,C)) : .85-smoothstep(.05,.3,C)*.4);
    C *= max(0.,1.+uSat+za.z);
    q.yz = C*vec2(cos(radians(h)),sin(radians(h)));
    float t = clamp(q.x+uBal*.25,0.,1.), wa = .12+.26*uFade, wb = .14+.12*uFade, ws = 1.-smoothstep(.35-wa,.35+wa,t), wh = smoothstep(.75-wb,.75+wb,t);
    vec3 gr = uGrade[0]*ws+uGrade[1]*max(1.-ws-wh,0.)+uGrade[2]*wh+uGrade[3];
    q.yz += gr.xy*.13*smoothstep(0.,.12,q.x)*smoothstep(1.02,.9,q.x); q.x *= 1.+gr.z*.2*(gr.z>0. ? 1.-q.x*q.x*q.x : 1.);
    v = enc(unlab(q));
  }
  if(uDye.x>0. && !uUnder){ vec4 t = texture(uTint,uv); v = mix(v,enc(dyed(dec(clamp(v,0.,1.)),t)),t.a*uDye.x); }
  if(uLutMix>0.){ float n = float(textureSize(uLut3,0).x); v = mix(v,texture(uLut3,clamp(v,0.,1.)*(n-1.)/n+.5/n).rgb,uLutMix); }
  if(uGrain>0.){
    vec2 q = cuv*uCropPx/(big/2200.*(.6+uGrainSize*2.4)); float y = clamp(dot(v,W),0.,1.);
    v += (noise(q)+.6*noise(q*2.03+17.))*uGrain*.3*(.25+3.*y*(1.-y));
  }
  if(uShowClip){ if(max(v.r,max(v.g,v.b))>=.998) v = vec3(1.,.15,.1); else if(max(v.r,max(v.g,v.b))<=.004) v = vec3(.15,.35,1.); }
  if(uShowZone>=0) v = mix(v,vec3(1.,.1,.25),seen*.55);
  float al = src.a*(1.-clamp(ze.y,0.,1.)); v = clamp(v,0.,1.);
  if(uCheck>0. && al<1.){ vec2 k = floor(gl_FragCoord.xy/uCheck); v = mix(vec3(mod(k.x+k.y,2.)>0. ? .62 : .8),v,al); al = 1.; } // damier : ici, la photo est transparente
  o = vec4(v,al);
}`;

export function createEngine(canvas) {
  const gl = canvas.getContext('webgl2', { premultipliedAlpha: false, antialias: false, depth: false });
  if (!gl) throw new Error("Ce navigateur ne gère pas WebGL2, nécessaire à l'app.");
  const wide = gl.getExtension('EXT_color_buffer_float');
  if (!wide && !gl.getExtension('EXT_color_buffer_half_float'))
    throw new Error('Le GPU de cet appareil ne gère pas les textures flottantes nécessaires.');

  const program = fs => {
    const p = gl.createProgram();
    for (const [type, code] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, fs]]) {
      const s = gl.createShader(type); gl.shaderSource(s, code); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s));
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    const u = {};
    for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) ?? 0; i < n; i++) {
      const { name } = gl.getActiveUniform(p, i); u[name.replace('[0]', '')] = gl.getUniformLocation(p, name);
    }
    return { p, u };
  };
  const texture = (filter = gl.LINEAR) => {
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    return t;
  };
  const target = (w, h, format) => {
    const t = texture(); gl.texStorage2D(gl.TEXTURE_2D, 1, format, w, h);
    const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    return { t, f, w, h };
  };
  const free = x => { if (x) { gl.deleteTexture(x.t); gl.deleteFramebuffer(x.f); } };
  const bind = (unit, t) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); };

  const copy = program(COPY), prep = program(PREP), blur = program(BLUR), coef = program(COEF), main = program(MAIN);
  gl.bindVertexArray(gl.createVertexArray());
  const strip = () => { const t = texture(); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA16F, 1024, 1); return t; };
  const lut = strip(), toneLut = strip();
  const fill = (t, f) => {
    const d = new Float32Array(4096); for (let i = 0; i < 1024; i++) d.set([...f(i), 1], i * 4);
    bind(2, t); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 1024, 1, gl.RGBA, gl.FLOAT, d);
  };
  let src = null, loc = null, out = null, deepOut = null, sw = 0, sh = 0, air = [1, 1, 1], lum = null, lutKey = '', isRaw = false;

  // ---------- Pinceau : une couche par zone de réglage, une pour la couleur, peintes sur canvas puis envoyées au GPU ----------
  const sheet = unit => { const c = document.createElement('canvas'); return { unit, tex: texture(), c, x: c.getContext('2d', { willReadFrequently: true }), dirty: false }; };
  const tint = sheet(4), masks = [], layers = () => [tint, ...masks]; // masks[z] n'est créé que si la zone z sert
  // Couleurs étendues aux formes : remplacent les traits bruts quand elles sont prêtes.
  const wash = texture(), healTex = texture(gl.NEAREST); let washed = false, healKey = '', patch = null, plain = null, patchKey = '', toneAt = null, matteKey = '', matteCanvas = null;
  bind(11, healTex); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST); gl.activeTexture(gl.TEXTURE0);
  // Filtres .cube : une texture 3D par filtre. L'unité 12 doit toujours porter une texture 3D, même sans filtre.
  const luts = new Map(), addLut = (id, { n, data }) => {
    const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE12); gl.bindTexture(gl.TEXTURE_3D, t); for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R]) gl.texParameteri(gl.TEXTURE_3D, k, gl.CLAMP_TO_EDGE);
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_3D, k, gl.LINEAR); gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGB16F, n, n, n, 0, gl.RGB, gl.FLOAT, data); luts.set(id, t); gl.activeTexture(gl.TEXTURE0);
  };
  addLut('', { n: 2, data: Float32Array.from({ length: 24 }, (_, i) => (Math.floor(i / 3) >> i % 3) & 1) });
  function setWash(img) { washed = !!img; if (img) { bind(4, wash); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img); } }
  // Les touches de couleur seules, réduites à w × h, pour les étendre.
  function marks(strokes, w, h) { paintMask(strokes.map(s => (s.c && !s.g && !s.x ? { ...s, r: s.r * .35 } : s))); // le cœur du trait seulement : déborder un peu ne doit pas teinter le voisin
     const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); x.drawImage(tint.c, 0, 0, w, h); return x.getImageData(0, 0, w, h).data; }
  const ze = new Float32Array(12), za = new Float32Array(24), zb = new Float32Array(18), zr = new Float32Array(24), zd = new Float32Array(18);
  const sheets = {}, side = k => { const c = sheets[k] ??= document.createElement('canvas'), { width: w, height: h } = tint.c; if (c.width !== w || c.height !== h) { c.width = w; c.height = h; } return c.getContext('2d', { willReadFrequently: true }); }; // feuilles à part, faites à la demande
  let drawn = { list: null };
  function resetMask() { drawn = { list: null }; washed = false; healKey = patchKey = matteKey = wholeKey = whoKey = ''; gl.deleteTexture(patch); free(plain); patch = plain = null; const s = Math.min(1, 1536 / Math.max(sw, sh)); for (const l of masks.splice(0)) gl.deleteTexture(l.tex); for (const { c } of [tint]) { c.width = Math.max(1, Math.round(sw * s)); c.height = Math.max(1, Math.round(sh * s)); } }
  // strokes : [{ r: rayon / grand côté, x: gomme, c: couleur, ou z: numéro de zone, h: netteté, o: force, k: sélection à ne pas dépasser, t: pinceau, p: [u, v, pression, …] }]. Ne peint que ce qui est nouveau.
  function paintMask(strokes) {
    const end = strokes.at(-1);
    if (drawn.list === strokes && drawn.stroke >= strokes.length - 1 && drawn.point >= end.p.length) return;
    const W = tint.c.width, H = tint.c.height, big = Math.max(W, H);
    if (drawn.list !== strokes) { drawn = { list: strokes, stroke: 0, point: 0, at: null }; for (const l of layers()) { l.x.clearRect(0, 0, W, H); l.dirty = true; } }
    for (; drawn.stroke < strokes.length; drawn.stroke++, drawn.point = 0, drawn.at = null) {
      const s = strokes[drawn.stroke], z = s.z ?? 0, ink = s.x || !s.c ? '#ffffff' : s.c, last = drawn.stroke === strokes.length - 1, bound = s.k && shape({ m: s.k });
      if (drawn.point >= s.p.length || (s.k && !bound)) { drawn.point = s.p.length; if (last) break; continue; } // déjà peint, ou sélection perdue : ne rien peindre plutôt que déborder
      for (let i = masks.length; !s.c && i <= z; i++) { const m = sheet(5 + i); m.c.width = W; m.c.height = H; masks.push(m); }
      const l = s.c ? tint : masks[z]; l.dirty = true; l.x.globalCompositeOperation = s.x ? 'destination-out' : 'source-over';
      // Trait d'un autre pinceau (t) ou limité à une sélection (k) : peint à part, puis posé d'un coup. S'il s'allonge, la couche repart de ce qu'il y avait dessous.
      const apart = s.k || s.t, x = apart ? side('ink') : l.x, core = s.t && side('core'), power = apart ? 1 : s.o ?? 1, box = drawn.box = drawn.point ? drawn.box : [W, H, 0, 0], grew = (x0, y0, x1, y1) => { box[0] = Math.min(box[0], x0); box[1] = Math.min(box[1], y0); box[2] = Math.max(box[2], x1); box[3] = Math.max(box[3], y1); };
      if (apart && !drawn.point) { drawn.laid = false; for (const c of [x, core]) if (c) { c.globalAlpha = 1; c.clearRect(0, 0, W, H); } if (last) { const u = side('under'); u.globalCompositeOperation = 'copy'; u.drawImage(l.c, 0, 0); u.globalCompositeOperation = 'source-over'; } } if (s.m || s.g) grew(0, 0, W, H);
      if (s.m) { // masque ou couleurs tout prêts, étirés sur toute la photo
        const k = shape(s); x.globalAlpha = power; x.imageSmoothingQuality = 'high'; if (k) x.drawImage(k, 0, 0, W, H); drawn.point = s.p.length;
      }
      if (s.g) { // dégradé (du plein vers rien) ou cercle, du point de départ à celui d'arrivée
        const [x0, y0, x1, y1] = [s.p[0] * W, s.p[1] * H, s.p[3] * W, s.p[4] * H], R = Math.max(1, Math.hypot(x1 - x0, y1 - y0));
        const g = s.g === 'line' ? x.createLinearGradient(x0, y0, x1, y1) : x.createRadialGradient(x0, y0, R * Math.min(.98, s.h ?? 0), x0, y0, R);
        for (let i = 0; i <= 8; i++) { const t = i / 8; g.addColorStop(t, ink + Math.round(255 * (1 - t * t * (3 - 2 * t))).toString(16).padStart(2, '0')); }
        x.globalAlpha = power; x.fillStyle = g; x.fillRect(0, 0, W, H); drawn.point = s.p.length;
      }
      for (; drawn.point < s.p.length; drawn.point += 3) {
        const now = [s.p[drawn.point] * W, s.p[drawn.point + 1] * H, s.p[drawn.point + 2]], from = drawn.at ?? now, gap = Math.max(.5, s.r * big * NIBS[s.t ?? 'brush'][2]), steps = Math.max(1, Math.ceil(Math.hypot(now[0] - from[0], now[1] - from[1]) / gap));
        for (let i = 1; i <= steps; i++) {
          const [px, py, f] = now.map((v, k) => from[k] + (v - from[k]) * i / steps), r = Math.max(.7, s.r * big * (.35 + .65 * f)); grew(px - r - 2, py - r - 2, px + r + 2, py + r + 2);
          if (s.t) print(x, core, s.t, ink, px, py, r, drawn.point * 977 + i); else { x.globalAlpha = Math.min(1, .08 + .32 * f) * power; x.drawImage(dab(ink, s.h ?? 0), px - r, py - r, 2 * r, 2 * r); }
        }
        drawn.at = now;
      }
      if (apart) {
        const x0 = Math.max(0, Math.floor(box[0])), y0 = Math.max(0, Math.floor(box[1])), w = Math.min(W, Math.ceil(box[2])) - x0, h = Math.min(H, Math.ceil(box[3])) - y0;
        if (w > 0 && h > 0) {
          const d = side('dry'), only = c => { c.save(); c.beginPath(); c.rect(x0, y0, w, h); c.clip(); };
          only(d); d.clearRect(x0, y0, w, h); d.drawImage(x.canvas, 0, 0); if (s.t) finish(d, core.canvas, s.t, W, H); if (bound) { d.globalCompositeOperation = 'destination-in'; d.drawImage(bound, 0, 0, W, H); } d.restore();
          only(l.x); if (drawn.laid) { l.x.globalCompositeOperation = 'source-over'; l.x.globalAlpha = 1; l.x.clearRect(x0, y0, w, h); l.x.drawImage(side('under').canvas, 0, 0); }
          l.x.globalCompositeOperation = s.x ? 'destination-out' : 'source-over'; l.x.globalAlpha = (s.o ?? 1) * NIBS[s.t ?? 'brush'][1]; l.x.drawImage(d.canvas, 0, 0); l.x.restore(); drawn.laid = true;
        }
      }
      if (last) break; // le dernier trait peut encore s'allonger
    }
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); // sinon un liseré noir au bord des traits
    for (const l of layers()) if (l.dirty) { bind(l.unit, l.tex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, l.c); l.dirty = false; }
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  }

  function loadRaw({ data, width, height, orientation, exposure, curve }) {
    const gain = 2 ** exposure;
    gl.activeTexture(gl.TEXTURE0);
    const tmp = texture(gl.NEAREST);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 2);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB16F, width, height, 0, gl.RGB, gl.HALF_FLOAT, data);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    [sw, sh] = orientation > 4 ? [height, width] : [width, height];
    // Sur téléphone, 4 octets par pixel au lieu de 8 : assez précis pour l'œil, et la photo tient en mémoire.
    const light = matchMedia('(pointer: coarse)').matches && gl.getExtension('EXT_color_buffer_float');
    src = texture(gl.LINEAR_MIPMAP_LINEAR);
    gl.texStorage2D(gl.TEXTURE_2D, Math.floor(Math.log2(Math.max(sw, sh))) + 1, light ? gl.R11F_G11F_B10F : gl.RGBA16F, sw, sh);
    const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, src, 0);
    gl.useProgram(copy.p); gl.viewport(0, 0, sw, sh); bind(0, tmp);
    gl.uniform1i(copy.u.uOri, orientation); gl.uniform1f(copy.u.uGain, gain); gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.deleteFramebuffer(f); gl.deleteTexture(tmp); bind(0, src);

    // La courbe est donnée par points ; on la range selon la racine de l'entrée, pour la précision dans les ombres.
    const at = x => { let i = 1; while (i < curve.length - 1 && curve[i][0] < x) i++; const [a, b] = [curve[i - 1], curve[i]]; return a[1] + (b[1] - a[1]) * Math.min(1, (x - a[0]) / (b[0] - a[0])); };
    fill(toneLut, i => Array(3).fill(at((i / 1023) ** 2)));
    toneAt = Float32Array.from({ length: 1024 }, (_, i) => at((i / 1023) ** 2)); // pour revenir de l'image développée au RAW
    const px = [], n = width * height, step = Math.max(1, Math.floor(n / 4096));
    for (let i = 0; i < n; i += step) px.push([0, 1, 2].map(c => Math.max(0, half(data[i * 3 + c])) * gain));
    stats(px, px.map(q => toGamma(at(Math.min(1, luma(q))))));
  }

  function loadBitmap(bmp) {
    [sw, sh] = [bmp.width, bmp.height];
    gl.activeTexture(gl.TEXTURE0);
    src = texture(gl.LINEAR_MIPMAP_LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.SRGB8_ALPHA8, gl.RGBA, gl.UNSIGNED_BYTE, bmp);
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(bmp, 0, 0, 64, 64);
    const d = x.getImageData(0, 0, 64, 64).data, px = [];
    for (let i = 0; i < d.length; i += 4) px.push([0, 1, 2].map(c => toLinear(d[i + c] / 255)));
    stats(px, px.map(q => toGamma(luma(q))));
  }

  // Sur un échantillon de pixels linéaires : couleur du voile (dehaze) et luminances triées (auto).
  function stats(px, l) {
    lum = Float32Array.from(l).sort();
    const top = px.sort((q, r) => Math.min(...r) - Math.min(...q)).slice(0, 40);
    air = [0, 1, 2].map(i => Math.max(0.05, top.reduce((q, r) => q + r[i], 0) / top.length));
  }

  function load({ bitmap, raw }) {
    gl.deleteTexture(src); free(loc); src = loc = toneAt = null; isRaw = !!raw;
    raw ? loadRaw(raw) : loadBitmap(bitmap);
    bind(0, src); gl.generateMipmap(gl.TEXTURE_2D); resetMask(); // fill() laisse une autre unité active
    if (gl.getError() === gl.OUT_OF_MEMORY) throw new Error('Photo trop lourde pour la mémoire graphique de cet appareil.');

    survey();
  }
  // Grandes masses de lumière, pour les ombres, la clarté et le voile. À refaire quand un morceau est repeint.
  function survey() {
    free(loc); const s = Math.min(1, 512 / Math.max(sw, sh)), w = Math.max(1, Math.round(sw * s)), h = Math.max(1, Math.round(sh * s));
    const a = target(w, h, gl.RGBA16F), b = target(w, h, gl.RGBA16F);
    const pass = (prog, from, to, dir) => {
      gl.useProgram(prog.p); gl.bindFramebuffer(gl.FRAMEBUFFER, to.f); gl.viewport(0, 0, w, h); bind(0, from);
      gl.uniform2f(prog.u.uSize, w, h); if (dir) gl.uniform2f(prog.u.uDir, ...dir);
      if (prog === prep) { gl.uniform1f(prog.u.uLod, Math.log2(1 / s)); if (patch) bind(13, patch); gl.uniform1i(prog.u.uPatch, 13); gl.uniform1i(prog.u.uPatchOn, !!patch); gl.uniform1i(prog.u.uSrc, 0); gl.activeTexture(gl.TEXTURE0); }
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    pass(prep, src, a); pass(blur, a.t, b, [1, 0]); pass(blur, b.t, a, [0, 1]);
    pass(coef, a.t, b); pass(blur, b.t, a, [1, 0]); pass(blur, a.t, b, [0, 1]);
    free(a); loc = b;
  }

  // Réunit les morceaux repeints par l'IA dans une seule texture. list : [{ x, y, w, h (en part de la photo), img: { w, h, d } }].
  function patches(list) {
    const key = list.map(q => q.id).join(); if (!key || key === patchKey) return !!key; patchKey = key; gl.deleteTexture(patch); patch = null; // l'original reste prêt à côté : passer de l'un à l'autre ne coûte rien
    {
      const s = Math.min(1, (matchMedia('(pointer: coarse)').matches ? 1536 : 2048) / Math.max(sw, sh)), W = Math.max(1, Math.round(sw * s)), H = Math.max(1, Math.round(sh * s)), px = new Uint8Array(W * H * 4);
      for (const { x, y, w, h, img } of list.map(q => ({ ...q, img: getMask(q.id) }))) for (let j = Math.max(0, Math.floor(y * H)); j < Math.min(H, (y + h) * H); j++) for (let i = Math.max(0, Math.floor(x * W)); i < Math.min(W, (x + w) * W); i++) {
        const u = Math.max(0, Math.min(img.w - 1.001, ((i + .5) / W - x) / w * img.w - .5)), v = Math.max(0, Math.min(img.h - 1.001, ((j + .5) / H - y) / h * img.h - .5)), a = u | 0, b = v | 0, fu = u - a, fv = v - b, p = (b * img.w + a) * 4, r = img.w * 4, o = (j * W + i) * 4;
        const at = c => (img.d[p + c] * (1 - fu) + img.d[p + 4 + c] * fu) * (1 - fv) + (img.d[p + r + c] * (1 - fu) + img.d[p + r + 4 + c] * fu) * fv, k = at(3) / 255; if (!k && px[o + 3]) continue; let c = [at(0), at(1), at(2)];
        if (toneAt) c = undevelop(c); if (!px[o + 3]) { for (let q = 0; q < 3; q++) px[o + q] = c[q]; } else for (let q = 0; q < 3; q++) px[o + q] = px[o + q] * (1 - k) + c[q] * k; px[o + 3] = Math.max(px[o + 3], k * 255);
      }
      patch = texture(gl.LINEAR_MIPMAP_LINEAR); gl.texImage2D(gl.TEXTURE_2D, 0, gl.SRGB8_ALPHA8, W, H, 0, gl.RGBA, gl.UNSIGNED_BYTE, px); gl.generateMipmap(gl.TEXTURE_2D); patch.lod = Math.log2(sw / W);
    }
    if (plain) free(loc); else plain = loc; loc = null; survey(); return true;
  }
  // Inverse de develop() : pour un RAW, un morceau repeint doit reprendre place avant la courbe de l'appareil.
  function undevelop(c) {
    const l = c.map(v => toLinear(v / 255)), a = Math.max(...l), b = Math.min(...l), inv = v => { let lo = 0, hi = 1023; while (hi - lo > 1) { const m = (lo + hi) >> 1; toneAt[m] < v ? lo = m : hi = m; } return (lo + (v - toneAt[lo]) / Math.max(1e-6, toneAt[hi] - toneAt[lo])) ** 2 / 1023 ** 2; }, A = inv(a), B = inv(b);
    return l.map(v => 255 * toGamma(Math.max(0, Math.min(1, a - b < 1e-6 ? A : B + (v - b) * (A - B) / (a - b)))));
  }

  // Règle la photo, puis pose l'effet d'artiste s'il y en a un. Les repères de couleur (écrêtage, zone peinte) se voient sans l'effet.
  let art, whole, who, part, wholeKey = '', whoKey = '';
  function draw(o) {
    const { e, W, H, toFrame, matte = -1 } = o, code = artCode(e.art); if (!code || !(e.artAmt > 0) || matte >= 0 || o.showClip || o.showZone >= 0) return develop(o);
    const [cw, ch] = cropSize(e.crop, sw, sh), big = Math.max(cw, ch), need = big / Math.hypot(toFrame[0], toFrame[1]), most = Math.min(big, need <= 600 ? 600 : need <= 2100 ? 2100 : 4096, gl.getParameter(gl.MAX_TEXTURE_SIZE)), [ow, oh] = oriented(e.crop, sw, sh), all = (w, h) => ({ W: w, H: h, e, toFrame: [e.crop.w * ow / w, 0, 0, e.crop.h * oh / h, (e.crop.cx - e.crop.w / 2) * ow, (e.crop.cy - e.crop.h / 2) * oh] });
    const key = JSON.stringify({ ...e, wash: washed, cube: luts.has(e.lut), layers: 0, art: 0, artOn: 0, artAmt: 0, artSize: 0 }), s = most / big, bw = Math.max(1, Math.round(cw * s)), bh = Math.max(1, Math.round(ch * s));
    if (key !== wholeKey || !whole || Math.max(whole.w, whole.h) < Math.round(most)) {
      if (!whole || whole.w !== bw || whole.h !== bh) { free(whole); gl.activeTexture(gl.TEXTURE0); const t = texture(gl.LINEAR_MIPMAP_LINEAR), fb = gl.createFramebuffer(); gl.texStorage2D(gl.TEXTURE_2D, Math.floor(Math.log2(Math.max(bw, bh))) + 1, gl.RGBA8, bw, bh); gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); whole = { t, f: fb, w: bw, h: bh }; }
      develop({ ...all(bw, bh), fbo: whole.f }); bind(0, whole.t); gl.generateMipmap(gl.TEXTURE_2D); wholeKey = key;
    }
    const z = e.artOn ? e.strokes.find(q => q.su)?.z ?? -1 : -1; if (z >= 0 && key !== whoKey) { const q = Math.min(1, 1024 / big), w = Math.max(1, Math.round(cw * q)), h = Math.max(1, Math.round(ch * q)); if (who?.w !== w || who?.h !== h) { free(who); gl.activeTexture(gl.TEXTURE0); who = target(w, h, gl.RGBA8); } develop({ ...all(w, h), fbo: who.f, matte: z }); whoKey = key; }
    if (!part || part.w < W || part.h < H) { free(part); gl.activeTexture(gl.TEXTURE0); part = target(Math.max(W, part?.w ?? 0), Math.max(H, part?.h ?? 0), gl.RGBA16F); }
    develop({ ...o, fbo: part.f, screen: 0 }); art ??= program(ART); const { p, u } = art, m = mul(frameToCrop(e.crop, sw, sh), toFrame);
    gl.useProgram(p); gl.bindFramebuffer(gl.FRAMEBUFFER, o.fbo ?? null); gl.viewport(0, 0, W, H); bind(0, whole.t); bind(1, part.t); bind(2, z >= 0 ? who.t : whole.t); gl.uniform1i(u.uAll, 0); gl.uniform1i(u.uHere, 1); gl.uniform1i(u.uWho, 2);
    gl.uniformMatrix3fv(u.uToCrop, false, [m[0], m[1], 0, m[2], m[3], 0, m[4], m[5], 1]); gl.uniform2f(u.uOrigin, ...(o.origin ?? [0, 0])); gl.uniform2f(u.uCropPx, cw, ch); gl.uniform2f(u.uK, e.artAmt / 100, (e.artSize ?? 35) / 100); gl.uniform1f(u.uFlip, o.flip ?? 0); gl.uniform1f(u.uFine, whole.w / cw); gl.uniform1f(u.uLod, Math.max(0, Math.log2(whole.w / cw * big / need)));
    gl.uniform1i(u.uArt, code); gl.uniform1i(u.uZone, z < 0 ? 0 : e.artOn === 'front' ? 1 : 2); gl.uniform1f(u.uCheck, o.screen || (o.fbo ? 0 : 12)); gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  // Pendant un geste, sur un appareil qui peine : la même vue calculée en plus petit (s), puis étirée à l'écran.
  let low, sync = null, sent = 0, held = 0; // held : à ce moment-là elle travaillait encore, c'est sûr
  function rough(o, s) {
    const W = Math.max(1, Math.round(o.W * s)), H = Math.max(1, Math.round(o.H * s)), kx = o.W / W, ky = o.H / H; if (low?.w !== W || low?.h !== H) { free(low); gl.activeTexture(gl.TEXTURE0); low = target(W, H, gl.RGBA8); }
    draw({ ...o, W, H, flip: H, fbo: low.f, screen: 12 / kx, toFrame: mul(o.toFrame, [kx, 0, 0, ky, 0, 0]), clipX: o.clipX ? Math.max(1, Math.round(o.clipX / kx)) : 0 });
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, low.f); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null); gl.blitFramebuffer(0, 0, W, H, 0, 0, o.W, o.H, gl.COLOR_BUFFER_BIT, gl.LINEAR);
  }
  // Temps que met la carte graphique : send() après un dessin, spent() rend 0 tant qu'elle travaille encore, sinon la durée en ms.
  function send() { if (sync) gl.deleteSync(sync); sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush(); sent = performance.now(); held = 0; }
  function spent() { // un processeur lent fait regarder tard : sans preuve que la carte graphique peinait, on ne l'accuse pas
    if (!sync) return -1; const t = performance.now() - sent; if (gl.clientWaitSync(sync, 0, 0) === gl.TIMEOUT_EXPIRED && t < 2000) { held = t; return 0; } gl.deleteSync(sync); sync = null; return held > 20 ? (held + t) / 2 : Math.min(t, 20);
  }

  // toFrame : pixel de sortie -> repère cadre. bound : 0 rien, 1 limite à l'image, 2 limite au recadrage.
  function develop({ fbo = null, W, H, flip = 0, origin = [0, 0], toFrame, e, bound = 0, showClip = false, showZone = -1, clipX = 0, matte = -1, screen = 0 }) {
    const fixed = patches(e.heals?.filter(q => q.ai && getMask(q.id)) ?? []), hand = e.strokes.some(s => !s.c), dyed = e.strokes.some(s => s.c), zones = hand ? e.zones.map(z => (z.off ? { exp: 0, con: 0, hi: 0, sh: 0, temp: 0, sat: 0, cla: 0 } : z)) : []; if (hand || dyed) paintMask(e.strokes);
    const { p, u } = main, n = k => (e[k] ?? 0) / 100, f = (k, v) => gl.uniform1f(u[k], v);
    gl.useProgram(p); gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.viewport(0, 0, W, H);
    const curves = ['rgb', 'r', 'g', 'b'].map(k => e.curve[k]), key = JSON.stringify(curves);
    if (key !== lutKey) {
      lutKey = key;
      const [m, r, g, b] = curves.map(c => curveLut(c));
      const at = (t, x) => { const i = Math.min(1022, Math.floor(x * 1023)); return t[i] + (t[i + 1] - t[i]) * (x * 1023 - i); };
      fill(lut, i => [at(r, m[i]), at(g, m[i]), at(b, m[i])]);
    }
    const healed = e.heals?.length > 0, hk = healed ? e.heals.map(q => q.id).join() : healKey;
    if (hk !== healKey) { healKey = hk; const [gw, gh] = grid(sw, sh); bind(11, healTex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG16F, gw, gh, 0, gl.RG, gl.FLOAT, merge(e.heals, gw, gh)); }
    bind(11, healTex); gl.uniform1i(u.uHeal, 11); gl.uniform1i(u.uHealOn, healed); gl.uniform1i(u.uCubic, Math.hypot(toFrame[0], toFrame[1]) < .99);
    bind(0, src); bind(1, (fixed || !plain ? loc : plain).t); bind(2, lut); bind(3, toneLut); for (const l of layers()) bind(l.unit, l.tex); if (e.spread && washed) bind(4, wash);
    gl.uniform1i(u.uTint, 4); gl.uniform1iv(u.uMask, [5, 6, 7, 8, 9, 10]); gl.uniform1i(u.uZones, Math.min(zones.length, masks.length)); gl.uniform1i(u.uShowZone, hand ? showZone : -1);
    if (patch) bind(13, patch); gl.uniform1i(u.uPatch, 13); gl.uniform1i(u.uPatchOn, fixed); f('uPatchLod', patch?.lod ?? 0); gl.uniform1i(u.uMatte, matte < masks.length ? matte : -1); gl.uniform1f(u.uCheck, screen || (fbo ? 0 : 12));
    zones.forEach((z, i) => { ze.set([(z.flo ?? 0) / 100, (z.fad ?? 0) / 100], i * 2); za.set([z.exp, z.sh / 100, z.sat / 100, z.cla / 100], i * 4); zb.set([z.hi / 100, z.con / 100, z.temp / 100], i * 3); zr.set([(z.dark ?? 0) / 100, (z.pale ?? 0) / 100, z.inv ? 1 : 0, z.col ? 1 : 0], i * 4); if (z.col) zd.set([1, 3, 5].map(k => toLinear(parseInt(z.col.slice(k, k + 2), 16) / 255)), i * 3); });
    gl.uniform2fv(u.uZe, ze); gl.uniform4fv(u.uZr, zr); gl.uniform3fv(u.uZd, zd); gl.uniform2f(u.uPers, n('persH') * .6, n('persV') * .6); f('uDist', n('dist') * .25); gl.uniform2f(u.uCa, n('caR') * .004, n('caB') * .004);
    const lut3 = e.lut && luts.has(e.lut); gl.activeTexture(gl.TEXTURE12); gl.bindTexture(gl.TEXTURE_3D, luts.get(lut3 ? e.lut : '')); gl.uniform1i(u.uLut3, 12); f('uLutMix', lut3 ? n('lutAmt') : 0);
    gl.uniform4fv(u.uZa, za); gl.uniform3fv(u.uZb, zb); gl.uniform2f(u.uDye, dyed ? n('bInt') : 0, n('bCov')); gl.uniform1i(u.uUnder, !!e.under && dyed);
    gl.uniform1i(u.uSrc, 0); gl.uniform1i(u.uLoc, 1); gl.uniform1i(u.uLut, 2); gl.uniform1i(u.uTone, 3); gl.uniform1i(u.uRaw, isRaw);
    const mat = (k, m) => gl.uniformMatrix3fv(u[k], false, [m[0], m[1], 0, m[2], m[3], 0, m[4], m[5], 1]);
    mat('uToSrc', mul(frameToSrc(e.crop, sw, sh), toFrame)); mat('uToCrop', mul(frameToCrop(e.crop, sw, sh), toFrame));
    gl.uniform2f(u.uOrigin, ...origin); gl.uniform2f(u.uSrcSize, sw, sh); gl.uniform2f(u.uCropPx, ...cropSize(e.crop, sw, sh));
    f('uFlip', flip); f('uLod', Math.max(0, Math.log2(Math.hypot(toFrame[0], toFrame[1]))));
    f('uEv', e.exp); f('uCon', n('con')); f('uHi', n('hi')); f('uSh', n('sh')); f('uWh', n('wh')); f('uBl', n('bl'));
    f('uVib', n('vib')); f('uSat', n('sat')); f('uTex', n('tex')); f('uCla', n('cla')); f('uDeh', n('deh')); f('uSha', n('sha'));
    f('uVig', n('vig')); f('uVigMid', n('vigMid')); f('uVigFea', n('vigFea')); f('uGrain', n('gra')); f('uGrainSize', n('graSize')); f('uBal', n('bal'));
    gl.uniform2f(u.uNr, n('nrL'), n('nrC')); gl.uniform3f(u.uWb, ...wbGains(e.temp, e.tint)); gl.uniform3f(u.uAir, ...air);
    const hsl = [0, 1, 2, 3, 4, 5, 6, 7].flatMap(i => [n('h' + i), n('s' + i), n('l' + i)]);
    const grade = ['gs', 'gm', 'gh', 'ga'].flatMap(k => { const a = (e[k + 'H'] ?? 0) * Math.PI / 180; return [Math.cos(a) * n(k + 'S'), Math.sin(a) * n(k + 'S'), n(k + 'L')]; }); f('uFade', (e.mix ?? 50) / 100);
    const pts = (e.points ?? []).filter(q => q.h || q.s || q.l).slice(0, 8); gl.uniform1i(u.uPts, pts.length);
    if (pts.length) { gl.uniform4fv(u.uPa, pts.flatMap(q => [...toLab(q.c), .03 + (q.w ?? 40) * .0022])); gl.uniform3fv(u.uPb, pts.flatMap(q => [q.h / 100, q.s / 100, q.l / 100])); }
    gl.uniform3fv(u.uHsl, hsl); gl.uniform3fv(u.uGrade, grade);
    gl.uniform1i(u.uBound, bound); gl.uniform1i(u.uShowClip, showClip);
    gl.uniform1i(u.uCurveOn, curves.some(c => c.length > 2 || '' + c !== '0,0,1,1'));
    gl.uniform1i(u.uColorOn, !!(e.vib || e.sat || zones.some(z => z.sat) || hsl.some(Boolean) || pts.length || grade.some(Boolean)));
    // clipX : ne redessine que la gauche (comparaison avant / après).
    if (clipX) { gl.enable(gl.SCISSOR_TEST); gl.scissor(0, 0, clipX, H); }
    gl.drawArrays(gl.TRIANGLES, 0, 3); gl.disable(gl.SCISSOR_TEST);
  }

  // Rend une zone (x, y, w, h) de la photo recadrée mise à l'échelle W×H. Pixels RGBA de haut en bas.
  // deep : renvoie des flottants 0..1 au lieu d'une image 8 bits.
  function region(e, W, H, x = 0, y = 0, w = W, h = H, deep = false) {
    const [ow, oh] = oriented(e.crop, sw, sh), kx = e.crop.w * ow / W, ky = e.crop.h * oh / H;
    gl.activeTexture(gl.TEXTURE0);
    if (deep) deepOut ??= target(1024, 1024, wide ? gl.RGBA32F : gl.RGBA16F);
    else if (!out || out.w < w || out.h < h) { free(out); out = target(Math.max(w, 256), Math.max(h, 256), gl.RGBA8); }
    draw({ fbo: (deep ? deepOut : out).f, W: w, H: h, origin: [x, y], e, toFrame: [kx, 0, 0, ky, e.crop.cx * ow - W * kx / 2, e.crop.cy * oh - H * ky / 2] });
    if (deep) { const f = new Float32Array(w * h * 4); gl.readPixels(0, 0, w, h, gl.RGBA, gl.FLOAT, f); return f; }
    const px = new Uint8ClampedArray(w * h * 4);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(px.buffer));
    return new ImageData(px, w, h);
  }

  // Forme du sujet détouré, telle qu'on la voit dans le cadre : sert à glisser un texte ou un fond derrière lui.
  function matte(e, max = 1400) {
    const z = e.strokes.find(s => s.su)?.z; if (z === undefined) return null; const [ow, oh] = oriented(e.crop, sw, sh), cw = e.crop.w * ow, ch = e.crop.h * oh, s = Math.min(1, max / Math.max(cw, ch)), W = Math.max(1, Math.round(cw * s)), H = Math.max(1, Math.round(ch * s));
    const key = JSON.stringify([W, H, e.crop, e.persV, e.persH, e.dist, e.strokes.filter(q => !q.c && q.z === z).map(q => [q.m, q.gr, q.so, q.p.length, q.r, q.x])]); if (key === matteKey) return matteCanvas;
    if (!out || out.w < W || out.h < H) { free(out); out = target(Math.max(W, 256), Math.max(H, 256), gl.RGBA8); }
    draw({ fbo: out.f, W, H, e, toFrame: [cw / W, 0, 0, ch / H, e.crop.cx * ow - cw / 2, e.crop.cy * oh - ch / 2], matte: z }); const im = new ImageData(W, H); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(im.data.buffer));
    matteKey = key; matteCanvas ??= document.createElement('canvas'); matteCanvas.width = W; matteCanvas.height = H; matteCanvas.getContext('2d').putImageData(im, 0, 0); return matteCanvas;
  }

  return {
    load, draw, rough, send, spent, region, matte, luts, addLut, setWash, marks, get size() { return [sw, sh]; }, get lum() { return lum; },
    maxTexture: gl.getParameter(gl.MAX_TEXTURE_SIZE), lost: () => gl.isContextLost(),
    ready: () => !!loc,
  };
}

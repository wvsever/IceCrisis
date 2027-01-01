/** Native WGSL is justified for explicit storage ABI and stackless data-dependent
 * BVH traversal. This is portable compute, not hardware ray queries. */
export const referenceTraceWGSL = /* wgsl */ `
struct Node { lo: vec4f, hi: vec4f, link: vec4f }
struct Triangle { a: vec4f, b: vec4f, c: vec4f, albedo: vec4f, emission: vec4f }
struct Config {
  size: vec4u, origin: vec4f, forward: vec4f, right: vec4f, up: vec4f, sky: vec4f, sunDirection: vec4f, sunIrradiance: vec4f
}
@group(0) @binding(0) var<storage, read> nodes: array<Node>;
@group(0) @binding(1) var<storage, read> triangles: array<Triangle>;
@group(0) @binding(2) var<uniform> cfg: Config;
@group(0) @binding(3) var<storage, read_write> image: array<vec4f>;
fn random(state: ptr<function,u32>) -> f32 {
  *state = (*state)*747796405u + 2891336453u;
  let word = (((*state) >> (((*state) >> 28u)+4u)) ^ (*state))*277803737u;
  return f32(((word >> 22u)^word) >> 8u)*0.000000059604644775390625;
}
fn boxHit(o:vec3f,d:vec3f,n:Node,limit:f32)->bool {
  var near=0.0; var far=limit;
  for(var k=0u;k<3u;k++){
    if(abs(d[k])<1e-12){
      if(o[k]<n.lo[k]||o[k]>n.hi[k]){return false;}
    } else {
      let a=(n.lo[k]-o[k])/d[k]; let b=(n.hi[k]-o[k])/d[k];
      near=max(near,min(a,b)); far=min(far,max(a,b));
      if(far<near){return false;}
    }
  }
  return true;
}
fn triangleHit(o:vec3f,d:vec3f,t:Triangle)->f32 {
  let e1=t.b.xyz-t.a.xyz; let e2=t.c.xyz-t.a.xyz;
  let p=cross(d,e2); let det=dot(e1,p);
  if(abs(det)<1e-12){return -1.0;}
  let s=o-t.a.xyz; let u=dot(s,p)/det;
  if(u<0.0||u>1.0){return -1.0;}
  let q=cross(s,e1); let v=dot(d,q)/det;
  if(v<0.0||u+v>1.0){return -1.0;}
  return dot(e2,q)/det;
}
struct Hit { distance:f32, index:u32 }
fn trace(o:vec3f,d:vec3f)->Hit {
  var result=Hit(1e30,0xffffffffu); var i=0u;
  while(i<arrayLength(&nodes)){
    let n=nodes[i];
    if(!boxHit(o,d,n,result.distance)){i=u32(n.link.z);continue;}
    let first=u32(n.link.x); let count=u32(n.link.y);
    for(var j=0u;j<count;j++){
      let t=triangleHit(o,d,triangles[first+j]);
      if(t>0.0001 && t<result.distance){result=Hit(t,first+j);}
    }
    i++;
  }
  return result;
}
fn hemisphere(n:vec3f,state:ptr<function,u32>)->vec3f {
  let u=random(state); let phi=6.28318530718*random(state);
  let tangent=normalize(cross(select(vec3f(0,1,0),vec3f(1,0,0),abs(n.y)>0.99),n));
  let bitangent=cross(n,tangent);
  return normalize(tangent*(sqrt(u)*cos(phi))+bitangent*(sqrt(u)*sin(phi))+n*sqrt(1.0-u));
}
const PI=3.141592653589793;
const ENV_PDF=0.15915494309189535;
fn localDirection(n:vec3f,z:f32,phi:f32)->vec3f {
  let tangent=normalize(cross(select(vec3f(0,1,0),vec3f(1,0,0),abs(n.y)>0.99),n));
  let bitangent=cross(n,tangent);
  let radius=sqrt(max(0.0,1.0-z*z));
  return normalize(tangent*(radius*cos(phi))+bitangent*(radius*sin(phi))+n*z);
}
fn ggxD(nh:f32,a2:f32)->f32 {
  let denom=(1.0-nh*nh)+nh*nh*a2;
  return a2/(PI*denom*denom);
}
fn smith(nv:f32,a2:f32)->f32 {
  return 2.0*nv/(nv+sqrt(a2+(1.0-a2)*nv*nv));
}
struct Bsdf { value:vec3f, pdf:f32 }
fn evaluate(t:Triangle,n:vec3f,v:vec3f,l:vec3f)->Bsdf {
  let nl=max(0.0,dot(n,l)); let nv=max(0.0,dot(n,v));
  if(nl<=0.0||nv<=0.0){return Bsdf(vec3f(0),0);}
  if(t.c.w==0.0){return Bsdf(t.albedo.xyz/PI,nl/PI);}
  let h=normalize(v+l);
  let nh=clamp(dot(n,h),0.0,1.0); let vh=clamp(dot(v,h),0.0,1.0);
  let a2=pow(t.a.w,4.0);
  let f0=mix(vec3f(0.04),t.albedo.xyz,t.b.w);
  let f=f0+(vec3f(1)-f0)*pow(1.0-vh,5.0);
  let diffuse=(vec3f(1)-f)*(1.0-t.b.w)*t.albedo.xyz/PI;
  let d=ggxD(nh,a2);
  let spec=f*d*smith(nv,a2)*smith(nl,a2)/max(4.0*nv*nl,1e-12);
  let specPdf=d*nh/max(4.0*vh,1e-12);
  return Bsdf(diffuse+spec,0.5*(nl/PI+specPdf));
}
fn sampleDirection(t:Triangle,n:vec3f,v:vec3f,state:ptr<function,u32>)->vec3f {
  if(t.c.w!=0.0){
    if(random(state)<0.5){
      let u=random(state); let phi=2.0*PI*random(state);
      let a2=pow(t.a.w,4.0);
      let z=sqrt((1.0-u)/((1.0-u)+a2*u));
      let h=localDirection(n,z,phi);
      if(dot(v,h)<=0.0){return -n;}
      return reflect(-v,h);
    }
  }
  return hemisphere(n,state);
}
fn powerWeight(a:f32,b:f32)->f32 {
  let ratio=a/max(a,b);
  let other=b/max(a,b);
  return ratio*ratio/(ratio*ratio+other*other);
}
@compute @workgroup_size(8,8)
fn main(@builtin(global_invocation_id) id:vec3u){
  if(id.x>=cfg.size.x||id.y>=cfg.size.y){return;}
  let pixel=id.y*cfg.size.x+id.x;
  var state=pixel*9781u+cfg.size.z*6271u+cfg.size.w*13007u;
  let uv=(vec2f(id.xy)+vec2f(random(&state),random(&state)))/vec2f(cfg.size.xy);
  var o=cfg.origin.xyz;
  var d=normalize(cfg.forward.xyz+(2.0*uv.x-1.0)*cfg.right.xyz+(1.0-2.0*uv.y)*cfg.up.xyz);
  var weight=vec3f(1); var radiance=vec3f(0);
  var missWeight=1.0;
  let skyActive=any(cfg.sky.xyz>vec3f(0));
  for(var bounce=0u;bounce<8u;bounce++){
    let hit=trace(o,d);
    if(hit.index==0xffffffffu){radiance+=weight*cfg.sky.xyz*missWeight;break;}
    let t=triangles[hit.index];
    radiance+=weight*t.emission.xyz;
    var n=normalize(cross(t.b.xyz-t.a.xyz,t.c.xyz-t.a.xyz));
    if(dot(n,d)>0.0){n=-n;}
    let v=-d;
    o=o+d*hit.distance+n*0.0002;
    // Delta directional light is only sampled explicitly, never via BSDF MIS.
    let sun=cfg.sunDirection.xyz;
    let sunCos=dot(n,sun);
    if(sunCos>0.0&&any(cfg.sunIrradiance.xyz>vec3f(0))){
      if(trace(o,sun).index==0xffffffffu){
        radiance+=weight*evaluate(t,n,v,sun).value*cfg.sunIrradiance.xyz*sunCos;
      }
    }
    // Constant environment NEE uses uniform hemisphere density. The last
    // vertex has no continuation technique, so its environment weight is one.
    if(skyActive){
      let l=localDirection(n,random(&state),2.0*PI*random(&state));
      let e=evaluate(t,n,v,l);
      if(trace(o,l).index==0xffffffffu){
        var mis=1.0;
        if(bounce<7u){mis=powerWeight(ENV_PDF,e.pdf);}
        radiance+=weight*e.value*cfg.sky.xyz*(max(0.0,dot(n,l))*mis/ENV_PDF);
      }
    }
    if(bounce==7u){break;}
    d=sampleDirection(t,n,v,&state);
    let e=evaluate(t,n,v,d);
    if(e.pdf<=0.0){break;}
    weight*=e.value*(max(0.0,dot(n,d))/e.pdf);
    if(all(weight==vec3f(0))){break;}
    missWeight=powerWeight(e.pdf,ENV_PDF);
  }
  if(cfg.size.z==0u){image[pixel]=vec4f(radiance,1);}
  else {let old=image[pixel].xyz; image[pixel]=vec4f(old+(radiance-old)/f32(cfg.size.z+1u),1);}
}
`;

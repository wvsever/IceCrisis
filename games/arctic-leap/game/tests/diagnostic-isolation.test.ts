import { describe, expect, it } from 'vitest';
import { Color, DirectionalLight, Fog, Group, Mesh, Scene, Texture } from 'three';
import { DiagnosticIsolation, ISOLATED_BACKGROUND } from '../src/rendering/diagnostic-isolation';

function fixture() {
  const scene = new Scene(), bear = new Group(), terrain = new Group(), water = new Mesh(), sky = new Mesh(),
    effects = new Group(), overlay = new Group(), sun = new DirectionalLight(0xffffff, 2), environment = new Texture();
  scene.add(bear, terrain, water, sky, effects, sun, sun.target, overlay);
  scene.environment = environment; scene.fog = new Fog(0xffffff, 1, 10);
  bear.position.set(1,2,3);
  return {scene,bear,terrain,water,sky,effects,overlay,sun,environment};
}
describe('isolated diagnostic scene', () => {
  it('retains the actual bear, lighting and optional overlay and hides every other root', () => {
    const f=fixture(), original=f.bear.position.toArray();
    const isolation=new DiagnosticIsolation(f.scene,f.bear,f.overlay);
    expect(isolation.observe()).toMatchObject({mode:'isolated',backgroundLinearRGB:[ISOLATED_BACKGROUND,ISOLATED_BACKGROUND,ISOLATED_BACKGROUND],
      hiddenRootCount:4,visibleBearRoot:true,visibleOverlay:true,fogDisabled:true,environmentLightingRetained:true});
    expect(f.bear.position.toArray()).toEqual(original);
    expect(f.bear.parent).toBe(f.scene);expect(f.scene.environment).toBe(f.environment);
    expect(f.sun.visible).toBe(true);
    for(const root of [f.terrain,f.water,f.sky,f.effects]) expect(root.visible).toBe(false);
  });
  it('rejects contamination, then reapplies isolation after scene updates', () => {
    const f=fixture(), isolation=new DiagnosticIsolation(f.scene,f.bear,null);
    f.effects.visible=true;
    expect(()=>isolation.observe()).toThrow('Unexpected');
    isolation.apply();
    expect(isolation.observe().visibleOverlay).toBe(false);
    const unknown=new Group();f.scene.add(unknown);
    expect(()=>isolation.observe()).toThrow('Unexpected');
    isolation.apply();expect(unknown.visible).toBe(false);
    f.scene.background=new Color(1,0,0);
    expect(()=>isolation.observe()).toThrow('Unexpected');
  });
  it('fails closed without actual scene ownership and reference illumination', () => {
    const f=fixture();
    expect(()=>new DiagnosticIsolation(f.scene,new Group(),null)).toThrow('actual game scene');
    f.scene.environment=null;
    expect(()=>new DiagnosticIsolation(f.scene,f.bear,null)).toThrow('reference sun');
  });
});

import { PB09_SCOPE, pb09Cases } from './pb09-receipt-contract.mjs';

// Synthetic contract-only data. Never emitted as renderer evidence.
export function syntheticPb09(head, backend) {
  const glb='a'.repeat(64), levels='b'.repeat(64);
  const slot = () => ({metalness:0,mapsPreserved:true});
  const dielectric = () => ({coat:[slot()],mouth:[slot()],shell:slot()});
  const frames=pb09Cases.map((item,i)=>{
    const close=item.distance==='close', far=item.distance==='far';
    const meters=close?3:far?12:5.4, layers=far?9:16;
    const repeat=item.name==='close-repeat', changed=item.compare&&!repeat;
    const pixel=(repeat?'1':(i+1).toString(16)).repeat(64);
    return { ...item, actual:backend, meters, duration:2, poseTime:2*item.phase,
      camera:[meters,0,0], sun:[item.angle,1,1], width:320,height:240,
      dielectric:dielectric(),locks:1,shellLayers:layers,shellBudget:16,draws:3,triangles:layers*100,
      submissionMs:1,completedMs:2,comparison:item.compare?{reference:item.compare,meanAbsoluteRgb:changed?0.25:0,changedPixels:changed?100:0}:null,
      readback:{sha256:pixel,bytes:320*240*4,distinctColors:5},
      file:item.name+'.png',pngSha256:pixel };
  });
  return {head,requested:backend,actual:backend,status:'rendered',browser:'synthetic',
    scope:PB09_SCOPE,asset:{status:'ready',actual:backend,glbSha256:glb,levelsSha256:levels,scale:2,locks:1,clips:['walk'],dielectric:dielectric()},
    identity:{approvedGlbSha256:glb,localGlbSha256:glb,localLevelsSha256:levels},frames,errors:[],external:[],failedResources:[]};
}

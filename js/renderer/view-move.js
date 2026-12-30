// Moves and zooms the view by pixels of the screen, in every kind of view. For fingers, and for a panel that would cover a part.
import {drainOrbitMotion} from './cad-camera-fit.js';
/** Length of one pixel in the plane through the point the view turns about. */
function unit(r){const c=r._camera,h=Math.max(r._renderer.domElement.clientHeight,1);return c.isOrthographicCamera?(c.top-c.bottom)/(c.zoom||1)/h:2*c.position.distanceTo(r._controls.target)*Math.tan(c.fov*Math.PI/360)/h;}
function shift(r,x,y){
 const c=r._camera;c.updateMatrix();const move=c.position.clone().setFromMatrixColumn(c.matrix,0).multiplyScalar(x);move.add(c.position.clone().setFromMatrixColumn(c.matrix,1).multiplyScalar(y));
 c.position.add(move);r._controls.target.add(move);
}
const done=r=>{r._controls.update();r._controls.dispatchEvent({type:'change'});r._renderDirty=true;};
/** The drawing follows the finger: dx to the right and dy down. */
export function panView(r,dx,dy){if(!r||r._viewLocked||!dx&&!dy)return;drainOrbitMotion(r);const u=unit(r);shift(r,-dx*u,dy*u);done(r);}
/** Bigger by `factor`; what lies under the point (x,y) of the window stays there. */
export function zoomView(r,factor,x,y){
 if(!r||r._viewLocked||!(factor>0)||!Number.isFinite(factor)||factor===1)return;drainOrbitMotion(r);const c=r._camera,k=r._controls,b=r._renderer.domElement.getBoundingClientRect(),before=unit(r);
 if(c.isOrthographicCamera){c.zoom=Math.min(k.maxZoom??Infinity,Math.max(k.minZoom??0,c.zoom*factor));c.updateProjectionMatrix();}
 else c.position.sub(k.target).multiplyScalar(1/factor).add(k.target);
 const d=before-unit(r);shift(r,(x-b.left-b.width/2)*d,(b.top+b.height/2-y)*d);done(r);
}

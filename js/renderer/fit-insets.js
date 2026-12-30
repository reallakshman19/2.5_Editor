// WT-01 E-19: the stage's bottom dock (CMD bar + status) is drawn over the canvas, so a fit that
// uses the whole canvas height hides the bottom of the model behind it. The fit uses the band
// of the canvas the dock leaves visible, and centres the model in that band.
export function overlapInsets(canvasRect,overlayRects=[]){
 let top=0,bottom=0;const H=canvasRect.bottom-canvasRect.top;
 for(const o of overlayRects){
  if(!o||o.bottom<=canvasRect.top||o.top>=canvasRect.bottom||o.right<=canvasRect.left||o.left>=canvasRect.right)continue;
  const width=Math.min(o.right,canvasRect.right)-Math.max(o.left,canvasRect.left);
  if(width<(canvasRect.right-canvasRect.left)*0.5)continue; // only bands across most of the canvas
  if(o.top-canvasRect.top>H/2)bottom=Math.max(bottom,canvasRect.bottom-o.top);else top=Math.max(top,o.bottom-canvasRect.top);
 }
 return {top:Math.max(0,top),bottom:Math.max(0,bottom)};
}
/** Scale for the frustum half-height and the screen shift (px, positive = model moves up). */
export function insetFit(heightPx,insets){
 const visible=Math.max(heightPx-insets.top-insets.bottom,heightPx*0.4);
 return {scale:heightPx/visible,shiftPx:(insets.bottom-insets.top)/2};
}
const EDGE=8;
/** The part of the canvas that nothing covers: below the view buttons, left of an open side panel, above the dock. */
export function stageInsets(container){
 const stage=container?.closest?.('#hifi-viewer-stage')||container?.parentElement,c=container?.getBoundingClientRect?.();if(!c)return {top:0,bottom:0,left:0,right:0};
 const seen=e=>{const r=e?.getBoundingClientRect?.();return r&&r.width>0&&r.height>0&&r.bottom>c.top&&r.top<c.bottom&&r.right>c.left&&r.left<c.right?r:null;},find=q=>seen(stage?.querySelector?.(q));
 const out={...overlapInsets(c,[...(stage?.querySelectorAll?.('#hifi-stage-bottom-dock')||[])].map(e=>e.getBoundingClientRect())),left:0,right:0},buttons=find('#hifi-viewer-toolbar'),side=seen(stage?.closest?.('#hifi-viewer-workspace')?.querySelector('#hifi-inspector-shell:not(.collapsed)'));
 if(buttons)out.top=Math.max(out.top,buttons.bottom-c.top+EDGE);if(side&&side.left>c.left+(c.right-c.left)*.4)out.right=c.right-side.left+EDGE;
 return out;
}
/** Half the height of the view for a box of w by h, and how far the box moves from the middle (px, right and up). */
export function fitInside(width,height,insets,w,h,margin=0.04){
 const vw=Math.max(width-insets.left-insets.right,width*.4),vh=Math.max(height-insets.top-insets.bottom,height*.4);
 return {radius:Math.max(h/2*height/vh,w/2*height/vw)*(1+margin),right:(insets.left-insets.right)/2,up:(insets.bottom-insets.top)/2};
}

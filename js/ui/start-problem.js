// The page can load while the editor itself did not start. Then the page says so, in place of the drawing area.
const hasWebGL=doc=>{try{const c=doc.createElement('canvas');return Boolean(c.getContext('webgl2')||c.getContext('webgl'));}catch{return false;}};
export function startProblemText(error,webgl){
 return webgl?{title:'The editor did not start',text:'Reload the page. If this stays, send this message with your report: '+String(error?.message||error)}
  :{title:'The drawing area needs 3D graphics',text:'WebGL is off or not available in this browser, so nothing can be drawn. Turn on hardware acceleration in the browser settings and reload the page, or open the editor in another browser or on another computer.'};
}
export function showStartProblem(error,doc=document){
 const {title,text}=startProblemText(error,hasWebGL(doc)),box=doc.createElement('div'),head=doc.createElement('strong'),body=doc.createElement('p');
 head.textContent=title;body.textContent=text;box.id='hifi-start-problem';box.setAttribute('role','alert');box.append(head,body);
 Object.assign(box.style,{position:'absolute',inset:'0',margin:'auto',width:'min(440px,calc(100% - 40px))',height:'max-content',padding:'18px 20px',borderRadius:'8px',background:'#1e293b',color:'#f1f5f9',border:'1px solid #f59e0b',font:'14px/1.5 system-ui,sans-serif',zIndex:'5'});
 (doc.getElementById('hifi-viewer-canvas')||doc.body).append(box);
 const status=doc.getElementById('hifi-status-text');if(status)status.textContent=title;
 return box;
}

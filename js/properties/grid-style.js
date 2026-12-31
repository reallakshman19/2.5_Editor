const CSS=`
.prop-grid{display:block;font:normal 12.5px var(--font-inter);color:var(--text-primary)}
.prop-grid header{display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin:0 0 6px}.prop-grid header strong{flex:1 1 auto;min-width:0;font-size:14px;overflow-wrap:anywhere}
.prop-grid [hidden]{display:none!important}
#hifi-viewer-inspector .prop-grid :is(input,select,textarea),.prop-grid :is(input,select,textarea){box-sizing:border-box;width:100%;min-width:0;min-height:26px;height:26px;margin:0;padding:2px 6px;border:1px solid transparent;border-radius:4px;background:transparent;color:inherit;font:inherit}
#hifi-viewer-inspector .prop-grid textarea,.prop-grid textarea{height:auto;min-height:54px;resize:vertical}
#hifi-viewer-inspector .prop-grid header select{width:auto;max-width:52%;border-color:var(--steel);background:var(--bg-2)}
#hifi-viewer-inspector .prop-grid>input[type=search]{height:30px;border-color:var(--steel);background:var(--bg-0);margin-bottom:6px}
.prop-grid :is(.prop-only,.prop-extra,.prop-button){min-height:26px;height:auto;padding:3px 9px;border:1px solid var(--steel);border-radius:5px;background:var(--bg-2);color:inherit;font:inherit;cursor:pointer}
.prop-grid :is(.prop-only,.prop-extra,.prop-button):hover{background:var(--bg-3)}
.prop-group{border-top:1px solid var(--steel)}.prop-group>summary{padding:7px 2px 5px;font-weight:600;font-size:12px;color:var(--text-secondary);cursor:pointer}
.prop-row{position:relative;display:grid!important;grid-template-columns:minmax(0,44%) minmax(0,1fr) auto 15px;gap:0 3px!important;align-items:center;min-height:28px;border-radius:4px}
.prop-row:hover{background:var(--bg-2)}.prop-row:focus-within{background:var(--bg-2)}
#hifi-viewer-inspector .prop-row:is(:hover,:focus-within) .prop-value :is(input,select,textarea){border-color:var(--steel);background:var(--bg-0)}
#hifi-viewer-inspector .prop-row .prop-value :is(input,select,textarea):focus-visible{outline:2px solid var(--amber);outline-offset:-1px}
.prop-name{padding:2px 2px 2px 4px;color:var(--text-secondary);line-height:1.25;overflow-wrap:break-word;hyphens:manual}
.prop-value{display:flex;align-items:center;gap:4px;min-width:0}.prop-value output{display:block;min-height:20px;line-height:20px;padding:0 7px;overflow-wrap:anywhere}
.prop-row.is-axis .prop-name{text-align:right;padding-right:6px}
.prop-dot{flex:none;width:12px;height:12px;border-radius:3px;border:1px solid var(--steel-light)}
.prop-row.is-varied .prop-value,.prop-row.is-varied ::placeholder{font-style:italic;color:var(--text-secondary);opacity:1}
#hifi-viewer-inspector .prop-grid .prop-value select{padding:2px 2px 2px 2px;text-overflow:ellipsis}
.prop-grid ::placeholder{color:color-mix(in srgb,var(--text-secondary) 86%,var(--bg-1));opacity:1}
.prop-value:has(.prop-extra){flex-wrap:wrap;padding-bottom:3px}#hifi-viewer-inspector .prop-value:has(.prop-extra) input{flex:1 0 100%}
/* What stands below the grid uses the same letters. */
#hifi-viewer-inspector .property-panel-rest{font:normal 12.5px var(--font-inter)}#hifi-viewer-inspector .property-panel-rest :is(button,input,select,textarea,summary,table,th,td,dt,dd,span,div,strong,h3,h4){font-family:inherit}
#hifi-viewer-inspector .property-panel-rest .panel-section-title{font-size:12px;font-weight:600;letter-spacing:0;text-transform:none;color:var(--text-secondary)}#hifi-viewer-inspector .property-panel-rest .panel-label{color:var(--text-secondary)}#hifi-viewer-inspector .property-panel-rest .row-highlight td{color:var(--text-primary)}
.prop-grid{--red-err:#f87171}
[data-theme=light] .prop-grid{--yellow-warn:#92400e;--red-err:#b91c1c}
#hifi-viewer-inspector .prop-source,.prop-source{max-width:66px;min-height:0;height:auto;padding:1px 5px;border:0;border-radius:8px;background:var(--bg-3);color:var(--text-secondary);font:inherit;font-size:10.5px;line-height:1.35;cursor:pointer}
.prop-source:disabled{cursor:default}.prop-source:not(:disabled):hover{text-decoration:underline}
.prop-source[data-source=own]{color:var(--text-primary);font-weight:600}.prop-source[data-source=none]{background:transparent}
.prop-source[data-source=guess]{background:var(--amber-dim);color:#fff;font-weight:600}
.prop-row.is-guess .prop-value :is(input,select,output){color:var(--yellow-warn);font-style:italic}
#hifi-viewer-inspector .prop-pin,.prop-pin{width:15px;min-height:0;height:22px;padding:0;border:0;background:transparent;color:var(--text-muted);font-size:12px;cursor:pointer;opacity:0}.prop-row:is(:hover,:focus-within) .prop-pin,.prop-pin[aria-pressed=true]{opacity:1}
.prop-error{grid-column:1/-1;padding:2px 6px 5px;color:var(--red-err)}.prop-row.is-problem .prop-value :is(input,select,textarea){border-color:var(--red-err)!important}
.prop-status{margin:8px 2px;color:var(--text-secondary)}.prop-status.is-problem{color:var(--red-err)}.prop-empty{color:var(--text-secondary);margin:10px 4px}
.prop-palette{position:fixed;z-index:90;padding:10px;background:var(--bg-1);border:1px solid var(--steel-light);border-radius:8px;box-shadow:var(--shadow-lg);color:var(--text-primary);font-size:12px}
.prop-palette div{display:grid;grid-template-columns:repeat(24,13px);gap:1px;margin-bottom:8px}.prop-palette div button{width:13px;height:13px;min-height:0;padding:0;border:0;cursor:pointer}.prop-palette div button:is(:hover,:focus-visible){outline:2px solid var(--amber)}
.prop-palette label{display:flex;gap:8px;align-items:center}
`;
export function gridStyle(){if(document.getElementById('prop-grid-style'))return;const s=document.createElement('style');s.id='prop-grid-style';s.textContent=CSS;document.head.append(s);}

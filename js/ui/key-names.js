// Shortcuts as they are kept ("ctrl+shift+KeyK") and as they are shown.
export const keyText=k=>k?k.split('+').map(p=>({ctrl:'Ctrl',alt:'Alt',shift:'Shift'})[p]||p.replace(/^(Key|Digit)/,'')).join('+'):'';

// What can be typed in a number field: a number, a sum such as 1500+2*250, a length with its unit such as 6in or 1.2m,
// and, for many parts at once, a change of the value that each has: +=100, -=25, *=2 or /=2. Nothing is ever run as code.
const LENGTH={mm:1,cm:10,m:1000,in:25.4,'"':25.4,ft:304.8,"'":304.8};
/** The value of a sum, or NaN with a reason in `error`. `unit` is 'mm' where lengths with their own unit are allowed. */
export function calculate(text,{unit=''}={}){
 const source=String(text??'').trim().replace(/[×✕]/g,'*').replace(/÷/g,'/').replace(/−/g,'-').replace(/(\d),(?=\d)/g,'$1.');let at=0;
 const fail=why=>{throw Error(why);},space=()=>{while(source[at]===' ')at++;},eat=c=>{space();if(source[at]!==c)return false;at++;return true;};
 function atom(){
  space();if(eat('-'))return -atom();if(eat('+'))return atom();
  if(eat('(')){const v=sum();if(!eat(')'))fail('A bracket is not closed');return v;}
  const m=/^(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?/i.exec(source.slice(at));if(!m)fail(at<source.length?'“'+source.slice(at)+'” is not a number':'Something is missing at the end');
  at+=m[0].length;let v=Number(m[0]);space();
  const u=/^(?:mm|cm|m|in|ft|"|')(?![a-z])/i.exec(source.slice(at))?.[0].toLowerCase();
  if(u){if(unit!=='mm')fail('This value has no length unit');at+=u.length;v*=LENGTH[u];}
  return v;
 }
 function product(){let v=atom();for(;;){if(eat('*'))v*=atom();else if(eat('/')){const d=atom();if(!d)fail('Nothing can be divided by 0');v/=d;}else return v;}}
 function sum(){let v=product();for(;;){if(eat('+'))v+=product();else if(eat('-'))v-=product();else return v;}}
 try{if(!source)fail('Enter a number');const v=sum();space();if(at<source.length)fail('“'+source.slice(at)+'” is not a number');if(!Number.isFinite(v))fail('Enter a number');return {value:Math.round(v*1e9)/1e9};}
 catch(e){return {value:NaN,error:e.message};}
}
/**
 * Reads what was typed. {apply(old)} gives the new value of a part from the one it has; `each` says that the parts
 * keep different values. {error} says what is wrong. An empty text is {empty:true}.
 */
export function readNumber(text,{unit='',min=null,max=null,above=null,integer=false}={}){
 const t=String(text??'').trim();if(!t)return {empty:true};
 const m=/^([+\-*/])=\s*(.+)$/.exec(t),{value,error}=calculate(m?m[2]:t.replace(/^=/,''),{unit:m&&/[*/]/.test(m[1])?'':unit});if(error)return {error};
 if(m?.[1]==='/'&&!value)return {error:'Nothing can be divided by 0'};
 const change={'+':v=>v+value,'-':v=>v-value,'*':v=>v*value,'/':v=>v/value}[m?.[1]]||(()=>value);
 const check=v=>!Number.isFinite(v)?'There is no value to change yet':integer&&!Number.isInteger(v)?'Enter a whole number':above!==null&&!(v>above)?'Enter more than '+above:min!==null&&v<min?'Not less than '+min:max!==null&&v>max?'Not more than '+max:'';
 const apply=old=>{const v=Math.round(change(old===null||old===undefined||old===''?NaN:Number(old))*1e9)/1e9;const wrong=check(m?v:value);if(wrong)throw Error(wrong);return m?v:value;};
 if(!m){const wrong=check(value);if(wrong)return {error:wrong};}
 return {apply,each:Boolean(m),value:m?null:value};
}
/** A number as it is shown: no more digits than are needed, never 0.30000000000000004. */
export const showNumber=(v,digits=3)=>v===null||v===undefined||v===''?'':typeof v==='number'?Number.isFinite(v)?String(Math.round(v*10**digits)/10**digits+0):'':String(v);

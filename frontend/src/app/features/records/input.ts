// Text and exact decimal rules shared by record forms.
export const clean=(s:string)=>s.normalize('NFC').trim();
export const pricePattern=/^(?:0|[1-9]\d{0,9})(?:\.\d{1,6})?$/;
export const quantityPattern=/^(?:0|[1-9]\d{0,8})(?:\.\d{1,3})?$/;
export const decimal=(s:string)=>{ const v=s.trim(); return v.includes('.')?v.replace(/\.?0+$/,''):v; };
export function textIssue(s:string,max:number,required=false) {
  return /[\p{Cc}\p{Cs}]/u.test(s)?'Remove control characters.':required && !clean(s)?'This field is required.':
    Array.from(clean(s)).length>max?'Use at most '+max+' characters.':'';
}

import * as records from '../../common/record-security';

export { canonical, confirmation, confirmed, digest, same } from '../../common/record-security';
const purpose='customers.cursor.v1';
export const encodeCursor=(key:Buffer,scope:unknown,anchor:string[])=>records.encodeCursor(purpose,key,scope,anchor);
export const decodeCursor=(key:Buffer,scope:unknown,token:unknown)=>records.decodeCursor(purpose,key,scope,token);

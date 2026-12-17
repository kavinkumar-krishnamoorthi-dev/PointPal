import '../config/runtime-env';
import mongoose from 'mongoose';
import { approvedMigrationUri } from './local-uri';
import { schemas } from './schemas';
async function run(){
 const uri=process.env.MONGODB_URI;
 if(!uri || process.env.NODE_ENV!=='development') throw new Error('Development URI and NODE_ENV required');
 await mongoose.connect(approvedMigrationUri(uri, 'pointpal_dev'),{autoIndex:false,autoCreate:false});
 try { if(mongoose.connection.name!=='pointpal_dev') throw new Error('Only pointpal_dev allowed');
 const hello = await mongoose.connection.db!.command({hello:1});
 if (hello.setName !== 'rs0' || !hello.isWritablePrimary) throw new Error('Expected local rs0 writable primary');
 for(const [name,schema] of Object.entries(schemas)){const model=mongoose.model(name,schema);await model.createCollection();await model.createIndexes();console.log(name);}
 } finally {await mongoose.disconnect();}
}
run().catch(()=>{console.error('Local index initialization failed');process.exitCode=1});

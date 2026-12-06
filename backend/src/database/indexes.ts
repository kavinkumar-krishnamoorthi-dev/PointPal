import 'dotenv/config';
import mongoose from 'mongoose';
import { schemas } from './schemas';
async function run(){
 const uri=process.env.MONGODB_URI;
 if(!uri || process.env.NODE_ENV!=='development') throw new Error('Development URI and NODE_ENV required');
 await mongoose.connect(uri,{autoIndex:false});
 try { if(mongoose.connection.name!=='pointpal_dev') throw new Error('Only pointpal_dev allowed');
 for(const [name,schema] of Object.entries(schemas)){const model=mongoose.model(name,schema);await model.createCollection();await model.createIndexes();console.log(name);}
 } finally {await mongoose.disconnect();}
}
run().catch(e=>{console.error(e.message);process.exit(1)});

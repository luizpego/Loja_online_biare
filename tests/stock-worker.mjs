import { parentPort, workerData } from 'node:worker_threads';
import { openDb } from '../src/db.mjs';
import { placeOrder } from '../src/commerce.mjs';
const db=openDb(workerData.databasePath);
parentPort.postMessage({ready:true});
parentPort.once('message',()=>{
  try{const order=placeOrder(db,{demoMode:true,shipping:{enabled:false}},workerData.userId,workerData.input);parentPort.postMessage({success:true,id:order.id});}
  catch(error){parentPort.postMessage({success:false,code:error.code,message:error.message});}
  finally{db.close();parentPort.close();}
});

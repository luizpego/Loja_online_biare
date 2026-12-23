import { openDb } from '../src/db.mjs';
import { getConfig } from '../src/config.mjs';
import { installCommerceSchema } from '../src/commerce-schema.mjs';
import { expireReservations } from '../src/commerce.mjs';
const config=getConfig();const db=openDb(config.databasePath);
try{installCommerceSchema(db);console.log(`${expireReservations(db)} reservas expiradas.`);}finally{db.close();}

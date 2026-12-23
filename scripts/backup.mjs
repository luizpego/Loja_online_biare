import { mkdir, chmod } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { openDb } from '../src/db.mjs';
import { getConfig } from '../src/config.mjs';

export async function backupDatabase(db, destination) {
  const resolved=path.resolve(destination);
  await mkdir(path.dirname(resolved),{recursive:true});
  // VACUUM INTO produz uma cópia consistente incluindo transações confirmadas no WAL.
  db.prepare('VACUUM INTO ?').run(resolved);
  await chmod(resolved,0o600);
  return resolved;
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  const config=getConfig();const db=openDb(config.databasePath);
  try {console.log(await backupDatabase(db,process.argv[2]||`backups/biare-${new Date().toISOString().replace(/[:.]/g,'-')}.sqlite`));}
  finally{db.close();}
}

import { DatabaseSync } from 'node:sqlite';
import { copyFile, mkdir } from 'node:fs/promises';
import { constants } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export async function restoreBackup(source,destination){
  const sourcePath=path.resolve(source);const targetPath=path.resolve(destination);
  if(sourcePath===targetPath)throw new Error('Origem e destino devem ser diferentes.');
  const check=new DatabaseSync(sourcePath,{readOnly:true});
  try{if(check.prepare('PRAGMA integrity_check').get().integrity_check!=='ok'||check.prepare('PRAGMA foreign_key_check').all().length)throw new Error('Backup reprovado nas verificações de integridade.');}
  finally{check.close();}
  await mkdir(path.dirname(targetPath),{recursive:true});
  await copyFile(sourcePath,targetPath,constants.COPYFILE_EXCL);
  return targetPath;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  if(!process.argv[2]||!process.argv[3])throw new Error('Uso: node scripts/restore-backup.mjs backup.sqlite novo-destino.sqlite. O destino não pode existir.');
  console.log(await restoreBackup(process.argv[2],process.argv[3]));
}

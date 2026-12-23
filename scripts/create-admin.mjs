import readline from 'node:readline/promises';
import { stdin, stdout } from 'node:process';
import { randomUUID } from 'node:crypto';
import argon2 from 'argon2';
import * as OTPAuth from 'otpauth';
import { getConfig } from '../src/config.mjs';
import { openDb } from '../src/db.mjs';
import { protectTotpSecret, passwordHashOptions } from '../src/auth.mjs';

if (!stdin.isTTY) throw new Error('Execute em um terminal interativo. Senhas não são aceitas em argumentos ou variáveis de ambiente.');
const config = getConfig();
const db = openDb(config.databasePath);
const prompt = readline.createInterface({ input: stdin, output: stdout });
try {
  const email = (await prompt.question('E-mail administrativo: ')).trim().toLowerCase();
  const name = (await prompt.question('Nome: ')).trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || name.length < 2 || name.length > 100) throw new Error('Nome ou e-mail inválidos.');
  if (db.prepare('SELECT id FROM users WHERE email = ?').get(email)) throw new Error('Este e-mail já está cadastrado. Use uma conta administrativa dedicada.');
  // A leitura raw impede que a senha seja ecoada no terminal ou fique no histórico.
  prompt.close();
  async function secretQuestion(label) {
    stdout.write(label);
    stdin.setRawMode(true); stdin.resume(); stdin.setEncoding('utf8');
    return new Promise((resolve, reject) => {
      let value = '';
      function onData(chunk) {
        for (const character of chunk) {
          if (character === '\u0003') { cleanup(); reject(new Error('Operação cancelada.')); return; }
          if (character === '\r' || character === '\n') { cleanup(); resolve(value); return; }
          if (character === '\u007f' || character === '\b') value = value.slice(0,-1);
          else if (character >= ' ') value += character;
        }
      }
      function cleanup() { stdin.off('data', onData); stdin.setRawMode(false); stdin.pause(); stdout.write('\n'); }
      stdin.on('data', onData);
    });
  }
  const password = await secretQuestion('Senha (mínimo 12 caracteres, oculta): ');
  const confirmation = await secretQuestion('Confirme a senha: ');
  if (password !== confirmation || password.length < 12 || password.length > 128) throw new Error('A senha não confere ou não atende ao tamanho permitido.');
  const totp = new OTPAuth.TOTP({ issuer: 'Biarê', label: email, algorithm: 'SHA1', digits: 6, period: 30, secret: new OTPAuth.Secret({ size: 20 }) });
  stdout.write(`\nCadastre esta chave no autenticador e mantenha-a em um cofre seguro:\n${totp.secret.base32}\n\nURI de cadastro: ${totp.toString()}\n`);
  const verificationPrompt = readline.createInterface({ input: stdin, output: stdout });
  const token = (await verificationPrompt.question('Código atual do autenticador para confirmar o cadastro: ')).trim();
  verificationPrompt.close();
  if (!/^\d{6}$/.test(token) || totp.validate({ token, window: 1 }) === null) throw new Error('Código inválido. A conta não foi criada.');
  const id = randomUUID();
  db.prepare('INSERT INTO users(id,name,email,password_hash,role,totp_secret,created_at) VALUES(?,?,?,?,?,?,?)').run(id,name,email,await argon2.hash(password,passwordHashOptions),'admin',protectTotpSecret(totp.secret.base32,config),new Date().toISOString());
  db.prepare('INSERT INTO auth_audit(id,user_id,action,created_at) VALUES(?,?,?,?)').run(randomUUID(),id,'admin.bootstrap',new Date().toISOString());
  stdout.write('\nAdministrador criado. O código do autenticador será exigido a cada entrada.\n');
} finally {
  prompt.close();
  db.close();
}

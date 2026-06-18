import 'dotenv/config';
import { createClient, createAccount } from 'genlayer-js';
import * as chains from 'genlayer-js/chains';

const hash = process.argv[2];
if (!hash) {
  console.error('usage: node scripts/receipt.mjs <txhash>');
  process.exit(1);
}

const chain = chains[process.env.GENLAYER_NETWORK || 'testnetBradbury'];
const account = createAccount(process.env.DEPLOYER_PRIVATE_KEY);
const client = createClient({ chain, account });

const DECIDED = new Set([
  'ACCEPTED',
  'FINALIZED',
  'UNDETERMINED',
  'LEADER_TIMEOUT',
  'VALIDATORS_TIMEOUT',
]);

console.log(`Polling ${hash} on ${chain.name ?? 'chain'} ...`);

for (let i = 0; i < 40; i++) {
  let tx;
  try {
    tx = await client.getTransaction({ hash });
  } catch (e) {
    console.log(new Date().toISOString(), 'getTransaction error:', e?.message || e);
    await new Promise((r) => setTimeout(r, 6000));
    continue;
  }
  const name = tx?.statusName ?? tx?.status;
  const addr = tx?.data?.contractAddress ?? tx?.contractAddress ?? tx?.recipient;
  console.log(new Date().toISOString(), 'status:', name, '| addr:', addr);

  if (DECIDED.has(String(name))) {
    console.log('\nDECIDED:', name);
    console.log('CONTRACT ADDRESS:', addr);
    process.exit(0);
  }
  await new Promise((r) => setTimeout(r, 6000));
}

console.log('\nStill not decided after polling window. Re-run this script with the same hash.');

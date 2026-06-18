import 'dotenv/config';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createClient, createAccount } from 'genlayer-js';
import * as chains from 'genlayer-js/chains';
import { TransactionStatus } from 'genlayer-js/types';

const NETWORK = process.env.GENLAYER_NETWORK || 'testnetBradbury';
const chain = chains[NETWORK];
if (!chain) {
  console.error(
    `Unknown network "${NETWORK}". Use one of: localnet | studionet | testnetAsimov | testnetBradbury`,
  );
  process.exit(1);
}

const pk = process.env.DEPLOYER_PRIVATE_KEY;
if (!pk || !/^0x[0-9a-fA-F]{64}$/.test(pk)) {
  console.error('DEPLOYER_PRIVATE_KEY missing or malformed (expected 0x + 64 hex chars).');
  process.exit(1);
}

const account = createAccount(pk);
const client = createClient({ chain, account });

const codePath = fileURLToPath(new URL('../contracts/alpha_hunter.py', import.meta.url));
const code = readFileSync(codePath, 'utf8');

console.log(`Deploying AlphaHunter to ${NETWORK} as ${account.address} ...`);
const txHash = await client.deployContract({ account, code, args: [] });
console.log('   tx:', txHash);

// Bradbury consensus can take a few minutes; poll generously (5s x 90 = 7.5 min).
let receipt;
try {
  receipt = await client.waitForTransactionReceipt({
    hash: txHash,
    status: TransactionStatus.ACCEPTED,
    interval: 5000,
    retries: 90,
  });
} catch {
  console.warn('   Still pending after the wait window — recover later with:');
  console.warn(`   node scripts/receipt.mjs ${txHash}`);
  process.exit(1);
}

const address = receipt?.data?.contractAddress ?? receipt?.contractAddress ?? receipt?.recipient;
if (!address) {
  console.error('Deploy accepted but no contract address found on receipt:', receipt);
  process.exit(1);
}

console.log('\n✅ Deployed at:', address);
console.log('   Set NEXT_PUBLIC_CONTRACT_ADDRESS in web/.env.local (and in Vercel) to this value.');

/**
 * Prints a valid mock-payment callback (body + x-signature) for manual testing.
 *   npm run sign-callback -- <orderId> <amount> [success|failed] [transactionRef]
 * The signature is over the EXACT body string printed below, so send that string unchanged (do not re-format it).
 */
import { config } from 'dotenv';
import { createHmac, randomBytes } from 'crypto';

config(); // reads apps/api/.env (PAYMENT_MOCK_SECRET)

const [
  orderId,
  amount,
  result = 'success',
  ref = `TX-${randomBytes(4).toString('hex')}`,
] = process.argv.slice(2);
if (
  !orderId ||
  !amount ||
  !['success', 'failed'].includes(result) ||
  !Number.isInteger(Number(amount))
) {
  console.error(
    'Usage: npm run sign-callback -- <orderId> <amount> [success|failed] [transactionRef]',
  );
  process.exit(1);
}
const secret = process.env.PAYMENT_MOCK_SECRET;
if (!secret) {
  console.error('PAYMENT_MOCK_SECRET is not set (apps/api/.env)');
  process.exit(1);
}

const body = JSON.stringify({
  transactionRef: ref,
  amount: Number(amount),
  result,
});
const signature = createHmac('sha256', secret).update(body).digest('hex');
const url = `http://localhost:3000/api/v1/payments/${orderId}/mock-callback`;

console.log(`BODY      ${body}`);
console.log(`SIGNATURE ${signature}\n`);
console.log('PowerShell:');
console.log(
  `  Invoke-RestMethod -Method Post -Uri ${url} -ContentType 'application/json' -Headers @{ 'x-signature' = '${signature}' } -Body '${body}'\n`,
);
console.log('curl (bash / Git Bash):');
console.log(
  `  curl -X POST ${url} -H 'Content-Type: application/json' -H 'x-signature: ${signature}' -d '${body}'`,
);

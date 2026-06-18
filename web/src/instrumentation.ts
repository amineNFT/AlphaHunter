// Runs once at server startup (Next.js instrumentation hook). Forcing IPv4-first
// DNS resolution avoids IPv6 connect-timeouts when the server fetches GDELT.
export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const dns = await import('node:dns');
    dns.setDefaultResultOrder('ipv4first');
  }
}

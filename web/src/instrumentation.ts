export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    // Node gives each IPv4/IPv6 connection attempt only 250ms. From India,
    // US hosts like ntfy.sh often take longer, so outgoing fetches failed.
    const net = await import("node:net");
    net.setDefaultAutoSelectFamilyAttemptTimeout(2000);
  }
}

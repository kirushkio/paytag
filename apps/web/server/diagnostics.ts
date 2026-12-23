// Only constant strings from this file may appear in startup failures.
// Driver errors can contain the full URI, SQL parameters, or other private data.
const messages = {
  CONFIG: "Set the hosted database secret and remove PAYTAG_LOCAL_DB.",
  URI: "Use a PostgreSQL URI with a percent-encoded password, no quotes or placeholders.",
  PROJECT: "Check the project, database name and pooler username against Supabase Connect.",
  MODE: "Use the Session pooler on port 5432 with TLS enabled.",
  HOST: "Database DNS failed. Check the Session pooler hostname.",
  NETWORK: "Database connection failed. Check network restrictions and pooler availability.",
  TIMEOUT: "Connection timed out. Check reachability and available pooler connections.",
  TLS: "Certificate verification failed. Check the hostname and trusted CA chain. Keep TLS verification enabled.",
  AUTH: "Authentication failed. Check the pooler username and encoded database password in hosting settings.",
  PRIVILEGE: "Database role lacks required schema or table permissions.",
  CAPACITY: "Connection limit reached. Check Supabase pooler capacity.",
  SQL: "PostgreSQL rejected the operation. Check schema compatibility.",
  CONNECT: "Database connection could not be established.",
  SCHEMA: "Could not read or initialize server/schema.sql.",
  WASM: "Missing release WASM. Use npm run deploy:build at the repository root.",
  VAULT: "Check the release digest and three public Testnet role settings.",
  HEALTH: "Stellar Testnet RPC health check failed.",
  GAP: "RPC retention gap or network reset. Restore verified history before syncing.",
  CONTRACT: "RPC could not verify the deployed vault, token or network.",
  PAGES: "RPC event scan failed or returned an incomplete range.",
  PROOF: "Transaction metadata or indexed event verification failed.",
  PROJECTION: "Could not commit the verified range. Check receipt and checkpoint consistency.",
  AUDIT: "Vault balances or invoice evidence could not be reconciled.",
  SYNC: "Private statement reconciliation failed.",
  CLOSE: "Database shutdown failed."
} as const;
export type Stage = keyof typeof messages;
const reasons = new Map<string,Stage>();
for (const [key,codes] of Object.entries({
  HOST:["ENOTFOUND","EAI_AGAIN"],
  NETWORK:["ECONNREFUSED","ECONNRESET","ENETUNREACH","EHOSTUNREACH","CONNECTION_CLOSED","CONNECTION_ENDED"],
  TIMEOUT:["ETIMEDOUT","CONNECT_TIMEOUT","UND_ERR_CONNECT_TIMEOUT","57014"],
  AUTH:["28P01","28000"], PRIVILEGE:["42501"], CAPACITY:["53300","53400"],
  TLS:["SELF_SIGNED_CERT_IN_CHAIN","DEPTH_ZERO_SELF_SIGNED_CERT","UNABLE_TO_VERIFY_LEAF_SIGNATURE",
    "UNABLE_TO_GET_ISSUER_CERT_LOCALLY","CERT_HAS_EXPIRED","ERR_TLS_CERT_ALTNAME_INVALID","ERR_SSL_WRONG_VERSION_NUMBER"]
})) for (const code of codes) reasons.set(code,key as Stage);

export class StartupFailure extends Error {
  constructor(stage: Stage, cause?: unknown) {
    let reason: Stage = stage;
    let current = cause;
    for (let i=0; i<5 && current instanceof Error; i++) {
      const code = (current as NodeJS.ErrnoException).code;
      if (code && reasons.has(code)) {
        reason = reasons.get(code)!;
        if (reason==="NETWORK" || reason==="HOST") {
          if (["HEALTH","CONTRACT","PAGES","PROOF","AUDIT"].includes(stage)) reason=stage;
        }
        break;
      }
      if (code && /^(22|23|42)[0-9A-Z]{3}$/.test(code)) reason="SQL";
      current = current.cause;
    }
    super("[PAYTAG_"+stage+(stage===reason?"":"_"+reason)+"] "+messages[reason]);
  }
}

export function safeFailure(stage: Stage,error: unknown) {
  return error instanceof StartupFailure ? error : new StartupFailure(stage,error);
}

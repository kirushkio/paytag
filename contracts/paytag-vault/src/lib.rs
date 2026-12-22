#![no_std]

mod treasury;
mod types;
use soroban_sdk::{
    address_payload::AddressPayload, contract, contractimpl, token, Address, BytesN, Env,
    MuxedAddress, Vec,
};
pub use types::*;

#[contract]
pub struct PayTagVault;

const ISSUER: &str = "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5";
const TOKEN: &str = "CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA";
const MAX_UNITS: i128 = i64::MAX as i128;
const SCHEMA: u32 = 1;

fn account(address: &Address) -> bool {
    matches!(
        address.to_payload(),
        Some(AddressPayload::AccountIdPublicKeyEd25519(_))
    )
}

fn config(env: &Env) -> Config {
    env.storage().instance().get(&Data::Config).unwrap()
}

fn held(env: &Env) -> i128 {
    env.storage().instance().get(&Data::Held).unwrap()
}

fn invoice(env: &Env, id: u64, version: u32) -> Result<Invoice, Error> {
    let inv = PayTagVault::get_invoice(env.clone(), id).ok_or(Error::Missing)?;
    if inv.version != version {
        return Err(Error::StaleVersion);
    }
    if inv.cancelled
        || inv.refunded > 0
        || inv.gross == inv.terms.face
        || env.ledger().timestamp() >= inv.terms.due
    {
        return Err(Error::Closed);
    }
    Ok(inv)
}

fn register(env: &Env, terms: Draft) -> Result<(), Error> {
    let key = Data::Invoice(terms.id);
    if terms.id == 0
        || terms.group == Id::from_array(env, &[0; 32])
        || env.storage().persistent().has(&key)
    {
        return Err(Error::InvalidRoute);
    }
    if !(1..=MAX_UNITS).contains(&terms.face) {
        return Err(Error::InvalidAmount);
    }
    if terms.due <= env.ledger().timestamp() {
        return Err(Error::Closed);
    }
    let inv = Invoice {
        terms: terms.clone(),
        gross: 0,
        refunded: 0,
        version: 1,
        cancelled: false,
    };
    env.storage().persistent().set(&key, &inv);
    Registered {
        schema: SCHEMA,
        id: terms.id,
        terms,
        version: 1,
    }
    .publish(env);
    Ok(())
}

#[contractimpl]
impl PayTagVault {
    pub fn __constructor(env: Env, cfg: Config) -> Result<(), Error> {
        cfg.owner.require_auth();
        let network = env.crypto().sha256(&soroban_sdk::Bytes::from_slice(
            &env,
            b"Test SDF Network ; September 2015",
        ));
        if network.to_bytes() != env.ledger().network_id()
            || cfg.issuer != Address::from_str(&env, ISSUER)
            || cfg.token != Address::from_str(&env, TOKEN)
            || !account(&cfg.owner)
            || !account(&cfg.treasury)
            || cfg.owner == cfg.issuer
            || cfg.treasury == cfg.issuer
            || !(1..=5).contains(&cfg.cap)
            || !(1..=5).contains(&cfg.register_cap)
            || token::Client::new(&env, &cfg.token).decimals() != 7
        {
            return Err(Error::InvalidConfig);
        }
        let store = env.storage().instance();
        store.set(&Data::Config, &cfg);
        store.set(&Data::Held, &0i128);
        Ok(())
    }

    pub fn register_invoice(env: Env, terms: Draft) -> Result<u32, Error> {
        config(&env).owner.require_auth();
        register(&env, terms)?;
        Ok(1)
    }

    pub fn register_many(env: Env, drafts: Vec<Draft>) -> Result<u32, Error> {
        let cfg = config(&env);
        cfg.owner.require_auth();
        if drafts.is_empty() || drafts.len() > cfg.register_cap {
            return Err(Error::InvalidCount);
        }
        for terms in drafts.iter() {
            register(&env, terms)?;
        }
        Ok(drafts.len())
    }

    pub fn cancel_invoice(env: Env, id: u64, version: u32) -> Result<u32, Error> {
        config(&env).owner.require_auth();
        let mut inv = invoice(&env, id, version)?;
        if inv.gross != 0 {
            return Err(Error::Closed);
        }
        inv.version = version.checked_add(1).ok_or(Error::Overflow)?;
        inv.cancelled = true;
        env.storage().persistent().set(&Data::Invoice(id), &inv);
        Cancelled {
            schema: SCHEMA,
            id,
            version: inv.version,
        }
        .publish(&env);
        Ok(inv.version)
    }

    pub fn pay_batch(
        env: Env,
        payer: Address,
        intent: BytesN<32>,
        until: u64,
        lines: Vec<Line>,
    ) -> Result<i128, Error> {
        let cfg = config(&env);
        if !account(&payer) || payer == cfg.issuer {
            return Err(Error::InvalidPayer);
        }
        payer.require_auth();
        let now = env.ledger().timestamp();
        if intent == Id::from_array(&env, &[0; 32]) || until <= now || until - now > 300 {
            return Err(Error::InvalidIntent);
        }
        let store = env.storage().persistent();
        let batch_key = Data::Batch(intent.clone());
        if store.has(&batch_key) {
            return Err(Error::IntentUsed);
        }
        if lines.is_empty() || lines.len() > cfg.cap {
            return Err(Error::InvalidCount);
        }
        let vault = env.current_contract_address();
        let token = token::Client::new(&env, &cfg.token);
        let before = token.balance(&vault);
        if before < held(&env) {
            return Err(Error::Deficit);
        }

        // Muxed addresses cannot be persisted. Stage only the validated invoices.
        let mut invoices = Vec::new(&env);
        let mut ids = Vec::new(&env);
        let mut group = None;
        let mut total = 0i128;
        for line in lines.iter() {
            let w = MuxedAddress::from_string(&line.w);
            if w.address() != vault {
                return Err(Error::WrongVault);
            }
            let id = w.id().ok_or(Error::InvalidRoute)?;
            if id == 0 || ids.contains(id) {
                return Err(Error::InvalidRoute);
            }
            let inv = invoice(&env, id, line.version)?;
            if until > inv.terms.due {
                return Err(Error::Closed);
            }
            if group.get_or_insert(inv.terms.group.clone()) != &inv.terms.group {
                return Err(Error::MixedGroup);
            }
            let due = inv
                .terms
                .face
                .checked_sub(inv.gross)
                .ok_or(Error::Overflow)?;
            if line.units <= 0 || line.units > due || (!inv.terms.partial && line.units != due) {
                return Err(Error::InvalidAmount);
            }
            total = total.checked_add(line.units).ok_or(Error::Overflow)?;
            if total > MAX_UNITS {
                return Err(Error::InvalidAmount);
            }
            ids.push_back(id);
            invoices.push_back(inv);
        }
        let new_held = held(&env).checked_add(total).ok_or(Error::Overflow)?;
        for (mut inv, line) in invoices.iter().zip(lines.iter()) {
            let id = inv.terms.id;
            // Propagate any SAC failure through the outer invocation.
            token.transfer(&payer, MuxedAddress::from_string(&line.w), &line.units);
            inv.gross = inv.gross.checked_add(line.units).ok_or(Error::Overflow)?;
            inv.version = inv.version.checked_add(1).ok_or(Error::Overflow)?;
            store.set(&Data::Invoice(id), &inv);
            let key = Key {
                intent: intent.clone(),
                id,
            };
            store.set(
                &Data::Allocation(key),
                &Alloc {
                    payer: payer.clone(),
                    gross: line.units,
                    withdrawn: 0,
                    refunded: 0,
                    version: 1,
                },
            );
            Allocated {
                schema: SCHEMA,
                intent: intent.clone(),
                id,
                payer: payer.clone(),
                units: line.units,
                version: inv.version,
                gross_after: inv.gross,
            }
            .publish(&env);
        }
        if token.balance(&vault) != before.checked_add(total).ok_or(Error::Overflow)? {
            return Err(Error::Deficit);
        }
        env.storage().instance().set(&Data::Held, &new_held);
        store.set(
            &batch_key,
            &Batch {
                payer: payer.clone(),
                sum: total,
                at: now,
                ids,
            },
        );
        BatchPaid {
            schema: SCHEMA,
            intent,
            payer,
            count: lines.len(),
            total,
        }
        .publish(&env);
        Ok(total)
    }

    pub fn get_config(env: Env) -> Config {
        config(&env)
    }
    pub fn get_managed_held(env: Env) -> i128 {
        held(&env)
    }
    pub fn get_vault_balance(env: Env) -> i128 {
        token::Client::new(&env, &config(&env).token).balance(&env.current_contract_address())
    }
    pub fn get_invoice(env: Env, id: u64) -> Option<Invoice> {
        env.storage().persistent().get(&Data::Invoice(id))
    }
    pub fn get_batch(env: Env, intent: BytesN<32>) -> Option<Batch> {
        env.storage().persistent().get(&Data::Batch(intent))
    }
    pub fn get_payment_allocation(env: Env, key: Key) -> Option<Alloc> {
        env.storage().persistent().get(&Data::Allocation(key))
    }
}

#[cfg(test)]
mod test;

use super::*;

fn available(alloc: &Alloc) -> Result<i128, Error> {
    alloc
        .gross
        .checked_sub(alloc.refunded)
        .and_then(|n| n.checked_sub(alloc.withdrawn))
        .filter(|n| *n >= 0)
        .ok_or(Error::Deficit)
}

fn outflow(
    env: Env,
    key: Key,
    action: Id,
    units: i128,
    version: u32,
    kind: Kind,
) -> Result<i128, Error> {
    let cfg = config(&env);
    cfg.owner.require_auth();
    let store = env.storage().persistent();
    if action == Id::from_array(&env, &[0; 32]) {
        return Err(Error::InvalidAction);
    }
    let action_key = Data::Action(action.clone());
    if store.has(&action_key) {
        return Err(Error::ActionUsed);
    }
    let alloc_key = Data::Allocation(key.clone());
    let mut alloc: Alloc = store.get(&alloc_key).ok_or(Error::Missing)?;
    if alloc.version != version {
        return Err(Error::StaleVersion);
    }
    if units <= 0 {
        return Err(Error::InvalidAmount);
    }
    if units > available(&alloc)? {
        return Err(Error::InsufficientAvailable);
    }
    let vault = env.current_contract_address();
    let token = token::Client::new(&env, &cfg.token);
    let before = token.balance(&vault);
    let managed = held(&env);
    if before < managed || managed < units {
        return Err(Error::Deficit);
    }
    let to = match kind {
        Kind::Refund => alloc.payer.clone(),
        Kind::Withdraw => cfg.treasury,
    };
    token.transfer(&vault, &to, &units);
    if token.balance(&vault) != before - units {
        return Err(Error::Deficit);
    }
    alloc.version = alloc.version.checked_add(1).ok_or(Error::Overflow)?;
    match kind {
        Kind::Refund => {
            alloc.refunded = alloc.refunded.checked_add(units).ok_or(Error::Overflow)?;
            let invoice_key = Data::Invoice(key.id);
            let mut inv: Invoice = store.get(&invoice_key).ok_or(Error::Missing)?;
            inv.refunded = inv.refunded.checked_add(units).ok_or(Error::Overflow)?;
            inv.version = inv.version.checked_add(1).ok_or(Error::Overflow)?;
            store.set(&invoice_key, &inv);
            Refunded {
                schema: SCHEMA,
                action,
                key: key.clone(),
                to: to.clone(),
                units,
                allocation_version: alloc.version,
                invoice_version: inv.version,
            }
            .publish(&env);
        }
        Kind::Withdraw => {
            alloc.withdrawn = alloc.withdrawn.checked_add(units).ok_or(Error::Overflow)?;
            Withdrawn {
                schema: SCHEMA,
                action,
                key: key.clone(),
                to: to.clone(),
                units,
                allocation_version: alloc.version,
            }
            .publish(&env);
        }
    }
    store.set(&alloc_key, &alloc);
    env.storage()
        .instance()
        .set(&Data::Held, &(managed - units));
    store.set(
        &action_key,
        &Action {
            kind,
            key,
            to,
            units,
            at: env.ledger().timestamp(),
        },
    );
    available(&alloc)
}

#[contractimpl]
impl PayTagVault {
    pub fn refund(
        env: Env,
        key: Key,
        action: BytesN<32>,
        units: i128,
        version: u32,
    ) -> Result<i128, Error> {
        outflow(env, key, action, units, version, Kind::Refund)
    }

    pub fn withdraw(
        env: Env,
        key: Key,
        action: BytesN<32>,
        units: i128,
        version: u32,
    ) -> Result<i128, Error> {
        outflow(env, key, action, units, version, Kind::Withdraw)
    }

    pub fn get_action(env: Env, action: BytesN<32>) -> Option<Action> {
        env.storage().persistent().get(&Data::Action(action))
    }

    pub fn get_available_balance(env: Env, key: Key) -> Result<i128, Error> {
        if Self::get_vault_balance(env.clone()) < held(&env) {
            return Err(Error::Deficit);
        }
        let alloc = Self::get_payment_allocation(env, key).ok_or(Error::Missing)?;
        available(&alloc)
    }
}

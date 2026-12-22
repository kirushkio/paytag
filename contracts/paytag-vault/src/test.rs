extern crate std;

use super::*;
use soroban_sdk::{
    testutils::{AuthorizedFunction, EnvTestConfig, Events, Ledger, MuxedAddress as _},
    vec, xdr, IntoVal, Symbol, TryFromVal,
};
use std::rc::Rc;

const ONE: i128 = 10_000_000;
const VAULT: &str = "CACQKBIFAUCQKBIFAUCQKBIFAUCQKBIFAUCQKBIFAUCQKBIFAUCQLC2U";

fn seed(env: &Env, data: xdr::LedgerEntryData) {
    let entry = xdr::LedgerEntry {
        data,
        ..Default::default()
    };
    env.host()
        .add_ledger_entry(&Rc::new(entry.to_key()), &Rc::new(entry), None)
        .unwrap();
}

fn account_id(address: &Address) -> xdr::AccountId {
    let xdr::ScAddress::Account(id) = address.into() else {
        panic!()
    };
    id
}

fn user(env: &Env, byte: u8) -> Address {
    Address::from_payload(
        env,
        AddressPayload::AccountIdPublicKeyEd25519(Id::from_array(env, &[byte; 32])),
    )
}

struct Fixture {
    env: Env,
    vault: Address,
    payer: Address,
    token: Address,
    intent: Id,
}

impl Fixture {
    fn new(balance: i128) -> Self {
        let env = Env::new_with_config(EnvTestConfig {
            capture_snapshot_at_drop: false,
        });
        env.ledger().set_protocol_version(30);
        let network = env.crypto().sha256(&soroban_sdk::Bytes::from_slice(
            &env,
            b"Test SDF Network ; September 2015",
        ));
        env.ledger().set_network_id(network.to_bytes().to_array());
        env.ledger().set_timestamp(100);
        let issuer = Address::from_str(&env, ISSUER);
        let owner = user(&env, 2);
        let treasury = user(&env, 3);
        let payer = user(&env, 4);
        let asset = xdr::AlphaNum4 {
            asset_code: xdr::AssetCode4(*b"USDC"),
            issuer: account_id(&issuer),
        };
        for address in [&issuer, &owner, &treasury, &payer] {
            seed(
                &env,
                xdr::LedgerEntryData::Account(xdr::AccountEntry {
                    account_id: account_id(address),
                    thresholds: xdr::Thresholds([1; 4]),
                    balance: 100_000_000,
                    ..Default::default()
                }),
            );
        }
        for (address, units) in [(&payer, balance), (&treasury, 0)] {
            seed(
                &env,
                xdr::LedgerEntryData::Trustline(xdr::TrustLineEntry {
                    account_id: account_id(address),
                    asset: xdr::TrustLineAsset::CreditAlphanum4(asset.clone()),
                    balance: i64::try_from(units).unwrap(),
                    limit: i64::MAX,
                    flags: 1,
                    ..Default::default()
                }),
            );
        }
        // Run the native SAC on an isolated ledger with the Testnet asset preimage.
        let value = env
            .host()
            .invoke_function(xdr::HostFunction::CreateContract(xdr::CreateContractArgs {
                contract_id_preimage: xdr::ContractIdPreimage::Asset(xdr::Asset::CreditAlphanum4(
                    asset,
                )),
                executable: xdr::ContractExecutable::StellarAsset,
            }))
            .unwrap();
        let token = Address::try_from_val(&env, &value).unwrap();
        assert_eq!(token, Address::from_str(&env, TOKEN));
        env.mock_all_auths();
        let cfg = Config {
            owner,
            treasury: treasury.clone(),
            issuer,
            token: token.clone(),
            cap: 5,
            register_cap: 5,
        };
        let vault = env.register_at(&Address::from_str(&env, VAULT), PayTagVault, (cfg,));
        let intent = Id::from_array(&env, &[7; 32]);
        Self {
            env,
            vault,
            payer,
            token,
            intent,
        }
    }

    fn client(&self) -> PayTagVaultClient<'_> {
        PayTagVaultClient::new(&self.env, &self.vault)
    }

    fn draft(&self, id: u64) -> Draft {
        Draft {
            id,
            face: ONE,
            group: Id::from_array(&self.env, &[6; 32]),
            due: 500,
            partial: false,
        }
    }

    fn line(&self, id: u64) -> Line {
        Line {
            w: MuxedAddress::new(&self.vault, id).to_strkey(),
            units: ONE,
            version: 1,
        }
    }

    fn twins(&self) -> Vec<Line> {
        self.client()
            .register_many(&vec![&self.env, self.draft(1), self.draft(u64::MAX)]);
        vec![&self.env, self.line(1), self.line(u64::MAX)]
    }

    fn key(&self, id: u64) -> Key {
        Key {
            intent: self.intent.clone(),
            id,
        }
    }
    fn balance(&self, address: &Address) -> i128 {
        token::Client::new(&self.env, &self.token).balance(address)
    }
}

#[test]
fn equal_amounts_preserve_routes_and_authorization() {
    use xdr::WriteXdr;
    let f = Fixture::new(2 * ONE);
    let c = f.client();
    let lines = f.twins();
    let env = &f.env;
    for (id, w) in [
        (
            1,
            "WACQKBIFAUCQKBIFAUCQKBIFAUCQKBIFAUCQKBIFAUCQKBIFAUCQKAAAAAAAAAAAAFI2C",
        ),
        (
            u64::MAX,
            "WACQKBIFAUCQKBIFAUCQKBIFAUCQKBIFAUCQKBIFAUCQKBIFAUCQL7777777777776IRO",
        ),
    ] {
        assert_eq!(f.line(id).w, soroban_sdk::String::from_str(env, w));
    }
    assert_eq!(c.pay_batch(&f.payer, &f.intent, &200, &lines), 2 * ONE);
    let auths = env.auths();
    assert_eq!(auths.len(), 1);
    let (signer, root) = &auths[0];
    assert_eq!(signer, &f.payer);
    assert_eq!(
        root.function,
        AuthorizedFunction::Contract((
            f.vault.clone(),
            Symbol::new(env, "pay_batch"),
            (&f.payer, &f.intent, 200u64, &lines).into_val(env)
        ))
    );
    assert_eq!(root.sub_invocations.len(), 2);
    for (child, line) in root.sub_invocations.iter().zip(lines.iter()) {
        assert!(child.sub_invocations.is_empty());
        assert_eq!(
            child.function,
            AuthorizedFunction::Contract((
                f.token.clone(),
                Symbol::new(env, "transfer"),
                (&f.payer, MuxedAddress::from_string(&line.w), ONE).into_val(env)
            ))
        );
    }
    let events = env.events().all();
    let transfers = events.filter_by_contract(&f.token);
    assert_eq!(transfers.events().len(), 2);
    for (event, id) in transfers.events().iter().zip([1, u64::MAX]) {
        let xdr::ContractEventBody::V0(body) = &event.body;
        assert_eq!(body.topics.len(), 4);
        let xdr::ScVal::Map(Some(map)) = &body.data else {
            panic!()
        };
        assert_eq!(
            map[1].key,
            xdr::ScVal::Symbol("to_muxed_id".try_into().unwrap())
        );
        assert_eq!(map[1].val, xdr::ScVal::U64(id));
    }
    // Optional deterministic export for the TypeScript decoder's integration test.
    if let Ok(path) = std::env::var("PAYTAG_EVENTS_PATH") {
        let xdr = events
            .events()
            .iter()
            .rev()
            .take(5)
            .rev()
            .map(|e| e.to_xdr_base64(xdr::Limits::none()).unwrap())
            .collect::<std::vec::Vec<_>>()
            .join("\n");
        std::fs::write(path, xdr + "\n").unwrap();
    }
    assert_eq!(
        c.get_batch(&f.intent).unwrap().ids,
        vec![env, 1u64, u64::MAX]
    );
    assert_eq!(c.get_managed_held(), 2 * ONE);
    assert_eq!(c.get_vault_balance(), 2 * ONE);
    for id in [1, u64::MAX] {
        assert_eq!(c.get_invoice(&id).unwrap().version, 2);
        assert_eq!(c.get_payment_allocation(&f.key(id)).unwrap().gross, ONE);
    }
    assert_eq!(
        c.try_pay_batch(&f.payer, &f.intent, &200, &lines),
        Err(Ok(Error::IntentUsed))
    );
    let next = Id::from_array(env, &[9; 32]);
    assert_eq!(
        c.try_pay_batch(&f.payer, &next, &200, &lines),
        Err(Ok(Error::StaleVersion))
    );
}

#[test]
fn failed_second_transfer_rolls_back_every_effect() {
    let f = Fixture::new(ONE);
    let c = f.client();
    let lines = f.twins();
    assert!(c.try_pay_batch(&f.payer, &f.intent, &200, &lines).is_err());
    let events = f.env.events().all();
    assert!(events.filter_by_contract(&f.token).events().is_empty());
    assert!(events.filter_by_contract(&f.vault).events().len() <= 2);
    assert_eq!(f.balance(&f.payer), ONE);
    assert_eq!(c.get_vault_balance(), 0);
    assert_eq!(c.get_managed_held(), 0);
    assert!(c.get_batch(&f.intent).is_none());
    for id in [1, u64::MAX] {
        assert_eq!(c.get_invoice(&id).unwrap().version, 1);
        assert_eq!(c.get_invoice(&id).unwrap().gross, 0);
        assert!(c.get_payment_allocation(&f.key(id)).is_none());
    }
    // Identical first line succeeds alone with the same intent.
    assert_eq!(
        c.pay_batch(&f.payer, &f.intent, &200, &vec![&f.env, f.line(1)]),
        ONE
    );
    assert_eq!(c.get_invoice(&u64::MAX).unwrap().gross, 0);
}

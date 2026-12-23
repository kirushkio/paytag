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
    let committed = events.filter_by_contract(&f.vault);
    for event in committed.events() {
        let xdr::ContractEventBody::V0(body) = &event.body;
        assert_eq!(
            body.topics[0],
            xdr::ScVal::Symbol("registered".try_into().unwrap())
        );
    }
    // Failed-call diagnostics prove the first transfer actually ran. They are never credit.
    let trace = f.env.host().get_events().unwrap();
    let rolled_back: std::vec::Vec<_> = trace
        .0
        .iter()
        .filter(|e| e.failed_call && e.event.type_ == xdr::ContractEventType::Contract)
        .map(|e| {
            let xdr::ContractEventBody::V0(body) = &e.event.body;
            body.topics[0].clone()
        })
        .collect();
    assert_eq!(
        rolled_back,
        [
            xdr::ScVal::Symbol("transfer".try_into().unwrap()),
            xdr::ScVal::Symbol("allocated".try_into().unwrap()),
        ]
    );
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

#[test]
fn allocation_limits_outflows_even_with_surplus() {
    let f = Fixture::new(3 * ONE);
    let c = f.client();
    let lines = f.twins();
    c.pay_batch(&f.payer, &f.intent, &200, &lines);
    let token = token::Client::new(&f.env, &f.token);
    token.transfer(&f.payer, MuxedAddress::new(&f.vault, 1), &ONE);
    assert_eq!(c.get_managed_held(), 2 * ONE);
    assert_eq!(c.get_vault_balance(), 3 * ONE);
    let key = f.key(1);
    let a = Id::from_array(&f.env, &[10; 32]);
    let b = Id::from_array(&f.env, &[11; 32]);
    f.env.set_auths(&[]);
    assert!(c.try_withdraw(&key, &a, &ONE, &1).is_err());
    f.env.mock_all_auths();
    assert_eq!(c.withdraw(&key, &a, &(ONE / 2), &1), ONE / 2);
    assert_eq!(f.balance(&c.get_config().treasury), ONE / 2);
    assert_eq!(c.try_refund(&key, &a, &1, &2), Err(Ok(Error::ActionUsed)));
    assert_eq!(c.try_refund(&key, &b, &1, &1), Err(Ok(Error::StaleVersion)));
    assert_eq!(
        c.try_refund(&key, &b, &(ONE / 2 + 1), &2),
        Err(Ok(Error::InsufficientAvailable))
    );
    assert_eq!(c.refund(&key, &b, &(ONE / 2), &2), 0);
    assert_eq!(c.get_action(&b).unwrap().to, f.payer);
    assert_eq!(f.balance(&f.payer), ONE / 2);
    assert_eq!(c.get_available_balance(&key), 0);
    assert_eq!(c.get_managed_held(), ONE);
    assert_eq!(c.get_vault_balance(), 2 * ONE);
    let inv = c.get_invoice(&1).unwrap();
    assert_eq!((inv.gross, inv.refunded, inv.version), (ONE, ONE / 2, 3));
}

#[test]
fn partial_refund_closes_a_partly_paid_invoice() {
    let f = Fixture::new(5 * ONE);
    let c = f.client();
    c.register_invoice(&Draft {
        face: 5 * ONE,
        partial: true,
        ..f.draft(1)
    });
    let first = Line {
        units: 2 * ONE,
        ..f.line(1)
    };
    c.pay_batch(&f.payer, &f.intent, &200, &vec![&f.env, first]);
    let action = Id::from_array(&f.env, &[8; 32]);
    c.refund(&f.key(1), &action, &12_500_000, &1);
    let next = Id::from_array(&f.env, &[9; 32]);
    let rest = Line {
        units: 3 * ONE,
        version: 3,
        ..f.line(1)
    };
    assert_eq!(
        c.try_pay_batch(&f.payer, &next, &200, &vec![&f.env, rest]),
        Err(Ok(Error::Closed))
    );
    assert_eq!(c.get_managed_held(), 7_500_000);
}

#[test]
fn invalid_registrations_and_selections_leave_no_credit() {
    let f = Fixture::new(4 * ONE);
    let c = f.client();
    let env = &f.env;
    let bad = vec![env, f.draft(1), f.draft(1)];
    assert_eq!(c.try_register_many(&bad), Err(Ok(Error::InvalidRoute)));
    assert!(c.get_invoice(&1).is_none());
    c.register_invoice(&f.draft(1));
    c.register_invoice(&Draft {
        group: f.intent.clone(),
        ..f.draft(2)
    });
    for (lines, err) in [
        (vec![env, f.line(1), f.line(1)], Error::InvalidRoute),
        (vec![env, f.line(1), f.line(2)], Error::MixedGroup),
        (
            vec![
                env,
                Line {
                    units: 1,
                    ..f.line(1)
                },
            ],
            Error::InvalidAmount,
        ),
        (
            vec![
                env,
                Line {
                    units: ONE + 1,
                    ..f.line(1)
                },
            ],
            Error::InvalidAmount,
        ),
        (
            vec![
                env,
                Line {
                    w: MuxedAddress::new(&f.token, 1).to_strkey(),
                    ..f.line(1)
                },
            ],
            Error::WrongVault,
        ),
    ] {
        assert_eq!(
            c.try_pay_batch(&f.payer, &f.intent, &200, &lines),
            Err(Ok(err))
        );
    }
    assert_eq!(c.cancel_invoice(&1, &1), 2);
    let cancelled = Line {
        version: 2,
        ..f.line(1)
    };
    assert_eq!(
        c.try_pay_batch(&f.payer, &f.intent, &200, &vec![env, cancelled]),
        Err(Ok(Error::Closed))
    );
    env.ledger().set_timestamp(500);
    assert_eq!(c.try_cancel_invoice(&2, &1), Err(Ok(Error::Closed)));
    assert_eq!(c.get_vault_balance(), 0);
}

#[test]
fn five_line_fixture_is_atomic_on_the_local_host() {
    let f = Fixture::new(95_000_000);
    let c = f.client();
    let mut drafts = Vec::new(&f.env);
    let mut lines = Vec::new(&f.env);
    let amounts = [
        (10, 5 * ONE),
        (11, 2 * ONE),
        (1, ONE),
        (u64::MAX, ONE),
        (12, ONE / 2),
    ];
    for (id, units) in amounts {
        drafts.push_back(Draft {
            face: units,
            ..f.draft(id)
        });
        lines.push_back(Line {
            units,
            ..f.line(id)
        });
    }
    assert_eq!(c.register_many(&drafts), 5);
    assert_eq!(c.pay_batch(&f.payer, &f.intent, &200, &lines), 95_000_000);
    assert_eq!(
        f.env
            .events()
            .all()
            .filter_by_contract(&f.token)
            .events()
            .len(),
        5
    );
    assert_eq!(c.get_vault_balance(), 95_000_000);
    assert_eq!(c.get_managed_held(), 95_000_000);
    for (id, units) in amounts {
        assert_eq!(c.get_invoice(&id).unwrap().gross, units);
        assert_eq!(c.get_payment_allocation(&f.key(id)).unwrap().gross, units);
    }
}

#[test]
fn only_remaining_due_is_collectible_after_a_partial_payment() {
    let f = Fixture::new(5 * ONE);
    let c = f.client();
    c.register_invoice(&Draft {
        face: 5 * ONE,
        partial: true,
        ..f.draft(1)
    });
    let first = Line {
        units: 2 * ONE,
        ..f.line(1)
    };
    c.pay_batch(&f.payer, &f.intent, &200, &vec![&f.env, first]);
    let next = Id::from_array(&f.env, &[8; 32]);
    assert_eq!(c.try_cancel_invoice(&1, &2), Err(Ok(Error::Closed)));
    let rest = Line {
        units: 3 * ONE,
        version: 2,
        ..f.line(1)
    };
    c.pay_batch(&f.payer, &next, &200, &vec![&f.env, rest]);
    let inv = c.get_invoice(&1).unwrap();
    assert_eq!((inv.gross, inv.version), (5 * ONE, 3));
    assert_eq!(c.get_payment_allocation(&f.key(1)).unwrap().gross, 2 * ONE);
    assert_eq!(
        c.get_payment_allocation(&Key {
            intent: next,
            id: 1
        })
        .unwrap()
        .gross,
        3 * ONE
    );
}

#[test]
fn only_owner_can_register_or_cancel_and_cancel_requires_unpaid_current_version() {
    let f = Fixture::new(ONE);
    let c = f.client();
    let drafts = vec![&f.env, f.draft(1), f.draft(2)];
    f.env.set_auths(&[]);
    assert!(c.try_register_invoice(&f.draft(1)).is_err());
    assert!(c.try_register_many(&drafts).is_err());
    assert!(c.get_invoice(&1).is_none());
    f.env.mock_all_auths();
    assert_eq!(c.register_many(&drafts), 2);
    f.env.set_auths(&[]);
    assert!(c.try_cancel_invoice(&1, &1).is_err());
    f.env.mock_all_auths();
    assert_eq!(c.try_cancel_invoice(&1, &2), Err(Ok(Error::StaleVersion)));
    assert_eq!(c.cancel_invoice(&1, &1), 2);
    assert_eq!(c.try_cancel_invoice(&1, &2), Err(Ok(Error::Closed)));
    assert_eq!(
        c.try_register_invoice(&f.draft(1)),
        Err(Ok(Error::InvalidRoute))
    );
    c.pay_batch(&f.payer, &f.intent, &200, &vec![&f.env, f.line(2)]);
    assert_eq!(c.try_cancel_invoice(&2, &2), Err(Ok(Error::Closed)));
    assert!(!c.get_invoice(&2).unwrap().cancelled);
    assert_eq!(c.get_managed_held(), ONE);
}

#[test]
fn fifth_transfer_failure_rolls_back_four_completed_transfers_and_allocations() {
    let f = Fixture::new(4 * ONE);
    let c = f.client();
    let mut drafts = Vec::new(&f.env);
    let mut lines = Vec::new(&f.env);
    for id in 1..=5 {
        drafts.push_back(f.draft(id));
        lines.push_back(f.line(id));
    }
    assert_eq!(c.register_many(&drafts), 5);
    assert!(c.try_pay_batch(&f.payer, &f.intent, &200, &lines).is_err());
    let trace = f.env.host().get_events().unwrap();
    let reverted: std::vec::Vec<_> = trace
        .0
        .iter()
        .filter(|e| e.failed_call && e.event.type_ == xdr::ContractEventType::Contract)
        .map(|e| {
            let xdr::ContractEventBody::V0(body) = &e.event.body;
            body.topics[0].clone()
        })
        .collect();
    assert_eq!(reverted.len(), 8);
    for pair in reverted.chunks_exact(2) {
        assert_eq!(pair[0], xdr::ScVal::Symbol("transfer".try_into().unwrap()));
        assert_eq!(pair[1], xdr::ScVal::Symbol("allocated".try_into().unwrap()));
    }
    assert_eq!(f.balance(&f.payer), 4 * ONE);
    assert_eq!(c.get_vault_balance(), 0);
    assert_eq!(c.get_managed_held(), 0);
    assert!(c.get_batch(&f.intent).is_none());
    for id in 1..=5 {
        let inv = c.get_invoice(&id).unwrap();
        assert_eq!((inv.gross, inv.version), (0, 1));
        assert!(c.get_payment_allocation(&f.key(id)).is_none());
    }
    lines.pop_back();
    assert_eq!(c.pay_batch(&f.payer, &f.intent, &200, &lines), 4 * ONE);
    assert_eq!(
        c.try_pay_batch(&f.payer, &f.intent, &200, &lines),
        Err(Ok(Error::IntentUsed))
    );
}

#[test]
fn mixed_outflows_conserve_each_allocation_and_never_consume_surplus() {
    let f = Fixture::new(3 * ONE);
    let c = f.client();
    let lines = f.twins();
    c.pay_batch(&f.payer, &f.intent, &200, &lines);
    let treasury = c.get_config().treasury;
    token::Client::new(&f.env, &f.token).transfer(&f.payer, MuxedAddress::new(&f.vault, 1), &ONE);
    let keys = [f.key(1), f.key(u64::MAX)];
    let mut refunded = [0i128; 2];
    let mut withdrawn = [0i128; 2];
    let mut versions = [1u32; 2];
    for (step, (i, refund, amount)) in [
        (0, true, 1),
        (1, false, ONE / 2),
        (0, false, ONE - 1),
        (1, true, ONE / 2),
    ]
    .into_iter()
    .enumerate()
    {
        let key = &keys[i];
        let action = Id::from_array(&f.env, &[20 + step as u8; 32]);
        let v = versions[i];
        f.env.set_auths(&[]);
        assert!(c.try_refund(key, &action, &amount, &v).is_err());
        assert!(c.get_action(&action).is_none());
        f.env.mock_all_auths();
        let recipient = if refund {
            c.refund(key, &action, &amount, &v);
            refunded[i] += amount;
            &f.payer
        } else {
            c.withdraw(key, &action, &amount, &v);
            withdrawn[i] += amount;
            &treasury
        };
        versions[i] += 1;
        let record = c.get_action(&action).unwrap();
        assert_eq!((&record.to, record.units), (recipient, amount));
        assert_eq!(
            c.try_withdraw(&keys[1 - i], &action, &1, &versions[1 - i]),
            Err(Ok(Error::ActionUsed))
        );
        let mut held = 0;
        for j in 0..2 {
            let a = c.get_payment_allocation(&keys[j]).unwrap();
            assert_eq!(
                (a.gross, a.refunded, a.withdrawn, a.version),
                (ONE, refunded[j], withdrawn[j], versions[j])
            );
            let available = ONE - refunded[j] - withdrawn[j];
            assert_eq!(c.get_available_balance(&keys[j]), available);
            held += available;
        }
        assert_eq!(c.get_managed_held(), held);
        assert_eq!(c.get_vault_balance(), held + ONE);
        assert_eq!(f.balance(&f.payer), refunded[0] + refunded[1]);
        assert_eq!(f.balance(&treasury), withdrawn[0] + withdrawn[1]);
    }
    let action = Id::from_array(&f.env, &[44; 32]);
    assert_eq!(
        c.try_withdraw(&keys[0], &action, &1, &versions[0]),
        Err(Ok(Error::InsufficientAvailable))
    );
    assert!(c.get_action(&action).is_none());
    assert_eq!(c.get_vault_balance(), ONE);
}

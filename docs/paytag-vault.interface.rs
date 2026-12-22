#[soroban_sdk::contractargs(name = "Args")]
#[soroban_sdk::contractclient(name = "Client")]
pub trait Contract {
    fn __constructor(env: soroban_sdk::Env, cfg: Config) -> Result<(), Error>;
    fn get_action(
        env: soroban_sdk::Env,
        action: soroban_sdk::BytesN<32>,
    ) -> Option<Action>;
    fn refund(
        env: soroban_sdk::Env,
        key: Key,
        action: soroban_sdk::BytesN<32>,
        units: i128,
        version: u32,
    ) -> Result<i128, Error>;
    fn cancel_invoice(
        env: soroban_sdk::Env,
        id: u64,
        version: u32,
    ) -> Result<u32, Error>;
    fn get_managed_held(env: soroban_sdk::Env) -> i128;
    fn get_batch(
        env: soroban_sdk::Env,
        intent: soroban_sdk::BytesN<32>,
    ) -> Option<Batch>;
    fn get_payment_allocation(env: soroban_sdk::Env, key: Key) -> Option<Alloc>;
    fn get_config(env: soroban_sdk::Env) -> Config;
    fn get_invoice(env: soroban_sdk::Env, id: u64) -> Option<Invoice>;
    fn register_many(
        env: soroban_sdk::Env,
        drafts: soroban_sdk::Vec<Draft>,
    ) -> Result<u32, Error>;
    fn register_invoice(env: soroban_sdk::Env, terms: Draft) -> Result<u32, Error>;
    fn get_available_balance(env: soroban_sdk::Env, key: Key) -> Result<i128, Error>;
    fn withdraw(
        env: soroban_sdk::Env,
        key: Key,
        action: soroban_sdk::BytesN<32>,
        units: i128,
        version: u32,
    ) -> Result<i128, Error>;
    fn get_vault_balance(env: soroban_sdk::Env) -> i128;
    fn pay_batch(
        env: soroban_sdk::Env,
        payer: soroban_sdk::Address,
        intent: soroban_sdk::BytesN<32>,
        until: u64,
        lines: soroban_sdk::Vec<Line>,
    ) -> Result<i128, Error>;
}
#[soroban_sdk::contracttype]
#[derive(Debug, Clone, Eq, PartialEq, Ord, PartialOrd)]
pub struct Key {
    pub id: u64,
    pub intent: soroban_sdk::BytesN<32>,
}
#[soroban_sdk::contracttype]
#[derive(Debug, Clone, Eq, PartialEq, Ord, PartialOrd)]
pub struct Line {
    pub units: i128,
    pub version: u32,
    pub w: soroban_sdk::String,
}
#[soroban_sdk::contracttype]
#[derive(Debug, Clone, Eq, PartialEq, Ord, PartialOrd)]
pub struct Alloc {
    pub gross: i128,
    pub payer: soroban_sdk::Address,
    pub refunded: i128,
    pub version: u32,
    pub withdrawn: i128,
}
#[soroban_sdk::contracttype]
#[derive(Debug, Clone, Eq, PartialEq, Ord, PartialOrd)]
pub struct Batch {
    pub at: u64,
    pub ids: soroban_sdk::Vec<u64>,
    pub payer: soroban_sdk::Address,
    pub sum: i128,
}
#[soroban_sdk::contracttype]
#[derive(Debug, Clone, Eq, PartialEq, Ord, PartialOrd)]
pub struct Draft {
    pub due: u64,
    pub face: i128,
    pub group: soroban_sdk::BytesN<32>,
    pub id: u64,
    pub partial: bool,
}
#[soroban_sdk::contracttype]
#[derive(Debug, Clone, Eq, PartialEq, Ord, PartialOrd)]
pub struct Action {
    pub at: u64,
    pub key: Key,
    pub kind: Kind,
    pub to: soroban_sdk::Address,
    pub units: i128,
}
#[soroban_sdk::contracttype]
#[derive(Debug, Clone, Eq, PartialEq, Ord, PartialOrd)]
pub struct Config {
    pub cap: u32,
    pub issuer: soroban_sdk::Address,
    pub owner: soroban_sdk::Address,
    pub register_cap: u32,
    pub token: soroban_sdk::Address,
    pub treasury: soroban_sdk::Address,
}
#[soroban_sdk::contracttype]
#[derive(Debug, Clone, Eq, PartialEq, Ord, PartialOrd)]
pub struct Invoice {
    pub cancelled: bool,
    pub gross: i128,
    pub refunded: i128,
    pub terms: Draft,
    pub version: u32,
}
#[soroban_sdk::contracttype]
#[derive(Debug, Clone, Eq, PartialEq, Ord, PartialOrd)]
pub enum Kind {
    Refund,
    Withdraw,
}
#[soroban_sdk::contracterror]
#[derive(Debug, Copy, Clone, Eq, PartialEq, Ord, PartialOrd)]
pub enum Error {
    InvalidConfig = 1,
    WrongVault = 2,
    InvalidRoute = 3,
    MixedGroup = 4,
    StaleVersion = 5,
    Closed = 6,
    InvalidAmount = 7,
    IntentUsed = 8,
    InvalidIntent = 9,
    InvalidCount = 10,
    InvalidPayer = 11,
    Deficit = 12,
    Missing = 13,
    Overflow = 14,
    ActionUsed = 15,
    InsufficientAvailable = 16,
    InvalidAction = 17,
}
#[soroban_sdk::contractevent(topics = ["refunded"], data_format = "map")]
#[derive(Debug, Clone, Eq, PartialEq, Ord, PartialOrd)]
pub struct Refunded {
    #[topic]
    pub schema: u32,
    #[topic]
    pub action: soroban_sdk::BytesN<32>,
    pub key: Key,
    pub to: soroban_sdk::Address,
    pub units: i128,
    pub allocation_version: u32,
    pub invoice_version: u32,
}
#[soroban_sdk::contractevent(topics = ["allocated"], data_format = "map")]
#[derive(Debug, Clone, Eq, PartialEq, Ord, PartialOrd)]
pub struct Allocated {
    #[topic]
    pub schema: u32,
    #[topic]
    pub intent: soroban_sdk::BytesN<32>,
    #[topic]
    pub id: u64,
    pub payer: soroban_sdk::Address,
    pub units: i128,
    pub version: u32,
    pub gross_after: i128,
}
#[soroban_sdk::contractevent(topics = ["batch_paid"], data_format = "map")]
#[derive(Debug, Clone, Eq, PartialEq, Ord, PartialOrd)]
pub struct BatchPaid {
    #[topic]
    pub schema: u32,
    #[topic]
    pub intent: soroban_sdk::BytesN<32>,
    pub payer: soroban_sdk::Address,
    pub count: u32,
    pub total: i128,
}
#[soroban_sdk::contractevent(topics = ["cancelled"], data_format = "map")]
#[derive(Debug, Clone, Eq, PartialEq, Ord, PartialOrd)]
pub struct Cancelled {
    #[topic]
    pub schema: u32,
    #[topic]
    pub id: u64,
    pub version: u32,
}
#[soroban_sdk::contractevent(topics = ["withdrawn"], data_format = "map")]
#[derive(Debug, Clone, Eq, PartialEq, Ord, PartialOrd)]
pub struct Withdrawn {
    #[topic]
    pub schema: u32,
    #[topic]
    pub action: soroban_sdk::BytesN<32>,
    pub key: Key,
    pub to: soroban_sdk::Address,
    pub units: i128,
    pub allocation_version: u32,
}
#[soroban_sdk::contractevent(topics = ["registered"], data_format = "map")]
#[derive(Debug, Clone, Eq, PartialEq, Ord, PartialOrd)]
pub struct Registered {
    #[topic]
    pub schema: u32,
    #[topic]
    pub id: u64,
    pub terms: Draft,
    pub version: u32,
}

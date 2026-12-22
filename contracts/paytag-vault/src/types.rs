use soroban_sdk::{contracterror, contractevent, contracttype, Address, BytesN, String, Vec};

pub type Id = BytesN<32>;

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Config {
    pub owner: Address,
    pub treasury: Address,
    pub issuer: Address,
    pub token: Address,
    pub cap: u32,
    pub register_cap: u32,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Draft {
    pub id: u64,
    pub group: BytesN<32>,
    pub face: i128,
    pub due: u64,
    pub partial: bool,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Invoice {
    pub terms: Draft,
    pub gross: i128,
    pub refunded: i128,
    pub version: u32,
    pub cancelled: bool,
}

#[contracttype]
#[derive(Clone)]
pub struct Line {
    pub w: String,
    pub units: i128,
    pub version: u32,
}

#[contracttype]
#[derive(Clone)]
pub struct Batch {
    pub payer: Address,
    pub sum: i128,
    pub at: u64,
    pub ids: Vec<u64>,
}

#[contracttype]
#[derive(Clone)]
pub struct Key {
    pub intent: BytesN<32>,
    pub id: u64,
}

#[contracttype]
#[derive(Clone)]
pub struct Alloc {
    pub payer: Address,
    pub gross: i128,
    pub refunded: i128,
    pub withdrawn: i128,
    pub version: u32,
}

#[contracttype]
#[derive(Clone)]
pub enum Data {
    Config,
    Held,
    Invoice(u64),
    Batch(BytesN<32>),
    Allocation(Key),
    Action(BytesN<32>),
}

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u32)]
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

#[contractevent]
pub struct Registered {
    #[topic]
    pub schema: u32,
    #[topic]
    pub id: u64,
    pub terms: Draft,
    pub version: u32,
}

#[contractevent]
pub struct Cancelled {
    #[topic]
    pub schema: u32,
    #[topic]
    pub id: u64,
    pub version: u32,
}

#[contractevent]
pub struct Allocated {
    #[topic]
    pub schema: u32,
    #[topic]
    pub intent: BytesN<32>,
    #[topic]
    pub id: u64,
    pub payer: Address,
    pub units: i128,
    pub version: u32,
    pub gross_after: i128,
}

#[contractevent]
pub struct BatchPaid {
    #[topic]
    pub schema: u32,
    #[topic]
    pub intent: BytesN<32>,
    pub payer: Address,
    pub count: u32,
    pub total: i128,
}

#[contracttype]
#[derive(Clone)]
pub enum Kind {
    Refund,
    Withdraw,
}

#[contracttype]
#[derive(Clone)]
pub struct Action {
    pub kind: Kind,
    pub key: Key,
    pub to: Address,
    pub units: i128,
    pub at: u64,
}

#[contractevent]
pub struct Refunded {
    #[topic]
    pub schema: u32,
    #[topic]
    pub action: BytesN<32>,
    pub key: Key,
    pub to: Address,
    pub units: i128,
    pub allocation_version: u32,
    pub invoice_version: u32,
}

#[contractevent]
pub struct Withdrawn {
    #[topic]
    pub schema: u32,
    #[topic]
    pub action: BytesN<32>,
    pub key: Key,
    pub to: Address,
    pub units: i128,
    pub allocation_version: u32,
}

//! PollChain — a decentralized voting/polling contract for Stellar (Soroban).
//!
//! DESIGN NOTE (assumption, stated explicitly per the original spec):
//! The original brief asked for a Solidity-style "factory that deploys a new
//! Poll contract per poll." Soroban's idiomatic equivalent is different:
//! deploying a fresh WASM instance per poll is expensive and not how Soroban
//! dApps are normally built. Instead, this single contract manages many
//! concurrent polls internally, keyed by an incrementing `poll_id`, using
//! persistent storage. This still satisfies "support multiple concurrent
//! polls" and "query results independently per poll" — it's just one
//! contract deployment instead of one-per-poll.
//!
//! Soroban also has no "gas" in the EVM sense. Cost is driven by CPU
//! instructions and, more importantly, by *ledger storage footprint*
//! (how many read/write entries a call touches, and their size). Comments
//! below flag storage footprint instead of gas.

#![no_std]

use soroban_sdk::{
    contract, contracterror, contractimpl, contracttype, symbol_short, Address, Env, String, Vec,
};

/// Who is allowed to vote on a poll.
#[contracttype]
#[derive(Clone)]
pub enum EligibilityMode {
    /// Any address may vote once.
    Open,
    /// Only addresses in this list may vote. Stored inline on the poll —
    /// fine for hackathon-scale whitelists (dozens to low hundreds of
    /// addresses). For very large whitelists, switch to a separate
    /// persistent map keyed by (poll_id, address) instead, to avoid
    /// reading/writing the whole list on every vote.
    Whitelist(Vec<Address>),
}

#[contracttype]
#[derive(Clone)]
pub struct Poll {
    pub id: u32,
    pub admin: Address,
    pub question: String,
    pub options: Vec<String>,
    /// Vote counts, parallel to `options` (votes[i] = count for options[i]).
    pub votes: Vec<u32>,
    pub start_time: u64,
    pub end_time: u64,
    pub eligibility: EligibilityMode,
    pub ended: bool,
}

#[contracttype]
pub enum DataKey {
    /// Next poll id to hand out.
    PollCounter,
    /// poll_id -> Poll
    Poll(u32),
    /// (poll_id, voter) -> true, once they've voted. Existence = has voted.
    Voted(u32, Address),
}

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum Error {
    InvalidOptionCount = 1,
    InvalidTimeWindow = 2,
    PollNotFound = 3,
    VotingNotStarted = 4,
    VotingEnded = 5,
    AlreadyVoted = 6,
    InvalidOptionIndex = 7,
    NotEligible = 8,
    NotAdmin = 9,
    PollAlreadyEnded = 10,
}

// Persistent storage TTL bumps. On testnet these numbers are generous;
// tune down for mainnet to control rent cost. See "Next Steps" in README.
const POLL_TTL_THRESHOLD: u32 = 100_000;
const POLL_TTL_EXTEND_TO: u32 = 500_000;

#[contract]
pub struct PollChain;

#[contractimpl]
impl PollChain {
    /// Create a new poll. Returns the new poll's id.
    ///
    /// Auth: caller must be `admin` (enforced via `admin.require_auth()`,
    /// Soroban's native auth primitive — see "Design Decisions" in README
    /// for why this is used instead of an Ownable-style pattern).
    ///
    /// Storage footprint: 1 write (new Poll entry) + 1 write (counter bump).
    pub fn create_poll(
        env: Env,
        admin: Address,
        question: String,
        options: Vec<String>,
        start_time: u64,
        end_time: u64,
        whitelist: Option<Vec<Address>>,
    ) -> Result<u32, Error> {
        admin.require_auth();

        if options.len() < 2 || options.len() > 10 {
            return Err(Error::InvalidOptionCount);
        }
        if end_time <= start_time {
            return Err(Error::InvalidTimeWindow);
        }

        let poll_id: u32 = env
            .storage()
            .instance()
            .get(&DataKey::PollCounter)
            .unwrap_or(0);
        env.storage()
            .instance()
            .set(&DataKey::PollCounter, &(poll_id + 1));

        let mut votes: Vec<u32> = Vec::new(&env);
        for _ in 0..options.len() {
            votes.push_back(0);
        }

        let eligibility = match whitelist {
            Some(addrs) => EligibilityMode::Whitelist(addrs),
            None => EligibilityMode::Open,
        };

        let poll = Poll {
            id: poll_id,
            admin: admin.clone(),
            question,
            options,
            votes,
            start_time,
            end_time,
            eligibility,
            ended: false,
        };

        let key = DataKey::Poll(poll_id);
        env.storage().persistent().set(&key, &poll);
        env.storage()
            .persistent()
            .extend_ttl(&key, POLL_TTL_THRESHOLD, POLL_TTL_EXTEND_TO);

        env.events()
            .publish((symbol_short!("created"), poll_id), admin);

        Ok(poll_id)
    }

    /// Cast a vote. Each address may vote once per poll — enforced by a
    /// dedicated `Voted(poll_id, voter)` storage entry (a mapping-style
    /// check, not an array scan, so cost doesn't grow with vote count).
    ///
    /// Auth: caller must be `voter` (`voter.require_auth()`). This is the
    /// direct Soroban equivalent of "don't use tx.origin" — require_auth
    /// authenticates the specific address passed in, not "whoever signed
    /// the outer transaction," so a contract can't be tricked into voting
    /// as someone else via an unrelated authorized call.
    ///
    /// Storage footprint: 1 read + 1 write (Poll), 1 write (Voted flag).
    pub fn vote(env: Env, voter: Address, poll_id: u32, option_index: u32) -> Result<(), Error> {
        voter.require_auth();

        let key = DataKey::Poll(poll_id);
        let mut poll: Poll = env
            .storage()
            .persistent()
            .get(&key)
            .ok_or(Error::PollNotFound)?;

        let now = env.ledger().timestamp();
        if now < poll.start_time {
            return Err(Error::VotingNotStarted);
        }
        if now > poll.end_time || poll.ended {
            return Err(Error::VotingEnded);
        }

        if option_index >= poll.options.len() {
            return Err(Error::InvalidOptionIndex);
        }

        if let EligibilityMode::Whitelist(addrs) = &poll.eligibility {
            if !addrs.contains(&voter) {
                return Err(Error::NotEligible);
            }
        }

        let voted_key = DataKey::Voted(poll_id, voter.clone());
        if env.storage().persistent().has(&voted_key) {
            return Err(Error::AlreadyVoted);
        }
        env.storage().persistent().set(&voted_key, &true);
        env.storage()
            .persistent()
            .extend_ttl(&voted_key, POLL_TTL_THRESHOLD, POLL_TTL_EXTEND_TO);

        let current = poll.votes.get(option_index).unwrap_or(0);
        poll.votes.set(option_index, current + 1);
        env.storage().persistent().set(&key, &poll);
        env.storage()
            .persistent()
            .extend_ttl(&key, POLL_TTL_THRESHOLD, POLL_TTL_EXTEND_TO);

        env.events()
            .publish((symbol_short!("voted"), poll_id), voter);

        Ok(())
    }

    /// End a poll early. Only the poll's admin may do this.
    pub fn end_poll(env: Env, caller: Address, poll_id: u32) -> Result<(), Error> {
        caller.require_auth();

        let key = DataKey::Poll(poll_id);
        let mut poll: Poll = env
            .storage()
            .persistent()
            .get(&key)
            .ok_or(Error::PollNotFound)?;

        if poll.admin != caller {
            return Err(Error::NotAdmin);
        }
        if poll.ended {
            return Err(Error::PollAlreadyEnded);
        }

        poll.ended = true;
        env.storage().persistent().set(&key, &poll);

        env.events()
            .publish((symbol_short!("ended"), poll_id), caller);

        Ok(())
    }

    /// Fetch full poll data (question, options, live vote counts, etc).
    /// Read-only — no auth required, callable by anyone (that's the point:
    /// results are publicly verifiable).
    pub fn get_poll(env: Env, poll_id: u32) -> Result<Poll, Error> {
        env.storage()
            .persistent()
            .get(&DataKey::Poll(poll_id))
            .ok_or(Error::PollNotFound)
    }

    /// Fetch just the vote tally, parallel to the poll's options.
    pub fn get_results(env: Env, poll_id: u32) -> Result<Vec<u32>, Error> {
        let poll: Poll = env
            .storage()
            .persistent()
            .get(&DataKey::Poll(poll_id))
            .ok_or(Error::PollNotFound)?;
        Ok(poll.votes)
    }

    /// Total number of polls ever created (id range is `0..count`).
    /// Lets the frontend enumerate all polls without an off-chain indexer.
    pub fn get_poll_count(env: Env) -> u32 {
        env.storage()
            .instance()
            .get(&DataKey::PollCounter)
            .unwrap_or(0)
    }

    /// Whether `voter` has already voted on `poll_id`. Useful for the
    /// frontend to disable the vote button without submitting a doomed tx.
    pub fn has_voted(env: Env, poll_id: u32, voter: Address) -> bool {
        env.storage()
            .persistent()
            .has(&DataKey::Voted(poll_id, voter))
    }
}

mod test;

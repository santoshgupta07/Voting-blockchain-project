#![cfg(test)]

use super::*;
use soroban_sdk::{
    testutils::{Address as _, Ledger, LedgerInfo},
    vec, Env, String,
};

fn setup() -> (Env, PollChainClient<'static>, Address) {
    let env = Env::default();
    env.mock_all_auths();
    env.ledger().set(LedgerInfo {
        timestamp: 1_000,
        protocol_version: 22,
        sequence_number: 10,
        network_id: Default::default(),
        base_reserve: 10,
        min_temp_entry_ttl: 16,
        min_persistent_entry_ttl: 4096,
        max_entry_ttl: 6_312_000,
    });

    let contract_id = env.register(PollChain, ());
    let client = PollChainClient::new(&env, &contract_id);
    let admin = Address::generate(&env);
    (env, client, admin)
}

fn two_options(env: &Env) -> Vec<String> {
    vec![
        env,
        String::from_str(env, "Pineapple on pizza"),
        String::from_str(env, "No pineapple"),
    ]
}

#[test]
fn happy_path_create_vote_and_tally() {
    let (env, client, admin) = setup();
    let voter1 = Address::generate(&env);
    let voter2 = Address::generate(&env);

    let poll_id = client.create_poll(
        &admin,
        &String::from_str(&env, "Best pizza topping?"),
        &two_options(&env),
        &1_000, // start_time == current ledger time, so voting is open immediately
        &2_000,
        &None,
    );
    assert_eq!(poll_id, 0);
    assert_eq!(client.get_poll_count(), 1);

    client.vote(&voter1, &poll_id, &0);
    client.vote(&voter2, &poll_id, &1);

    let results = client.get_results(&poll_id);
    assert_eq!(results, vec![&env, 1, 1]);
    assert!(client.has_voted(&poll_id, &voter1));
    assert!(!client.has_voted(&poll_id, &admin));
}

#[test]
fn double_vote_is_rejected() {
    let (env, client, admin) = setup();
    let voter = Address::generate(&env);

    let poll_id =
        client.create_poll(&admin, &String::from_str(&env, "Q"), &two_options(&env), &1_000, &2_000, &None);

    client.vote(&voter, &poll_id, &0);
    let result = client.try_vote(&voter, &poll_id, &1);
    assert_eq!(result, Err(Ok(Error::AlreadyVoted)));

    // Tally must reflect only the first vote.
    assert_eq!(client.get_results(&poll_id), vec![&env, 1, 0]);
}

#[test]
fn voting_after_deadline_is_rejected() {
    let (env, client, admin) = setup();
    let voter = Address::generate(&env);

    let poll_id =
        client.create_poll(&admin, &String::from_str(&env, "Q"), &two_options(&env), &1_000, &1_500, &None);

    env.ledger().set_timestamp(1_600); // past end_time

    let result = client.try_vote(&voter, &poll_id, &0);
    assert_eq!(result, Err(Ok(Error::VotingEnded)));
}

#[test]
fn voting_before_start_is_rejected() {
    let (env, client, admin) = setup();
    let voter = Address::generate(&env);

    let poll_id =
        client.create_poll(&admin, &String::from_str(&env, "Q"), &two_options(&env), &5_000, &6_000, &None);

    // current ledger timestamp (1_000) is before start_time (5_000)
    let result = client.try_vote(&voter, &poll_id, &0);
    assert_eq!(result, Err(Ok(Error::VotingNotStarted)));
}

#[test]
fn non_admin_cannot_end_poll() {
    let (env, client, admin) = setup();
    let stranger = Address::generate(&env);

    let poll_id =
        client.create_poll(&admin, &String::from_str(&env, "Q"), &two_options(&env), &1_000, &2_000, &None);

    let result = client.try_end_poll(&stranger, &poll_id);
    assert_eq!(result, Err(Ok(Error::NotAdmin)));

    // Admin can end it.
    client.end_poll(&admin, &poll_id);
    let poll = client.get_poll(&poll_id);
    assert!(poll.ended);

    // Ending twice fails.
    let result = client.try_end_poll(&admin, &poll_id);
    assert_eq!(result, Err(Ok(Error::PollAlreadyEnded)));
}

#[test]
fn invalid_option_index_is_rejected() {
    let (env, client, admin) = setup();
    let voter = Address::generate(&env);

    let poll_id =
        client.create_poll(&admin, &String::from_str(&env, "Q"), &two_options(&env), &1_000, &2_000, &None);

    // Only options 0 and 1 exist.
    let result = client.try_vote(&voter, &poll_id, &2);
    assert_eq!(result, Err(Ok(Error::InvalidOptionIndex)));
}

#[test]
fn whitelist_mode_blocks_non_whitelisted_voters() {
    let (env, client, admin) = setup();
    let allowed = Address::generate(&env);
    let outsider = Address::generate(&env);

    let poll_id = client.create_poll(
        &admin,
        &String::from_str(&env, "Members-only vote"),
        &two_options(&env),
        &1_000,
        &2_000,
        &Some(vec![&env, allowed.clone()]),
    );

    let result = client.try_vote(&outsider, &poll_id, &0);
    assert_eq!(result, Err(Ok(Error::NotEligible)));

    client.vote(&allowed, &poll_id, &0);
    assert_eq!(client.get_results(&poll_id), vec![&env, 1, 0]);
}

#[test]
fn factory_style_counter_tracks_multiple_polls() {
    let (env, client, admin) = setup();

    let id0 = client.create_poll(&admin, &String::from_str(&env, "Q1"), &two_options(&env), &1_000, &2_000, &None);
    let id1 = client.create_poll(&admin, &String::from_str(&env, "Q2"), &two_options(&env), &1_000, &2_000, &None);
    let id2 = client.create_poll(&admin, &String::from_str(&env, "Q3"), &two_options(&env), &1_000, &2_000, &None);

    assert_eq!((id0, id1, id2), (0, 1, 2));
    assert_eq!(client.get_poll_count(), 3);

    // Each poll's state is independent.
    client.vote(&Address::generate(&env), &id1, &0);
    assert_eq!(client.get_results(&id0), vec![&env, 0, 0]);
    assert_eq!(client.get_results(&id1), vec![&env, 1, 0]);
    assert_eq!(client.get_results(&id2), vec![&env, 0, 0]);
}

#[test]
fn invalid_option_count_is_rejected_at_creation() {
    let (env, client, admin) = setup();
    let one_option = vec![&env, String::from_str(&env, "Only choice")];

    let result = client.try_create_poll(&admin, &String::from_str(&env, "Q"), &one_option, &1_000, &2_000, &None);
    assert_eq!(result, Err(Ok(Error::InvalidOptionCount)));
}

#[test]
fn invalid_time_window_is_rejected_at_creation() {
    let (env, client, admin) = setup();

    // end_time before start_time
    let result = client.try_create_poll(
        &admin,
        &String::from_str(&env, "Q"),
        &two_options(&env),
        &2_000,
        &1_000,
        &None,
    );
    assert_eq!(result, Err(Ok(Error::InvalidTimeWindow)));
}
